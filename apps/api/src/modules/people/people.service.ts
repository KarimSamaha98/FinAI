import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, desc, eq, gt, inArray, lt, lte, notInArray } from 'drizzle-orm'
import { format } from 'date-fns'
import {
  sharesProblem,
  splitNet,
  type Contact,
  type CreateContactInput,
  type PeopleSummary,
  type PersonDetail,
  type PersonShareItem,
  type PersonSummary,
  type SaveSplitData,
  type SettleUpCandidate,
  type SettleUpInput,
  type SplitGroup,
  type UpdateContactInput,
} from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { accounts, contacts, monthSplits, transactionGroupMembers, transactionShares, transactions } from '../../db/schema.js'
import { loadHomeCurrency } from '../../common/profile.js'
import { mapPostgresError } from '../../common/postgres-error.js'
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service.js'
import { ReportingQueryService } from '../reporting/reporting-query.service.js'
import { roundMoney, type TransactionConversion } from '../exchange-rates/conversion.js'
import {
  balancesOf,
  contactNames,
  loadPersonEvents,
  loadShares,
  sharedTransactionIds,
  toPersonShare,
  type PersonEvent,
  type TransactionRow,
} from './people-store.js'

type ContactRow = typeof contacts.$inferSelect

const cents = (value: string | number) => Math.round(Number(value) * 100)
const untitled = (row: Pick<TransactionRow, 'description'>) => row.description || 'Untitled'

const SHARE_PROBLEMS = {
  zero_amount: 'There’s nothing to share: the transaction is zero',
  wrong_sign: 'Everyone needs a share above zero',
  over_total: 'The shares add up to more than the transaction',
} as const

function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

function toContact(row: ContactRow): Contact {
  return { id: row.id, displayName: row.displayName, createdAt: row.createdAt.toISOString() }
}

