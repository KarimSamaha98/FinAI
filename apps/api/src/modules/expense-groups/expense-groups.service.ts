import { BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, eq, inArray, notInArray, sql } from 'drizzle-orm'
import { format } from 'date-fns'
import {
  entryProblem,
  netOf,
  settleSuggestions,
  spentBy,
  totalSpent,
  type CreateExpenseGroupData,
  type EntryCandidate,
  type EntryProblem,
  type ExpenseGroupDetail,
  type ExpenseGroupEntry,
  type ExpenseGroupInvite,
  type ExpenseGroupInvitePreview,
  type ExpenseGroupSummary,
  type JoinExpenseGroupInput,
  type JoinExpenseGroupResult,
  type Money,
  type NewMemberInput,
  type SaveExpenseGroupEntryData,
  type UpdateExpenseGroupInput,
} from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { accounts, contacts, expenseGroupEntries, expenseGroupEntryParts, expenseGroupLinks, expenseGroupMembers, expenseGroups, monthSplits, profiles, transactionGroupMembers, transactions } from '../../db/schema.js'
import { loadHomeCurrency } from '../../common/profile.js'
import { roundMoney } from '../exchange-rates/conversion.js'
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service.js'
import { contactLinks, sharedTransactionIds } from '../people/people-store.js'
import { isInviteToken, newInviteToken } from '../people/invites.js'
import { groupCurrencyCodes, loadLedgers, loadMyGroupIds, myMemberId, type GroupLedger, type LoadedEntry, type MemberRow } from './expense-group-store.js'

type TransactionRow = typeof transactions.$inferSelect

const cents = (value: number | string) => Math.round(Number(value) * 100)

const ENTRY_PROBLEMS: Record<Exclude<EntryProblem, null>, string> = {
  no_parts: 'Choose who it’s for',
  not_a_member: 'Everyone on it has to be in the group',
  duplicate_member: 'Each person can only be on it once',
  parts_mismatch: 'The parts have to add up to the amount',
  payment_shape: 'A payment goes to one person',
  self_payment: 'Someone can’t pay themself back',
}

/** Within this many days of an entry, a transaction of the same amount is likely the same money. */
const LIKELY_DAYS = 7

function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000
}

/** A Postgres error's message (drizzle may wrap it as `cause`). */
function pgMessage(error: unknown): { message: string; code?: string } {
  let e: unknown = error
  for (let i = 0; i < 3 && typeof e === 'object' && e !== null; i++) {
    const { message, code, cause } = e as { message?: unknown; code?: unknown; cause?: unknown }
    if (typeof code === 'string' && code.length === 5) return { message: String(message ?? ''), code }
    e = cause
  }
  return { message: typeof error === 'object' && error !== null ? String((error as { message?: unknown }).message ?? '') : '' }
}

/**
 * Groups: trips and events with a shared tab (see docs/expense-groups.md).
 * Everything runs in the user's tenant context; RLS shows them only groups
 * they're a member of, lets members edit the group and its members, and
 * lets only whoever recorded an entry change it.
 */
