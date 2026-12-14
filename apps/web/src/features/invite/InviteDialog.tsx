import { useState } from 'react'
import { useInviteLink } from '../../hooks/useInviteLink'
import { copyText } from '../../lib/clipboard'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { CheckIcon, CopyIcon, LinkIcon, ShareIcon } from '../../components/icons'
import { inviteMessage, inviteUrl, type InviteMessageInput } from './inviteLinks'

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/**
 * Copies (or shares) a person's invite: the message, then the link. Makes
 * the link on first use. `copied` flips back after a moment.
 */
function useSendInvite(contactId: string, message: string) {
  const { invite, loading, error } = useInviteLink(contactId)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState<string | null>(null)
  const url = invite ? inviteUrl(invite.token) : ''

  async function copy() {
    if (!url) return
    if (await copyText(`${message} ${url}`)) {
      setManual(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } else {
      // The browser refused every way of copying: show the link to copy by hand.
      setManual(url)
    }
  }

  async function share() {
    if (!url) return
    try {
      await navigator.share({ title: 'Join me on Frugal', text: message, url })
    } catch (err) {
      // Closing the share sheet isn't an error.
      if (!(err instanceof DOMException && err.name === 'AbortError')) await copy()
    }
  }

  return { ready: !!url, loading, error, copied, manual, copy, share }
}

interface InviteDialogProps extends InviteMessageInput {
  contactId: string
  onClose: () => void
  /** The dialog's title (defaults to "Invite <name> to Frugal"). */
  title?: string
  /** One line under the title. */
  description?: string
  /** They're on Frugal already: connect their account instead (opens the search). Omitted: not offered. */
  onConnectExisting?: () => void
}

/**
 * Invite someone who isn't on Frugal: the message as it will be sent (the
 * link shown as a chip, never the raw URL), then Copy invite, and Share…
 * where the device has a share sheet. Opened from the person page's Invite
 * button (which also offers connecting an existing Frugal account), and the
 * last step of Add person. Its size never changes: "Copied" shows in the
 * button, and only a browser that refuses to copy adds the link field.
 */
export function InviteDialog({ contactId, onClose, title, description, onConnectExisting, ...message }: InviteDialogProps) {
  const text = inviteMessage(message)
  const send = useSendInvite(contactId, text)
  return (
    <Modal open onClose={onClose} title={title ?? `Invite ${message.name} to Frugal`} description={description ?? 'They’ll see what you split with them, and can join in a minute.'} size="sm">
      <div className="invite-dialog">
        {send.error ? (
          <Alert variant="error">{send.error}</Alert>
        ) : send.loading ? (
          <Skeleton shape="block" width="100%" height="6rem" />
        ) : (
          <MessagePreview text={text} />
        )}
        {send.manual && <ManualCopy url={send.manual} name={message.name} />}
        <p className="add-person-hint">The link works once, for 30 days. Joining with it connects you with them.</p>
        {onConnectExisting && (
          <p className="add-person-hint">
            Already on Frugal?{' '}
            <button type="button" className="text-button" onClick={onConnectExisting}>
              Connect their account
            </button>
          </p>
        )}
      </div>
      <div className="sheet-actions">
        {canShare() && (
          <Button variant="secondary" disabled={!send.ready} onClick={() => void send.share()}>
            <ShareIcon /> Share…
          </Button>
        )}
        <Button variant="primary" disabled={!send.ready} onClick={() => void send.copy()}>
          {send.copied ? <CheckIcon /> : <CopyIcon />} {send.copied ? 'Copied' : 'Copy invite'}
        </Button>
      </div>
    </Modal>
  )
}

/** The message as it will be sent, like a chat bubble; the link is a chip, not the URL. */
export function MessagePreview({ text }: { text: string }) {
  return (
    <figure className="invite-message" aria-label="The message you’ll send">
      <p className="invite-message-text">{text}</p>
      <span className="invite-message-link">
        <LinkIcon /> Frugal invite link
      </span>
    </figure>
  )
}

function ManualCopy({ url, name }: { url: string; name: string }) {
  return (
    <div className="invite-link-manual">
      <p className="add-person-hint">Your browser didn’t let us copy. Select the link and copy it yourself:</p>
      <input className="invite-link-url mono" type="text" readOnly value={url} aria-label={`Invite link for ${name}`} autoFocus onFocus={(e) => e.currentTarget.select()} />
    </div>
  )
}

/**
 * One person's Copy invite button, for lists (the split wizard's last step):
 * copies their message and link; "Copied" for a moment.
 */
export function CopyInviteButton({ contactId, ...message }: InviteMessageInput & { contactId: string }) {
  const send = useSendInvite(contactId, inviteMessage(message))
  return (
    <span className="invite-copy">
      <Button variant="secondary" size="sm" disabled={!send.ready} onClick={() => void send.copy()} aria-label={send.copied ? `Invite for ${message.name} copied` : `Copy invite for ${message.name}`}>
        {send.copied ? <CheckIcon /> : <CopyIcon />} {send.copied ? 'Copied' : 'Copy invite'}
      </Button>
      {send.manual && <ManualCopy url={send.manual} name={message.name} />}
    </span>
  )
}
