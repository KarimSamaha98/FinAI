/**
 * A person is a two-member ledger (a *direct* expense group: you and them;
 * see supabase/migrations/*_people_as_direct_ledgers.sql). These are the pure
 * rules that turn what the People API speaks — shares signed like a balance,
 * splits and paybacks of a transaction — into entries with parts, and back.
 * No database here; tested in apps/api/test/people/direct-ledger.test.ts.
 *
 *   my balance with them = my net in our ledger = Σ entryEffect(entry, me)
 *
 * A split of one transaction with several people is one entry per person:
 * the amount is the whole transaction, my part includes everyone outside the
 * pair (outsideAmount says how much, for display), so each ledger nets to
 * what that one person owes.
 */
import { entryEffect, type EntryLike } from 'shared-types'

const cents = (value: number | string) => Math.round(Number(value) * 100)

export type Side = 'me' | 'them'

/** An entry as the people layer writes it, before member ids are known. */
export interface DirectEntryDraft {
  kind: 'cost' | 'payment'
  /** A magnitude. */
  amount: number
  outsideAmount: number
  paidBy: Side
  parts: { who: Side; amount: number }[]
}

/**
 * The entry for one person's share of one of the user's transactions.
 * - A split (money out): the whole transaction, paid by the user; their part,
 *   and the user's (everything else, `outside` of it other people's).
 * - A payback, money in: they paid the user, all of it.
 * - A payback, money out: the user paid them, all of it.
 * `share` is a magnitude.
 */
export function entryForShare(input: { kind: 'split' | 'payment'; transactionAmount: number; share: number; outside?: number }): DirectEntryDraft {
  const total = Math.abs(cents(input.transactionAmount))
  const share = Math.abs(cents(input.share))
  if (input.kind === 'payment' || input.transactionAmount > 0) {
    const theyPaid = input.transactionAmount > 0
    return paymentDraft(theyPaid, share / 100)
  }
  const outside = Math.min(Math.max(cents(input.outside ?? 0), 0), Math.max(total - share - 1, 0))
  const mine = total - share
  return {
    kind: 'cost',
    amount: total / 100,
    outsideAmount: outside / 100,
    paidBy: 'me',
    parts: [{ who: 'them' as const, amount: share / 100 }, ...(mine > 0 ? [{ who: 'me' as const, amount: mine / 100 }] : [])],
  }
}

/** A payment between the two: they paid the user, or the user paid them. */
export function paymentDraft(theyPaid: boolean, amount: number): DirectEntryDraft {
  const value = Math.abs(cents(amount)) / 100
  return { kind: 'payment', amount: value, outsideAmount: 0, paidBy: theyPaid ? 'them' : 'me', parts: [{ who: theyPaid ? 'me' : 'them', amount: value }] }
}

/** A draft with real member ids, in the shape the shared maths takes. */
export function withMembers(draft: DirectEntryDraft, me: string, them: string, currencyCode: string): EntryLike {
  const id = (who: Side) => (who === 'me' ? me : them)
  return { kind: draft.kind, currencyCode, amount: draft.amount, paidBy: id(draft.paidBy), parts: draft.parts.map((p) => ({ memberId: id(p.who), amount: p.amount })) }
}

/** An entry as a share, signed like the user's balance with them (+ they owe the user), in money. */
export function shareAmountOf(entry: EntryLike, me: string): number {
  return entryEffect(entry, me) / 100
}

/** Who paid a payment entry, from the user's side. */
export function theyPaidIn(entry: Pick<EntryLike, 'paidBy'>, me: string): boolean {
  return entry.paidBy !== me
}

/**
 * The transaction the user's side of an entry is: the same currency, and the
 * amount the other way round from the share — money out for what they paid
 * (a cost, a payment to them), money in for a payment they received.
 * null: the user has no side of it (a cost the other person paid).
 */
export function mySideAmount(entry: EntryLike, me: string): number | null {
  if (entry.paidBy === me) return -entry.amount
  if (entry.kind === 'payment' && entry.parts.some((p) => p.memberId === me)) return entry.amount
  return null
}

/** Whether a transaction is the user's side of an entry: same currency and signed amount. */
export function fitsEntry(entry: EntryLike, me: string, transaction: { amount: number | string; currencyCode: string }): boolean {
  const side = mySideAmount(entry, me)
  return side !== null && transaction.currencyCode === entry.currencyCode && cents(transaction.amount) === cents(side)
}

/**
 * The user's part of their own transaction shared through direct entries
 * (one per person), signed like the transaction — what the real view counts:
 * - split: the transaction plus everything the others owe for it (the user's
 *   own portion stays spending; 0 when it was all theirs);
 * - a payback the user made: all of it; one they received: nothing.
 */
export function directUserPart(transactionAmount: number, entries: { entry: EntryLike; me: string }[]): number {
  if (entries.length === 0) return transactionAmount
  if (entries.some(({ entry }) => entry.kind === 'payment')) return transactionAmount < 0 ? transactionAmount : 0
  let owedByOthers = 0
  for (const { entry, me } of entries) owedByOthers += entry.parts.filter((p) => p.memberId !== me).reduce((sum, p) => sum + cents(p.amount), 0)
  return (cents(transactionAmount) + Math.sign(-transactionAmount) * owedByOthers) / 100
}
