import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte } from 'drizzle-orm'
import { sharesProblem, type CategorizeTransactionsInput, type CreateTransactionInput, type DuplicateSet, type FlagTransactionsInput, type Transaction, type UpdateTransactionInput } from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { transactionGroupMembers, transactionShares, transactions } from '../../db/schema.js'
import { loadHomeCurrency } from '../../common/profile.js'
import { mapPostgresError } from '../../common/postgres-error.js'
import type { ListTransactionsFilter } from '../reporting/reporting-query.service.js'
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service.js'
import { type TransactionConversion } from '../exchange-rates/conversion.js'
import { groupIdsOf, loadGroups, pruneGroups } from '../groups/group-store.js'
import { loadShares } from '../people/people-store.js'
import { groupLinkedTransactionIds } from '../expense-groups/expense-group-store.js'

type TransactionRow = typeof transactions.$inferSelect

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    userId: row.userId,
    date: row.date,
    amount: Number(row.amount),
    currencyCode: row.currencyCode,
    description: row.description,
    categoryId: row.categoryId,
    accountId: row.accountId,
    sourceType: row.sourceType,
    importProfileId: row.importProfileId,
    importRunId: row.importRunId,
    exchangeRate: row.exchangeRate != null ? Number(row.exchangeRate) : null,
    convertedValue: row.convertedValue != null ? Number(row.convertedValue) : null,
    rateSource: row.rateSource,
    flaggedAt: row.flaggedAt ? row.flaggedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function conversionColumns(conversion: TransactionConversion) {
  return {
    exchangeRate: conversion.exchangeRate != null ? String(conversion.exchangeRate) : null,
    convertedValue: conversion.convertedValue != null ? String(conversion.convertedValue) : null,
    rateSource: conversion.rateSource,
  }
}

