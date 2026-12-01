import { and, eq, inArray } from 'drizzle-orm'
import type { PersonShare } from 'shared-types'
import type { Db } from '../../db/client.js'
import { contacts, transactionShares, transactions } from '../../db/schema.js'

/**
 * Shares and balances with people, shared by the people service, reporting,
 * transactions and net worth. Plain functions over a tenant transaction:
 * every caller must already be inside runInTenantContext.
 */

export type ShareRow = typeof transactionShares.$inferSelect
export type TransactionRow = typeof transactions.$inferSelect

export interface LoadedShare {
  share: ShareRow
  /** The shared transaction. */
  transaction: TransactionRow
}

/**
 * Shares with their transaction, filtered by the shared
 * transactions, the person, or the share ids (all of them with no filter).
 */
export async function loadShares(tx: Db, filter: { transactionIds?: string[]; contactId?: string; shareIds?: string[] } = {}): Promise<LoadedShare[]> {
  if (filter.transactionIds?.length === 0 || filter.shareIds?.length === 0) return []
  return tx
    .select({ share: transactionShares, transaction: transactions })
    .from(transactionShares)
    .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .where(
      and(
        filter.transactionIds ? inArray(transactionShares.transactionId, filter.transactionIds) : undefined,
        filter.contactId ? eq(transactionShares.contactId, filter.contactId) : undefined,
        filter.shareIds ? inArray(transactionShares.id, filter.shareIds) : undefined,
      ),
    )
}

/** Which of these transactions are shared with people. */
export async function sharedTransactionIds(tx: Db, transactionIds?: string[]): Promise<Set<string>> {
  if (transactionIds?.length === 0) return new Set()
  const rows = await tx
    .selectDistinct({ id: transactionShares.transactionId })
    .from(transactionShares)
    .where(transactionIds ? inArray(transactionShares.transactionId, transactionIds) : undefined)
  return new Set(rows.map((r) => r.id))
}

/** Display names by contact id. */
export async function contactNames(tx: Db): Promise<Map<string, string>> {
  const rows = await tx.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts)
  return new Map(rows.map((c) => [c.id, c.displayName]))
}

/** A loaded share as the API returns it. */
export function toPersonShare(loaded: LoadedShare, names: Map<string, string>): PersonShare {
  const amount = Number(loaded.share.amount)
  return {
    shareId: loaded.share.id,
    contactId: loaded.share.contactId,
    contactName: names.get(loaded.share.contactId) ?? 'Someone',
    amount,
  }
}

// ── Balances ───────────────────────────────────────────────────────────────

/** One movement of a balance with a person, signed like the balance (+ they owe the user more). */
export interface PersonEvent {
  contactId: string
  currencyCode: string
  amount: number
  date: string
}

/**
 * Everything that moved the user's balances with people: each share, signed,
 * on its transaction's date (+ their part of an expense, − a payment from
 * them). A balance is the sum; at a date, the sum of what's dated on or
 * before it.
 */
export async function loadPersonEvents(tx: Db, contactId?: string): Promise<PersonEvent[]> {
  return (await loadShares(tx, { contactId })).map(({ share, transaction }) => ({
    contactId: share.contactId,
    currencyCode: transaction.currencyCode,
    amount: Number(share.amount),
    date: transaction.date,
  }))
}

/** Σ events per currency, in cents, leaving out currencies that net to zero. */
export function balancesOf(events: Pick<PersonEvent, 'currencyCode' | 'amount'>[]): Map<string, number> {
  const byCurrency = new Map<string, number>()
  for (const e of events) byCurrency.set(e.currencyCode, (byCurrency.get(e.currencyCode) ?? 0) + Math.round(e.amount * 100))
  for (const [code, c] of byCurrency) if (c === 0) byCurrency.delete(code)
  return byCurrency
}

export interface PeopleBalanceHistory {
  currencyCode: string
  /** Σ events now (signed: + owed to the user). */
  now: number
  /** Σ events dated on or before `cutoff`. */
  at: (cutoff: string) => number
}

/** The user's balances with people per currency, now and at any date (for net worth). */
export async function loadPeopleBalances(tx: Db): Promise<PeopleBalanceHistory[]> {
  const byCurrency = new Map<string, { cents: number; date: string }[]>()
  for (const e of await loadPersonEvents(tx)) {
    const list = byCurrency.get(e.currencyCode) ?? []
    list.push({ cents: Math.round(e.amount * 100), date: e.date })
    byCurrency.set(e.currencyCode, list)
  }
  return [...byCurrency].map(([currencyCode, list]) => ({
    currencyCode,
    now: list.reduce((sum, e) => sum + e.cents, 0) / 100,
    at: (cutoff: string) => list.filter((e) => e.date <= cutoff).reduce((sum, e) => sum + e.cents, 0) / 100,
  }))
}
