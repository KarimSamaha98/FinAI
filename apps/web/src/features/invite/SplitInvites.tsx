import { formatCurrency } from '../../lib/formatCurrency'
import { InviteLinkPanel } from './InviteLinkPanel'

interface SplitInvitesProps {
  /** The people in the split who aren't on Frugal, with their part. */
  invited: { contactId: string; name: string; part: number }[]
  /** The cost just split. */
  description: string
  currencyCode: string
}

/**
 * The split wizard's last step, when the split includes people who aren't
 * on Frugal: an invite link for each, whose share message names the cost
 * and their part.
 */
export function SplitInvites({ invited, description, currencyCode }: SplitInvitesProps) {
  const what = description || 'this'
  return (
    <section className="wizard-question">
      <h2>{invited.length === 1 ? `${invited[0].name} isn’t on Frugal yet` : 'They aren’t on Frugal yet'}</h2>
      <p className="wizard-hint">
        Saved. Send {invited.length === 1 ? 'them' : 'each of them'} a link: they’ll see their share of {what} and can join in a minute. Once they do, what you split stays in sync for both of you.
      </p>
      <ul className="split-invites">
        {invited.map((p) => {
          const part = formatCurrency(p.part, currencyCode)
          return (
            <li key={p.contactId} className="split-invite">
              <span className="split-invite-name">
                {p.name} <span className="split-invite-part">· their part {part}</span>
              </span>
              <InviteLinkPanel contactId={p.contactId} name={p.name} cost={{ description: description || 'a cost', part }} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
