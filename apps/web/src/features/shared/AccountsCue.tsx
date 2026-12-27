import { LinkIcon, UnlinkIcon } from '../../components/icons'
import { accountsSummary, type AccountsSide } from './accountsStatus'

interface AccountsCueProps {
  /** Everyone on it who could have their own transaction behind it. */
  sides: AccountsSide[]
  className?: string
}

/**
 * Whether something shared is in everyone's accounts, at the top of every
 * popup in Shared (RecordView), always an icon and the label: a link in the
 * accent once everyone who can has linked theirs, a muted link when only
 * some have, a muted broken link when no one has. Cards don't carry it: they
 * only show LinkCue, when there's something for the user to do.
 */
export function AccountsCue({ sides, className }: AccountsCueProps) {
  const summary = accountsSummary(sides)
  return (
    <span className={['txn-meta-note', `is-${summary.tone}`, className].filter(Boolean).join(' ')}>
      {summary.tone === 'none' ? <UnlinkIcon /> : <LinkIcon />}
      {summary.label}
    </span>
  )
}

/** What a LinkCue says, for a card's accessible name. */
export const LINK_CUE_LABEL = 'Link your transaction'

/**
 * The only cue on a card in Shared (a person's page, a group): the user can
 * put their own transaction behind it and hasn't yet (canLink). Everything
 * else about whose accounts it's in is in the popup the card opens.
 */
export function LinkCue() {
  return (
    <span className="txn-meta-note is-action">
      <LinkIcon />
      {LINK_CUE_LABEL}
    </span>
  )
}
