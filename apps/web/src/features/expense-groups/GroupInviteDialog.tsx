import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { CheckIcon, CopyIcon, ShareIcon } from '../../components/icons'
import { copyText } from '../../lib/clipboard'
import { useGroupInviteLink } from '../../hooks/useExpenseGroups'
import { MessagePreview } from '../invite/InviteDialog'

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'

/** The link to share: /join/<token> on this site. */
export function groupJoinUrl(token: string): string {
  return `${window.location.origin}/join/${token}`
}

/** The words sent with the group's link. */
export function groupInviteMessage(groupName: string): string {
  return `I’m keeping track of what we spend for ${groupName} on Frugal. Join to add your expenses and see who owes what:`
}

/**
 * Invite people to a group: one link for the whole group, like Tricount.
 * Whoever opens it picks which member they are (or joins as someone new),
 * after signing up or logging in. The message is shown like a chat bubble;
 * Copy invite (primary) and Share… where the device has a share sheet.
 */
export function GroupInviteDialog({ groupId, groupName, onClose }: { groupId: string; groupName: string; onClose: () => void }) {
  const { invite, loading, error } = useGroupInviteLink(groupId)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState<string | null>(null)
  const message = groupInviteMessage(groupName)
  const url = invite ? groupJoinUrl(invite.token) : ''

  async function copy() {
    if (!url) return
    if (await copyText(`${message} ${url}`)) {
      setManual(null)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } else {
      setManual(url)
    }
  }

  async function share() {
    if (!url) return
    try {
      await navigator.share({ title: groupName, text: message, url })
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) await copy()
    }
  }

  return (
    <Modal open onClose={onClose} title={`Invite people to ${groupName}`} description="Anyone with the link can join the group and see its expenses." size="sm">
      <div className="invite-dialog">
        {error ? <Alert variant="error">{error}</Alert> : loading ? <Skeleton shape="block" width="100%" height="6rem" /> : <MessagePreview text={message} />}
        {manual && (
          <div className="invite-link-manual">
            <p className="add-person-hint">Your browser didn’t let us copy. Select the link and copy it yourself:</p>
            <input className="invite-link-url mono" type="text" readOnly value={manual} aria-label="Group link" autoFocus onFocus={(e) => e.currentTarget.select()} />
          </div>
        )}
        <p className="add-person-hint">People who join pick their name from the members, or join as someone new. Send it only to people in the group.</p>
      </div>
      <div className="sheet-actions">
        {canShare() && (
          <Button variant="secondary" disabled={!url} onClick={() => void share()}>
            <ShareIcon /> Share…
          </Button>
        )}
        <Button variant="primary" disabled={!url} onClick={() => void copy()}>
          {copied ? <CheckIcon /> : <CopyIcon />} {copied ? 'Copied' : 'Copy invite'}
        </Button>
      </div>
    </Modal>
  )
}
