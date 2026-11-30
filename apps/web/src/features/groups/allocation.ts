import { pickSharesInOrder, type PersonShareItem } from 'shared-types'

/**
 * A person's shares a payment of this sign and currency can settle (still
 * pending, the same way round), oldest first.
 */
export function payableShares(shares: PersonShareItem[], paymentAmount: number, currencyCode: string): PersonShareItem[] {
  return shares
    .filter((s) => s.currencyCode === currencyCode && !s.payment && Math.sign(s.amount) === Math.sign(paymentAmount))
    .sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description))
}

/** The shares a payment covers in full, oldest first, as many as fit. */
export function autoPick(shares: PersonShareItem[], available: number): string[] {
  const picked = pickSharesInOrder(available, shares.map((s) => s.amount))
  return shares.filter((_, i) => picked[i]).map((s) => s.shareId)
}
