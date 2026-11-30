import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { PersonShare, SharePayment } from 'shared-types'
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
  /** The transaction that paid it; null while pending. */
  payment: TransactionRow | null
}

const paymentTransactions = alias(transactions, 'payment_transactions')

/**
 * Shares with their transaction and payment, filtered by the shared
 * transactions, the person, or the share ids (all of them with no filter).
 */
export async function loadShares(tx: Db, filter: { transactionIds?: string[]; contactId?: string; shareIds?: string[] } = {}): Promise<LoadedShare[]> {
  if (filter.transactionIds?.length === 0 || filter.shareIds?.length === 0) return []
  return tx
    .select({ share: transactionShares, transaction: transactions, payment: paymentTransactions })
    .from(transactionShares)
    .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .leftJoin(paymentTransactions, eq(transactionShares.paidByTransactionId, paymentTransactions.id))
    .where(
      and(
        filter.transactionIds ? inArray(transactionShares.transactionId, filter.transactionIds) : undefined,
        filter.contactId ? eq(transactionShares.contactId, filter.contactId) : undefined,
        filter.shareIds ? inArray(transactionShares.id, filter.shareIds) : undefined,
      ),
    )
}

/** Every share paid by these transactions. */
export async function sharesPaidBy(tx: Db, transactionIds: string[]): Promise<ShareRow[]> {
  if (transactionIds.length === 0) return []
  return tx.select().from(transactionShares).where(inArray(transactionShares.paidByTransactionId, transactionIds))
}

/** Which of these transactions are shared with people, and which pay someone's share. */
export async function shareRoles(tx: Db, transactionIds: string[]): Promise<{ shared: Set<string>; paying: Set<string> }> {
  if (transactionIds.length === 0) return { shared: new Set(), paying: new Set() }
  const [shared, paying] = await Promise.all([
    tx.selectDistinct({ id: transactionShares.transactionId }).from(transactionShares).where(inArray(transactionShares.transactionId, transactionIds)),
    tx
      .selectDistinct({ id: transactionShares.paidByTransactionId })
      .from(transactionShares)
      .where(inArray(transactionShares.paidByTransactionId, transactionIds)),
  ])
  return { shared: new Set(shared.map((r) => r.id)), paying: new Set(paying.flatMap((r) => (r.id ? [r.id] : []))) }
}

/** Every transaction that is shared with people or pays someone's share (for candidate lists). */
export async function allShareTransactionIds(tx: Db): Promise<Set<string>> {
  const [shared, paying] = await Promise.all([
    tx.selectDistinct({ id: transactionShares.transactionId }).from(transactionShares),
    tx.selectDistinct({ id: transactionShares.paidByTransactionId }).from(transactionShares).where(isNotNull(transactionShares.paidByTransactionId)),
  ])
  return new Set([...shared, ...paying].flatMap((r) => (r.id ? [r.id] : [])))
}

/** Display names by contact id. */
export async function contactNames(tx: Db): Promise<Map<string, string>> {
  const rows = await tx.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts)
  return new Map(rows.map((c) => [c.id, c.displayName]))
}

export function toSharePayment(payment: TransactionRow): SharePayment {
  return {
    transactionId: payment.id,
    date: payment.date,
    description: payment.description,
    transactionAmount: Number(payment.amount),
    accountId: payment.accountId,
  }
}

/** A loaded share as the API returns it. */
export function toPersonShare(loaded: LoadedShare, names: Map<string, string>): PersonShare {
  const amount = Number(loaded.share.amount)
  return {
    shareId: loaded.share.id,
    contactId: loaded.share.contactId,
    contactName: names.get(loaded.share.contactId) ?? 'Someone',
    amount,
    payment: loaded.payment ? toSharePayment(loaded.payment) : null,
    outstanding: loaded.payment ? 0 : amount,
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
 * Everything that moved the user's balances with people: a share, + on its
 * transaction's date; its payment, − the same amount on the payment's date.
 * A balance is the sum (Σ unpaid shares); at a date, the sum of what's dated
 * on or before it.
 */
export async function loadPersonEvents(tx: Db, contactId?: string): Promise<PersonEvent[]> {
  const events: PersonEvent[] = []
  for (const { share, transaction, payment } of await loadShares(tx, { contactId })) {
    const amount = Number(share.amount)
    events.push({ contactId: share.contactId, currencyCode: transaction.currencyCode, amount, date: transaction.date })
    if (payment) events.push({ contactId: share.contactId, currencyCode: transaction.currencyCode, amount: -amount, date: payment.date })
  }
  return events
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
