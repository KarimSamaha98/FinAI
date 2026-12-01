import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { ContactLink, PersonShare } from 'shared-types'
import type { Db } from '../../db/client.js'
import { contacts, transactionShares, transactions } from '../../db/schema.js'
import { linkedEvents, type IncomingShare, type OwnLinkedShare } from './linked-shares.js'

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
 * them), plus — for people who are linked Frugal users — their shares with
 * the user, mirrored (see linked-shares.ts). A balance is the sum; at a
 * date, the sum of what's dated on or before it.
 */
export async function loadPersonEvents(tx: Db, contactId?: string): Promise<PersonEvent[]> {
  const ownEvents = (await loadShares(tx, { contactId })).map(({ share, transaction }) => ({
    contactId: share.contactId,
    currencyCode: transaction.currencyCode,
    amount: Number(share.amount),
    date: transaction.date,
  }))
  const { own, incoming } = await loadLinkedShares(tx)
  const mirrored = linkedEvents(own, incoming).filter((e) => !contactId || e.contactId === contactId)
  return [...ownEvents, ...mirrored]
}

// ── Linked people (another Frugal user as a person) ─────────────────────────
//
// The only cross-user reads go through SECURITY DEFINER functions scoped to
// the caller (supabase/migrations/*_linked_people.sql); still call these
// inside runInTenantContext, which is what scopes them.

interface IncomingShareRow extends Record<string, unknown> {
  share_id: string
  my_contact_id: string
  from_user_id: string
  amount: string
  counterpart_share_id: string | null
  transaction_date: string
  currency_code: string
  description: string
  transaction_amount: string
}

/** Shares linked users made with the user, over active links (their side, unsigned for the user). */
export async function loadIncomingShares(tx: Db): Promise<IncomingShare[]> {
  const rows = await tx.execute<IncomingShareRow>(sql`select * from linked_incoming_shares()`)
  return [...rows].map((r) => ({
    shareId: r.share_id,
    myContactId: r.my_contact_id,
    amount: Number(r.amount),
    counterpartShareId: r.counterpart_share_id,
    currencyCode: r.currency_code,
    date: String(r.transaction_date),
    description: r.description,
    transactionAmount: Number(r.transaction_amount),
  }))
}

/** The user's own shares on linked contacts, in the shape the matching rules want. */
export async function loadOwnLinkedShares(tx: Db): Promise<OwnLinkedShare[]> {
  const rows = await tx
    .select({ share: transactionShares, transaction: transactions })
    .from(transactionShares)
    .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .innerJoin(contacts, eq(transactionShares.contactId, contacts.id))
    .where(isNotNull(contacts.linkedUserId))
  return rows.map(({ share, transaction }) => ({
    id: share.id,
    contactId: share.contactId,
    amount: Number(share.amount),
    counterpartShareId: share.counterpartShareId,
    currencyCode: transaction.currencyCode,
    date: transaction.date,
    transactionAmount: Number(transaction.amount),
  }))
}

/** Both sides of every linked balance (empty arrays when nobody is linked). */
export async function loadLinkedShares(tx: Db): Promise<{ own: OwnLinkedShare[]; incoming: IncomingShare[] }> {
  const incoming = await loadIncomingShares(tx)
  if (incoming.length === 0) {
    // Nothing from the other side: own shares count as they are, no need to load them for matching.
    return { own: [], incoming }
  }
  return { own: await loadOwnLinkedShares(tx), incoming }
}

interface LinkStatusRow extends Record<string, unknown> {
  contact_id: string
  linked_user_id: string
  linked_back: boolean
  their_name: string | null
}

/** Link status of each of the user's linked contacts, by contact id. */
export async function contactLinks(tx: Db): Promise<Map<string, ContactLink & { linkedUserId: string }>> {
  const rows = await tx.execute<LinkStatusRow>(sql`select * from linked_contact_status()`)
  return new Map(
    [...rows].map((r) => [r.contact_id, { linkedUserId: r.linked_user_id, active: r.linked_back, frugalName: r.their_name ?? 'Frugal user' }]),
  )
}

/** Currencies of linked users' shares with the user (to warm rates before reading balances). */
export async function linkedCurrencyCodes(tx: Db): Promise<string[]> {
  return [...new Set((await loadIncomingShares(tx)).map((s) => s.currencyCode))]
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
