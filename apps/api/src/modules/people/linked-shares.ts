/**
 * Connected people (another Frugal user as a person): the pure rules for
 * where a link stands. Since people became two-member ledgers
 * (direct-ledger.ts), connected people simply share one ledger: there's no
 * mirroring or matching left to decide. See docs/linked-people.md.
 */
import type { ContactLinkStatus } from 'shared-types'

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
