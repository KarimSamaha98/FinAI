import { and, eq, inArray, notInArray } from 'drizzle-orm'
import { format } from 'date-fns'
import type { EntryCandidate } from 'shared-types'
import type { Db } from '../db/client.js'
import { accounts, monthSplits, transactionGroupMembers, transactions } from '../db/schema.js'
import { sharedTransactionIds } from '../modules/people/people-store.js'

/**
 * The user's own transactions as "their side" of something recorded in
 * Shared: a group entry (expense-groups), a payment with a person (people),
 * or another person's payback. One set of rules for all three. Plain
 * functions over a tenant transaction (call inside runInTenantContext).
 */

/** A record within this many days of the transaction is "likely" the same money. */
export const LIKELY_DAYS = 7

/** Whole days between two ISO dates, either way round. */
export function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000
}

/**
 * Transactions that can't be anyone's side of anything else: split across
 * months, linked or in a transfer, shared with people, or attached to a group
 * entry (all of them, or among `ids`).
 */
export async function usedTransactionIds(tx: Db, ids?: string[]): Promise<string[]> {
  if (ids?.length === 0) return []
  const [splits, grouped, shared] = await Promise.all([
    tx.select({ id: monthSplits.transactionId }).from(monthSplits).where(ids ? inArray(monthSplits.transactionId, ids) : undefined),
    tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers).where(ids ? inArray(transactionGroupMembers.transactionId, ids) : undefined),
    sharedTransactionIds(tx, ids),
  ])
  return [...new Set([...splits.map((r) => r.id), ...grouped.map((r) => r.id), ...shared])]
}

/**
 * The user's transactions that are the same money as a record: exactly this
 * signed amount (− money out, + money in) and currency, not used for anything
 * else, not dated in the future; closest in date first, `likely` within a week.
 */
export async function sameMoneyCandidates(
  tx: Db,
  record: { amount: number; currencyCode: string; date: string },
  options: { limit?: number } = {},
): Promise<EntryCandidate[]> {
  const used = await usedTransactionIds(tx)
  const rows = await tx
    .select({ t: transactions, accountName: accounts.name })
    .from(transactions)
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(
      and(
        eq(transactions.currencyCode, record.currencyCode),
        eq(transactions.amount, (Math.round(record.amount * 100) / 100).toFixed(2)),
        used.length ? notInArray(transactions.id, used) : undefined,
      ),
    )
    .limit(200)
  const today = format(new Date(), 'yyyy-MM-dd')
  return rows
    .filter(({ t }) => t.date <= today)
    .map(({ t, accountName }) => ({ t, accountName, days: daysBetween(t.date, record.date) }))
    .sort((a, b) => a.days - b.days)
    .slice(0, options.limit ?? 30)
    .map(({ t, accountName, days }) => ({
      id: t.id,
      date: t.date,
      description: t.description || 'Untitled',
      amount: Number(t.amount),
      currencyCode: t.currencyCode,
      accountId: t.accountId,
      accountName: accountName ?? null,
      likely: days <= LIKELY_DAYS,
    }))
}
