import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { ContactLink, PersonShare } from 'shared-types'
import type { Db } from '../../db/client.js'
import { connectionRequests, contacts, transactionShares, transactions } from '../../db/schema.js'
import { groupCurrencyCodes, groupLinkedTransactionIds, loadGroupEvents } from '../expense-groups/expense-group-store.js'
import { effectiveOf, isRecord } from './payment-records.js'
import { linkStatus, mirrorPayments, mirrorSplits, type IncomingPayment, type IncomingSplit, type SentRequestStatus } from './linked-shares.js'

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

/** A share with its transaction when it has one (a payment recorded in Shared may not), and what it counts with. */
export interface LoadedPersonShare {
  share: ShareRow
  transaction: TransactionRow | null
  /** The record's own date/currency/description, else its transaction's (effectiveOf). */
  date: string
  currencyCode: string
  description: string
}

/**
 * Every share with a person (or all people, or these share ids), including
 * payments recorded in Shared without a transaction.
 */
export async function loadPersonShares(tx: Db, filter: { contactId?: string; shareIds?: string[] } = {}): Promise<LoadedPersonShare[]> {
  if (filter.shareIds?.length === 0) return []
  const rows = await tx
    .select({ share: transactionShares, transaction: transactions })
    .from(transactionShares)
    .leftJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .where(
      and(
        filter.contactId ? eq(transactionShares.contactId, filter.contactId) : undefined,
        filter.shareIds ? inArray(transactionShares.id, filter.shareIds) : undefined,
      ),
    )
  return rows.map(({ share, transaction }) => ({ share, transaction, ...effectiveOf(share, transaction) }))
}

/**
 * Which of these transactions are shared with people: shares, or attached to
 * an entry in a group (a trip, an event). Either way it can't also be linked,
 * in a transfer, split across months or shared again.
 */
export async function sharedTransactionIds(tx: Db, transactionIds?: string[]): Promise<Set<string>> {
  if (transactionIds?.length === 0) return new Set()
  const [rows, inGroups] = await Promise.all([
    tx
      .selectDistinct({ id: transactionShares.transactionId })
      .from(transactionShares)
      .where(transactionIds ? inArray(transactionShares.transactionId, transactionIds) : undefined),
    groupLinkedTransactionIds(tx, transactionIds),
  ])
  return new Set([...rows.flatMap((r) => (r.id ? [r.id] : [])), ...inGroups])
}

/** Display names by contact id. */
export async function contactNames(tx: Db): Promise<Map<string, string>> {
  const rows = await tx.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts)
  return new Map(rows.map((c) => [c.id, c.displayName]))
}

