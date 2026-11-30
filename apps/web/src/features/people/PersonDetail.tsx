import { useState } from 'react'
import type { PersonShareItem } from 'shared-types'
import { CheckIcon, ChevronLeftIcon, InfoIcon, LinkIcon, PencilIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Skeleton } from '../../components/Skeleton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { isFxUnavailable } from '../../lib/apiClient'
import { peopleApi, usePerson } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { SharedModal } from '../groups/SharedModal'
import { SplitWizard } from '../groups/SplitWizard'
import { personLedger, type LedgerEntry } from './personLedger'
import { PersonInitials } from './PersonInitials'
import { SettleUpWizard } from './SettleUpWizard'
import { RenameSheet } from './RenameSheet'
import { personStatus } from './peopleText'

interface PersonDetailProps {
  contactId: string
  /** Back to the list of people (phone widths, where the list and the person don't fit side by side). */
  onBack: () => void
}

/**
 * One person: the balance with them, and a ledger of everything with them:
 * their shares (+) and the payments that settled them (−), adding up to the
 * balance. The People page's right-hand panel.
 */
export function PersonDetail({ contactId, onBack }: PersonDetailProps) {
  const { person, loading, error } = usePerson(contactId)
  const [settling, setSettling] = useState(false)
  const { accounts } = useAccounts()
  // A ledger line's menu (anchored to its row), and the person's Edit menu (anchored to the button).
  const [entryMenu, setEntryMenu] = useState<{ entry: LedgerEntry; anchor: HTMLElement } | null>(null)
  // A shared transaction open as a group, or in the split wizard (optionally on Mark as paid).
  const [viewingShared, setViewingShared] = useState<string | null>(null)
  const [sharing, setSharing] = useState<{ transactionId: string; payFor?: string } | null>(null)
  const [editMenu, setEditMenu] = useState<HTMLElement | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [forgiving, setForgiving] = useState<PersonShareItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const summary = person?.summary
  const name = summary?.contact.displayName ?? ''
  const ledger = person ? personLedger(person.shares) : null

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
              {summary.net !== 0 && <span className="mono person-hero-amount">{formatCurrency(Math.abs(summary.net), summary.homeCurrencyCode)}</span>}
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
            <Card
              title="Activity"
              description={`Their share of each transaction (+) and what they paid back (−), newest first. Settled up, it adds up to zero.`}
              flush
              className="person-list"
            >
              {ledger?.entries.map((entry) => (
                <LedgerRow key={entry.key} entry={entry} name={name} onOpen={(anchor) => setEntryMenu({ entry, anchor })} />
              ))}
              {ledger?.totals.map((total) => (
                <div key={total.currencyCode} className="person-row is-static person-row--total">
                  <span className="person-row-main">
                    <span className="person-row-title">Balance{ledger.totals.length > 1 ? ` (${total.currencyCode})` : ''}</span>
                    <span className="person-row-sub">{total.amount > 0 ? `${name} owes you` : total.amount < 0 ? `You owe ${name}` : 'Settled up'}</span>
                  </span>
                  <span className="mono person-row-amount">{formatCurrency(total.amount, total.currencyCode)}</span>
                </div>
              ))}
            </Card>
          )}
        </>
      )}

      <Menu
        open={!!entryMenu}
        anchor={entryMenu?.anchor ?? null}
        onClose={() => setEntryMenu(null)}
        label={entryMenu ? `${entryMenu.entry.description} · ${formatDate(entryMenu.entry.date)}` : undefined}
        items={
          entryMenu
            ? [
                ...entryMenu.entry.shares.map((share) => ({
                  label: entryMenu.entry.shares.length > 1 ? `Open “${share.description}”` : 'Open group',
                  icon: <LinkIcon />,
                  onSelect: () => setViewingShared(share.transactionId),
                })),
                ...(entryMenu.entry.kind === 'share' && !entryMenu.entry.shares[0].payment
                  ? [{ label: 'Forgive', icon: <CheckIcon />, danger: true, onSelect: () => setForgiving(entryMenu.entry.shares[0]) }]
                  : []),
              ]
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
      {viewingShared && (
        <SharedModal
          transactionId={viewingShared}
          accounts={accounts}
          onClose={() => setViewingShared(null)}
          onEdit={() => {
            setViewingShared(null)
            setSharing({ transactionId: viewingShared })
          }}
          onMarkPaid={(payFor) => {
            setViewingShared(null)
            setSharing({ transactionId: viewingShared, payFor })
          }}
        />
      )}
      {sharing && <SplitWizard transactionId={sharing.transactionId} payFor={sharing.payFor} onClose={() => setSharing(null)} />}
    </section>
  )
}

/**
 * One ledger line: a share ("Pizza · their share · pending", +) or a payment
 * ("E-transfer from Sam · pays Pizza, Sushi", −). Opens a menu (the group,
 * and Forgive for a pending share).
 */
function LedgerRow({ entry, name, onOpen }: { entry: LedgerEntry; name: string; onOpen: (anchor: HTMLElement) => void }) {
  const sub =
    entry.kind === 'share'
      ? `${name}’s share · ${entry.shares[0].payment ? 'paid' : 'pending'}`
      : `Paid back · for ${entry.shares.map((s) => s.description).join(', ')}`
  const pending = entry.kind === 'share' && !entry.shares[0].payment
  return (
    <button type="button" className="person-row" aria-haspopup="menu" onClick={(e) => onOpen(e.currentTarget)}>
      <span className="person-row-main">
        <span className="person-row-title">{entry.description}</span>
        <span className="person-row-sub">
          {formatDate(entry.date)} · {sub}
        </span>
      </span>
      <span className={`mono person-row-amount ${entry.amount < 0 ? 'is-settled' : pending ? 'is-owed' : ''}`}>
        {entry.amount > 0 ? '+' : '−'}
        {formatCurrency(Math.abs(entry.amount), entry.currencyCode)}
      </span>
    </button>
  )
}
