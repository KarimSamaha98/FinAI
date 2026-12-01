/**
 * Linked people (another Frugal user as a person): the pure rules behind a
 * shared, mirrored balance. No database here: the people store loads the
 * rows, these functions decide what counts. See docs/linked-people.md.
 *
 *   my balance with them = Σ my shares on my contact for them
 *                        − Σ their shares on their contact for me, except
 *                          those matched to one of my shares
 *
 * A payment between linked users is usually recorded on both sides: money out
 * in the payer's ledger (shared wholly with the payee: +), money in in the
 * payee's (shared wholly with the payer: −). Those two shares are equal and
 * opposite; once matched they count once (the user's own share), so both
 * balances stay exact mirrors.
 */

/** How far apart (in days) the two records of one payment can be dated and still match. */
export const MATCH_WINDOW_DAYS = 7

/** One of the user's own shares on a linked contact, with its transaction. */
export interface OwnLinkedShare {
  id: string
  contactId: string
  /** Signed like a balance. */
  amount: number
  counterpartShareId: string | null
  currencyCode: string
  date: string
  transactionAmount: number
}

/** A share a linked user made with the user, from their side (linked_incoming_shares()). */
export interface IncomingShare {
  shareId: string
  /** The user's contact for the person who made it. */
  myContactId: string
  /** Signed like *their* balance with the user. */
  amount: number
  counterpartShareId: string | null
  currencyCode: string
  date: string
  description: string
  transactionAmount: number
}

const cents = (amount: number) => Math.round(amount * 100)

/** The share is the whole transaction (a payment, or a cost paid wholly for them). */
export function isWhole(shareAmount: number, transactionAmount: number): boolean {
  return Math.abs(cents(shareAmount)) === Math.abs(cents(transactionAmount)) && cents(shareAmount) !== 0
}

function dayDiff(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000
}

/**
 * Whether two shares can be the same payment: same people, same currency,
 * both whole, equal and opposite. Checked again on every read, so a pair
 * edited out of shape simply stops counting as matched.
 */
export function canPair(own: OwnLinkedShare, incoming: IncomingShare): boolean {
  return (
    own.contactId === incoming.myContactId &&
    own.currencyCode === incoming.currencyCode &&
    cents(own.amount) + cents(incoming.amount) === 0 &&
    isWhole(own.amount, own.transactionAmount) &&
    isWhole(incoming.amount, incoming.transactionAmount)
  )
}

/**
 * The matched pairs, as own share id → incoming share id. A pair is matched
 * when either side points at the other (each user only ever writes their own
 * row) and it still fits (canPair). Each share is in one pair at most.
 */
export function matchedPairs(own: OwnLinkedShare[], incoming: IncomingShare[]): Map<string, string> {
  const ownById = new Map(own.map((s) => [s.id, s]))
  const incomingById = new Map(incoming.map((s) => [s.shareId, s]))
  const pairs = new Map<string, string>()
  const usedIncoming = new Set<string>()
  const add = (o: OwnLinkedShare | undefined, i: IncomingShare | undefined) => {
    if (!o || !i || pairs.has(o.id) || usedIncoming.has(i.shareId) || !canPair(o, i)) return
    pairs.set(o.id, i.shareId)
    usedIncoming.add(i.shareId)
  }
  for (const o of own) if (o.counterpartShareId) add(o, incomingById.get(o.counterpartShareId))
  for (const i of incoming) if (i.counterpartShareId) add(ownById.get(i.counterpartShareId), i)
  return pairs
}

/**
 * The incoming shares that move the user's balances: every one not matched
 * to one of the user's own shares, signed like the user's balance (negated).
 */
export function linkedEvents(own: OwnLinkedShare[], incoming: IncomingShare[]): { contactId: string; currencyCode: string; amount: number; date: string }[] {
  const matched = new Set(matchedPairs(own, incoming).values())
  return incoming
    .filter((i) => !matched.has(i.shareId))
    .map((i) => ({ contactId: i.myContactId, currencyCode: i.currencyCode, amount: -cents(i.amount) / 100, date: i.date }))
}

/**
 * The incoming share that records the same payment as `share`, if there's an
 * unmatched one: it fits (canPair), is dated within MATCH_WINDOW_DAYS, and
 * isn't already in a pair with another share. The closest date wins (then
 * the lowest id, so the choice is stable). null when `share` is already
 * pointed at by an incoming share, or nothing fits.
 */
export function findCounterpart(share: OwnLinkedShare, own: OwnLinkedShare[], incoming: IncomingShare[]): string | null {
  const others = own.filter((o) => o.id !== share.id)
  const pairs = matchedPairs([...others, { ...share, counterpartShareId: null }], incoming)
  // Already matched from their side: nothing to write on ours.
  if (pairs.has(share.id)) return null
  // Already in a pair, or pointed at by another of the user's shares (one pointer per share).
  const taken = new Set([...pairs.values(), ...others.flatMap((o) => (o.counterpartShareId ? [o.counterpartShareId] : []))])
  const candidates = incoming
    .filter((i) => !taken.has(i.shareId) && (!i.counterpartShareId || i.counterpartShareId === share.id) && canPair(share, i) && dayDiff(share.date, i.date) <= MATCH_WINDOW_DAYS)
    .sort((a, b) => dayDiff(share.date, a.date) - dayDiff(share.date, b.date) || a.shareId.localeCompare(b.shareId))
  return candidates[0]?.shareId ?? null
}
