import { formatCurrency } from '../../lib/formatCurrency'
import { PersonInitials } from '../people/PersonInitials'
import { CopyInviteButton, MessagePreview } from './InviteDialog'
import { inviteMessage } from './inviteLinks'

interface SplitInvitesProps {
  /** The people in the split who aren't on Frugal, with their part. */
  invited: { contactId: string; name: string; part: number }[]
  /** The cost just split. */
  description: string
  /** Its whole amount. */
  total: number
  currencyCode: string
}

/**
 * The split wizard's last step, when the split includes people who aren't
 * on Frugal: one row per person (their part, and Copy invite), with the
 * message they'll get shown once above.
 */
export function SplitInvites({ invited, description, total, currencyCode }: SplitInvitesProps) {
  const cost = (part: number) => ({ description, total, part, currencyCode })
  return (
    <section className="wizard-question">
      <h2>{invited.length === 1 ? `Invite ${invited[0].name} to Frugal` : 'Invite them to Frugal'}</h2>
      <p className="wizard-hint">Saved. {invited.length === 1 ? `${invited[0].name} isn’t` : 'They aren’t'} on Frugal yet: send an invite so they see their part and can join in a minute.</p>
      <MessagePreview text={inviteMessage({ name: invited[0].name, cost: cost(invited[0].part) })} />
      <ul className="split-invites">
        {invited.map((p) => (
          <li key={p.contactId} className="split-invite">
            <PersonInitials name={p.name} />
            <span className="split-invite-text">
              <span className="split-invite-name">{p.name}</span>
              <span className="split-invite-part">Their part {formatCurrency(Math.abs(p.part), currencyCode)}</span>
            </span>
            <CopyInviteButton contactId={p.contactId} name={p.name} cost={cost(p.part)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