@Injectable()
export class TransactionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExchangeRatesService) private readonly exchangeRates: ExchangeRatesService,
  ) {}

  async list(userId: string, filter: ListTransactionsFilter): Promise<Transaction[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const conditions = []
      if (filter.dateRange?.from) conditions.push(gte(transactions.date, filter.dateRange.from))
      if (filter.dateRange?.to) conditions.push(lte(transactions.date, filter.dateRange.to))
      if (filter.categoryIds?.length) conditions.push(inArray(transactions.categoryId, filter.categoryIds))
      if (filter.accountIds?.length) conditions.push(inArray(transactions.accountId, filter.accountIds))
      if (filter.uncategorizedOnly) conditions.push(isNull(transactions.categoryId))
      if (filter.flaggedOnly) conditions.push(isNotNull(transactions.flaggedAt))

      const rows = await tx
        .select()
        .from(transactions)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(transactions.date))
      return rows.map(toTransaction)
    })
  }

  async getById(userId: string, id: string): Promise<Transaction> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [row] = await tx.select().from(transactions).where(eq(transactions.id, id))
      if (!row) {
        throw new NotFoundException('Transaction not found')
      }
      return toTransaction(row)
    })
  }

  async create(userId: string, input: CreateTransactionInput): Promise<Transaction> {
    const homeCurrencyCode = await this.homeCurrencyCode(userId)
    const conversion = await this.exchangeRates.conversionFor({
      amount: input.amount,
      currencyCode: input.currencyCode,
      homeCurrencyCode,
      date: input.date,
      override: input.fxRateOverride ?? null,
    })

    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const [row] = await tx
          .insert(transactions)
          .values({
            userId,
            date: input.date,
            amount: String(input.amount),
            currencyCode: input.currencyCode,
            description: input.description,
            categoryId: input.categoryId,
            accountId: input.accountId,
            sourceType: 'manual',
            ...conversionColumns(conversion),
          })
          .returning()
        return toTransaction(row)
      } catch (error) {
        mapPostgresError(error)
      }
    })
  }

  async update(userId: string, id: string, input: UpdateTransactionInput): Promise<Transaction> {
    // Read the current row + home currency first: the conversion needs the
    // effective date/amount/currency, and its rate fetch must not run inside
    // the write transaction.
    const current = await runInTenantContext(this.db, userId, async (tx) => {
      const [row] = await tx.select().from(transactions).where(eq(transactions.id, id))
      if (!row) throw new NotFoundException('Transaction not found')
      // Groups and people depend on this amount and currency: a link stays in
      // one currency, a transfer side keeps its direction (its currency can
      // change), and people's shares must still fit (same sign, no more than
      // the amount).
      const amountChanges = input.amount !== undefined && Number(input.amount) !== Number(row.amount)
      const currencyChanges = input.currencyCode !== undefined && input.currencyCode !== row.currencyCode
      if (amountChanges || currencyChanges) {
        const groups = await loadGroups(tx, await groupIdsOf(tx, [id]))
        const shares = await loadShares(tx, { transactionIds: [id] })
        const nextAmount = amountChanges ? Number(input.amount) : Number(row.amount)
        const signFlips = Math.sign(nextAmount) !== Math.sign(Number(row.amount))
        if (currencyChanges && groups.some((g) => g.group.kind === 'link')) {
          throw new ConflictException('This transaction is linked. Unlink it before changing its currency.')
        }
        if (currencyChanges && shares.length) {
          throw new ConflictException('This transaction is shared with people. Take them off before changing its currency.')
        }
        if (signFlips && groups.some((g) => g.group.kind === 'transfer')) {
          throw new ConflictException('This transaction is one side of a transfer. Unmatch it before changing money out to money in.')
        }
        // In a group (a trip, an event), the transaction is the user's side of an entry: same money.
        if ((await groupLinkedTransactionIds(tx, [id])).size) {
          throw new ConflictException('This transaction is in a group. Unlink it there before changing its amount or currency.')
        }
        // Linked to a payment recorded in Shared: the transaction is the user's side of that record, same money.
        if (shares.some((s) => s.share.date !== null)) {
          throw new ConflictException('This transaction is linked to a payment in Shared. Unlink it there before changing its amount or currency.')
        }
        if (shares.length && sharesProblem(nextAmount, shares.map((s) => Number(s.share.amount)))) {
          throw new ConflictException('People’s shares wouldn’t fit in that amount. Change the split first.')
        }
      }
      return { row, homeCurrencyCode: await loadHomeCurrency(tx, userId) }
    })

    const nextDate = input.date ?? current.row.date
    const nextAmount = input.amount ?? Number(current.row.amount)
    const nextCurrency = input.currencyCode ?? current.row.currencyCode
    // An explicit override (or explicit null) wins; otherwise a manual rate is
    // preserved only while the currency is unchanged; otherwise auto.
    const preservedManual =
      input.fxRateOverride === undefined && current.row.rateSource === 'manual' && nextCurrency === current.row.currencyCode
    const override = input.fxRateOverride !== undefined ? input.fxRateOverride : preservedManual ? Number(current.row.exchangeRate) : null
    const conversion = await this.exchangeRates.conversionFor({
      amount: nextAmount,
      currencyCode: nextCurrency,
      homeCurrencyCode: current.homeCurrencyCode,
      date: nextDate,
      override,
    })

    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const { id: _id, amount, fxRateOverride: _override, ...rest } = input
        const [row] = await tx
          .update(transactions)
          .set({
            ...rest,
            ...(amount !== undefined ? { amount: String(amount) } : {}),
            ...conversionColumns(conversion),
            updatedAt: new Date(),
          })
          .where(eq(transactions.id, id))
          .returning()
        if (!row) {
          throw new NotFoundException('Transaction not found')
        }
        return toTransaction(row)
      } catch (error) {
        mapPostgresError(error)
      }
    })
  }

  /** Sets the category on several transactions in one tenant transaction (RLS limits it to the user's own). */
  async categorize(userId: string, input: CategorizeTransactionsInput): Promise<{ updatedCount: number }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const now = new Date()
        let updatedCount = 0
        for (const { transactionId, categoryId } of input.assignments) {
          const updated = await tx
            .update(transactions)
            .set({ categoryId, updatedAt: now })
            .where(eq(transactions.id, transactionId))
            .returning({ id: transactions.id })
          updatedCount += updated.length
        }
        return { updatedCount }
      } catch (error) {
        mapPostgresError(error)
      }
    })
  }

  /**
   * Flags transactions as needing attention, or clears their flags ("Mark as
   * done"). Deliberately separate from update(): that recomputes the FX
   * conversion, which a flag must never touch. Re-flagging keeps the original
   * time; updatedAt is left alone (the transaction itself didn't change).
   */
  async setFlagged(userId: string, input: FlagTransactionsInput): Promise<{ updatedCount: number }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const updated = await tx
        .update(transactions)
        .set({ flaggedAt: input.flagged ? new Date() : null })
        .where(
          and(
            inArray(transactions.id, input.transactionIds),
            input.flagged ? isNull(transactions.flaggedAt) : isNotNull(transactions.flaggedAt),
          ),
        )
        .returning({ id: transactions.id })
      return { updatedCount: updated.length }
    })
  }

  /**
   * Duplicate sets: two or more transactions on the same account with the
   * same date, amount and description (case and spacing ignored). A set whose
   * copies were all marked "not duplicates" is left out. Within a set the copy
   * to keep comes first: categorized, then linked or shared, then the oldest.
   */
  async findDuplicates(userId: string): Promise<DuplicateSet[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const rows = await tx.select().from(transactions)
      const bySignature = new Map<string, TransactionRow[]>()
      for (const row of rows) {
        const key = [row.accountId ?? '', row.date, Number(row.amount), row.currencyCode, row.description.trim().toLowerCase().replace(/\s+/g, ' ')].join('|')
        const list = bySignature.get(key)
        if (list) list.push(row)
        else bySignature.set(key, [row])
      }

      const candidates = [...bySignature.entries()].filter(([, list]) => list.length >= 2 && list.some((r) => r.duplicateReviewedAt == null))
      if (candidates.length === 0) return []

      const ids = candidates.flatMap(([, list]) => list.map((r) => r.id))
      const linked = new Set<string>()
      for (let i = 0; i < ids.length; i += 1000) {
        const chunk = ids.slice(i, i + 1000)
        const grouped = await tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers).where(inArray(transactionGroupMembers.transactionId, chunk))
        const shared = await tx.selectDistinct({ id: transactionShares.transactionId }).from(transactionShares).where(inArray(transactionShares.transactionId, chunk))
        for (const { id } of [...grouped, ...shared]) if (id) linked.add(id)
        for (const id of await groupLinkedTransactionIds(tx, chunk)) linked.add(id)
      }

      const keepFirst = (a: TransactionRow, b: TransactionRow) =>
        Number(b.categoryId != null) - Number(a.categoryId != null) ||
        Number(linked.has(b.id)) - Number(linked.has(a.id)) ||
        a.createdAt.getTime() - b.createdAt.getTime()

      return candidates
        .map(([key, list]): DuplicateSet => {
          const sorted = [...list].sort(keepFirst)
          const first = sorted[0]
          return {
            key,
            accountId: first.accountId,
            date: first.date,
            amount: Number(first.amount),
            currencyCode: first.currencyCode,
            description: first.description,
            transactions: sorted.map((r) => ({
              id: r.id,
              categoryId: r.categoryId,
              importRunId: r.importRunId,
              createdAt: r.createdAt.toISOString(),
              isLinked: linked.has(r.id),
            })),
          }
        })
        .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description))
    })
  }

  /** "Not duplicates": stamps the transactions so their set isn't offered again. */
  async dismissDuplicates(userId: string, transactionIds: string[]): Promise<{ updatedCount: number }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const updated = await tx
        .update(transactions)
        .set({ duplicateReviewedAt: new Date() })
        .where(inArray(transactions.id, transactionIds))
        .returning({ id: transactions.id })
      return { updatedCount: updated.length }
    })
  }

  /**
   * Permanently deletes several transactions in one go (the extra copies of
   * duplicates). Like delete(): shares and group membership go with them, and
   * a group left with fewer than two transactions goes too.
   */
  async deleteMany(userId: string, transactionIds: string[]): Promise<{ deletedCount: number }> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const groupIds = await groupIdsOf(tx, transactionIds)
      const deleted = await tx.delete(transactions).where(inArray(transactions.id, transactionIds)).returning({ id: transactions.id })
      await pruneGroups(tx, groupIds)
      return { deletedCount: deleted.length }
    })
  }

  async delete(userId: string, id: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      // Its group membership, shares and payments go with it (cascade); a
      // group left with fewer than two transactions goes too.
      const groupIds = await groupIdsOf(tx, [id])
      const [row] = await tx.delete(transactions).where(eq(transactions.id, id)).returning()
      if (!row) {
        throw new NotFoundException('Transaction not found')
      }
      await pruneGroups(tx, groupIds)
    })
  }

  /**
   * Recompute the home-currency value of every transaction (used after a
   * home-currency change and by the backfill). A user's manual override was
   * expressed against the old home currency, so it is reset to the automatic
   * market rate here. Rates are warmed before the write, keeping network I/O
   * out of the tenant transaction.
   */
  async recomputeForUser(userId: string): Promise<number> {
    const homeCurrencyCode = await this.homeCurrencyCode(userId)
    const rows = await runInTenantContext(this.db, userId, (tx) => tx.select().from(transactions))
    if (rows.length === 0) return 0

    await this.exchangeRates.warm(rows.map((row) => row.currencyCode))

    const conversions = await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        conversion: await this.exchangeRates.conversionFor({
          amount: Number(row.amount),
          currencyCode: row.currencyCode,
          homeCurrencyCode,
          date: row.date,
          override: null,
        }),
      })),
    )

    await runInTenantContext(this.db, userId, async (tx) => {
      const now = new Date()
      for (const { id, conversion } of conversions) {
        await tx.update(transactions).set({ ...conversionColumns(conversion), updatedAt: now }).where(eq(transactions.id, id))
      }
    })
    return conversions.length
  }

  /**
   * Re-materialize only the transactions whose home-currency value is missing
   * (a conversion that failed at write time, e.g. a provider outage during an
   * import). Manual overrides are never touched. Rows that still can't be
   * priced are left for the next attempt. Run opportunistically on login.
   */
  async recomputeMissingForUser(userId: string): Promise<number> {
    const homeCurrencyCode = await this.homeCurrencyCode(userId)
    const rows = await runInTenantContext(this.db, userId, (tx) => tx.select().from(transactions))
    const missing = rows.filter(
      (row) => row.currencyCode !== homeCurrencyCode && row.rateSource === 'auto' && (row.exchangeRate == null || row.convertedValue == null),
    )
    if (missing.length === 0) return 0

    await this.exchangeRates.warm(missing.map((row) => row.currencyCode))

    const conversions = await Promise.all(
      missing.map(async (row) => ({
        id: row.id,
        conversion: await this.exchangeRates.conversionFor({
          amount: Number(row.amount),
          currencyCode: row.currencyCode,
          homeCurrencyCode,
          date: row.date,
          override: null,
        }),
      })),
    )
    // A conversion can still come back unpriced (the provider is down); only
    // write the rows that resolved, and leave the rest for the next attempt.
    const resolved = conversions.filter((entry) => entry.conversion.convertedValue != null)

    await runInTenantContext(this.db, userId, async (tx) => {
      const now = new Date()
      for (const entry of resolved) {
        await tx.update(transactions).set({ ...conversionColumns(entry.conversion), updatedAt: now }).where(eq(transactions.id, entry.id))
      }
    })
    return resolved.length
  }

  private async homeCurrencyCode(userId: string): Promise<string> {
    return runInTenantContext(this.db, userId, (tx) => loadHomeCurrency(tx, userId))
  }
}
