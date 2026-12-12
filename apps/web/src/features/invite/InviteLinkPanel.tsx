import { useState } from 'react'
import { useInviteLink } from '../../hooks/useInviteLink'
import { copyText } from '../../lib/clipboard'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { CheckIcon, CopyIcon, InviteIcon, ShareIcon } from '../../components/icons'
import { inviteMessage, inviteUrl } from './inviteLinks'

interface InviteLinkPanelProps {
  contactId: string
  /** What they call this person. */
  name: string
  /** The cost to mention in the shared message (e.g. the split just saved). */
  cost?: { description: string; part: string }
}

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/**
 * A person's invite link, ready to send, without showing the raw URL: a
 * compact "Invite link ready" row with Copy invite link and, where the
 * device has a share sheet (phones, Safari), Share…. The copied text says
 * what was split, then the link. Only if the browser refuses every way of
 * copying does the link appear, selectable, to copy by hand.
 */
export function InviteLinkPanel({ contactId, name, cost }: InviteLinkPanelProps) {
  const { invite, loading, error } = useInviteLink(contactId)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const url = invite ? inviteUrl(invite.token) : ''
  const text = inviteMessage(cost)

  async function copy() {
    if (await copyText(`${text} ${url}`)) {
      setManual(false)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } else {
      setManual(true)
    }
  }

  async function share() {
    try {
      await navigator.share({ title: 'Join me on Frugal', text, url })
    } catch (err) {
      // Closing the share sheet isn't an error.
      if (!(err instanceof DOMException && err.name === 'AbortError')) await copy()
    }
  }

  if (error) return <Alert variant="error">{error}</Alert>

  return (
    <div className="invite-link">
      {loading ? (
        <Skeleton shape="block" width="100%" height="52px" />
      ) : (
        <div className="invite-link-row">
          <span className="invite-link-icon" aria-hidden="true">
            <InviteIcon />
          </span>
          <span className="invite-link-text">
            <span className="invite-link-title">{copied ? 'Copied. Paste it in a message to ' + name : 'Invite link ready'}</span>
            <span className="invite-link-meta">Works once · {name} sees what you split with them</span>
          </span>
          <span className="invite-link-actions">
            <Button variant="secondary" size="sm" onClick={() => void copy()} aria-live="polite">
              {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy invite link'}
            </Button>
            {canShare() && (
              <Button variant="secondary" size="sm" onClick={() => void share()}>
                <ShareIcon /> Share…
              </Button>
            )}
          </span>
        </div>
      )}
      {manual && (
        <div className="invite-link-manual">
          <p className="add-person-hint">Your browser didn’t let us copy. Select the link and copy it yourself:</p>
          <input className="invite-link-url mono" type="text" readOnly value={url} aria-label={`Invite link for ${name}`} autoFocus onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </div>
  )
}
