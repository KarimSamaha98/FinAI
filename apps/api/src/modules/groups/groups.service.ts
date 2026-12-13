import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, asc, desc, eq, ilike, inArray, notInArray, sql } from 'drizzle-orm'
import { transferFit, type Group, type GroupCandidate, type SaveLinkData, type SaveTransferData, type TransferCandidate } from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { accounts, monthSplits, transactionGroupMembers, transactionGroups, transactions } from '../../db/schema.js'
import { sharedTransactionIds } from '../people/people-store.js'
import { containsPattern } from './candidate-search.js'
import { deleteGroup, loadGroups, toGroup, type TransactionRow } from './group-store.js'

const untitled = (row: TransactionRow) => row.description || 'Untitled'

@Injectable()
export class GroupsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(userId: string): Promise<Group[]> {
    return runInTenantContext(this.db, userId, async (tx) => (await loadGroups(tx)).flatMap((loaded) => toGroup(loaded) ?? []))
  }

  async get(userId: string, groupId: string): Promise<Group> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const group = await this.read(tx, groupId)
      if (!group) throw new NotFoundException('Group not found')
      return group
    })
  }

  /**
   * Links the user's own transactions (a purchase and its refund): whole
   * transactions in one currency, none in another group, shared with people
   * or split across months. Creates a link (groupId null) or replaces what's
   * in one; an existing link left with fewer than two is unlinked (null).
   */
  async saveLink(userId: string, groupId: string | null, input: SaveLinkData): Promise<Group | null> {
    return runInTenantContext(this.db, userId, async (tx) => {
      if (groupId) {
        const [existing] = await tx.select({ kind: transactionGroups.kind }).from(transactionGroups).where(eq(transactionGroups.id, groupId))
        if (!existing) throw new NotFoundException('Group not found')
        if (existing.kind === 'transfer') throw new BadRequestException('That’s a transfer between your accounts. Unmatch it instead.')
      }
      const ids = input.transactionIds
      if (new Set(ids).size !== ids.length) throw new BadRequestException('A transaction can only be linked once')
      if (ids.length < 2) {
        if (!groupId) throw new BadRequestException('Pick at least two transactions to link')
        await deleteGroup(tx, groupId)
        return null
      }
      const rows = await this.requireTransactions(tx, ids)
      if (rows.some((r) => r.currencyCode !== rows[0].currencyCode)) throw new BadRequestException('Linked transactions have to be in one currency')
      await this.requireFree(tx, rows, groupId)

      let id = groupId
      if (id) {
        await tx.update(transactionGroups).set({ label: input.label || null }).where(eq(transactionGroups.id, id))
        await tx.delete(transactionGroupMembers).where(eq(transactionGroupMembers.groupId, id))
      } else {
        const [created] = await tx.insert(transactionGroups).values({ userId, kind: 'link', label: input.label || null }).returning({ id: transactionGroups.id })
        id = created.id
      }
      const groupIdToWrite = id
      await tx.insert(transactionGroupMembers).values(ids.map((transactionId) => ({ groupId: groupIdToWrite, transactionId })))
      return this.read(tx, groupIdToWrite)
    })
  }

  /**
   * Matches transactions as a transfer between the user's own accounts: whole
   * transactions, at least one out and one in, across two or more accounts,
   * none of them in a group, shared with people or split across months.
   * Currencies can differ.
   */
  async saveTransfer(userId: string, input: SaveTransferData): Promise<Group> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const ids = input.transactionIds
      if (new Set(ids).size !== ids.length) throw new BadRequestException('A transaction can only be in a transfer once')
      const rows = await this.requireTransactions(tx, ids)
      if (!rows.some((r) => Number(r.amount) < 0) || !rows.some((r) => Number(r.amount) > 0)) {
        throw new BadRequestException('A transfer needs money going out of one account and into another')
      }
      if (rows.some((r) => !r.accountId) || new Set(rows.map((r) => r.accountId)).size < 2) {
        throw new BadRequestException('A transfer has to be between two of your accounts')
      }
      await this.requireFree(tx, rows, null)

      const [created] = await tx
        .insert(transactionGroups)
        .values({ userId, kind: 'transfer', label: input.label || null })
        .returning({ id: transactionGroups.id })
      await tx.insert(transactionGroupMembers).values(ids.map((transactionId) => ({ groupId: created.id, transactionId })))
      return (await this.read(tx, created.id))!
    })
  }

  /**
   * What could be the other side of a transfer with `transactionId`: money the
   * other way, in another account, in any currency, not in a group, shared
   * with people or split across months. Any date: the closest in date to the
   * source are read first, so an old transfer's other side is found too.
   * `search` matches descriptions across every transaction. The likely ones
   * (same currency and amount, a few days apart) first, then by how close
   * they are.
   */
  async transferCandidates(userId: string, transactionId: string, search?: string): Promise<TransferCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [source] = await tx.select().from(transactions).where(eq(transactions.id, transactionId))
      if (!source) throw new NotFoundException('Transaction not found')
      const excluded = await this.busyTransactionIds(tx, null)
      excluded.add(source.id)
      const pattern = containsPattern(search)
      const rows = await tx
        .select({ transaction: transactions, accountName: accounts.name })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(and(notInArray(transactions.id, [...excluded]), pattern ? ilike(transactions.description, pattern) : undefined))
        .orderBy(asc(sql`abs(${transactions.date} - ${source.date}::date)`), desc(transactions.date))
        .limit(2000)
      const sourceSide = { amount: Number(source.amount), currencyCode: source.currencyCode, accountId: source.accountId, date: source.date }
      return rows
        .flatMap(({ transaction, accountName }) => {
          const amount = Number(transaction.amount)
          const fit = transferFit(sourceSide, { amount, currencyCode: transaction.currencyCode, accountId: transaction.accountId, date: transaction.date })
          if (!fit) return []
          const candidate: TransferCandidate = { ...toCandidate(transaction, accountName), likely: fit.likely }
          return [{ candidate, score: fit.score }]
        })
        .sort((a, b) => a.score - b.score)
        .slice(0, 200)
        .map((c) => c.candidate)
    })
  }

  /**
   * Transactions that can be linked: in `currencyCode`, not in a group (other
   * than `groupId`, so editing a link keeps its own), not shared with people
   * and not split across months. Any date or category (the ledger's filters
   * don't apply); `search` matches descriptions, `accountId` narrows to one
   * account. Newest first.
   */
  async linkCandidates(
    userId: string,
    filter: { currencyCode?: string; groupId?: string; search?: string; accountId?: string },
  ): Promise<GroupCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const excluded = await this.busyTransactionIds(tx, filter.groupId ?? null)
      const pattern = containsPattern(filter.search)
      const rows = await tx
        .select({ transaction: transactions, accountName: accounts.name })
        .from(transactions)
        .leftJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            filter.currencyCode ? eq(transactions.currencyCode, filter.currencyCode) : undefined,
            filter.accountId ? eq(transactions.accountId, filter.accountId) : undefined,
            pattern ? ilike(transactions.description, pattern) : undefined,
            excluded.size ? notInArray(transactions.id, [...excluded]) : undefined,
          ),
        )
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(600)
      return rows.filter((r) => Number(r.transaction.amount) !== 0).map((r) => toCandidate(r.transaction, r.accountName))
    })
  }

  async delete(userId: string, groupId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [row] = await tx.select({ id: transactionGroups.id }).from(transactionGroups).where(eq(transactionGroups.id, groupId))
      if (!row) throw new NotFoundException('Group not found')
      await deleteGroup(tx, groupId)
    })
  }

  private async read(tx: Db, groupId: string): Promise<Group | null> {
    const [loaded] = await loadGroups(tx, [groupId])
    return loaded ? toGroup(loaded) : null
  }

  private async requireTransactions(tx: Db, ids: string[]): Promise<TransactionRow[]> {
    const rows = await tx.select().from(transactions).where(inArray(transactions.id, ids))
    if (rows.length !== ids.length) throw new BadRequestException('One or more transactions were not found')
    return rows
  }

  /** Refuses transactions already in another group, shared with people, or split across months. */
  private async requireFree(tx: Db, rows: TransactionRow[], groupId: string | null): Promise<void> {
    const ids = rows.map((r) => r.id)
    const byId = new Map(rows.map((r) => [r.id, r]))
    const [split] = await tx.select({ id: monthSplits.transactionId }).from(monthSplits).where(inArray(monthSplits.transactionId, ids)).limit(1)
    if (split) throw new ConflictException(`“${untitled(byId.get(split.id)!)}” is split across months. Remove that first.`)
    const taken = (await tx.select().from(transactionGroupMembers).where(inArray(transactionGroupMembers.transactionId, ids))).filter((m) => m.groupId !== groupId)
    if (taken.length) throw new ConflictException(`“${untitled(byId.get(taken[0].transactionId)!)}” is already linked or in a transfer`)
    const shared = await sharedTransactionIds(tx, ids)
    const busy = ids.find((id) => shared.has(id))
    if (busy) throw new ConflictException(`“${untitled(byId.get(busy)!)}” is shared with people. Take the people off it first.`)
  }

  /** Transactions that can't go in a group: in one already (other than `groupId`), shared with people, or split across months. */
  private async busyTransactionIds(tx: Db, groupId: string | null): Promise<Set<string>> {
    const [members, splits, shareIds] = await Promise.all([
      tx.select().from(transactionGroupMembers),
      tx.select({ id: monthSplits.transactionId }).from(monthSplits),
      sharedTransactionIds(tx),
    ])
    return new Set([...members.filter((m) => m.groupId !== groupId).map((m) => m.transactionId), ...splits.map((s) => s.id), ...shareIds])
  }
}

function toCandidate(transaction: TransactionRow, accountName: string | null): GroupCandidate {
  const amount = Number(transaction.amount)
  return {
    id: transaction.id,
    date: transaction.date,
    description: transaction.description,
    amount,
    available: amount,
    currencyCode: transaction.currencyCode,
    accountId: transaction.accountId,
    accountName,
    categoryId: transaction.categoryId,
  }
}
