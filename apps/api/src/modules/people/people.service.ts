import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, desc, eq, gt, inArray, lt, lte, notInArray } from 'drizzle-orm'
import { format } from 'date-fns'
import {
  allocationProblem,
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
  shareRoles,
  sharesPaidBy,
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
    const transactionIds = [...new Set(shares.flatMap((s) => (s.payment ? [s.transactionId, s.payment.transactionId] : [s.transactionId])))]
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
   * Replaces the people a transaction is shared with and what paid each
   * share, in one write. Only money out can be shared: each share is what
   * that person owes the user, and together they fit inside it. A share is paid whole, by
   * a transaction going the share's way (money in for what they owe), in the
   * same currency, with room left for it (it may pay other shares too). No
   * shares: the transaction isn't shared.
   */
  async saveSplit(userId: string, transactionId: string, input: SaveSplitData): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      const amount = Number(transaction.amount)
      // Only money the user paid out is split: people then owe their part.
      // Money coming in can only pay back what someone owes (settle up).
      // Taking people off an older split of money in still works.
      if (input.shares.length && amount > 0) {
        throw new BadRequestException('Only money you paid out can be split with people. Money coming in can pay back what someone owes you.')
      }
      const sign = amount < 0 ? 1 : -1
      const shares = input.shares.map((s) => ({ ...s, amount: (sign * cents(s.amount)) / 100 }))

      const contactIds = shares.map((s) => s.contactId)
      if (new Set(contactIds).size !== contactIds.length) throw new BadRequestException('Each person can only be in once')
      if (contactIds.length) {
        const found = await tx.select({ id: contacts.id }).from(contacts).where(inArray(contacts.id, contactIds))
        if (found.length !== contactIds.length) throw new BadRequestException('Person not found')
      }
      const problem = sharesProblem(amount, shares.map((s) => s.amount))
      if (problem) throw new BadRequestException(SHARE_PROBLEMS[problem])
      if (shares.length) await this.requireShareable(tx, transaction)

      // Payments: the right way round, in the currency, each fitting with
      // whatever else it already pays (other transactions' shares).
      const paymentIds = [...new Set(shares.flatMap((s) => (s.paidByTransactionId ? [s.paidByTransactionId] : [])))]
      const paymentRows = paymentIds.length ? await tx.select().from(transactions).where(inArray(transactions.id, paymentIds)) : []
      if (paymentRows.length !== paymentIds.length) throw new BadRequestException('One or more payments were not found')
      const paymentById = new Map(paymentRows.map((r) => [r.id, r]))
      for (const s of shares) if (s.paidByTransactionId) this.checkPaymentDirection(paymentById.get(s.paidByTransactionId)!, transaction, s.amount)
      await this.requirePayable(tx, paymentRows)
      const elsewhere = (await sharesPaidBy(tx, paymentIds)).filter((r) => r.transactionId !== transaction.id)
      for (const payment of paymentRows) {
        const parts = [
          ...elsewhere.filter((r) => r.paidByTransactionId === payment.id).map((r) => Math.abs(Number(r.amount))),
          ...shares.filter((s) => s.paidByTransactionId === payment.id).map((s) => Math.abs(s.amount)),
        ]
        if (allocationProblem(Number(payment.amount), parts)) throw new ConflictException(`“${untitled(payment)}” isn’t enough to pay all of that`)
      }

      // Write: keep each person's share row (and id).
      const existing = await tx.select().from(transactionShares).where(eq(transactionShares.transactionId, transaction.id))
      const removed = existing.filter((e) => !contactIds.includes(e.contactId)).map((e) => e.id)
      if (removed.length) await tx.delete(transactionShares).where(inArray(transactionShares.id, removed))
      for (const s of shares) {
        const kept = existing.find((e) => e.contactId === s.contactId)
        const values = { amount: String(s.amount), paidByTransactionId: s.paidByTransactionId }
        if (kept) await tx.update(transactionShares).set(values).where(eq(transactionShares.id, kept.id))
        else await tx.insert(transactionShares).values({ userId, transactionId: transaction.id, contactId: s.contactId, ...values })
      }
      return this.readSplit(tx, transaction)
    })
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
   * Settles up with a person:
   * - forgive: everything still pending with them is let go (their unpaid
   *   shares are removed).
   * - match: an existing transaction pays these shares of theirs, in full.
   * - new: the payment is recorded as a new transaction on an account, then matched.
   */
  async settleUp(userId: string, contactId: string, input: SettleUpInput): Promise<void> {
    if (input.method === 'forgive') {
      return runInTenantContext(this.db, userId, async (tx) => {
        await this.requireContact(tx, contactId)
        const open = (await loadShares(tx, { contactId })).filter((l) => !l.payment)
        if (open.length === 0) throw new BadRequestException('Nothing to forgive')
        await tx.delete(transactionShares).where(inArray(transactionShares.id, open.map((l) => l.share.id)))
      })
    }
    if (input.method === 'match') {
      return runInTenantContext(this.db, userId, async (tx) => {
        const transaction = await this.requireTransaction(tx, input.transactionId)
        await this.writePayment(tx, contactId, transaction, input.shareIds)
      })
    }

    const { homeCurrencyCode, account, direction } = await runInTenantContext(this.db, userId, async (tx) => {
      const [account] = await tx.select().from(accounts).where(eq(accounts.id, input.accountId))
      if (!account || account.isArchived) throw new NotFoundException('Account not found')
      const [first] = await loadShares(tx, { contactId, shareIds: [input.shareIds[0]] })
      if (!first || first.payment) throw new BadRequestException('Nothing is pending on that share')
      return { homeCurrencyCode: await loadHomeCurrency(tx, userId), account, direction: Math.sign(Number(first.share.amount)) }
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
      await this.writePayment(tx, contactId, transaction, input.shareIds)
    })
  }

  /** Lets go of one of a person's unpaid shares (it's removed). */
  async forgiveShare(userId: string, contactId: string, shareId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [loaded] = await loadShares(tx, { contactId, shareIds: [shareId] })
      if (!loaded) throw new NotFoundException('They don’t have that share')
      if (loaded.payment) throw new BadRequestException('That share is already paid')
      await tx.delete(transactionShares).where(eq(transactionShares.id, shareId))
    })
  }

  /**
   * Transactions that could be this person's payment: money in when they owe
   * the user, money out when the user owes them, in a currency something is
   * pending in; from an account, not dated in the future, not shared with
   * people itself, not linked or month-split, with some of it not paying a
   * share yet. Newest first.
   */
  async settleUpCandidates(userId: string, contactId: string): Promise<SettleUpCandidate[]> {
    await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const direction = await this.settleDirection(tx, userId, contactId)
      const currencies = [
        ...new Set(
          (await loadShares(tx, { contactId }))
            .filter((l) => !l.payment && Math.sign(Number(l.share.amount)) === direction)
            .map((l) => l.transaction.currencyCode),
        ),
      ]
      return this.paymentCandidates(tx, { currencies, direction, freeShareIds: [] })
    })
  }

  /**
   * Transactions that could pay the shares on `transactionId` (the split
   * editor's "Mark as paid"): the other way round from it, in its currency.
   * What it already pays of its shares counts as free, since saving replaces it.
   */
  async splitPaymentCandidates(userId: string, transactionId: string): Promise<SettleUpCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      const amount = Number(transaction.amount)
      if (amount === 0) return []
      const shareIds = (await tx.select({ id: transactionShares.id }).from(transactionShares).where(eq(transactionShares.transactionId, transactionId))).map((r) => r.id)
      const candidates = await this.paymentCandidates(tx, { currencies: [transaction.currencyCode], direction: amount < 0 ? 1 : -1, freeShareIds: shareIds })
      return candidates.filter((c) => c.id !== transactionId)
    })
  }

  /**
   * Money the right way round (`direction` +1: in), in one of `currencies`,
   * from an account, not dated in the future, not shared with people itself,
   * not linked or month-split, with some of it not paying a share yet
   * (`freeShareIds` don't count). Newest first.
   */
  private async paymentCandidates(tx: Db, filter: { currencies: string[]; direction: number; freeShareIds: string[] }): Promise<SettleUpCandidate[]> {
    if (filter.currencies.length === 0) return []
    const [splits, grouped, shared] = await Promise.all([
      tx.select({ id: monthSplits.transactionId }).from(monthSplits),
      tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers),
      tx.selectDistinct({ id: transactionShares.transactionId }).from(transactionShares),
    ])
    const excluded = [...splits, ...grouped, ...shared].map((r) => r.id)
    const rows = await tx
      .select({ transaction: transactions, accountName: accounts.name })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          filter.direction > 0 ? gt(transactions.amount, '0') : lt(transactions.amount, '0'),
          inArray(transactions.currencyCode, filter.currencies),
          lte(transactions.date, todayISO()),
          excluded.length ? notInArray(transactions.id, excluded) : undefined,
        ),
      )
      .orderBy(desc(transactions.date), desc(transactions.createdAt))
      .limit(300)
    const used = (await sharesPaidBy(tx, rows.map((r) => r.transaction.id))).filter((r) => !filter.freeShareIds.includes(r.id))
    return rows.flatMap(({ transaction, accountName }) => {
      const amount = Number(transaction.amount)
      const usedCents = used.filter((r) => r.paidByTransactionId === transaction.id).reduce((sum, r) => sum + Math.abs(cents(r.amount)), 0)
      const left = Math.abs(cents(amount)) - usedCents
      if (left <= 0) return []
      return [
        {
          id: transaction.id,
          date: transaction.date,
          description: transaction.description,
          amount,
          available: (Math.sign(amount) * left) / 100,
          currencyCode: transaction.currencyCode,
          accountId: transaction.accountId,
          accountName,
        },
      ]
    })
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /**
   * Makes `transaction` pay each of these shares of the person's in full:
   * each still pending and going the transaction's way, and together (with
   * whatever it already pays) fitting inside it.
   */
  private async writePayment(tx: Db, contactId: string, transaction: TransactionRow, shareIds: string[]): Promise<void> {
    if (new Set(shareIds).size !== shareIds.length) throw new BadRequestException('Each share can only appear once')
    await this.requirePayable(tx, [transaction])
    const loaded = await loadShares(tx, { contactId, shareIds })
    if (loaded.length !== shareIds.length) throw new BadRequestException('They don’t have that share')
    for (const l of loaded) {
      if (l.payment) throw new BadRequestException(`“${untitled(l.transaction)}” is already paid`)
      this.checkPaymentDirection(transaction, l.transaction, Number(l.share.amount))
    }
    const already = await sharesPaidBy(tx, [transaction.id])
    const parts = [...already, ...loaded.map((l) => l.share)].map((r) => Math.abs(Number(r.amount)))
    if (allocationProblem(Number(transaction.amount), parts)) throw new ConflictException('This transaction isn’t enough to pay all of those')
    await tx.update(transactionShares).set({ paidByTransactionId: transaction.id }).where(inArray(transactionShares.id, shareIds))
  }

  /** A payment for a share goes the way the share does (money in for what they owe), in the shared transaction's currency. */
  private checkPaymentDirection(payment: TransactionRow, shared: TransactionRow, share: number): void {
    if (payment.id === shared.id) throw new BadRequestException('A transaction can’t pay its own share')
    if (payment.currencyCode !== shared.currencyCode) throw new BadRequestException(`“${untitled(shared)}” is in ${shared.currencyCode}; pick a payment in that currency`)
    if (Math.sign(Number(payment.amount)) !== Math.sign(share)) throw new BadRequestException(share > 0 ? 'Pick money you received' : 'Pick money you paid out')
  }

  /** A transaction that's shared with people can't be linked, in a transfer, split across months, or someone's payment. */
  private async requireShareable(tx: Db, transaction: TransactionRow): Promise<void> {
    const [split] = await tx.select({ id: monthSplits.id }).from(monthSplits).where(eq(monthSplits.transactionId, transaction.id)).limit(1)
    if (split) throw new ConflictException('This transaction is split across months. Remove that first.')
    const [member] = await tx.select({ id: transactionGroupMembers.id }).from(transactionGroupMembers).where(eq(transactionGroupMembers.transactionId, transaction.id)).limit(1)
    if (member) throw new ConflictException('This transaction is linked or in a transfer. Take it out first.')
    const { paying } = await shareRoles(tx, [transaction.id])
    if (paying.has(transaction.id)) throw new ConflictException('This transaction pays someone’s share. It can’t be shared too.')
  }

  /** Payments come from an account, and aren't shared, linked, in a transfer or split across months. */
  private async requirePayable(tx: Db, rows: TransactionRow[]): Promise<void> {
    if (rows.length === 0) return
    const ids = rows.map((r) => r.id)
    const byId = new Map(rows.map((r) => [r.id, r]))
    const noAccount = rows.find((r) => !r.accountId)
    if (noAccount) throw new BadRequestException(`“${untitled(noAccount)}” isn’t on one of your accounts`)
    const [split] = await tx.select({ id: monthSplits.transactionId }).from(monthSplits).where(inArray(monthSplits.transactionId, ids)).limit(1)
    if (split) throw new ConflictException(`“${untitled(byId.get(split.id)!)}” is split across months. Remove that first.`)
    const [member] = await tx.select({ id: transactionGroupMembers.transactionId }).from(transactionGroupMembers).where(inArray(transactionGroupMembers.transactionId, ids)).limit(1)
    if (member) throw new ConflictException(`“${untitled(byId.get(member.id)!)}” is linked or in a transfer`)
    const { shared } = await shareRoles(tx, ids)
    const sharedId = ids.find((id) => shared.has(id))
    if (sharedId) throw new ConflictException(`“${untitled(byId.get(sharedId)!)}” is shared with people itself`)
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
