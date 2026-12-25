import { desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import type { ContactLink } from 'shared-types'
import type { Db } from '../../db/client.js'
import { connectionRequests, contacts, expenseGroupEntries, expenseGroupEntryParts, expenseGroupLinks, transactions } from '../../db/schema.js'
import { groupCurrencyCodes, groupLinkedTransactionIds, loadGroupEvents, loadLedgers, type GroupLedger, type LoadedEntry } from '../expense-groups/expense-group-store.js'
import { linkStatus, type SentRequestStatus } from './linked-shares.js'
import { shareAmountOf, withMembers, type DirectEntryDraft } from './direct-ledger.js'

/**
 * People as the rest of the API needs them. A person is a two-member ledger
 * (a direct expense group: the user and them; contacts.direct_group_id),
 * shared with them when they're connected. Plain functions over a tenant
 * transaction: every caller must already be inside runInTenantContext.
 */

export type TransactionRow = typeof transactions.$inferSelect
export type ContactRow = typeof contacts.$inferSelect

/** The ledger behind one of the user's people, with who's who in it. */
export interface DirectLedger {
  contact: ContactRow
  ledger: GroupLedger
  /** The user's member id. */
  me: string
  /** The person's member id. */
  them: string
}

/** The ledgers behind the user's people (all of them, or one), for the people that have one yet. */
export async function loadDirectLedgers(tx: Db, userId: string, contactId?: string): Promise<DirectLedger[]> {
  const rows = await tx
    .select()
    .from(contacts)
    .where(contactId ? eq(contacts.id, contactId) : isNotNull(contacts.directGroupId))
  const withLedger = rows.filter((c) => c.directGroupId)
  if (withLedger.length === 0) return []
  const ledgers = await loadLedgers(tx, [...new Set(withLedger.map((c) => c.directGroupId!))])
  return withLedger.flatMap((contact) => {
    const ledger = ledgers.find((l) => l.group.id === contact.directGroupId)
    const me = ledger?.members.find((m) => m.userId === userId)
    const them = ledger?.members.find((m) => m.id !== me?.id)
    return ledger && me && them ? [{ contact, ledger, me: me.id, them: them.id }] : []
  })
}

/** The ledger behind a person, made on first use (shared with them when connected). */
export async function ensureDirectLedger(tx: Db, contactId: string): Promise<string> {
  const [row] = [...(await tx.execute<{ id: string }>(sql`select ensure_direct_ledger(${contactId}::uuid) as id`))]
  return row.id
}

/**
 * Writes an entry in the ledger with a person, recorded by the user, and
 * links the user's transaction to it when given. Returns the entry id.
 */
export async function insertDirectEntry(
  tx: Db,
  userId: string,
  direct: Pick<DirectLedger, 'ledger' | 'me' | 'them'>,
  draft: DirectEntryDraft,
  meta: { date: string; description: string; currencyCode: string; transactionId?: string; createdAt?: Date },
): Promise<string> {
  const entry = withMembers(draft, direct.me, direct.them, meta.currencyCode)
  const [row] = await tx
    .insert(expenseGroupEntries)
    .values({
      groupId: direct.ledger.group.id,
      kind: draft.kind,
      date: meta.date,
      description: meta.description,
      currencyCode: meta.currencyCode,
      amount: draft.amount.toFixed(2),
      outsideAmount: draft.outsideAmount.toFixed(2),
      paidBy: entry.paidBy,
      recordedBy: userId,
      ...(meta.createdAt ? { createdAt: meta.createdAt, updatedAt: meta.createdAt } : {}),
    })
    .returning({ id: expenseGroupEntries.id })
  await tx.insert(expenseGroupEntryParts).values(entry.parts.map((p) => ({ entryId: row.id, memberId: p.memberId, amount: p.amount.toFixed(2) })))
  if (meta.transactionId) await tx.insert(expenseGroupLinks).values({ userId, entryId: row.id, transactionId: meta.transactionId })
  return row.id
}

/** Which of these transactions (or all) are shared: on an entry with a person or in a group. */
export async function sharedTransactionIds(tx: Db, transactionIds?: string[]): Promise<Set<string>> {
  return groupLinkedTransactionIds(tx, transactionIds)
}

/** Display names by contact id. */
export async function contactNames(tx: Db): Promise<Map<string, string>> {
  const rows = await tx.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts)
  return new Map(rows.map((c) => [c.id, c.displayName]))
}

/** Which person each direct ledger is (by group id), for the user's people. */
export async function contactsByLedger(tx: Db, groupIds?: string[]): Promise<Map<string, { id: string; displayName: string }>> {
  if (groupIds?.length === 0) return new Map()
  const rows = await tx
    .select({ id: contacts.id, displayName: contacts.displayName, groupId: contacts.directGroupId })
    .from(contacts)
    .where(groupIds ? inArray(contacts.directGroupId, groupIds) : isNotNull(contacts.directGroupId))
  return new Map(rows.map((r) => [r.groupId!, { id: r.id, displayName: r.displayName }]))
}

// ── Balances ───────────────────────────────────────────────────────────────

/** One movement of a balance with a person, signed like the balance (+ they owe the user more). */
export interface PersonEvent {
  contactId: string
  currencyCode: string
  amount: number
  date: string
}

/** Each entry with a person as a movement of the balance with them, on its date. */
export function personEventsOf(direct: DirectLedger[]): PersonEvent[] {
  return direct.flatMap(({ contact, ledger, me }) =>
    ledger.entries.map((e: LoadedEntry) => ({ contactId: contact.id, currencyCode: e.currencyCode, amount: shareAmountOf(e, me), date: e.row.date })).filter((e) => e.amount !== 0),
  )
}

/** Everything that moved the user's balances with people (all of them, or one). A balance is the sum. */
export async function loadPersonEvents(tx: Db, userId: string, contactId?: string): Promise<PersonEvent[]> {
  return personEventsOf(await loadDirectLedgers(tx, userId, contactId))
}

// ── Connected people (another Frugal user as a person) ──────────────────────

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

/** Currencies of the user's ledgers, with people and in groups (to warm rates before reading balances). */
export async function linkedCurrencyCodes(tx: Db): Promise<string[]> {
  return groupCurrencyCodes(tx)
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
 * worth): their net in every ledger they're in, with a person or a group.
 */
export async function loadPeopleBalances(tx: Db): Promise<PeopleBalanceHistory[]> {
  const byCurrency = new Map<string, { cents: number; date: string }[]>()
  const userId = String([...(await tx.execute<{ id: string }>(sql`select current_app_user_id() as id`))][0]?.id ?? '')
  for (const e of userId ? await loadGroupEvents(tx, userId) : []) {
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
