import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Balance } from '../../components/Balance'
import { ChevronRightIcon } from '../../components/icons'
import type { BalanceSubject } from '../../lib/balance'

interface SharedRowProps {
  /** PersonInitials or GroupAvatar. */
  avatar: ReactNode
  title: ReactNode
  /** One muted line under the title: who's in a group, a person's Frugal status. */
  subtitle?: ReactNode
  /** The user's balance with them (signed, +: owed to the user); omit for no balance column. */
  balance?: { amount: number; currencyCode: string; subject: BalanceSubject }
  selected?: boolean
  archived?: boolean
  /** A link (Home) or a button (the Shared page's lists, pickers). */
  to?: string
  onClick?: () => void
}

/**
 * One person or one group in a list, the same everywhere (the Shared page,
 * Home, the "Add to a group" picker): avatar, name, one muted line, and the
 * balance at the end (the pill beside the amount) and a chevron, sized like
 * Home's account rows.
 */
export function SharedRow({ avatar, title, subtitle, balance, selected, archived, to, onClick }: SharedRowProps) {
  const className = ['shared-row', selected && 'is-selected', archived && 'is-archived'].filter(Boolean).join(' ')
  const content = (
    <>
      {avatar}
      <span className="shared-row-text">
        <span className="shared-row-title">{title}</span>
        {subtitle && <span className="shared-row-subtitle">{subtitle}</span>}
      </span>
      {balance && <Balance className="shared-row-balance" subject={balance.subject} amount={balance.amount} currencyCode={balance.currencyCode} />}
      <span className="shared-row-chevron" aria-hidden="true">
        <ChevronRightIcon />
      </span>
    </>
  )
  if (to) {
    return (
      <Link to={to} className={className}>
        {content}
      </Link>
    )
  }
  return (
    <button type="button" className={className} aria-current={selected ? 'true' : undefined} onClick={onClick}>
      {content}
    </button>
  )
}
