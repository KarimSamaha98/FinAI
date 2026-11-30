import { eq, inArray } from 'drizzle-orm'
import type { DisplayRowTransfer, Group, GroupMember } from 'shared-types'
import type { Db } from '../../db/client.js'
import { transactionGroupMembers, transactionGroups, transactions } from '../../db/schema.js'

/**
 * Database helpers for groups (links and transfers), shared by the services
 * groups touch (reporting, transactions, month splits). Plain functions over
 * a tenant transaction: every caller must already be inside runInTenantContext.
 */

export type GroupRow = typeof transactionGroups.$inferSelect
export type TransactionRow = typeof transactions.$inferSelect

export interface LoadedGroup {
  group: GroupRow
  members: TransactionRow[]
}

/** Groups with their member transactions. All of them when `groupIds` is omitted. */
export async function loadGroups(tx: Db, groupIds?: string[]): Promise<LoadedGroup[]> {
  if (groupIds && groupIds.length === 0) return []
  const groups = await tx
    .select()
    .from(transactionGroups)
    .where(groupIds ? inArray(transactionGroups.id, groupIds) : undefined)
  if (groups.length === 0) return []
  const members = await tx
    .select({ groupId: transactionGroupMembers.groupId, transaction: transactions })
    .from(transactionGroupMembers)
    .innerJoin(transactions, eq(transactionGroupMembers.transactionId, transactions.id))
    .where(inArray(transactionGroupMembers.groupId, groups.map((g) => g.id)))
  return groups.map((group) => ({
    group,
    members: members.filter((m) => m.groupId === group.id).map((m) => m.transaction),
  }))
}

/** The ids of the groups these transactions are in. */
export async function groupIdsOf(tx: Db, transactionIds: string[]): Promise<string[]> {
  if (transactionIds.length === 0) return []
  const rows = await tx
    .selectDistinct({ groupId: transactionGroupMembers.groupId })
    .from(transactionGroupMembers)
    .where(inArray(transactionGroupMembers.transactionId, transactionIds))
  return rows.map((r) => r.groupId)
}

/**
 * The transaction that stands for the group (its date, category,
 * description): the one with the largest amount; a transfer's, the biggest
 * money going out.
 */
export function anchorOf(loaded: LoadedGroup): TransactionRow | null {
  let candidates = loaded.members
  if (loaded.group.kind === 'transfer') {
    const out = candidates.filter((t) => Number(t.amount) < 0)
    if (out.length) candidates = out
  }
  if (candidates.length === 0) return null
  return candidates.reduce((biggest, t) => (Math.abs(Number(t.amount)) > Math.abs(Number(biggest.amount)) ? t : biggest))
}

const round = (value: number) => Math.round(value * 100) / 100

/** A link's net: the plain sum of its transactions (one currency). */
export function linkNet(loaded: LoadedGroup): number {
  return loaded.members.reduce((sum, t) => sum + Math.round(Number(t.amount) * 100), 0) / 100
}

/**
 * What's left of a transfer once its sides cancel out (an FX difference or a
 * fee), in the anchor's currency and in the home currency. Same currency: the
 * plain sum, valued at the anchor's rate (so a transfer that nets to 0 stays
 * 0 even when the two days' rates differ). Across currencies: the sum of the
 * sides' home-currency values, and that in the anchor's currency. Null
 * without the rates to work it out.
 */
export function transferNet(loaded: LoadedGroup, anchor: TransactionRow): { amount: number | null; convertedValue: number | null } {
  const sides = loaded.members
  const rate = anchor.exchangeRate != null ? Number(anchor.exchangeRate) : null
  if (sides.every((t) => t.currencyCode === anchor.currencyCode)) {
    const amount = linkNet(loaded)
    return { amount, convertedValue: rate != null ? round(amount * rate) : null }
  }
  if (sides.some((t) => t.convertedValue == null)) return { amount: null, convertedValue: null }
  const convertedValue = round(sides.reduce((sum, t) => sum + Number(t.convertedValue), 0))
  return { amount: rate ? round(convertedValue / rate) : null, convertedValue }
}

/** A transfer's two sides for the ledger: the biggest money out and the biggest money in. */
export function transferSides(loaded: LoadedGroup): DisplayRowTransfer | null {
  const biggest = (sign: number) =>
    loaded.members
      .filter((t) => Math.sign(Number(t.amount)) === sign)
      .sort((a, b) => Math.abs(Number(b.amount)) - Math.abs(Number(a.amount)))[0]
  const from = biggest(-1)
  const to = biggest(1)
  if (!from || !to) return null
  return {
    fromAccountId: from.accountId,
    toAccountId: to.accountId,
    sent: Math.abs(Number(from.amount)),
    sentCurrencyCode: from.currencyCode,
    received: Number(to.amount),
    receivedCurrencyCode: to.currencyCode,
  }
}

/** A loaded group as the API returns it. Null for an empty group (never kept). */
export function toGroup(loaded: LoadedGroup): Group | null {
  const anchor = anchorOf(loaded)
  if (!anchor) return null
  const members: GroupMember[] = loaded.members
    .map((t) => ({
      transactionId: t.id,
      amount: Number(t.amount),
      currencyCode: t.currencyCode,
      date: t.date,
      description: t.description,
      accountId: t.accountId,
      categoryId: t.categoryId,
    }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.date.localeCompare(b.date))
  return {
    id: loaded.group.id,
    kind: loaded.group.kind,
    label: loaded.group.label,
    description: loaded.group.label || anchor.description,
    currencyCode: anchor.currencyCode,
    date: anchor.date,
    anchorTransactionId: anchor.id,
    anchorCategoryId: anchor.categoryId,
    net: loaded.group.kind === 'transfer' ? transferNet(loaded, anchor).amount : linkNet(loaded),
    members,
  }
}

/** Removes groups left with fewer than two transactions: the one left is on its own again. */
export async function pruneGroups(tx: Db, groupIds: string[]): Promise<void> {
  for (const loaded of await loadGroups(tx, [...new Set(groupIds)])) {
    if (loaded.members.length >= 2) continue
    await deleteGroup(tx, loaded.group.id)
  }
}

export async function deleteGroup(tx: Db, groupId: string): Promise<void> {
  await tx.delete(transactionGroupMembers).where(eq(transactionGroupMembers.groupId, groupId))
  await tx.delete(transactionGroups).where(eq(transactionGroups.id, groupId))
}
