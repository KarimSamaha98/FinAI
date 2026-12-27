import { and, eq, inArray, sql } from 'drizzle-orm'
import { entryEffect, type EntryLike } from 'shared-types'
import type { Db } from '../../db/client.js'
import { expenseGroupEntries, expenseGroupEntryParts, expenseGroupLinks, expenseGroupMembers, expenseGroups } from '../../db/schema.js'

/**
 * Groups (trips, events) as the rest of the API needs them: the ledger of a
 * group, the user's own transactions attached to entries (reporting, the
 * "already used" checks), and the user's net in every group (net worth).
 * Plain functions over a tenant transaction: callers must already be inside
 * runInTenantContext, whose user RLS scopes everything here to the groups
 * they're a member of. See docs/expense-groups.md.
 */

export type GroupRow = typeof expenseGroups.$inferSelect
export type MemberRow = typeof expenseGroupMembers.$inferSelect
export type EntryRow = typeof expenseGroupEntries.$inferSelect
export type LinkRow = typeof expenseGroupLinks.$inferSelect

/** An entry with its parts, in the shape the shared maths takes. */
export interface LoadedEntry extends EntryLike {
  row: EntryRow
}

export interface GroupLedger {
  group: GroupRow
  members: MemberRow[]
  entries: LoadedEntry[]
  /** Every member's link to an entry (visible to fellow members; transaction ids are opaque to them). */
  links: LinkRow[]
}

const me = sql`current_app_user_id()`

/**
 * The ledgers the user is a member of (RLS shows only those, plus ones they
 * opened): groups and the ledgers with their people, or only one kind.
 */
export async function loadMyGroupIds(tx: Db, kind?: 'group' | 'direct'): Promise<string[]> {
  const rows = await tx
    .select({ groupId: expenseGroupMembers.groupId })
    .from(expenseGroupMembers)
    .innerJoin(expenseGroups, eq(expenseGroups.id, expenseGroupMembers.groupId))
    .where(and(eq(expenseGroupMembers.userId, me), kind ? eq(expenseGroups.kind, kind) : undefined))
  return rows.map((r) => r.groupId)
}

/** Each group's members, entries (with parts) and links. */
export async function loadLedgers(tx: Db, groupIds: string[]): Promise<GroupLedger[]> {
  if (groupIds.length === 0) return []
  const [groups, members, entries] = await Promise.all([
    tx.select().from(expenseGroups).where(inArray(expenseGroups.id, groupIds)),
    tx.select().from(expenseGroupMembers).where(inArray(expenseGroupMembers.groupId, groupIds)),
    tx.select().from(expenseGroupEntries).where(inArray(expenseGroupEntries.groupId, groupIds)),
  ])
  const entryIds = entries.map((e) => e.id)
  const [parts, links] = entryIds.length
    ? await Promise.all([
        tx.select().from(expenseGroupEntryParts).where(inArray(expenseGroupEntryParts.entryId, entryIds)),
        tx.select().from(expenseGroupLinks).where(inArray(expenseGroupLinks.entryId, entryIds)),
      ])
    : [[], []]
  return groups.map((group) => {
    const groupEntries = entries.filter((e) => e.groupId === group.id)
    const ids = new Set(groupEntries.map((e) => e.id))
    return {
      group,
      members: members.filter((m) => m.groupId === group.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.displayName.localeCompare(b.displayName)),
      entries: groupEntries.map((row) => toLoaded(row, parts.filter((p) => p.entryId === row.id))),
      links: links.filter((l) => ids.has(l.entryId)),
    }
  })
}

export function toLoaded(row: EntryRow, parts: (typeof expenseGroupEntryParts.$inferSelect)[]): LoadedEntry {
  return {
    row,
    kind: row.kind,
    currencyCode: row.currencyCode,
    amount: Number(row.amount),
    paidBy: row.paidBy,
    parts: parts.map((p) => ({ memberId: p.memberId, amount: Number(p.amount) })),
  }
}

/** The user's member id in a ledger (null: not a member). */
export function myMemberId(ledger: GroupLedger, userId: string): string | null {
  return ledger.members.find((m) => m.userId === userId)?.id ?? null
}

