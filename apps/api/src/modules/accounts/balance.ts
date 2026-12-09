import { roundMoney } from '../exchange-rates/conversion.js'
import { FxUnavailableError } from '../exchange-rates/fx-unavailable.error.js'

/**
 * Account balance math, kept pure so it can be tested on its own.
 *
 * A balance is NOMINAL: the account's starting balance plus the raw `amount`
 * of each of its own transactions dated after `balance_as_of`, exactly what
 * the bank shows. Modifiers (links, transfers, splits and paybacks with
 * people, month-splits) are views computed on read in ReportingQueryService
 * and never feed in here. That's why these functions only take the account and
 * its transaction rows.
 */

/** The account fields the balance depends on. */
export interface BalanceAccount {
  currencyCode: string
  /** numeric column: a string from drizzle, a number in tests. */
  startingBalance: string | number
  balanceAsOf: string
}

/** A counting transaction (dated after balance_as_of) with its materialized home value. */
export interface CountingTx {
  date: string
  amount: number
  currencyCode: string
  convertedValue: number | null
}

/** The account's transactions that move its balance: dated strictly after balance_as_of, oldest first. */
export function countingTransactions<T extends { date: string }>(account: BalanceAccount, rows: T[]): T[] {
  return rows.filter((t) => t.date > account.balanceAsOf).sort((a, b) => a.date.localeCompare(b.date))
}

/** An account is multi-currency when any counting transaction is in a currency other than the account's. */
export function isMultiCurrency(account: BalanceAccount, counting: CountingTx[]): boolean {
  return counting.some((t) => t.currencyCode !== account.currencyCode)
}

/** Balance in the account's own currency: starting_balance + counting amounts (≤ cutoff). 0 before balance_as_of. */
export function ownBalanceAt(account: BalanceAccount, counting: CountingTx[], cutoff?: string): number {
  if (cutoff && cutoff < account.balanceAsOf) return 0
  let cents = Math.round(Number(account.startingBalance) * 100)
  for (const t of counting) {
    if (cutoff && t.date > cutoff) continue
    cents += Math.round(t.amount * 100)
  }
  return cents / 100
}

/**
 * Balance in the HOME currency for a multi-currency account: the starting
 * balance converted once (startRate) plus each counting transaction's stored
 * converted_value. A counting row with no materialized value means a past
 * conversion failed. It's surfaced as FX_UNAVAILABLE rather than silently dropped.
 */
export function homeBalanceAt(
  account: BalanceAccount,
  counting: CountingTx[],
  startRate: number,
  homeCurrencyCode: string,
  cutoff?: string,
): number {
  if (cutoff && cutoff < account.balanceAsOf) return 0
  let balance = Number(account.startingBalance) * startRate
  for (const t of counting) {
    if (cutoff && t.date > cutoff) continue
    if (t.convertedValue == null) throw FxUnavailableError.pair(t.currencyCode, homeCurrencyCode, t.date)
    balance += t.convertedValue
  }
  return roundMoney(balance)
}

/** Net worth = every account balance + every balance with people, each already in home currency. */
export function netWorthTotals(accountHomeBalances: number[], peopleHomeBalances: number[]) {
  const accountsTotal = roundMoney(accountHomeBalances.reduce((sum, b) => sum + b, 0))
  const peopleTotal = roundMoney(peopleHomeBalances.reduce((sum, b) => sum + b, 0))
  return { accountsTotal, peopleTotal, total: roundMoney(accountsTotal + peopleTotal) }
}
