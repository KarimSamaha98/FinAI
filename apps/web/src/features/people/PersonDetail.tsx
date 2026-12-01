import { Fragment, useState } from 'react'
import type { DisplayRow } from 'shared-types'
import { ChevronLeftIcon, InfoIcon, LinkIcon, PencilIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { SkeletonList } from '../../components/Skeleton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { formatCurrency } from '../../lib/formatCurrency'
import { isFxUnavailable } from '../../lib/apiClient'
import { peopleApi, usePerson } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { useCategories } from '../../hooks/useCategories'
import { TransactionDayHeader, TransactionRow } from '../accounts/TransactionRow'
import { SharedModal } from '../groups/SharedModal'
import { SplitWizard } from '../groups/SplitWizard'
import { PersonInitials } from './PersonInitials'
import { SettleUpWizard } from './SettleUpWizard'
import { RenameSheet } from './RenameSheet'
import { balancesDetail, personStatus } from './peopleText'

interface PersonDetailProps {
  contactId: string
  /** Back to the list of people (phone widths, where the list and the person don't fit side by side). */
  onBack: () => void
}

/**
 * One person: the balance with them, then every transaction with them in
 * full, under day headers like Transactions: each expense shared with them
 * and each payment that paid them back. A card opens the shared transaction
 * as a group (who paid, how it's split, what's still pending). The People
 * page's right-hand panel.
 */
export function PersonDetail({ contactId, onBack }: PersonDetailProps) {
  const { person, loading, error } = usePerson(contactId)
  const { accounts } = useAccounts()
  const { categories } = useCategories()
  const [settling, setSettling] = useState(false)
  // A payment that paid several shared transactions: pick which one to open.
  const [paymentMenu, setPaymentMenu] = useState<{ row: DisplayRow; anchor: HTMLElement } | null>(null)
  // A shared transaction open as a group, or in the split wizard (optionally on Mark as paid).
  const [viewingShared, setViewingShared] = useState<string | null>(null)
  const [sharing, setSharing] = useState<{ transactionId: string; payFor?: string } | null>(null)
  const [editMenu, setEditMenu] = useState<HTMLElement | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const summary = person?.summary
  const name = summary?.contact.displayName ?? ''
  const rows = person?.transactions ?? []

  /** What a shared transaction is called, for the payment menu. */
  const describe = (transactionId: string) =>
    rows.find((r) => r.sourceTransactionIds[0] === transactionId)?.description || person?.shares.find((s) => s.transactionId === transactionId)?.description || 'Shared transaction'

  function open(row: DisplayRow, anchor: HTMLElement) {
    const shared = row.people?.splitTransactionIds ?? []
    if (row.people?.role === 'payment' && shared.length > 1) setPaymentMenu({ row, anchor })
    else setViewingShared(shared[0] ?? row.sourceTransactionIds[0])
  }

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
  const detail = summary ? balancesDetail(summary) : null

  return (
    <section className="person-detail" aria-label={name || 'Person'}>
      {back}
      {error && <Alert variant="error">{error}</Alert>}
      {loading && (
        <Card>
          <SkeletonList rows={4} />
        </Card>
      )}

      {summary && person && status && (
        <>
          <Card className="person-hero">
            <PersonInitials name={name} size="lg" />
            <div className="person-hero-text">
              <h2 className="person-hero-name">{name}</h2>
              <span className={`person-status is-${status.tone}`}>{status.label}</span>
              {summary.net !== 0 && <span className="mono person-hero-amount">{formatCurrency(Math.abs(summary.net), summary.homeCurrencyCode)}</span>}
              {detail && <span className="person-hero-detail">{detail}</span>}
            </div>
            <div className="person-hero-actions">
              <Button variant="secondary" aria-haspopup="menu" onClick={(e) => setEditMenu(e.currentTarget)}>
                Edit
              </Button>
              {summary.balances.length > 0 && (
                <Button variant="primary" onClick={() => setSettling(true)}>
                  Settle up
                </Button>
              )}
            </div>
          </Card>

          {rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={<PeopleIcon />}
                title={`Nothing with ${name} yet`}
                description="Open a transaction in Transactions and choose “Split with people” to share it with them."
              />
            </Card>
          ) : (
            <ul className="txn-list" aria-label={`Transactions with ${name}`}>
              {rows.map((row, index) => (
                <Fragment key={row.sourceTransactionIds[0]}>
                  {(index === 0 || rows[index - 1].date !== row.date) && <TransactionDayHeader date={row.date} />}
                  <TransactionRow row={row} categories={categories} accounts={accounts} showAccount={accounts.length > 1} showDate={false} onClick={(anchor) => open(row, anchor)} />
                </Fragment>
              ))}
            </ul>
          )}
        </>
      )}

      <Menu
        open={!!paymentMenu}
        anchor={paymentMenu?.anchor ?? null}
        onClose={() => setPaymentMenu(null)}
        label={paymentMenu ? `${paymentMenu.row.description || 'Payment'} paid back` : undefined}
        items={(paymentMenu?.row.people?.splitTransactionIds ?? []).map((id) => ({
          label: `Open “${describe(id)}”`,
          icon: <LinkIcon />,
          onSelect: () => setViewingShared(id),
        }))}
      />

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
