import type { PersonShareItem } from 'shared-types'

/** One line of a person's ledger: a share they owe (+) or a payment that settled shares (−). */
export interface LedgerEntry {
  key: string
  kind: 'share' | 'payment'
  date: string
  description: string
  currencyCode: string
  /** Signed like the balance: + adds to what they owe the user, − takes it off. */
  amount: number
  /** The shares this line is about: the share itself, or every share the payment paid. */
  shares: PersonShareItem[]
}

const toCents = (value: number) => Math.round(value * 100)

/**
 * Everything with a person as one ledger, newest first: each share as +
 * (their part of a transaction), each payment as − (only what it paid of
 * their shares; the rest of that transaction is the user's own). The lines
 * add up to the balance, so a settled-up person's ledger sums to 0.
 */
export function personLedger(shares: PersonShareItem[]): { entries: LedgerEntry[]; totals: { currencyCode: string; amount: number }[] } {
  const entries: LedgerEntry[] = shares.map((share) => ({
    key: `share-${share.shareId}`,
    kind: 'share',
    date: share.date,
    description: share.description,
    currencyCode: share.currencyCode,
    amount: share.amount,
    shares: [share],
  }))

  // One line per payment transaction, however many of their shares it paid.
  const payments = new Map<string, LedgerEntry>()
  for (const share of shares) {
    if (!share.payment) continue
    const key = `payment-${share.payment.transactionId}-${share.currencyCode}`
    const entry = payments.get(key) ?? {
      key,
      kind: 'payment' as const,
      date: share.payment.date,
      description: share.payment.description || 'Untitled',
      currencyCode: share.currencyCode,
      amount: 0,
      shares: [],
    }
    entry.amount = (toCents(entry.amount) - toCents(share.amount)) / 100
    entry.shares.push(share)
    payments.set(key, entry)
  }

  const all = [...entries, ...payments.values()].sort(
    // Newest first; on the same day the payment sits above what it paid.
    (a, b) => b.date.localeCompare(a.date) || (a.kind === b.kind ? a.description.localeCompare(b.description) : a.kind === 'payment' ? -1 : 1),
  )
  const byCurrency = new Map<string, number>()
  for (const e of all) byCurrency.set(e.currencyCode, (byCurrency.get(e.currencyCode) ?? 0) + toCents(e.amount))
  const totals = [...byCurrency].map(([currencyCode, cents]) => ({ currencyCode, amount: cents / 100 }))
  return { entries: all, totals }
}
