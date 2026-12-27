import { Fragment, useState } from 'react'
import type { LinkedPaymentItem, LinkedShareItem, PersonShareItem } from 'shared-types'
import { ChevronLeftIcon, InfoIcon, InviteIcon, LinkIcon, MoreIcon, PencilIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import { Badge } from '../../components/Badge'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { SkeletonList } from '../../components/Skeleton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { isFxUnavailable } from '../../lib/apiClient'
import { peopleApi, usePerson } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { useCategories } from '../../hooks/useCategories'
import { TransactionDayHeader, TransactionRow } from '../accounts/TransactionRow'
import { SharedModal } from '../groups/SharedModal'
import { PersonInitials } from './PersonInitials'
import { SettleUpWizard } from './SettleUpWizard'
import { RenameSheet } from './RenameSheet'
import { LinkPersonSheet } from './AddPersonSheet'
import { LinkedShareModal, LinkedShareRow } from './LinkedShareRow'
import { LinkedPaymentRow, PaymentCard } from './LinkedPaymentRow'
import { PaymentRecordModal } from './PaymentRecordModal'
import { formatCurrency } from '../../lib/formatCurrency'
import { accountsSummary } from '../shared/accountsStatus'
import { InviteDialog } from '../invite/InviteDialog'
import { linkStatusText } from './peopleText'
import { Balance, OtherCurrencies } from '../../components/Balance'

interface PersonDetailProps {
  contactId: string
  /** Back to the list of people (phone widths, where the list and the person don't fit side by side). */
  onBack: () => void
}

/**
 * One person: the balance with them, then every transaction with them in
 * full, under day headers like Transactions: each expense shared with them
 * and each time they paid you back. The balance is simply the sum. A card
 * opens the transaction as a group (who paid, how it's split). The People
 * page's right-hand panel.
 */
export function PersonDetail({ contactId, onBack }: PersonDetailProps) {
  const { person, loading, error } = usePerson(contactId)
  const { accounts } = useAccounts()
  const { categories } = useCategories()
  const [settling, setSettling] = useState(false)
  // A transaction with them, open as a group (who paid, how it's split).
  const [viewingShared, setViewingShared] = useState<string | null>(null)
  // A cost they split with you, open read-only (who paid, how it's split).
  const [viewingTheirs, setViewingTheirs] = useState<LinkedShareItem | null>(null)
  // A payment the user recorded here (with or without their transaction).
  const [viewingRecord, setViewingRecord] = useState<string | null>(null)
  const [editMenu, setEditMenu] = useState<HTMLElement | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [linking, setLinking] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  // Someone not on Frugal: the invite dialog.
  const [inviting, setInviting] = useState(false)

  const summary = person?.summary
  const name = summary?.contact.displayName ?? ''
  const rows = person?.transactions ?? []
  const link = summary?.contact.link ?? null
  const linkedShares = person?.linkedShares ?? []
  const linkedPayments = person?.linkedPayments ?? []
  const linkText = link ? linkStatusText(link, name) : null
  // Once connected everything syncs, so only paybacks get a note: whether both of you have a
  // transaction for it (confirmed) or only you do. (Theirs that only they recorded are their own cards.)
  const shareByTransaction = new Map((person?.shares ?? []).flatMap((s) => (s.transactionId ? [[s.transactionId, s] as const] : [])))
  // Payments recorded here without a transaction of the user's: their own cards ("Not in your accounts").
  const records = (person?.shares ?? []).filter((s) => s.transactionId === null && s.kind === 'payment')
  const noteFor = (transactionId: string): { label: string; tone: 'sync' | 'local' } | undefined => {
    const share = shareByTransaction.get(transactionId)
    return share?.kind === 'payment' ? (paymentCue(share, name, link?.status === 'connected') ?? undefined) : undefined
  }
  // One list, newest first, under day headers: your transactions with them and (connected) the costs they split with you.
  type Entry = { date: string; key: string } & ({ own: (typeof rows)[number] } | { theirs: LinkedShareItem } | { theirPayment: LinkedPaymentItem } | { record: PersonShareItem })
  const entries: Entry[] = [
    ...rows.map((row) => ({ date: row.date, key: row.sourceTransactionIds[0], own: row })),
    ...records.map((item) => ({ date: item.date, key: `record-${item.shareId}`, record: item })),
    ...linkedShares.map((item) => ({ date: item.date, key: `theirs-${item.shareId}`, theirs: item })),
    ...linkedPayments.map((item) => ({ date: item.date, key: `paid-${item.shareId}`, theirPayment: item })),
  ].sort((a, b) => b.date.localeCompare(a.date))

  const back = (
    <button type="button" className="text-button person-detail-back" onClick={onBack}>
      <ChevronLeftIcon /> Shared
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


  return (
    <section className="person-detail" aria-label={name || 'Person'}>
      {back}
      {error && <Alert variant="error">{error}</Alert>}
      {loading && (
        <Card>
          <SkeletonList rows={4} />
        </Card>
      )}

      {summary && person && (
        <>
          <Card className="person-hero">
            <PersonInitials name={name} size="lg" />
            <div className="person-hero-text">
              <h2 className="person-hero-name">
                {name}
                {link && linkText && (
                  <Badge variant={link.status === 'connected' ? 'accent' : 'neutral'} className="person-link-badge" title={`@${link.username} on Frugal`}>
                    <LinkIcon /> {linkText.badge}
                  </Badge>
                )}
              </h2>
              {link && <span className="person-hero-handle">@{link.username}</span>}
              <Balance subject="person" amount={summary.net} currencyCode={summary.homeCurrencyCode} size="lg" stacked />
              <OtherCurrencies className="person-hero-detail" balances={summary.balances} homeCurrencyCode={summary.homeCurrencyCode} />
            </div>
            <IconButton
              className="person-hero-more"
              variant="plain"
              label={`More actions for ${name}`}
              icon={<MoreIcon />}
              aria-haspopup="menu"
              onClick={(e) => setEditMenu(e.currentTarget)}
            />
            <div className="person-hero-actions">
              {!link && (
                <Button variant="secondary" onClick={() => setInviting(true)}>
                  <InviteIcon /> Invite
                </Button>
              )}
              <Button variant="primary" onClick={() => setSettling(true)}>
                Record payment
              </Button>
            </div>
          </Card>

          {linkText && <p className="person-link-note">{linkText.note}</p>}

          {entries.length === 0 ? (
            <Card>
              <EmptyState
                icon={<PeopleIcon />}
                title={`Nothing with ${name} yet`}
                description={
                  link
                    ? `Open a transaction in Transactions and choose Shared… → Split with people to share it with them, or record a payment here. What ${name} splits with you shows up here too once you’re connected.`
                    : 'Open a transaction in Transactions and choose Shared… → Split with people to share it with them, or record a payment here.'
                }
              />
            </Card>
          ) : (
            <ul className="txn-list" aria-label={`Transactions with ${name}`}>
              {entries.map((entry, index) => (
                <Fragment key={entry.key}>
                  {(index === 0 || entries[index - 1].date !== entry.date) && <TransactionDayHeader date={entry.date} />}
                  {'own' in entry ? (
                    <TransactionRow
                      row={entry.own}
                      categories={categories}
                      accounts={accounts}
                      showAccount={false}
                      showDate={false}
                      note={noteFor(entry.key)}
                      hideKind
                      neutralAmount
                      onClick={() => {
                        const share = shareByTransaction.get(entry.key)
                        if (share?.record) setViewingRecord(share.shareId)
                        else setViewingShared(entry.key)
                      }}
                    />
                  ) : 'record' in entry ? (
                    <RecordRow item={entry.record} name={name} connected={link?.status === 'connected'} onClick={() => setViewingRecord(entry.record.shareId)} />
                  ) : 'theirs' in entry ? (
                    <LinkedShareRow item={entry.theirs} name={name} categories={categories} onClick={() => setViewingTheirs(entry.theirs)} />
                  ) : (
                    <LinkedPaymentRow item={entry.theirPayment} name={name} categories={categories} onClick={() => setViewingRecord(entry.theirPayment.shareId)} />
                  )}
                </Fragment>
              ))}
            </ul>
          )}
        </>
      )}

      <Menu
        open={!!editMenu}
        anchor={editMenu}
        onClose={() => setEditMenu(null)}
        aria-label={`More actions for ${name}`}
        items={[
          { label: 'Rename', icon: <PencilIcon />, onSelect: () => setRenaming(true) },
          // Connecting an existing Frugal account lives in the Invite dialog ("Already on Frugal?").
          ...(link ? [{ label: link.status === 'pending' ? 'Cancel request' : 'Unlink from Frugal', icon: <LinkIcon />, onSelect: () => setUnlinking(true) }] : []),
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
      <ConfirmDialog
        open={unlinking}
        onClose={() => setUnlinking(false)}
        title={link?.status === 'pending' ? `Cancel your request to ${name}?` : `Unlink ${name}?`}
        confirmLabel={link?.status === 'pending' ? 'Cancel request' : 'Unlink'}
        onConfirm={async () => {
          await peopleApi.unlinkContact(contactId)
        }}
      >
        <p>
          {name} stays in your People as a plain name, with everything you recorded. You’ll stop seeing the costs they split with you, and they’ll stop seeing yours.
        </p>
      </ConfirmDialog>
      {inviting && summary && (
        <InviteDialog
          contactId={contactId}
          name={name}
          balance={{ amount: summary.net, currencyCode: summary.homeCurrencyCode }}
          onClose={() => setInviting(false)}
          onConnectExisting={() => {
            setInviting(false)
            setLinking(true)
          }}
        />
      )}
      {linking && <LinkPersonSheet contactId={contactId} name={name} onClose={() => setLinking(false)} />}
      {renaming && <RenameSheet contactId={contactId} name={name} onClose={() => setRenaming(false)} />}
      {settling && summary && <SettleUpWizard summary={summary} onClose={() => setSettling(false)} />}
      {viewingRecord && <PaymentRecordModal shareId={viewingRecord} onClose={() => setViewingRecord(null)} />}
      {viewingTheirs && <LinkedShareModal item={viewingTheirs} name={name} onClose={() => setViewingTheirs(null)} />}
      {viewingShared && (
        <SharedModal transactionId={viewingShared} accounts={accounts} onClose={() => setViewingShared(null)} />
      )}
    </section>
  )
}

/** A payment the user recorded here without a transaction: "Not in your accounts" (and, connected, whether they have it too). */
function RecordRow({ item, name, connected, onClick }: { item: PersonShareItem; name: string; connected: boolean; onClick: () => void }) {
  const amount = Math.abs(item.amount)
  const sentence = item.amount < 0 ? `${name} paid you ${formatCurrency(amount, item.currencyCode)}` : `You paid ${name} ${formatCurrency(amount, item.currencyCode)}`
  const cue = paymentCue(item, name, connected) ?? { label: 'Not in your accounts yet', tone: 'local' as const }
  return (
    <PaymentCard
      description={item.description}
      category={null}
      note={cue}
      amount={amount}
      currencyCode={item.currencyCode}
      ariaLabel={`${item.description}, ${sentence}, not in your accounts: open to link your transaction`}
      onClick={onClick}
    />
  )
}

/** Whether a payment with them is in both accounts: the same cue as a group's payments and the payment view. */
function paymentCue(item: Pick<PersonShareItem, 'transactionId' | 'inTheirAccounts'>, name: string, connected: boolean) {
  return accountsSummary([
    { name: 'You', you: true, status: item.transactionId ? 'in' : 'not-yet' },
    { name, you: false, status: !connected ? 'off-frugal' : item.inTheirAccounts ? 'in' : 'not-yet' },
  ])
}
