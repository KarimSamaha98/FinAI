/**
 * Connected people (another Frugal user as a person): the pure rules. No
 * database here: the people store loads the rows, these decide what they
 * mean. See docs/linked-people.md.
 *
 * Only splits sync. Over a connected link the user sees the other's *split*
 * shares with them, mirrored; payments (settle up, "paid you back") stay in
 * each user's own books:
 *
 *   my balance with them = Σ my shares on my contact for them (splits and payments)
 *                        − Σ their split shares on their contact for me
 *
 * So the two balances agree once both have recorded the payments between
 * them, and differ until then — each user keeps their own books.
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
 * back.
 */
export function shareKindFor(transactionAmount: number, explicit?: 'split' | 'payment'): 'split' | 'payment' {
  if (transactionAmount > 0) return 'payment'
  return explicit ?? 'split'
}
