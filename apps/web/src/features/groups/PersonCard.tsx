import type { ReactNode } from 'react'
import { formatCurrency } from '../../lib/formatCurrency'
import { PersonInitials } from '../people/PersonInitials'

interface PersonCardProps {
  name: string
  /** The user's own card: "You" in the circle. */
  isMe?: boolean
  /** Under the name: "Your share", "Their share". */
  status: string
  /** Their part, in the card's corner. */
  amount: number
  currencyCode: string
  /** Inline control beside the amount (the split's amount or % field, Include me). */
  control?: ReactNode
}

/** One person's part in the split editor: initials, name, their part, and its field. */
export function PersonCard({ name, isMe = false, status, amount, currencyCode, control }: PersonCardProps) {
  return (
    <li className="person-card">
      <div className="person-card-head">
        {isMe ? (
          <span className="avatar avatar-fallback person-initials" aria-hidden="true">
            You
          </span>
        ) : (
          <PersonInitials name={name} />
        )}
        <span className="person-card-main">
          <span className="person-card-name">{name}</span>
          <span className="person-card-status">{status}</span>
        </span>
        {control}
        <span className="person-card-amount mono">{formatCurrency(amount, currencyCode)}</span>
      </div>
    </li>
  )
}
