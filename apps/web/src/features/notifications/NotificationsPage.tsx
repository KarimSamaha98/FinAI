import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { FrugalUserMatch, NotificationItem } from 'shared-types'
import { Page, PageColumn } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { BellIcon, ChevronRightIcon } from '../../components/icons'
import { apiErrorMessage, peopleApi, useNotifications } from '../../hooks/usePeople'
import { formatCurrency } from '../../lib/formatCurrency'
import { PersonInitials } from '../people/PersonInitials'
import { AcceptRequestSheet } from '../people/AddPersonSheet'

type Request = Extract<NotificationItem, { kind: 'connection_request' }>
type Update = Exclude<NotificationItem, Request>

function updateKey(u: Update): string {
  switch (u.kind) {
    case 'shared_with_you':
    case 'paid_you_back':
      return `${u.kind}-${u.shareId}`
    case 'group_added_you':
      return `${u.kind}-${u.memberId}`
    case 'group_entry':
      return `${u.kind}-${u.entryId}`
    default:
      return `${u.kind}-${u.requestId}`
  }
}

/** Who the row is about (their initials), and where it opens (null: nowhere). */
function rowTarget(u: Update): { name: string; to: string | null } {
  switch (u.kind) {
    case 'connection_answer':
      return { name: u.to.displayName, to: null }
    case 'group_added_you':
    case 'group_entry':
      // Group activity opens the group on the Shared page.
      return { name: u.by, to: `/shared?group=${u.groupId}` }
    default:
      // Connections, costs and pay-backs open the person: their balance and
      // the transactions are there, and a pay-back gets recorded there.
      return { name: u.from.displayName, to: u.contactId ? `/shared?selected=${u.contactId}` : null }
  }
}

/**
 * Notifications: one list, each row one line. Two kinds:
 * - Requests: something to answer (someone on Frugal wants to connect).
 *   They stay until answered and are the number on the rail link.
 * - Updates: something to know, nothing to do: the user accepted a request
 *   (the request's row becomes "You're now connected with …"; a declined
 *   one just goes), someone answered the user's request, split a cost with
 *   them, or paid them back (all but answers open that person), and group
 *   activity by other members: added you to a group, a cost you're in, a
 *   payment to you (these open the group). Opening this page marks them
 *   seen up to the newest one shown, which clears the rail's dot; the ones that were new keep their
 *   marker until the user leaves. The first page lists 20 updates (or every
 *   new one); "Show more" adds 20 older ones at a time, back to the start.
 */
export function NotificationsPage() {
  const { items, hasMore: firstHasMore, loading, error } = useNotifications()
  const [accepting, setAccepting] = useState<{ requestId: string; from: FrugalUserMatch } | null>(null)
  const requests = items.filter((i): i is Request => i.kind === 'connection_request')
  const firstUpdates = items.filter((i): i is Update => i.kind !== 'connection_request')

  // "Show more": older pages, appended below the first (which refreshes on
  // every write; an update on both is listed once).
  const [older, setOlder] = useState<{ updates: Update[]; hasMore: boolean } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const firstKeys = new Set(firstUpdates.map(updateKey))
  const updates = [...firstUpdates, ...(older?.updates ?? []).filter((u) => !firstKeys.has(updateKey(u)))]
  const hasMore = older ? older.hasMore : firstHasMore

  async function showMore() {
    const oldest = updates[updates.length - 1]
    if (!oldest) return
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = await peopleApi.olderNotifications(oldest.at)
      const next = page.items.filter((i): i is Update => i.kind !== 'connection_request')
      setOlder((prev) => ({ updates: [...(prev?.updates ?? []), ...next], hasMore: page.hasMore }))
    } catch (err) {
      setMoreError(apiErrorMessage(err, 'Couldn’t load older notifications. Try again.'))
    } finally {
      setLoadingMore(false)
    }
  }

  // Updates that were new when the page was opened: they keep their "New"
  // marker for this visit, while the server already counts them as seen.
  const [newKeys, setNewKeys] = useState<ReadonlySet<string>>(() => new Set())
  const marking = useRef(false)
  const unseen = firstUpdates.filter((u) => !u.seen)
  const unseenKey = unseen.map(updateKey).join(',')
  const newestUnseen = unseen.reduce<string | null>((max, u) => (max === null || u.at > max ? u.at : max), null)
  useEffect(() => {
    if (!unseenKey || !newestUnseen || marking.current) return
    marking.current = true
    setNewKeys((prev) => new Set([...prev, ...unseenKey.split(',')]))
    peopleApi
      .markNotificationsSeen(newestUnseen)
      .catch(() => {
        // Not worth an error: the dot just stays until the next visit.
      })
      .finally(() => {
        marking.current = false
      })
  }, [unseenKey, newestUnseen])

  return (
    <Page width="wide">
      <PageHeader title="Notifications" description="Requests to answer, and news from the people you’re connected with." />
      <PageColumn>
        {error && <Alert variant="error">{error}</Alert>}
        {loading ? (
          <Card>
            <SkeletonList rows={3} />
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BellIcon />}
              title="You’re all caught up"
              description="When someone on Frugal asks to connect, answers your request, splits a cost with you or pays you back, it shows up here."
            />
          </Card>
        ) : (
          // One list: requests to answer first, then updates, newest first.
          <Card flush>
            <ul className="notification-list" aria-label="Notifications">
              {requests.map((item) => (
                <RequestRow key={item.requestId} item={item} onAccept={() => setAccepting({ requestId: item.requestId, from: item.from })} />
              ))}
              {updates.map((item) => (
                <UpdateRow key={updateKey(item)} item={item} isNew={newKeys.has(updateKey(item)) || !item.seen} />
              ))}
            </ul>
            {moreError && (
              <div className="notification-more">
                <Alert variant="error">{moreError}</Alert>
              </div>
            )}
            {hasMore && (
              <div className="notification-more">
                <Button variant="ghost" loading={loadingMore} onClick={() => void showMore()}>
                  Show more
                </Button>
              </div>
            )}
          </Card>
        )}
        {accepting && <AcceptRequestSheet requestId={accepting.requestId} from={accepting.from} onClose={() => setAccepting(null)} />}
      </PageColumn>
    </Page>
  )
}

