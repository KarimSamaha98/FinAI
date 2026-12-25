/**
 * Payments with a person recorded in Shared: the pure rules. A payment share
 * either hangs off one of the user's transactions (a payback made from
 * Transactions) or is its own record (date, currency, description on the
 * share) with the user's transaction linked to it, now or later — like a
 * group payment and its attached transaction. See
 * supabase/migrations/*_payments_without_transaction.sql.
 */

const cents = (value: string | number) => Math.round(Number(value) * 100)

/** The columns these rules read from a share row (and its transaction, when it has one). */
export interface ShareLike {
  amount: string | number
  kind: 'split' | 'payment'
  date: string | null
  currencyCode: string | null
  description: string | null
}

export interface TransactionLike {
  date: string
  currencyCode: string
  description: string
  amount: string | number
}

/** Recorded in Shared (its own record), as opposed to made from a transaction. */
export function isRecord(share: Pick<ShareLike, 'date'>): boolean {
  return share.date !== null
}

/**
 * The date, currency and description a share counts with: the record's own
 * when it was recorded in Shared (a linked transaction doesn't move it),
 * otherwise its transaction's.
 */
export function effectiveOf(share: ShareLike, transaction: TransactionLike | null): { date: string; currencyCode: string; description: string } {
  if (share.date !== null && share.currencyCode !== null) {
    return { date: share.date, currencyCode: share.currencyCode, description: share.description || transaction?.description || '' }
  }
  if (!transaction) throw new Error('A share without a transaction must be a payment recorded in Shared')
  return { date: transaction.date, currencyCode: transaction.currencyCode, description: transaction.description }
}

/**
 * A payment's share, signed like a balance: they paid the user (−, it comes
 * off what they owe) or the user paid them (+).
 */
export function paymentShareAmount(theyPaid: boolean, amount: number): number {
  return ((theyPaid ? -1 : 1) * Math.abs(cents(amount))) / 100
}

/** The user's transaction for a payment share: the other way round (they paid → money in). */
export function transactionAmountFor(shareAmount: number | string): number {
  return -cents(shareAmount) / 100
}

/** Whether a transaction is the user's side of a payment record: same currency and amount, the right direction. */
export function fitsRecord(record: { amount: number | string; currencyCode: string }, transaction: Pick<TransactionLike, 'amount' | 'currencyCode'>): boolean {
  return transaction.currencyCode === record.currencyCode && cents(transaction.amount) === -cents(record.amount)
}
