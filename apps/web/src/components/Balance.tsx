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
