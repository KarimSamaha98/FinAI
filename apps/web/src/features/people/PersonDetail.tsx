import { useState } from 'react'
import type { PersonShareItem } from 'shared-types'
import { CheckIcon, ChevronLeftIcon, InfoIcon, PencilIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Skeleton } from '../../components/Skeleton'
import { PrivateAmount } from '../../components/PrivateAmount'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { isFxUnavailable } from '../../lib/apiClient'
import { usePrivacy } from '../../context/PrivacyContext'
import { peopleApi, usePerson } from '../../hooks/usePeople'
import { PersonInitials } from './PersonInitials'
import { SettleUpWizard } from './SettleUpWizard'
import { RenameSheet } from './RenameSheet'
import { personStatus } from './peopleText'

interface PersonDetailProps {
  contactId: string
  /** Back to the list of people (phone widths, where the list and the person don't fit side by side). */
  onBack: () => void
}

/** One person: the balance with them, and every transaction they share. The People page's right-hand panel. */
export function PersonDetail({ contactId, onBack }: PersonDetailProps) {
  const { person, loading, error } = usePerson(contactId)
  const { hidden } = usePrivacy()
  const [settling, setSettling] = useState(false)
  // A pending share's menu (anchored to its row), and the person's Edit menu (anchored to the button).
  const [shareMenu, setShareMenu] = useState<{ share: PersonShareItem; anchor: HTMLElement } | null>(null)
  const [editMenu, setEditMenu] = useState<HTMLElement | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [forgiving, setForgiving] = useState<PersonShareItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const summary = person?.summary
  const name = summary?.contact.displayName ?? ''


  const back = (
    <button type="button" className="text-button person-detail-back" onClick={onBack}>
      <ChevronLeftIcon /> People
    </button>
  )

  if (isFxUnavailable(error)) {
    return (
      <section className="person-detail">
        {back}
        <Card>
          <EmptyState tone="error" icon={<InfoIcon />} title="Fetching data failed" description="We couldn’t fetch exchange rates, so these totals can’t be shown right now." />
        </Card>
      </section>
    )
  }

  const status = summary ? personStatus(summary) : null

  return (
    <section className="person-detail" aria-label={name || 'Person'}>
      {back}
      {error && <Alert variant="error">{error}</Alert>}
      {loading && <Skeleton shape="block" width="100%" height="12rem" />}

      {summary && person && status && (
        <>
          <Card className="person-hero">
            <PersonInitials name={name} size="lg" />
            <div className="person-hero-text">
              <h2 className="person-hero-name">{name}</h2>
              <span className={`person-status is-${status.tone}`}>{status.label}</span>
              {summary.net !== 0 && <PrivateAmount amount={Math.abs(summary.net)} currencyCode={summary.homeCurrencyCode} className="mono person-hero-amount" />}
            </div>
            <div className="person-hero-actions">
              <Button variant="secondary" aria-haspopup="menu" onClick={(e) => setEditMenu(e.currentTarget)}>
                Edit
              </Button>
              {summary.balances.length > 0 && (
                <Button variant="tinted" onClick={() => setSettling(true)}>
                  Settle up
                </Button>
              )}
            </div>
          </Card>

          {person.shares.length === 0 ? (
            <Card>
              <EmptyState
                icon={<PeopleIcon />}
                title={`Nothing with ${name} yet`}
                description="Open a transaction in Transactions and choose “Split with people” to share it with them."
              />
            </Card>
          ) : (
            <Card title="Activity" description="Each transaction you share with them, newest first." flush className="person-list">
              {person.shares.map((share) => (
                <ShareRow
                  key={share.shareId}
                  share={share}
                  hidden={hidden}
                  // Something to do: forgive what's still pending.
                  onOpen={share.outstanding !== 0 ? (anchor) => setShareMenu({ share, anchor }) : null}
                />
              ))}
            </Card>
          )}
        </>
      )}

      <Menu
        open={!!shareMenu}
        anchor={shareMenu?.anchor ?? null}
        onClose={() => setShareMenu(null)}
        label={shareMenu ? `${shareMenu.share.description} · ${formatDate(shareMenu.share.date)}` : undefined}
        items={
          shareMenu
            ? [{ label: shareMenu.share.amount > 0 ? 'Forgive' : 'Keep it', icon: <CheckIcon />, danger: true, onSelect: () => setForgiving(shareMenu.share) }]
            : []
        }
      />
      <ConfirmDialog
        open={!!forgiving}
        onClose={() => setForgiving(null)}
        title={forgiving && forgiving.amount > 0 ? `Forgive ${name}’s share?` : `Keep what you owe ${name}?`}
        confirmLabel={forgiving && forgiving.amount > 0 ? 'Forgive share' : 'Keep it'}
        onConfirm={() => (forgiving ? peopleApi.forgive(contactId, forgiving.shareId) : undefined)}
      >
        {forgiving && (
          <p>
            {forgiving.amount > 0 ? `${name} won’t owe you ` : 'You won’t owe '}
            <strong>{formatCurrency(Math.abs(forgiving.outstanding), forgiving.currencyCode)}</strong>
            {forgiving.amount > 0 ? '' : ` to ${name}`} for “{forgiving.description}” any more. The share comes off that transaction, so its full amount counts as yours.
          </p>
        )}
      </ConfirmDialog>

      <Menu
        open={!!editMenu}
        anchor={editMenu}
        onClose={() => setEditMenu(null)}
        aria-label={`Edit ${name}`}
        items={[
          { label: 'Rename', icon: <PencilIcon />, onSelect: () => setRenaming(true) },
          { label: 'Delete', icon: <TrashIcon />, danger: true, onSelect: () => setDeleting(true) },
        ]}
      />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete ${name}?`}
        confirmLabel="Delete person"
        onConfirm={async () => {
          await peopleApi.deleteContact(contactId)
          onBack()
        }}
      >
        <p>
          {person && person.shares.length > 0
            ? `${name} still has a share in ${person.shares.length === 1 ? 'a transaction' : `${person.shares.length} transactions`}. Take them off those first; deleting will be refused until then.`
            : `${name} will be removed from your people.`}
        </p>
      </ConfirmDialog>
      {renaming && <RenameSheet contactId={contactId} name={name} onClose={() => setRenaming(false)} />}
      {settling && summary && <SettleUpWizard summary={summary} onClose={() => setSettling(false)} />}
    </section>
  )
}

/** Where a person's share stands, in words. */
function statusText(share: PersonShareItem, name: string): string {
  if (share.payment) return share.amount > 0 ? `${name} paid · ${share.payment.description || 'Untitled'}` : `You paid · ${share.payment.description || 'Untitled'}`
  return share.amount > 0 ? 'Pending' : 'You owe it'
}

/**
 * One line per share: what, when, where it stands, and what's still pending
 * (+ they owe the user, − the user owes them); settled ones show the share.
 */
function ShareRow({ share, hidden, onOpen }: { share: PersonShareItem; hidden: boolean; onOpen: ((anchor: HTMLElement) => void) | null }) {
  const open = share.outstanding !== 0
  const shown = open ? share.outstanding : share.amount
  const content = (
    <>
      <span className="person-row-main">
        <span className="person-row-title">{share.description}</span>
        <span className="person-row-sub">
          {formatDate(share.date)} · {statusText(share, 'They')}
        </span>
      </span>
      <span className={`mono person-row-amount ${open ? (shown > 0 ? 'is-owed' : 'is-owe') : 'is-settled'}`}>
        {open ? (shown > 0 ? '+' : '−') : ''}
        {hidden ? '••••' : formatCurrency(Math.abs(shown), share.currencyCode)}
      </span>
    </>
  )
  return onOpen ? (
    <button type="button" className="person-row" aria-haspopup="menu" onClick={(e) => onOpen(e.currentTarget)}>
      {content}
    </button>
  ) : (
    <div className="person-row is-static">{content}</div>
  )
}
