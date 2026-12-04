import { useState } from 'react'
import type { Contact } from 'shared-types'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { InviteIcon } from '../../components/icons'
import { apiErrorMessage } from '../../hooks/usePeople'
import { useInviteLink } from '../../hooks/useInviteLink'
import { InviteLinkPanel } from './InviteLinkPanel'

/**
 * On the page of someone who isn't on Frugal yet: invite them. Until the
 * user asks, no link exists ("Get invite link"); after that the card shows
 * it, ready to copy or share, with a way to replace it.
 */
export function InviteCard({ contact }: { contact: Contact }) {
  const [asked, setAsked] = useState(contact.invite !== null)
  const name = contact.displayName
  return (
    <Card
      className="invite-card"
      title={`Invite ${name} to Frugal`}
      description={`${name} sees what you split with them, and once they join it stays in sync for both of you.`}
      action={asked ? <RenewLink contactId={contact.id} /> : undefined}
    >
      {asked ? (
        <InviteLinkPanel contactId={contact.id} name={name} />
      ) : (
        <Button onClick={() => setAsked(true)}>
          <InviteIcon /> Get invite link
        </Button>
      )}
    </Card>
  )
}

/** Replace the link (e.g. it went to the wrong person): the old one stops working. */
function RenewLink({ contactId }: { contactId: string }) {
  const { renew } = useInviteLink(contactId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await renew()
          } catch (err) {
            setError(apiErrorMessage(err, 'We couldn’t make a new link. Try again.'))
          } finally {
            setBusy(false)
          }
        }}
      >
        New link
      </button>
      {error && <Alert variant="error">{error}</Alert>}
    </>
  )
}
