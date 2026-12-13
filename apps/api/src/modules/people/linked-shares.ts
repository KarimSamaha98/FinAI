/**
 * Connected people (another Frugal user as a person): the pure rules. No
 * database here: the people store loads the rows, these decide what they
 * mean. See docs/linked-people.md.
 *
 * Splits and reimbursements both sync. Each user writes only their own
 * shares; over a connected link each sees the other's too, mirrored. The
 * same payment recorded by both people is *matched* (one side's
 * counterpart_share_id points at the other's) and counts once:
 *
 *   my balance with them = Σ my shares on my contact for them (splits and payments)
 *                        − Σ their split shares on their contact for me
 *                        − Σ their payment shares on their contact for me, unmatched
 *
 * so the two balances always agree.
 */
import type { ContactLinkStatus } from 'shared-types'

/** A split a connected user made with the user, from their side (linked_incoming_shares()). */
export interface IncomingSplit {
  shareId: string
  /** The user's contact for the person who made it. */
  myContactId: string
  /** Signed like *their* balance with the user (+: the user owes them). */
  amount: number
  currencyCode: string
  date: string
  description: string
  transactionAmount: number
  categoryName: string | null
  categoryIcon: string | null
  /** The payer's own part, signed like the transaction. */
  payerPart: number
  /** Σ the other people's shares, signed like balances. */
  othersPart: number
}

/** Their splits as events on the user's balances: negated (what they're owed, the user owes). */
export function mirrorSplits(incoming: IncomingSplit[]): { contactId: string; currencyCode: string; amount: number; date: string }[] {
  return incoming.map((i) => ({ contactId: i.myContactId, currencyCode: i.currencyCode, amount: -Math.round(i.amount * 100) / 100, date: i.date }))
}

/** A reimbursement a connected user recorded with the user, from their side (linked_incoming_payments()). */
export interface IncomingPayment {
  shareId: string
  /** The user's contact for the person who recorded it. */
  myContactId: string
  /** Signed like *their* balance with the user (+: the user owes them; their money out paying the user back is +). */
  amount: number
  currencyCode: string
  date: string
  description: string
  /** Their transaction's amount (− they paid it out, + they received it). */
  transactionAmount: number
  categoryName: string | null
  categoryIcon: string | null
  /** The user's share they matched it with, if they did. */
  counterpartShareId: string | null
  createdAt: string
}

/** One of the user's own payment shares, for matching: its id and the other person's share it points at (if the user matched it). */
export interface OwnPayment {
  shareId: string
  counterpartShareId: string | null
}

/**
 * Which of their payments are matched with one of the user's (either side
 * pointing at the other), and which of the user's are matched. A matched
 * pair counts once: the user's own share is the one that counts.
 */
export function matchedPayments(incoming: Pick<IncomingPayment, 'shareId' | 'counterpartShareId'>[], own: OwnPayment[]): { theirs: Set<string>; mine: Set<string> } {
  const ownIds = new Set(own.map((o) => o.shareId))
  const theirIds = new Set(incoming.map((i) => i.shareId))
  const theirs = new Set<string>()
  const mine = new Set<string>()
  for (const o of own) {
    if (o.counterpartShareId && theirIds.has(o.counterpartShareId)) {
      theirs.add(o.counterpartShareId)
      mine.add(o.shareId)
    }
  }
  for (const i of incoming) {
    if (i.counterpartShareId && ownIds.has(i.counterpartShareId)) {
      theirs.add(i.shareId)
      mine.add(i.counterpartShareId)
    }
  }
  return { theirs, mine }
}

/** Their unmatched payments as events on the user's balances, mirrored (matched ones count once, as the user's own). */
export function mirrorPayments(incoming: IncomingPayment[], own: OwnPayment[]): { contactId: string; currencyCode: string; amount: number; date: string }[] {
  const { theirs } = matchedPayments(incoming, own)
  return incoming
    .filter((i) => !theirs.has(i.shareId))
    .map((i) => ({ contactId: i.myContactId, currencyCode: i.currencyCode, amount: -Math.round(i.amount * 100) / 100, date: i.date }))
}

/**
 * Whether the user's payment can be matched with theirs: the same money seen
 * from both sides (their share is the user's negated, in the same currency),
 * and theirs isn't matched with anything yet.
 */
export function canMatch(mine: { amount: number; currencyCode: string }, theirs: Pick<IncomingPayment, 'amount' | 'currencyCode'>, theirsMatched: boolean): boolean {
  return !theirsMatched && mine.currencyCode === theirs.currencyCode && Math.round(mine.amount * 100) === -Math.round(theirs.amount * 100)
}

/** The latest connection request the user sent to that person, if any. */
export type SentRequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | null

/**
 * Where a linked contact stands: connected when they link back; otherwise
 * what became of the user's request (pending, declined), else disconnected
 * (they unlinked, or the request was withdrawn).
 */
export function linkStatus(linkedBack: boolean, sentRequest: SentRequestStatus): ContactLinkStatus {
  if (linkedBack) return 'connected'
  if (sentRequest === 'pending') return 'pending'
  if (sentRequest === 'declined') return 'declined'
  return 'disconnected'
}

/**
 * The share kind a write gets: money in is always someone paying the user
 * back; money out is a split unless the user says they were paying someone
 * back. (Both kinds sync to a connected person; the kind decides what the
 * real view counts as the user's spending.)
 */
export function shareKindFor(transactionAmount: number, explicit?: 'split' | 'payment'): 'split' | 'payment' {
  if (transactionAmount > 0) return 'payment'
  return explicit ?? 'split'
}
