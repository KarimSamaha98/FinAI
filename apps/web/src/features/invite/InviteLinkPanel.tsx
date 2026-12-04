import { useState } from 'react'
import { useInviteLink } from '../../hooks/useInviteLink'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { CheckIcon, CopyIcon, ShareIcon } from '../../components/icons'
import { inviteMessage, inviteUrl } from './pendingInvite'

interface InviteLinkPanelProps {
  contactId: string
  /** What they call this person. */
  name: string
  /** The cost to mention in the shared message (e.g. the split just saved). */
  cost?: { description: string; part: string }
}

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/**
 * A person's invite link to Frugal, ready to send: the link (selectable),
 * Copy link, and Share… where the device has a share sheet (phones, Safari).
 * The shared text says what was split. The link works once; whoever uses it
 * sees what the user split with this person and is connected on joining.
 */
export function InviteLinkPanel({ contactId, name, cost }: InviteLinkPanelProps) {
  const { invite, loading, error } = useInviteLink(contactId)
  const [copied, setCopied] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const url = invite ? inviteUrl(invite.token) : ''
  const text = inviteMessage(cost)

  async function copy() {
    setShareError(null)
    try {
      await navigator.clipboard.writeText(`${text} ${url}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setShareError('Your browser blocked copying. Select the link and copy it yourself.')
    }
  }

  async function share() {
    setShareError(null)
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
        <Skeleton shape="block" width="100%" height="36px" />
      ) : (
        <div className="invite-link-row">
          <input className="invite-link-url mono" type="text" readOnly value={url} aria-label={`Invite link for ${name}`} onFocus={(e) => e.currentTarget.select()} />
          <Button variant="secondary" onClick={() => void copy()}>
            {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy link'}
          </Button>
          {canShare() && (
            <Button variant="secondary" onClick={() => void share()}>
              <ShareIcon /> Share…
            </Button>
          )}
        </div>
      )}
      {shareError && <Alert variant="error">{shareError}</Alert>}
      <p className="add-person-hint">
        Anyone with this link sees what you split with {name}, and joining with it connects you. It works once.
      </p>
    </div>
  )
}
