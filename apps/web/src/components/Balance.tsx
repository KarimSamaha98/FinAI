import type { ReactNode } from 'react'
import { PrivateAmount } from './PrivateAmount'
import { formatCurrency } from '../lib/formatCurrency'
import { balanceStatus, type BalanceSubject, type BalanceTone } from '../lib/balance'

/**
 * Who owes whom, everywhere it shows (Shared, Groups, Home, invites): one
 * rule, so a balance reads the same on every screen.
 *
 * - The **status** ("Owes you", "You owe", "Settled up") is always a pill,
 *   and the pill alone carries the colour: tint for money coming to the
 *   user, coral for money they owe, grey when settled.
 * - The **amount** is always plain text, never coloured and never signed:
 *   the pill already says which way it goes.
 *
 * The words and tones live in lib/balance.ts.
 */
interface StatusPillProps {
  tone: BalanceTone
  children: ReactNode
  className?: string
}

/** The status of a balance (or what an entry means for the user), as a pill. */
export function StatusPill({ tone, children, className }: StatusPillProps) {
  return <span className={['status-pill', `is-${tone}`, className].filter(Boolean).join(' ')}>{children}</span>
}

export type BalanceAmountSize = 'sm' | 'md' | 'lg'

interface BalanceAmountProps {
  /** Signed or not: only the size is shown (the pill says which way). */
  amount: number
  currencyCode: string
  size?: BalanceAmountSize
  /** Balances hide in privacy mode (the default); what an expense meant for the user doesn't. */
  private?: boolean
  className?: string
}

/** A balance's amount: plain, uncoloured, unsigned. */
export function BalanceAmount({ amount, currencyCode, size = 'md', private: isPrivate = true, className }: BalanceAmountProps) {
  const cls = ['mono', 'balance-amount', `is-${size}`, className].filter(Boolean).join(' ')
  if (!isPrivate) return <span className={cls}>{formatCurrency(Math.abs(amount), currencyCode)}</span>
  return <PrivateAmount className={cls} amount={Math.abs(amount)} currencyCode={currencyCode} />
}

interface BalanceProps {
  /** Signed (+: owed to the user / the member). */
  amount: number
  currencyCode: string
  subject: BalanceSubject
  size?: BalanceAmountSize
  /** Stack the amount under the pill (heroes) instead of beside it. */
  stacked?: boolean
  className?: string
}

/** A pill and its amount together (no amount when settled). */
export function Balance({ amount, currencyCode, subject, size = 'md', stacked = false, className }: BalanceProps) {
  const { tone, label } = balanceStatus(amount, subject)
  return (
    <span className={['balance', stacked && 'is-stacked', className].filter(Boolean).join(' ')}>
      <StatusPill tone={tone}>{label}</StatusPill>
      {tone !== 'settled' && <BalanceAmount amount={amount} currencyCode={currencyCode} size={size} />}
    </span>
  )
}

interface OtherCurrenciesProps {
  /** The balance per currency (signed, +: owed to the user). */
  balances: { currencyCode: string; amount: number }[]
  /** The currency the main figure is in. */
  homeCurrencyCode: string
  className?: string
}

/**
 * Under a balance in the home currency, the same balance in the currencies
 * it's really in: "or €470.00" ("or €470.00 + US$15.00"). Shown only when
 * more than the home currency is involved. Privacy mode masks the amounts,
 * never the line, so the page doesn't change size. An amount the other way
 * from the main balance gets a minus.
 */
export function OtherCurrencies({ balances, homeCurrencyCode, className }: OtherCurrenciesProps) {
  if (balances.length === 0 || (balances.length === 1 && balances[0].currencyCode === homeCurrencyCode)) return null
  const overall = Math.sign(balances.reduce((sum, b) => sum + b.amount, 0)) || 1
  return (
    <span className={className}>
      or{' '}
      {balances.map((b, i) => (
        <span key={b.currencyCode}>
          {i > 0 && ' + '}
          {Math.sign(b.amount) === -overall && '−'}
          <PrivateAmount amount={Math.abs(b.amount)} currencyCode={b.currencyCode} />
        </span>
      ))}
    </span>
  )
}