@Injectable()
export class PeopleService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExchangeRatesService) private readonly exchangeRates: ExchangeRatesService,
    @Inject(ReportingQueryService) private readonly reporting: ReportingQueryService,
  ) {}

  // ── Contacts ─────────────────────────────────────────────────────────────

  async listContacts(userId: string): Promise<Contact[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const rows = await tx.select().from(contacts).orderBy(contacts.displayName)
      return rows.map(toContact)
    })
  }

  async createContact(userId: string, input: CreateContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const [row] = await tx.insert(contacts).values({ userId, displayName: input.displayName.trim() }).returning()
        return toContact(row)
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  async updateContact(userId: string, id: string, input: UpdateContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const [row] = await tx.update(contacts).set({ displayName: input.displayName.trim() }).where(eq(contacts.id, id)).returning()
        if (!row) throw new NotFoundException('Person not found')
        return toContact(row)
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  async deleteContact(userId: string, id: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [share] = await tx.select({ id: transactionShares.id }).from(transactionShares).where(eq(transactionShares.contactId, id)).limit(1)
      if (share) throw new ConflictException('This person still has a share in a transaction. Take them off it first.')
      const [row] = await tx.delete(contacts).where(eq(contacts.id, id)).returning()
      if (!row) throw new NotFoundException('Person not found')
    })
  }

  private rethrowDuplicateName(error: unknown): never {
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') {
      throw new ConflictException('You already have someone with that name')
    }
    mapPostgresError(error)
  }

  // ── Balances ─────────────────────────────────────────────────────────────

  /** Everyone with an open balance, netted in the home currency, largest first (Home's People card). */
  async people(userId: string): Promise<PeopleSummary> {
    const homeCurrencyCode = await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const [contactRows, events] = await Promise.all([tx.select().from(contacts), loadPersonEvents(tx)])
      const people: PersonSummary[] = []
      for (const contact of contactRows) {
        const summary = await this.summarize(contact, events.filter((e) => e.contactId === contact.id), homeCurrencyCode)
        if (summary.balances.length > 0) people.push(summary)
      }
      people.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.contact.displayName.localeCompare(b.contact.displayName))
      return { homeCurrencyCode, people }
    })
  }

  /**
   * One person: their balance, every share they have, and every transaction
   * with them in full (the expenses shared with them and the payments that
   * paid them back), newest first.
   */
  async person(userId: string, contactId: string): Promise<PersonDetail> {
    const homeCurrencyCode = await this.warm(userId)
    const { summary, shares } = await runInTenantContext(this.db, userId, async (tx) => {
      const contact = await this.requireContact(tx, contactId)
      const summary = await this.summarize(contact, await loadPersonEvents(tx, contactId), homeCurrencyCode)
      return { summary, shares: await this.personShares(tx, contactId) }
    })
    const transactionIds = [...new Set(shares.map((s) => s.transactionId))]
    const transactions = await this.reporting.listDisplayRows(userId, { transactionIds }, 'nominal')
    return { summary, shares, transactions }
  }

  private async personShares(tx: Db, contactId: string): Promise<PersonShareItem[]> {
    const names = await contactNames(tx)
    return (await loadShares(tx, { contactId }))
      .map((loaded) => ({
        ...toPersonShare(loaded, names),
        transactionId: loaded.transaction.id,
        date: loaded.transaction.date,
        description: untitled(loaded.transaction),
        currencyCode: loaded.transaction.currencyCode,
      }))
      .map(({ contactId: _c, contactName: _n, ...item }) => item)
      .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description))
  }

  // ── Sharing a transaction ────────────────────────────────────────────────

  /** A transaction and the people it's shared with, as a group (no shares: not shared yet). */
  async split(userId: string, transactionId: string): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      return this.readSplit(tx, transaction)
    })
  }

  /**
   * Replaces the people a transaction is shared with, in one write. Each
   * share is signed like a balance, the opposite way from the transaction:
   * on money out, what that person owes the user (+); on money in, what they
   * paid the user back (−). Together they fit inside it. No shares: the
   * transaction isn't shared.
   */
  async saveSplit(userId: string, transactionId: string, input: SaveSplitData): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      await this.writeShares(tx, userId, transaction, input.shares)
      return this.readSplit(tx, transaction)
    })
  }

  /** Validates and writes a transaction's shares (amounts are magnitudes), keeping each person's row. */
  private async writeShares(tx: Db, userId: string, transaction: TransactionRow, input: { contactId: string; amount: number }[]): Promise<void> {
    const amount = Number(transaction.amount)
    const sign = amount < 0 ? 1 : -1
    const shares = input.map((s) => ({ ...s, amount: (sign * cents(s.amount)) / 100 }))
    const contactIds = shares.map((s) => s.contactId)
    if (new Set(contactIds).size !== contactIds.length) throw new BadRequestException('Each person can only be in once')
    if (contactIds.length) {
      const found = await tx.select({ id: contacts.id }).from(contacts).where(inArray(contacts.id, contactIds))
      if (found.length !== contactIds.length) throw new BadRequestException('Person not found')
    }
    const problem = sharesProblem(amount, shares.map((s) => s.amount))
    if (problem) throw new BadRequestException(SHARE_PROBLEMS[problem])
    if (shares.length) await this.requireShareable(tx, transaction)

    const existing = await tx.select().from(transactionShares).where(eq(transactionShares.transactionId, transaction.id))
    const removed = existing.filter((e) => !contactIds.includes(e.contactId)).map((e) => e.id)
    if (removed.length) await tx.delete(transactionShares).where(inArray(transactionShares.id, removed))
    for (const s of shares) {
      const kept = existing.find((e) => e.contactId === s.contactId)
      if (kept) await tx.update(transactionShares).set({ amount: String(s.amount) }).where(eq(transactionShares.id, kept.id))
      else await tx.insert(transactionShares).values({ userId, transactionId: transaction.id, contactId: s.contactId, amount: String(s.amount) })
    }
  }

  private async readSplit(tx: Db, transaction: TransactionRow): Promise<SplitGroup> {
    const names = await contactNames(tx)
    const shares = (await loadShares(tx, { transactionIds: [transaction.id] })).map((l) => toPersonShare(l, names)).sort((a, b) => a.contactName.localeCompare(b.contactName))
    const amount = Number(transaction.amount)
    return {
      transaction: {
        id: transaction.id,
        date: transaction.date,
        description: transaction.description,
        amount,
        currencyCode: transaction.currencyCode,
        accountId: transaction.accountId,
        categoryId: transaction.categoryId,
      },
      myShare: splitNet(amount, shares.map((s) => s.amount)),
      shares,
    }
  }

  // ── Settle up ────────────────────────────────────────────────────────────

  /**
   * Settles up with a person: the money that moved (money in when they owe
   * the user, money out when the user owes them) is shared wholly with them.
   * - match: an existing transaction;
   * - new: a new transaction on an account.
   */
  async settleUp(userId: string, contactId: string, input: SettleUpInput): Promise<void> {
    if (input.method === 'match') {
      return runInTenantContext(this.db, userId, async (tx) => {
        const direction = await this.settleDirection(tx, userId, contactId)
        const transaction = await this.requireTransaction(tx, input.transactionId)
        if (!transaction.accountId) throw new BadRequestException('That transaction isn’t on one of your accounts')
        if (Math.sign(Number(transaction.amount)) !== direction) throw new BadRequestException(direction > 0 ? 'Pick money you received' : 'Pick money you paid out')
        if ((await sharedTransactionIds(tx, [transaction.id])).size) throw new ConflictException('That transaction is already shared with people')
        await this.writeShares(tx, userId, transaction, [{ contactId, amount: Math.abs(Number(transaction.amount)) }])
      })
    }

    const { homeCurrencyCode, account, direction } = await runInTenantContext(this.db, userId, async (tx) => {
      const [account] = await tx.select().from(accounts).where(eq(accounts.id, input.accountId))
      if (!account || account.isArchived) throw new NotFoundException('Account not found')
      return { homeCurrencyCode: await loadHomeCurrency(tx, userId), account, direction: await this.settleDirection(tx, userId, contactId) }
    })
    const amount = (direction * cents(input.amount)) / 100
    // Rates are fetched outside the tenant transaction.
    const conversion = await this.exchangeRates.conversionFor({ amount, currencyCode: account.currencyCode, homeCurrencyCode, date: input.date })
    return runInTenantContext(this.db, userId, async (tx) => {
      const [transaction] = await tx
        .insert(transactions)
        .values({
          userId,
          date: input.date,
          amount: String(amount),
          currencyCode: account.currencyCode,
          description: input.description,
          categoryId: null,
          accountId: account.id,
          sourceType: 'manual',
          ...conversionColumns(conversion),
        })
        .returning()
      await this.writeShares(tx, userId, transaction, [{ contactId, amount: Math.abs(amount) }])
    })
  }

  /**
   * Transactions that could settle up with this person: money in when they
   * owe the user, money out when the user owes them, in a currency they have
   * a balance in; from an account, not dated in the future, not shared,
   * linked or month-split. Newest first.
   */
  async settleUpCandidates(userId: string, contactId: string): Promise<SettleUpCandidate[]> {
    await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const direction = await this.settleDirection(tx, userId, contactId)
      const currencies = [...balancesOf(await loadPersonEvents(tx, contactId))].filter(([, c]) => Math.sign(c) === direction).map(([code]) => code)
      if (currencies.length === 0) return []
      const [splits, grouped, shared] = await Promise.all([
        tx.select({ id: monthSplits.transactionId }).from(monthSplits),
        tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers),
        sharedTransactionIds(tx),
      ])
      const excluded = [...splits.map((r) => r.id), ...grouped.map((r) => r.id), ...shared]
      const rows = await tx
        .select({ transaction: transactions, accountName: accounts.name })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            direction > 0 ? gt(transactions.amount, '0') : lt(transactions.amount, '0'),
            inArray(transactions.currencyCode, currencies),
            lte(transactions.date, todayISO()),
            excluded.length ? notInArray(transactions.id, excluded) : undefined,
          ),
        )
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(300)
      return rows.map(({ transaction, accountName }) => ({
        id: transaction.id,
        date: transaction.date,
        description: transaction.description,
        amount: Number(transaction.amount),
        currencyCode: transaction.currencyCode,
        accountId: transaction.accountId,
        accountName,
      }))
    })
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** A transaction that's shared with people can't be linked, in a transfer, or split across months. */
  private async requireShareable(tx: Db, transaction: TransactionRow): Promise<void> {
    const [split] = await tx.select({ id: monthSplits.id }).from(monthSplits).where(eq(monthSplits.transactionId, transaction.id)).limit(1)
    if (split) throw new ConflictException('This transaction is split across months. Remove that first.')
    const [member] = await tx.select({ id: transactionGroupMembers.id }).from(transactionGroupMembers).where(eq(transactionGroupMembers.transactionId, transaction.id)).limit(1)
    if (member) throw new ConflictException('This transaction is linked or in a transfer. Take it out first.')
  }

  /**
   * +1 when the person owes the user (their payment is money in), −1 when
   * the user owes them (money out). Throws when nothing is owed either way,
   * e.g. balances that cancel out across currencies.
   */
  private async settleDirection(tx: Db, userId: string, contactId: string): Promise<1 | -1> {
    const contact = await this.requireContact(tx, contactId)
    const { net } = await this.summarize(contact, await loadPersonEvents(tx, contactId), await loadHomeCurrency(tx, userId))
    if (net > 0) return 1
    if (net < 0) return -1
    throw new BadRequestException('Nothing to settle with a transaction. Forgive what’s left instead.')
  }

  /** Warms every currency a balance with someone uses (outside any tenant transaction). Returns the home currency. */
  private async warm(userId: string): Promise<string> {
    const { home, codes } = await runInTenantContext(this.db, userId, async (tx) => {
      const rows = await tx
        .selectDistinct({ currencyCode: transactions.currencyCode })
        .from(transactionShares)
        .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
      return { home: await loadHomeCurrency(tx, userId), codes: rows.map((r) => r.currencyCode) }
    })
    await this.exchangeRates.warm([home, ...new Set(codes)])
    return home
  }

  private async summarize(contact: ContactRow, events: PersonEvent[], homeCurrencyCode: string): Promise<PersonSummary> {
    const today = todayISO()
    const balances = [...balancesOf(events)].map(([currencyCode, c]) => ({ currencyCode, amount: c / 100 }))
    let net = 0
    for (const b of balances) {
      const rate = b.currencyCode === homeCurrencyCode ? 1 : await this.exchangeRates.requireRate(b.currencyCode, homeCurrencyCode, today)
      net += b.amount * rate
    }
    return { contact: toContact(contact), homeCurrencyCode, net: roundMoney(net), balances }
  }

  private async requireContact(tx: Db, contactId: string): Promise<ContactRow> {
    const [contact] = await tx.select().from(contacts).where(eq(contacts.id, contactId))
    if (!contact) throw new NotFoundException('Person not found')
    return contact
  }

  private async requireTransaction(tx: Db, transactionId: string): Promise<TransactionRow> {
    const [transaction] = await tx.select().from(transactions).where(eq(transactions.id, transactionId))
    if (!transaction) throw new NotFoundException('Transaction not found')
    return transaction
  }
}

function conversionColumns(conversion: TransactionConversion) {
  return {
    exchangeRate: conversion.exchangeRate != null ? String(conversion.exchangeRate) : null,
    convertedValue: conversion.convertedValue != null ? String(conversion.convertedValue) : null,
    rateSource: conversion.rateSource,
  }
}