/** A loaded share as the API returns it. */
export function toPersonShare(loaded: Pick<LoadedShare, 'share'>, names: Map<string, string>): PersonShare {
  const amount = Number(loaded.share.amount)
  return {
    shareId: loaded.share.id,
    contactId: loaded.share.contactId,
    contactName: names.get(loaded.share.contactId) ?? 'Someone',
    amount,
    kind: loaded.share.kind,
    record: isRecord(loaded.share),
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
 * Everything that moved the user's balances with people: each of the user's
 * shares, signed, on its transaction's date (+ their part of an expense, − a
 * payment from them), plus — for connected Frugal users — their splits and
 * their *unmatched* payments with the user, mirrored (a payment both people
 * recorded and matched counts once, as the user's own; see linked-shares.ts).
 * A balance is the sum; at a date, the sum of what's dated on or before it.
 */
export async function loadPersonEvents(tx: Db, contactId?: string): Promise<PersonEvent[]> {
  const own = await loadPersonShares(tx, { contactId })
  const ownEvents = own.map(({ share, currencyCode, date }) => ({
    contactId: share.contactId,
    currencyCode,
    amount: Number(share.amount),
    date,
  }))
  const [splits, payments] = await Promise.all([loadIncomingSplits(tx), loadIncomingPayments(tx)])
  // Matching looks at all of the user's payments (a pair is per share, whichever person page it's on).
  const ownPayments = contactId ? await loadOwnPayments(tx) : ownPaymentsOf(own)
  const mirrored = [...mirrorSplits(splits), ...mirrorPayments(payments, ownPayments)].filter((e) => !contactId || e.contactId === contactId)
  return [...ownEvents, ...mirrored]
}

/** The user's payment shares, for matching: id and the other person's share each points at. */
export async function loadOwnPayments(tx: Db): Promise<{ shareId: string; counterpartShareId: string | null }[]> {
  const rows = await tx
    .select({ shareId: transactionShares.id, counterpartShareId: transactionShares.counterpartShareId })
    .from(transactionShares)
    .where(eq(transactionShares.kind, 'payment'))
  return rows
}

function ownPaymentsOf(loaded: Pick<LoadedShare, 'share'>[]): { shareId: string; counterpartShareId: string | null }[] {
  return loaded.filter((l) => l.share.kind === 'payment').map((l) => ({ shareId: l.share.id, counterpartShareId: l.share.counterpartShareId }))
}

// ── Connected people (another Frugal user as a person) ──────────────────────
//
// The only cross-user reads go through read-only SECURITY DEFINER functions
// scoped to the caller (supabase/migrations/*_linked_people.sql); call these
// inside runInTenantContext, which is what scopes them.

interface IncomingSplitRow extends Record<string, unknown> {
  share_id: string
  my_contact_id: string
  amount: string
  transaction_date: string
  currency_code: string
  description: string
  transaction_amount: string
  category_name: string | null
  category_icon: string | null
  payer_part: string
  others_part: string
}

/** Splits connected users made with the user (their side, signed like their balance). */
export async function loadIncomingSplits(tx: Db): Promise<IncomingSplit[]> {
  const rows = await tx.execute<IncomingSplitRow>(sql`select * from linked_incoming_shares()`)
  return [...rows].map((r) => ({
    shareId: r.share_id,
    myContactId: r.my_contact_id,
    amount: Number(r.amount),
    currencyCode: r.currency_code,
    date: String(r.transaction_date),
    description: r.description,
    transactionAmount: Number(r.transaction_amount),
    categoryName: r.category_name,
    categoryIcon: r.category_icon,
    payerPart: Number(r.payer_part),
    othersPart: Number(r.others_part),
  }))
}

interface IncomingPaymentRow extends Record<string, unknown> {
  share_id: string
  my_contact_id: string
  amount: string
  transaction_date: string
  currency_code: string
  description: string
  transaction_amount: string
  category_name: string | null
  category_icon: string | null
  counterpart_share_id: string | null
  created_at: string | Date
}

/** Payments connected users recorded with the user (their side, signed like their balance). */
export async function loadIncomingPayments(tx: Db): Promise<IncomingPayment[]> {
  const rows = await tx.execute<IncomingPaymentRow>(sql`select * from linked_incoming_payments()`)
  return [...rows].map((r) => ({
    shareId: r.share_id,
    myContactId: r.my_contact_id,
    amount: Number(r.amount),
    currencyCode: r.currency_code,
    date: String(r.transaction_date),
    description: r.description,
    transactionAmount: Number(r.transaction_amount),
    categoryName: r.category_name,
    categoryIcon: r.category_icon,
    counterpartShareId: r.counterpart_share_id,
    createdAt: new Date(r.created_at).toISOString(),
  }))
}

interface LinkStatusRow extends Record<string, unknown> {
  contact_id: string
  linked_user_id: string
  linked_back: boolean
  username: string | null
  display_name: string | null
}

export type ContactLinkInfo = ContactLink & { linkedUserId: string }

/** Link status of each of the user's linked contacts, by contact id. */
export async function contactLinks(tx: Db): Promise<Map<string, ContactLinkInfo>> {
  const [rows, sent] = await Promise.all([
    tx.execute<LinkStatusRow>(sql`select * from linked_contact_status()`),
    // RLS: the user's own requests (sent or received); newest first, so the first per person wins.
    tx
      .select({ toUserId: connectionRequests.toUserId, status: connectionRequests.status })
      .from(connectionRequests)
      .where(eq(connectionRequests.fromUserId, sql`current_app_user_id()`))
      .orderBy(desc(connectionRequests.createdAt)),
  ])
  const latestSent = new Map<string, SentRequestStatus>()
  for (const r of sent) if (!latestSent.has(r.toUserId)) latestSent.set(r.toUserId, r.status)
  return new Map(
    [...rows].map((r) => [
      r.contact_id,
      {
        linkedUserId: r.linked_user_id,
        status: linkStatus(r.linked_back, latestSent.get(r.linked_user_id) ?? null),
        username: r.username ?? '',
        frugalName: r.display_name ?? r.username ?? 'Frugal user',
      },
    ]),
  )
}

/**
 * Currencies of connected users' splits and payments with the user, and of
 * the user's groups (to warm rates before reading balances).
 */
export async function linkedCurrencyCodes(tx: Db): Promise<string[]> {
  const [splits, payments, groups] = await Promise.all([loadIncomingSplits(tx), loadIncomingPayments(tx), groupCurrencyCodes(tx)])
  return [...new Set([...[...splits, ...payments].map((s) => s.currencyCode), ...groups])]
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

/**
 * The user's balances with people per currency, now and at any date (for net
 * worth): with each person, and their net in each group they're in.
 */
export async function loadPeopleBalances(tx: Db): Promise<PeopleBalanceHistory[]> {
  const byCurrency = new Map<string, { cents: number; date: string }[]>()
  const userId = String([...(await tx.execute<{ id: string }>(sql`select current_app_user_id() as id`))][0]?.id ?? '')
  const [people, groups] = await Promise.all([loadPersonEvents(tx), userId ? loadGroupEvents(tx, userId) : []])
  for (const e of [...people, ...groups]) {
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
