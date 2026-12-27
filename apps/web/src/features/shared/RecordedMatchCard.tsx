import type { PaymentMatch } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { PersonInitials } from '../people/PersonInitials'
import { GroupAvatar } from '../expense-groups/GroupDetail'

interface RecordedMatchCardProps {
  match: PaymentMatch
  /** The person's name (a match with a person; a group's carries its own). */
  contactName: string
  /** The user's transaction is money in. */
  incoming: boolean
  checked: boolean
  onSelect: () => void
}

/**
 * Something already recorded in Shared that's the same money as the user's
 * transaction (a "recommended link"), said the same way everywhere: a cost
 * the user paid, or who paid whom; with whom or in which group; who
 * recorded it; when.
 */
export function RecordedMatchCard({ match: m, contactName, incoming, checked, onSelect }: RecordedMatchCardProps) {
  const other = m.group ? m.group.otherName : contactName
  const title = m.kind === 'cost' ? m.description : incoming ? `${other} paid you` : `You paid ${other}`
  const detail = [
    m.group ? m.group.groupName : `With ${other}`,
    m.kind === 'cost' ? 'You paid' : m.description !== 'Payment' ? m.description : null,
    m.mine ? 'Recorded by you' : `Recorded by ${other}`,
    formatDate(m.date),
    formatCurrency(Math.abs(m.transactionAmount), m.currencyCode),
    m.likely ? null : 'a while apart',
  ]
  return (
    <button type="button" role="radio" aria-checked={checked} className={`option-card option-card--person${checked ? ' is-selected' : ''}`} onClick={onSelect}>
      {m.group ? <GroupAvatar /> : <PersonInitials name={other} />}
      <span className="option-card-text">
        <span className="option-card-title">{title}</span>
        <span className="option-card-detail">{detail.filter(Boolean).join(' · ')}</span>
      </span>
    </button>
  )
}
