import { LinkIcon } from '../../components/icons'
import { accountsSummary, type AccountsSide } from './accountsStatus'

interface AccountsCueProps {
  /** Everyone on it who could have their own transaction behind it. */
  sides: AccountsSide[]
  className?: string
}

/**
 * Whether something shared is in everyone's accounts, drawn the same way on
 * every card (Transactions, a person's page, a group) and at the top of every
 * popup: a link icon in the accent once everyone who can has linked theirs,
 * a muted link icon when only some have, plain muted text when no one has.
 * Renders nothing when no one on it can link (everyone off Frugal).
 */
export function AccountsCue({ sides, className }: AccountsCueProps) {
  const summary = accountsSummary(sides)
  if (!summary) return null
  return (
    <span className={['txn-meta-note', `is-${summary.tone}`, className].filter(Boolean).join(' ')}>
      {summary.tone !== 'none' && <LinkIcon />}
      {summary.label}
    </span>
  )
}