@Injectable()
export class ExpenseGroupsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExchangeRatesService) private readonly exchangeRates: ExchangeRatesService,
  ) {}

  // ── Reading ──────────────────────────────────────────────────────────────

  /** The user's groups, newest activity first (archived ones last). */
  async list(userId: string): Promise<ExpenseGroupSummary[]> {
    const home = await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledgers = await loadLedgers(tx, await loadMyGroupIds(tx))
      const summaries = await Promise.all(ledgers.map((l) => this.summarize(l, userId, home)))
      return summaries.sort((a, b) => Number(a.archived) - Number(b.archived) || b.lastActivity.localeCompare(a.lastActivity))
    })
  }

  async detail(userId: string, groupId: string): Promise<ExpenseGroupDetail> {
    const home = await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const usernames = new Map(
        [...(await tx.execute<{ member_id: string; username: string }>(sql`select * from expense_group_usernames(${groupId}::uuid)`))].map((r) => [r.member_id, r.username]),
      )
      const memberIdOfUser = (uid: string | null) => (uid ? (ledger.members.find((m) => m.userId === uid)?.id ?? null) : null)
      return {
        group: await this.summarize(ledger, userId, home),
        members: ledger.members.map((m) => ({
          ...this.toMember(m, userId, usernames),
          net: netOf(ledger.entries, m.id),
          spent: spentBy(ledger.entries, m.id),
        })),
        suggestions: settleSuggestions(ledger.entries),
        entries: ledger.entries
          .map((e) => this.toEntry(e, ledger, userId))
          .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
        createdBy: memberIdOfUser(ledger.group.createdBy),
      }
    })
  }

  // ── Groups and members ───────────────────────────────────────────────────

  /** Opens a group with the user in it, plus the members given. */
  async create(userId: string, input: CreateExpenseGroupData): Promise<{ id: string }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [group] = await tx.insert(expenseGroups).values({ name: input.name.trim(), currencyCode: input.currencyCode, createdBy: userId }).returning()
      const [profile] = await tx.select({ displayName: profiles.displayName, username: profiles.username }).from(profiles).where(eq(profiles.id, userId))
      const myName = profile?.displayName?.trim() || profile?.username || 'Me'
      await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: myName, userId, addedBy: userId })
      for (const member of input.members) await this.insertMember(tx, userId, group.id, member)
      return { id: group.id }
    })
  }

  async update(userId: string, groupId: string, input: UpdateExpenseGroupInput): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireLedger(tx, groupId, userId)
      const set: Partial<typeof expenseGroups.$inferInsert> = {}
      if (input.name !== undefined) set.name = input.name.trim()
      if (input.currencyCode !== undefined) set.currencyCode = input.currencyCode
      if (input.archived !== undefined) set.archivedAt = input.archived ? new Date() : null
      if (Object.keys(set).length) await tx.update(expenseGroups).set(set).where(eq(expenseGroups.id, groupId))
    })
  }

  /** Deletes a group with nothing in it yet (otherwise archive it). */
  async remove(userId: string, groupId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      if (ledger.entries.length) throw new ConflictException('This group has expenses in it. Archive it instead.')
      const [row] = await tx.delete(expenseGroups).where(eq(expenseGroups.id, groupId)).returning({ id: expenseGroups.id })
      if (!row) throw new ForbiddenException('Only whoever opened the group can delete it')
    })
  }

  async addMember(userId: string, groupId: string, input: NewMemberInput): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireLedger(tx, groupId, userId)
      await this.insertMember(tx, userId, groupId, input)
    })
  }

  async renameMember(userId: string, groupId: string, memberId: string, displayName: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireLedger(tx, groupId, userId)
      try {
        const [row] = await tx
          .update(expenseGroupMembers)
          .set({ displayName: displayName.trim() })
          .where(and(eq(expenseGroupMembers.id, memberId), eq(expenseGroupMembers.groupId, groupId)))
          .returning({ id: expenseGroupMembers.id })
        if (!row) throw new NotFoundException('Member not found')
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  /**
   * Takes someone out of the group. Only someone with nothing in the ledger;
   * the user themself can always leave (they stay on as a name, so the
   * ledger still adds up, and anyone can take that name over later).
   */
  async removeMember(userId: string, groupId: string, memberId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const member = ledger.members.find((m) => m.id === memberId)
      if (!member) throw new NotFoundException('Member not found')
      const involved = ledger.entries.some((e) => e.paidBy === memberId || e.parts.some((p) => p.memberId === memberId))
      if (member.userId === userId && involved) {
        // Leave: my links go (my books are mine); my name stays on the ledger.
        await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.userId, userId), inArray(expenseGroupLinks.entryId, ledger.entries.map((e) => e.row.id).concat(['00000000-0000-0000-0000-000000000000']))))
        await tx.update(expenseGroupMembers).set({ userId: null }).where(eq(expenseGroupMembers.id, memberId))
        return
      }
      if (involved) throw new ConflictException(`${member.displayName} is on expenses or payments in this group. Take them off those first.`)
      if (member.userId && member.userId !== userId) {
        throw new ConflictException(`${member.displayName} is on Frugal. Only they can leave the group.`)
      }
      await tx.delete(expenseGroupMembers).where(eq(expenseGroupMembers.id, memberId))
    })
  }

  /**
   * Adds a member: one of the user's People (a connected Frugal user joins
   * as themself and sees the group; anyone else as a name), or a new name.
   */
  private async insertMember(tx: Db, userId: string, groupId: string, input: NewMemberInput): Promise<void> {
    let displayName: string
    let memberUserId: string | null = null
    if ('contactId' in input) {
      const [contact] = await tx.select().from(contacts).where(eq(contacts.id, input.contactId))
      if (!contact) throw new BadRequestException('Person not found')
      displayName = contact.displayName
      const link = (await contactLinks(tx)).get(contact.id)
      if (link?.status === 'connected') memberUserId = link.linkedUserId
    } else {
      displayName = input.displayName.trim()
    }
    const existing = await tx.select().from(expenseGroupMembers).where(eq(expenseGroupMembers.groupId, groupId))
    if (memberUserId && existing.some((m) => m.userId === memberUserId)) return
    const taken = new Set(existing.map((m) => m.displayName.toLowerCase()))
    if (!memberUserId && taken.has(displayName.toLowerCase())) throw new ConflictException(`There’s already someone called ${displayName} in this group`)
    let name = displayName
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${displayName} ${n}`
    try {
      await tx.insert(expenseGroupMembers).values({ groupId, displayName: name, userId: memberUserId, addedBy: userId })
    } catch (error) {
      if (pgMessage(error).message.includes('expense_group_member_not_connected')) {
        throw new ConflictException('You can only add people on Frugal you’re connected with. Share the group’s link instead.')
      }
      this.rethrowDuplicateName(error)
    }
  }

  // ── Entries ──────────────────────────────────────────────────────────────

  /**
   * Records an expense or a payment (or replaces one the user recorded).
   * transactionId: the user's own transaction for it (null: unlink theirs;
   * absent: leave it as it is).
   */
  async saveEntry(userId: string, groupId: string, input: SaveExpenseGroupEntryData, entryId?: string): Promise<{ id: string }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const memberIds = ledger.members.map((m) => m.id)
      const shape = { kind: input.kind, currencyCode: input.currencyCode, amount: input.amount, paidBy: input.paidBy, parts: input.parts }
      const problem = entryProblem(shape, memberIds)
      if (problem) throw new BadRequestException(ENTRY_PROBLEMS[problem])

      let id = entryId
      const values = {
        kind: input.kind,
        date: input.date,
        description: input.description.trim(),
        currencyCode: input.currencyCode,
        amount: (cents(input.amount) / 100).toFixed(2),
        paidBy: input.paidBy,
      }
      if (entryId) {
        const existing = ledger.entries.find((e) => e.row.id === entryId)
        if (!existing) throw new NotFoundException('That entry no longer exists')
        if (existing.row.recordedBy !== userId) throw new ForbiddenException('Only whoever recorded it can change it')
        const next = { ...shape, row: existing.row } as LoadedEntry
        // Someone else's transaction for it has to stay the same money.
        for (const link of ledger.links.filter((l) => l.entryId === entryId && l.userId !== userId)) {
          const member = ledger.members.find((m) => m.userId === link.userId)
          if (!member || !this.sameSide(existing, next, member.id)) {
            throw new ConflictException(`${member?.displayName ?? 'Someone'} has this in their accounts. Keep the amount, currency and who paid, or ask them to unlink it.`)
          }
        }
        await tx.update(expenseGroupEntries).set({ ...values, updatedAt: new Date() }).where(eq(expenseGroupEntries.id, entryId))
        await tx.delete(expenseGroupEntryParts).where(eq(expenseGroupEntryParts.entryId, entryId))
      } else {
        ;[{ id }] = await tx.insert(expenseGroupEntries).values({ ...values, groupId, recordedBy: userId }).returning({ id: expenseGroupEntries.id })
      }
      await tx.insert(expenseGroupEntryParts).values(input.parts.map((p) => ({ entryId: id!, memberId: p.memberId, amount: (cents(p.amount) / 100).toFixed(2) })))

      const myLink = ledger.links.find((l) => l.entryId === id && l.userId === userId)
      if (input.transactionId === null || (input.transactionId && myLink && myLink.transactionId !== input.transactionId)) {
        await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.entryId, id!), eq(expenseGroupLinks.userId, userId)))
      }
      const transactionId = input.transactionId ?? (input.transactionId === undefined ? myLink?.transactionId : undefined)
      if (transactionId) {
        const me = myMemberId(ledger, userId)!
        const transaction = await this.requireTransaction(tx, transactionId)
        this.requireFits(transaction, { ...shape, row: { date: input.date } as LoadedEntry['row'] } as LoadedEntry, me)
        if (!myLink || myLink.transactionId !== transactionId) {
          await this.requireFree(tx, transactionId)
          await tx.insert(expenseGroupLinks).values({ userId, entryId: id!, transactionId })
        }
      }
      return { id: id! }
    })
  }

  async deleteEntry(userId: string, groupId: string, entryId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const entry = ledger.entries.find((e) => e.row.id === entryId)
      if (!entry) throw new NotFoundException('That entry no longer exists')
      if (entry.row.recordedBy !== userId) throw new ForbiddenException('Only whoever recorded it can delete it')
      // Anyone's transaction for it is simply no longer attached (their books are untouched).
      await tx.delete(expenseGroupEntries).where(eq(expenseGroupEntries.id, entryId))
    })
  }

  /** Attaches the user's own transaction to an entry they paid (or a payment they received). */
  async linkTransaction(userId: string, groupId: string, entryId: string, transactionId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const entry = ledger.entries.find((e) => e.row.id === entryId)
      if (!entry) throw new NotFoundException('That entry no longer exists')
      const transaction = await this.requireTransaction(tx, transactionId)
      this.requireFits(transaction, entry, myMemberId(ledger, userId)!)
      await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.entryId, entryId), eq(expenseGroupLinks.userId, userId)))
      await this.requireFree(tx, transactionId)
      await tx.insert(expenseGroupLinks).values({ userId, entryId, transactionId })
    })
  }

  async unlinkTransaction(userId: string, groupId: string, entryId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireLedger(tx, groupId, userId)
      await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.entryId, entryId), eq(expenseGroupLinks.userId, userId)))
    })
  }

  /**
   * The user's transactions that could be their side of an entry: the same
   * currency and amount, the right direction (money out for what they paid,
   * money in for a payment they received), not used for anything else;
   * closest date first.
   */
  async candidates(userId: string, groupId: string, entryId: string): Promise<EntryCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      const entry = ledger.entries.find((e) => e.row.id === entryId)
      if (!entry) throw new NotFoundException('That entry no longer exists')
      const me = myMemberId(ledger, userId)!
      const sign = this.sideOf(entry, me)
      if (!sign) return []
      const used = await this.usedTransactionIds(tx)
      const rows = await tx
        .select({ t: transactions, accountName: accounts.name })
        .from(transactions)
        .leftJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            eq(transactions.currencyCode, entry.currencyCode),
            eq(transactions.amount, ((sign * cents(entry.amount)) / 100).toFixed(2)),
            used.length ? notInArray(transactions.id, used) : undefined,
          ),
        )
      return rows
        .map(({ t, accountName }) => ({
          id: t.id,
          date: t.date,
          description: t.description || 'Untitled',
          amount: Number(t.amount),
          currencyCode: t.currencyCode,
          accountId: t.accountId,
          accountName,
          likely: daysBetween(t.date, entry.row.date) <= LIKELY_DAYS,
          days: daysBetween(t.date, entry.row.date),
        }))
        .sort((a, b) => a.days - b.days)
        .slice(0, 30)
        .map(({ days: _days, ...c }) => c)
    })
  }

  // ── Join link ────────────────────────────────────────────────────────────

  /** The group's join link (made the first time). */
  async invite(userId: string, groupId: string): Promise<ExpenseGroupInvite> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ledger = await this.requireLedger(tx, groupId, userId)
      if (ledger.group.inviteToken) return { token: ledger.group.inviteToken }
      const token = newInviteToken()
      await tx.update(expenseGroups).set({ inviteToken: token, inviteCreatedBy: userId }).where(eq(expenseGroups.id, groupId))
      return { token }
    })
  }

  /** A new join link; the old one stops working. */
  async renewInvite(userId: string, groupId: string): Promise<ExpenseGroupInvite> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireLedger(tx, groupId, userId)
      const token = newInviteToken()
      await tx.update(expenseGroups).set({ inviteToken: token, inviteCreatedBy: userId }).where(eq(expenseGroups.id, groupId))
      return { token }
    })
  }

  /** The public join page (no signed-in user; read-only, never current_app_user_id()). */
  async preview(token: string): Promise<ExpenseGroupInvitePreview> {
    const notFound = new NotFoundException('This group link doesn’t work anymore. Ask for a new one.')
    if (!isInviteToken(token)) throw notFound
    const [row] = [...(await this.db.execute<{ preview: ExpenseGroupInvitePreview | null }>(sql`select expense_group_invite_preview(${token}) as preview`))]
    if (!row?.preview) throw notFound
    const p = row.preview
    return {
      groupName: p.groupName,
      invitedBy: p.invitedBy,
      members: p.members,
      entryCount: Number(p.entryCount),
      totalSpent: p.totalSpent.map((m) => ({ currencyCode: m.currencyCode, amount: roundMoney(Number(m.amount)) })),
    }
  }

  async join(userId: string, token: string, input: JoinExpenseGroupInput): Promise<JoinExpenseGroupResult> {
    if (!isInviteToken(token)) throw new NotFoundException('This group link doesn’t work anymore. Ask for a new one.')
    if (!input.memberId && !input.displayName) throw new BadRequestException('Say which member you are, or give your name')
    try {
      return await runInTenantContext(this.db, userId, async (tx) => {
        const [row] = [...(await tx.execute<{ group_id: string }>(sql`select join_expense_group(${token}, ${input.memberId ?? null}::uuid, ${input.displayName ?? null}) as group_id`))]
        return { groupId: row.group_id }
      })
    } catch (error) {
      const { message, code } = pgMessage(error)
      const known: Record<string, [number, string]> = {
        group_invite_not_found: [404, 'This group link doesn’t work anymore. Ask for a new one.'],
        group_member_taken: [409, 'Someone already joined as that person. Pick another name.'],
        group_name_taken: [409, 'There’s already someone with that name in the group. Pick them, or use another name.'],
      }
      const hit = Object.entries(known).find(([k]) => message.includes(k))
      if (hit) throw new HttpException({ statusCode: hit[1][0], code: hit[0], message: hit[1][1] }, hit[1][0])
      if (code === '23503') throw new ConflictException('Your account isn’t set up on this server yet. Try again in a moment.')
      throw error
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** The group's ledger, if the user is a member (otherwise 404: RLS hides it). */
  private async requireLedger(tx: Db, groupId: string, userId: string): Promise<GroupLedger> {
    const [ledger] = await loadLedgers(tx, [groupId])
    if (!ledger || !myMemberId(ledger, userId)) throw new NotFoundException('Group not found')
    return ledger
  }

  private async requireTransaction(tx: Db, transactionId: string): Promise<TransactionRow> {
    const [transaction] = await tx.select().from(transactions).where(eq(transactions.id, transactionId))
    if (!transaction) throw new NotFoundException('Transaction not found')
    return transaction
  }

  /** −1: the member paid it (money out); +1: they received a payment (money in); null: neither. */
  private sideOf(entry: Pick<LoadedEntry, 'kind' | 'paidBy' | 'parts'>, memberId: string): -1 | 1 | null {
    if (entry.paidBy === memberId) return -1
    if (entry.kind === 'payment' && entry.parts[0]?.memberId === memberId) return 1
    return null
  }

  /** Whether a member's side of an entry (direction, amount, currency) is unchanged. */
  private sameSide(before: LoadedEntry, after: LoadedEntry, memberId: string): boolean {
    const side = this.sideOf(after, memberId)
    return side !== null && side === this.sideOf(before, memberId) && cents(before.amount) === cents(after.amount) && before.currencyCode === after.currencyCode
  }

  /** The transaction is the user's side of the entry: right direction, same currency and amount. */
  private requireFits(transaction: TransactionRow, entry: LoadedEntry, memberId: string): void {
    const side = this.sideOf(entry, memberId)
    if (!side) throw new BadRequestException('Only whoever paid it (or received a payment) can attach their transaction')
    if (transaction.currencyCode !== entry.currencyCode || cents(transaction.amount) !== side * cents(entry.amount)) {
      throw new BadRequestException(
        side < 0 ? 'That transaction has to be money out of the same amount and currency' : 'That transaction has to be money in of the same amount and currency',
      )
    }
  }

  /** Not shared with people, linked, in a transfer, split across months or in another group entry. */
  private async requireFree(tx: Db, transactionId: string): Promise<void> {
    if ((await this.usedTransactionIds(tx, [transactionId])).length) {
      throw new ConflictException('That transaction is already used: shared with people, linked, in a transfer, split across months or in a group. Take it out first.')
    }
  }

  private async usedTransactionIds(tx: Db, ids?: string[]): Promise<string[]> {
    const [splits, grouped, shared] = await Promise.all([
      tx.select({ id: monthSplits.transactionId }).from(monthSplits).where(ids ? inArray(monthSplits.transactionId, ids) : undefined),
      tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers).where(ids ? inArray(transactionGroupMembers.transactionId, ids) : undefined),
      sharedTransactionIds(tx, ids),
    ])
    return [...new Set([...splits.map((r) => r.id), ...grouped.map((r) => r.id), ...shared])]
  }

  private toMember(m: MemberRow, userId: string, usernames: Map<string, string>) {
    return { id: m.id, displayName: m.displayName, isYou: m.userId === userId, onFrugal: m.userId !== null, username: usernames.get(m.id) ?? null }
  }

  private toEntry(e: LoadedEntry, ledger: GroupLedger, userId: string): ExpenseGroupEntry {
    const links = ledger.links.filter((l) => l.entryId === e.row.id)
    const memberOf = (uid: string | null) => (uid ? (ledger.members.find((m) => m.userId === uid)?.id ?? null) : null)
    return {
      id: e.row.id,
      kind: e.kind,
      date: e.row.date,
      description: e.row.description || (e.kind === 'payment' ? 'Payment' : 'Untitled'),
      currencyCode: e.currencyCode,
      amount: e.amount,
      paidBy: e.paidBy,
      parts: e.parts,
      recordedBy: memberOf(e.row.recordedBy),
      recordedByYou: e.row.recordedBy === userId,
      yourTransactionId: links.find((l) => l.userId === userId)?.transactionId ?? null,
      inAccountsOf: links.map((l) => memberOf(l.userId)).filter((id): id is string => id !== null),
    }
  }

  private async summarize(ledger: GroupLedger, userId: string, home: string): Promise<ExpenseGroupSummary> {
    const me = myMemberId(ledger, userId)
    const yourNet: Money[] = me ? netOf(ledger.entries, me) : []
    let yourNetHome = 0
    for (const m of yourNet) {
      yourNetHome += m.amount * (m.currencyCode === home ? 1 : await this.exchangeRates.requireRate(m.currencyCode, home, todayISO()))
    }
    const dates = ledger.entries.map((e) => e.row.date).sort()
    return {
      id: ledger.group.id,
      name: ledger.group.name,
      currencyCode: ledger.group.currencyCode,
      memberCount: ledger.members.length,
      otherNames: ledger.members.filter((m) => m.id !== me).map((m) => m.displayName),
      yourNet,
      yourNetHome: roundMoney(yourNetHome),
      homeCurrencyCode: home,
      totalSpent: totalSpent(ledger.entries),
      entryCount: ledger.entries.length,
      lastActivity: dates.at(-1) ?? ledger.group.createdAt.toISOString().slice(0, 10),
      archived: ledger.group.archivedAt !== null,
    }
  }

  /** Warms every currency the user's groups use (outside any tenant transaction). Returns the home currency. */
  private async warm(userId: string): Promise<string> {
    const { home, codes } = await runInTenantContext(this.db, userId, async (tx) => ({ home: await loadHomeCurrency(tx, userId), codes: await groupCurrencyCodes(tx) }))
    await this.exchangeRates.warm([home, ...codes])
    return home
  }

  private rethrowDuplicateName(error: unknown): never {
    if (pgMessage(error).code === '23505') throw new ConflictException('There’s already someone with that name in this group')
    throw error
  }
}

