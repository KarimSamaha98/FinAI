import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { FrugalUserMatch, InboxItem } from 'shared-types'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { InboxIcon } from '../../components/icons'
import { apiErrorMessage, peopleApi, useInbox } from '../../hooks/usePeople'
import { formatDate } from '../../lib/formatDate'
import { PersonInitials } from '../people/PersonInitials'
import { AcceptRequestSheet } from '../people/AddPersonSheet'

/**
 * The Inbox: what's waiting on the user. For now, connection requests from
 * other Frugal users (accept or decline), and answers to the user's own
 * requests (acknowledge). Kept generic (InboxItem.kind) so other notices can
 * join later.
 */
export function InboxPage() {
  const { items, loading, error } = useInbox()
  const [accepting, setAccepting] = useState<{ requestId: string; from: FrugalUserMatch } | null>(null)

  return (
    <Page width="narrow">
      <PageHeader title="Inbox" description="Requests from people on Frugal, answers to yours, and people who joined from your invites." />
      {error && <Alert variant="error">{error}</Alert>}
      {loading ? (
        <Card>
          <SkeletonList rows={3} />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<InboxIcon />} title="Nothing waiting" description="When someone on Frugal asks to connect with you, it shows up here." />
        </Card>
      ) : (
        <Card flush>
          <ul className="inbox-list" aria-label="Inbox">
            {items.map((item) => (
              <InboxRow key={`${item.kind}-${item.requestId}`} item={item} onAccept={(from) => setAccepting({ requestId: item.requestId, from })} />
            ))}
          </ul>
        </Card>
      )}
      {accepting && <AcceptRequestSheet requestId={accepting.requestId} from={accepting.from} onClose={() => setAccepting(null)} />}
    </Page>
  )
}

function InboxRow({ item, onAccept }: { item: InboxItem; onAccept: (from: FrugalUserMatch) => void }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
      setBusy(false)
    }
  }

  const who = item.kind === 'connection_request' ? item.from : item.to
  return (
    <li className="inbox-item">
      <PersonInitials name={who.displayName} />
      <div className="inbox-item-text">
        {item.kind === 'connection_request' ? (
          <>
            <span className="inbox-item-title">
              <strong>{who.displayName}</strong> <span className="inbox-item-handle">@{who.username}</span> wants to connect
            </span>
            <span className="inbox-item-meta">You’ll each see the costs you split with the other. {formatDate(item.createdAt.slice(0, 10))}</span>
          </>
        ) : (
          <>
            <span className="inbox-item-title">
              <strong>{who.displayName}</strong> <span className="inbox-item-handle">@{who.username}</span>{' '}
              {item.viaInvite ? 'joined Frugal from your invite' : item.accepted ? 'accepted your request' : 'declined your request'}
            </span>
            <span className="inbox-item-meta">
              {item.viaInvite
                ? 'You’re connected: the costs you split with each other are in sync now.'
                : item.accepted
                  ? 'The costs you split with each other are in sync now.'
                  : 'Nothing is in sync with them.'}{' '}
              {formatDate(item.answeredAt.slice(0, 10))}
            </span>
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </div>
      <div className="inbox-item-actions">
        {item.kind === 'connection_request' ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => peopleApi.declineRequest(item.requestId))}>
              Decline
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => onAccept(item.from)}>
              Accept
            </Button>
          </>
        ) : (
          <>
            {item.accepted && (
              <Button variant="secondary" onClick={() => navigate('/shared')}>
                People
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => peopleApi.dismissAnswer(item.requestId))}>
              Acknowledge
            </Button>
          </>
        )}
      </div>
    </li>
  )
}