function Who({ user }: { user: FrugalUserMatch }) {
  return (
    <>
      <strong>{user.displayName}</strong> <span className="notification-item-handle">@{user.username}</span>
    </>
  )
}

function RequestRow({ item, onAccept }: { item: Request; onAccept: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decline() {
    setBusy(true)
    setError(null)
    try {
      await peopleApi.declineRequest(item.requestId)
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
      setBusy(false)
    }
  }

  return (
    <li>
      <div className="notification-item">
        <PersonInitials name={item.from.displayName} />
        <div className="notification-item-text">
          <span className="notification-item-title">
            <Who user={item.from} /> wants to connect
          </span>
          {error && <Alert variant="error">{error}</Alert>}
        </div>
        <div className="notification-item-actions">
          <Button variant="secondary" disabled={busy} onClick={() => void decline()}>
            Decline
          </Button>
          <Button variant="primary" disabled={busy} onClick={onAccept}>
            Accept
          </Button>
        </div>
      </div>
    </li>
  )
}

function UpdateRow({ item, isNew }: { item: Update; isNew: boolean }) {
  const target = rowTarget(item)
  const className = `notification-item${isNew ? ' is-new' : ''}`
  const content = (
    <>
      <span className="notification-item-dot" aria-hidden="true" />
      <PersonInitials name={target.name} />
      <div className="notification-item-text">
        <span className="notification-item-title">
          {isNew && <span className="visually-hidden">New: </span>}
          <UpdateTitle item={item} />
        </span>
      </div>
    </>
  )
  return (
    <li>
      {target.to ? (
        <Link className={`${className} notification-item--link`} to={target.to}>
          {content}
          <ChevronRightIcon />
        </Link>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  )
}

function UpdateTitle({ item }: { item: Update }) {
  switch (item.kind) {
    case 'group_added_you':
      return (
        <>
          <strong>{item.by}</strong> added you to <strong>{item.groupName}</strong>
        </>
      )
    case 'group_entry':
      return item.entryKind === 'payment' ? (
        <>
          <strong>{item.by}</strong> paid you back <strong>{formatCurrency(item.amount, item.currencyCode)}</strong> in {item.groupName}
        </>
      ) : (
        <>
          <strong>{item.by}</strong> added <strong>{item.description}</strong> to {item.groupName}
        </>
      )
    case 'connection_accepted_by_you':
      return (
        <>
          You’re now connected with <Who user={item.from} />
        </>
      )
    case 'connection_answer':
      return (
        <>
          <Who user={item.to} /> {item.viaInvite ? 'joined Frugal from your invite' : item.accepted ? 'accepted your request' : 'declined your request'}
        </>
      )
    case 'shared_with_you':
      return (
        <>
          <Who user={item.from} /> split <strong>{item.description}</strong> with you
        </>
      )
    case 'paid_you_back':
      return (
        <>
          <Who user={item.from} /> paid you back <strong>{formatCurrency(item.amount, item.currencyCode)}</strong>
        </>
      )
  }
}
