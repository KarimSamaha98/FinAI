import { Inject, Injectable } from '@nestjs/common'
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm'
import { entryUserPart, type DateRangeFilter, type DisplayRow, type DisplayRowPeople, type TransactionView } from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { monthSplits, transactionGroupMembers, transactions } from '../../db/schema.js'
import { roundMoney } from '../exchange-rates/conversion.js'
import { anchorOf, linkNet, loadGroups, transferNet, transferSides } from '../groups/group-store.js'
import { contactsByLedger } from '../people/people-store.js'
import { directUserPart } from '../people/direct-ledger.js'
import { loadMyLinks, type MyGroupLink } from '../expense-groups/expense-group-store.js'

type TransactionRow = typeof transactions.$inferSelect

function toPlainDisplayRow(
  row: TransactionRow,
  reconciliationGroupId: string | null,
  monthSplitId: string | null,
): DisplayRow {
  return {
    kind: 'plain',
    date: row.date,
    amount: Number(row.amount),
    currencyCode: row.currencyCode,
    description: row.description,
    categoryId: row.categoryId,
    accountIds: row.accountId ? [row.accountId] : [],
    anchorAccountId: row.accountId,
    sourceTransactionIds: [row.id],
    reconciliationGroupId,
    monthSplitId,
    convertedValue: row.convertedValue != null ? Number(row.convertedValue) : null,
    rateSource: row.rateSource,
    flagged: row.flaggedAt != null,
    people: null,
    transfer: null,
    group: null,
    fullAmount: null,
  }
}

/** The row with a new amount, its home-currency value scaled by the same rate. */
function withAmount(row: DisplayRow, amount: number, original: number): DisplayRow {
  return {
    ...row,
    amount,
    convertedValue: row.convertedValue != null && original !== 0 ? roundMoney((row.convertedValue * amount) / original) : null,
  }
}

/** Returns the covered months of a split as "YYYY-MM-01" strings, computed without Date/timezone math. */
function monthsCoveredBySplit(startMonth: string, numMonths: number): string[] {
  const [year, month] = startMonth.split('-').slice(0, 2).map(Number)
  return Array.from({ length: numMonths }, (_, i) => {
    const total = year * 12 + (month - 1) + i
    const coveredYear = Math.floor(total / 12)
    const coveredMonth = (total % 12) + 1
    return `${coveredYear}-${String(coveredMonth).padStart(2, '0')}-01`
  })
}

export interface ListTransactionsFilter {
  dateRange?: DateRangeFilter
  categoryIds?: string[]
  accountIds?: string[]
  /** Only these transactions (a person's page). */
  transactionIds?: string[]
  /** Only transactions with no category yet. Honoured by TransactionsService.list only. */
  uncategorizedOnly?: boolean
  /**
   * Only what's flagged as needing attention. A display row counts as flagged
   * when any of its transactions is (a linked group's member, a split's original).
   */
  flaggedOnly?: boolean
  /**
   * Real view: keep rows whose part for the user is 0 (a reimbursement they
   * received, a cost paid wholly for others), at 0 with `fullAmount`, so the
   * Transactions list can say why. Off for Insights and charts, which only
   * count what's the user's.
   */
  includeUncounted?: boolean
}