/** One of the user's transactions attached to a group entry, with what the real view needs. */
export interface MyGroupLink {
  transactionId: string
  groupId: string
  groupName: string
  /** group: a trip or event; direct: the ledger with a person. */
  groupKind: 'group' | 'direct'
  entry: LoadedEntry
  /** The user's member id in that group. */
  memberId: string
}

/**
 * The user's own transactions attached to group entries (all of them, or
 * these), with the entry and the user's member id. Only the user's links:
 * fellow members' links are visible under RLS but never theirs to count.
 */
export async function loadMyLinks(tx: Db, transactionIds?: string[]): Promise<MyGroupLink[]> {
  if (transactionIds?.length === 0) return []
  const links = await tx
    .select()
    .from(expenseGroupLinks)
    .where(and(eq(expenseGroupLinks.userId, me), transactionIds ? inArray(expenseGroupLinks.transactionId, transactionIds) : undefined))
  if (links.length === 0) return []
  const entries = await tx.select().from(expenseGroupEntries).where(inArray(expenseGroupEntries.id, links.map((l) => l.entryId)))
  const groupIds = [...new Set(entries.map((e) => e.groupId))]
  const [parts, groups, members] = await Promise.all([
    tx.select().from(expenseGroupEntryParts).where(inArray(expenseGroupEntryParts.entryId, entries.map((e) => e.id))),
    tx.select({ id: expenseGroups.id, name: expenseGroups.name, kind: expenseGroups.kind }).from(expenseGroups).where(inArray(expenseGroups.id, groupIds)),
    tx.select().from(expenseGroupMembers).where(and(inArray(expenseGroupMembers.groupId, groupIds), eq(expenseGroupMembers.userId, me))),
  ])
  return links.flatMap((link) => {
    const entry = entries.find((e) => e.id === link.entryId)
    const group = entry && groups.find((g) => g.id === entry.groupId)
    const member = entry && members.find((m) => m.groupId === entry.groupId)
    if (!entry || !group || !member) return []
    return [{ transactionId: link.transactionId, groupId: group.id, groupName: group.name, groupKind: group.kind, entry: toLoaded(entry, parts.filter((p) => p.entryId === entry.id)), memberId: member.id }]
  })
}

/** Which of the user's transactions (all, or these) are attached to a group entry. */
export async function groupLinkedTransactionIds(tx: Db, transactionIds?: string[]): Promise<Set<string>> {
  if (transactionIds?.length === 0) return new Set()
  const rows = await tx
    .select({ id: expenseGroupLinks.transactionId })
    .from(expenseGroupLinks)
    .where(and(eq(expenseGroupLinks.userId, me), transactionIds ? inArray(expenseGroupLinks.transactionId, transactionIds) : undefined))
  return new Set(rows.map((r) => r.id))
}

/** One movement of the user's net in a group (+: the group owes them more), on the entry's date. */
export interface GroupEvent {
  groupId: string
  currencyCode: string
  amount: number
  date: string
}

/** Everything that moved the user's nets in their groups (for net worth now and over time). */
export async function loadGroupEvents(tx: Db, userId: string): Promise<GroupEvent[]> {
  const ledgers = await loadLedgers(tx, await loadMyGroupIds(tx))
  return ledgers.flatMap((ledger) => {
    const memberId = myMemberId(ledger, userId)
    if (!memberId) return []
    return ledger.entries
      .map((e) => ({ groupId: ledger.group.id, currencyCode: e.currencyCode, amount: entryEffect(e, memberId) / 100, date: e.row.date }))
      .filter((e) => e.amount !== 0)
  })
}

/** Currencies used in the user's groups (to warm rates before reading balances). */
export async function groupCurrencyCodes(tx: Db): Promise<string[]> {
  const groupIds = await loadMyGroupIds(tx)
  if (groupIds.length === 0) return []
  const [entries, groups] = await Promise.all([
    tx.selectDistinct({ code: expenseGroupEntries.currencyCode }).from(expenseGroupEntries).where(inArray(expenseGroupEntries.groupId, groupIds)),
    tx.select({ code: expenseGroups.currencyCode }).from(expenseGroups).where(inArray(expenseGroups.id, groupIds)),
  ])
  return [...new Set([...entries, ...groups].map((r) => r.code))]
}