@Injectable()
export class ReportingQueryService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * Real view collapses each group (a link, a transfer) into one synthetic
   * net row, shows a transaction shared with people as the user's part
   * (amount + Σ shares; hidden at 0, like a reimbursement), and expands each
   * month-split into one
   * synthetic row per covered month.
   * Extracted from TransactionsService in M6 so Review and Charts share the
   * exact same nominal/real logic. Does not yet do FX conversion — see
   * ChartAggregationService, which layers currency conversion + bucketing on
   * top of this service's row-level output for the reporting endpoints.
   */
  async listDisplayRows(userId: string, filter: ListTransactionsFilter, view: TransactionView): Promise<DisplayRow[]> {
    const rows = await this.buildDisplayRows(userId, filter, view)
    if (!filter.flaggedOnly) return rows
    // Applied to the finished rows, so a linked group or split is kept when any
    // of its transactions is flagged, whichever one that is. One row per
    // flagged item: a split shows once (its first month), not once per month.
    const seenSplits = new Set<string>()
    return rows
      .filter((row) => row.flagged)
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .filter((row) => {
        if (!row.monthSplitId || row.kind !== 'month_split_portion') return true
        if (seenSplits.has(row.monthSplitId)) return false
        seenSplits.add(row.monthSplitId)
        return true
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1))
  }

  private async buildDisplayRows(userId: string, filter: ListTransactionsFilter, view: TransactionView): Promise<DisplayRow[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const conditions = []
      if (filter.dateRange?.from) conditions.push(gte(transactions.date, filter.dateRange.from))
      if (filter.dateRange?.to) conditions.push(lte(transactions.date, filter.dateRange.to))
      if (filter.categoryIds?.length) conditions.push(inArray(transactions.categoryId, filter.categoryIds))
      if (filter.accountIds?.length) conditions.push(inArray(transactions.accountId, filter.accountIds))
      if (filter.transactionIds) conditions.push(inArray(transactions.id, filter.transactionIds.length ? filter.transactionIds : ['00000000-0000-0000-0000-000000000000']))

      const windowRows = await tx
        .select()
        .from(transactions)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(transactions.date))

      const windowIds = windowRows.map((r) => r.id)
      const touchedMemberships = windowIds.length
        ? await tx.select().from(transactionGroupMembers).where(inArray(transactionGroupMembers.transactionId, windowIds))
        : []
      const groupByTransactionId = new Map(touchedMemberships.map((m) => [m.transactionId, m.groupId]))

      // People and groups: the user's transactions on entries — with a person
      // (one per person of a split, money in from them, money out to them),
      // or in a group (a trip, an event).
      const myLinks = windowIds.length ? await loadMyLinks(tx, windowIds) : []
      const linksByTransaction = new Map<string, MyGroupLink[]>()
      for (const l of myLinks) linksByTransaction.set(l.transactionId, [...(linksByTransaction.get(l.transactionId) ?? []), l])
      const people = await contactsByLedger(tx, [...new Set(myLinks.filter((l) => l.groupKind === 'direct').map((l) => l.groupId))])

      /**
       * A row's people (or group) and, in the real view, its amount: the
       * user's part (a reimbursement nets to 0 and is hidden).
       */
      const withPeople = (row: TransactionRow, display: DisplayRow): DisplayRow | null => {
        const links = linksByTransaction.get(row.id) ?? []
        if (links.length === 0) return display
        const amount = Number(row.amount)
        const inGroup = links.find((l) => l.groupKind === 'group')
        if (inGroup) {
          const group = { groupId: inGroup.groupId, groupName: inGroup.groupName, entryId: inGroup.entry.row.id, entryKind: inGroup.entry.kind }
          if (view === 'nominal') return { ...display, group }
          // Their own part of an expense they paid; all of a payment they made; nothing of one they received.
          const mine = entryUserPart(amount, inGroup.entry, inGroup.memberId)
          return partRow(display, mine, amount, { group })
        }
        const withPerson = links.flatMap((l) => {
          const person = people.get(l.groupId)
          return person ? [{ link: l, person }] : []
        })
        if (withPerson.length === 0) return display
        const sharedWith: DisplayRowPeople = {
          // A reimbursement either way (money in from them, or money out paying them back) is a payment.
          role: amount < 0 && withPerson.every(({ link }) => link.entry.kind === 'cost') ? 'split' : 'payment',
          names: withPerson.map(({ person }) => person.displayName),
          contactIds: withPerson.map(({ person }) => person.id),
        }
        if (view === 'nominal') return { ...display, people: sharedWith }
        // The user's part: their portion of a split, all of a payback they made, nothing of one they received.
        const mine = directUserPart(amount, withPerson.map(({ link }) => ({ entry: link.entry, me: link.memberId })))
        return partRow(display, mine, amount, { people: sharedWith })
      }

      /**
       * The real view's row for the user's part of a shared transaction:
       * their part as the amount, the whole transaction as fullAmount. A part
       * of 0 is left out (Insights, charts), or kept at 0 for the
       * Transactions list (includeUncounted).
       */
      function partRow(display: DisplayRow, mine: number, amount: number, extra: Partial<DisplayRow>): DisplayRow | null {
        const zero = Math.abs(mine) < 0.005
        if (zero && !filter.includeUncounted) return null
        const part = zero ? 0 : mine
        return { ...withAmount(display, part, amount), ...(zero ? { convertedValue: 0 } : {}), ...extra, fullAmount: Math.abs(part - amount) < 0.005 ? null : amount }
      }

      if (view === 'nominal') {
        if (!windowRows.length) return []
        const splitsForWindow = await tx.select().from(monthSplits).where(inArray(monthSplits.transactionId, windowIds))
        const splitByTransactionId = new Map(splitsForWindow.map((s) => [s.transactionId, s.id]))
        return windowRows.flatMap((row) => withPeople(row, toPlainDisplayRow(row, groupByTransactionId.get(row.id) ?? null, splitByTransactionId.get(row.id) ?? null)) ?? [])
      }

      // Groups: a group is "touched" if any member's own transaction date
      // falls in the requested window; then every member (regardless of date)
      // is loaded to compute the net, and the whole group is re-filtered by
      // its anchor (biggest transaction; a transfer's biggest money out).
      const loadedGroups = await loadGroups(tx, [...new Set(touchedMemberships.map((m) => m.groupId))])
      const groupedTransactionIds = new Set(loadedGroups.flatMap((g) => g.members.map((t) => t.id)))

      const netRows: DisplayRow[] = []
      for (const loaded of loadedGroups) {
        const anchor = anchorOf(loaded)
        if (!anchor) continue
        if (filter.dateRange?.from && anchor.date < filter.dateRange.from) continue
        if (filter.dateRange?.to && anchor.date > filter.dateRange.to) continue
        if (filter.categoryIds?.length && (!anchor.categoryId || !filter.categoryIds.includes(anchor.categoryId))) continue
        if (filter.accountIds?.length && (!anchor.accountId || !filter.accountIds.includes(anchor.accountId))) continue

        const base = {
          kind: 'reconciliation_net' as const,
          date: anchor.date,
          currencyCode: anchor.currencyCode,
          description: loaded.group.label || anchor.description,
          categoryId: anchor.categoryId,
          accountIds: [...new Set(loaded.members.map((t) => t.accountId).filter((id): id is string => id !== null))],
          anchorAccountId: anchor.accountId,
          sourceTransactionIds: [anchor.id, ...loaded.members.map((t) => t.id).filter((id) => id !== anchor.id)],
          reconciliationGroupId: loaded.group.id,
          monthSplitId: null,
          rateSource: 'auto' as const,
          flagged: loaded.members.some((t) => t.flaggedAt != null),
          people: null,
          group: null,
          fullAmount: null,
        }

        // A transfer only moved money between the user's accounts: what's
        // left is an FX difference or a fee (usually nothing).
        if (loaded.group.kind === 'transfer') {
          const net = transferNet(loaded, anchor)
          netRows.push({ ...base, amount: net.amount ?? 0, convertedValue: net.convertedValue, transfer: transferSides(loaded) })
          continue
        }
        netRows.push({
          ...base,
          amount: linkNet(loaded),
          // Only meaningful in home currency when every member converted.
          convertedValue: loaded.members.every((t) => t.convertedValue != null)
            ? roundMoney(loaded.members.reduce((sum, t) => sum + Number(t.convertedValue), 0))
            : null,
          transfer: null,
        })
      }

      // Month-split: a split's own transaction date can fall entirely outside the
      // requested window while a covered month is still inside it, so every split
      // is fetched up front (not just ones "touched" within windowRows) and each
      // covered month is filtered independently by year-month against the range.
      const allSplits = await tx
        .select({ split: monthSplits, transaction: transactions })
        .from(monthSplits)
        .innerJoin(transactions, eq(monthSplits.transactionId, transactions.id))

      const splitTransactionIds = new Set(allSplits.map((s) => s.transaction.id))
      const fromYearMonth = filter.dateRange?.from?.slice(0, 7)
      const toYearMonth = filter.dateRange?.to?.slice(0, 7)

      const splitRows: DisplayRow[] = []
      for (const { split, transaction: original } of allSplits) {
        if (filter.categoryIds?.length && (!original.categoryId || !filter.categoryIds.includes(original.categoryId))) {
          continue
        }
        if (filter.accountIds?.length && (!original.accountId || !filter.accountIds.includes(original.accountId))) {
          continue
        }
        for (const month of monthsCoveredBySplit(split.startMonth, split.numMonths)) {
          const yearMonth = month.slice(0, 7)
          if (fromYearMonth && yearMonth < fromYearMonth) continue
          if (toYearMonth && yearMonth > toYearMonth) continue
          splitRows.push({
            kind: 'month_split_portion',
            date: month,
            amount: Number(original.amount) / split.numMonths,
            currencyCode: original.currencyCode,
            description: original.description,
            categoryId: original.categoryId,
            accountIds: original.accountId ? [original.accountId] : [],
            anchorAccountId: original.accountId,
            sourceTransactionIds: [original.id],
            reconciliationGroupId: null,
            monthSplitId: split.id,
            convertedValue: original.convertedValue != null ? roundMoney(Number(original.convertedValue) / split.numMonths) : null,
            rateSource: original.rateSource,
            flagged: original.flaggedAt != null,
            people: null,
            transfer: null,
            group: null,
            fullAmount: null,
          })
        }
      }

      // Transactions in no group pass through (people's shares and payments applied).
      const ungroupedRows = windowRows
        .filter((row) => !splitTransactionIds.has(row.id) && !groupedTransactionIds.has(row.id))
        .flatMap((row) => withPeople(row, toPlainDisplayRow(row, null, null)) ?? [])

      return [...ungroupedRows, ...netRows, ...splitRows].sort((a, b) => (a.date < b.date ? 1 : -1))
    })
  }
}
