import { Fragment, useState } from 'react'
import type { LinkedShareItem } from 'shared-types'
import { ChevronLeftIcon, InfoIcon, InviteIcon, LinkIcon, PencilIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { Badge } from '../../components/Badge'
import { Card } from '../../components/Card'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { SkeletonList } from '../../components/Skeleton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState } from '../../components/EmptyState'
import { PrivateAmount } from '../../components/PrivateAmount'
import { usePrivacy } from '../../context/PrivacyContext'
import { isFxUnavailable } from '../../lib/apiClient'
import { peopleApi, useContacts, usePerson } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { useCategories } from '../../hooks/useCategories'
import { TransactionDayHeader, TransactionRow } from '../accounts/TransactionRow'
import { SharedModal } from '../groups/SharedModal'
import { PersonInitials } from './PersonInitials'
import { SettleUpWizard } from './SettleUpWizard'
import { RenameSheet } from './RenameSheet'
import { LinkPersonSheet } from './AddPersonSheet'
import { LinkedShareModal, LinkedShareRow } from './LinkedShareRow'
import { InviteDialog } from '../invite/InviteDialog'
import { balancesDetail, linkStatusText, personStatus } from './peopleText'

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
  // The list says whether this person has an invite link out (the person read doesn't).
  const listed = useContacts().contacts.find((c) => c.id === contactId)
  const { accounts } = useAccounts()
  const { categories } = useCategories()
  // Privacy mode hides balances (this one too), never transaction amounts.
  const { hidden } = usePrivacy()
  const [settling, setSettling] = useState(false)
  // A transaction with them, open as a group (who paid, how it's split).
  const [viewingShared, setViewingShared] = useState<string | null>(null)
  // A cost they split with you, open read-only (who paid, how it's split).
  const [viewingTheirs, setViewingTheirs] = useState<LinkedShareItem | null>(null)
  const [editMenu, setEditMenu] = useState<HTMLElement | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [linking, setLinking] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  // Someone not on Frugal: the invite dialog, and replacing a link that went to the wrong person.
  const [inviting, setInviting] = useState(false)
  const [resettingInvite, setResettingInvite] = useState(false)

  const summary = person?.summary
  const name = summary?.contact.displayName ?? ''
  const rows = person?.transactions ?? []
  const link = summary?.contact.link ?? null
  const linkedShares = person?.linkedShares ?? []
  const linkText = link ? linkStatusText(link, name) : null
  // Which of the user's own transactions with them sync (splits, once connected).
  const kindByTransaction = new Map((person?.shares ?? []).map((s) => [s.transactionId, s.kind]))
  // Only splits sync, and only while connected; a reimbursement is in your own books.
  const inSync = (transactionId: string) => link?.status === 'connected' && kindByTransaction.get(transactionId) === 'split'
  // One list, newest first, under day headers: your transactions with them and (connected) the costs they split with you.
  type Entry = { date: string; key: string } & ({ own: (typeof rows)[number] } | { theirs: (typeof linkedShares)[number] })
  const entries: Entry[] = [
    ...rows.map((row) => ({ date: row.date, key: row.sourceTransactionIds[0], own: row })),
    ...linkedShares.map((item) => ({ date: item.date, key: `theirs-${item.shareId}`, theirs: item })),
  ].sort((a, b) => b.date.localeCompare(a.date))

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
  const detail = summary && !hidden ? balancesDetail(summary) : null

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
              <h2 className="person-hero-name">
                {name}
                {link && linkText && (
                  <Badge variant={link.status === 'connected' ? 'accent' : 'neutral'} className="person-link-badge" title={`@${link.username} on Frugal`}>
                    <LinkIcon /> {linkText.badge}
                  </Badge>
                )}
              </h2>
              {link && <span className="person-hero-handle">@{link.username}</span>}
              <span className={`person-status is-${status.tone}`}>{status.label}</span>
              {summary.net !== 0 && <PrivateAmount className="mono person-hero-amount" amount={Math.abs(summary.net)} currencyCode={summary.homeCurrencyCode} />}
              {detail && <span className="person-hero-detail">{detail}</span>}
            </div>
            <div className="person-hero-actions">
              <Button variant="secondary" aria-haspopup="menu" onClick={(e) => setEditMenu(e.currentTarget)}>
                Edit
              </Button>
              {!link && (
                <Button variant="secondary" onClick={() => setInviting(true)}>
                  <InviteIcon /> Invite
                </Button>
              )}
              {summary.balances.length > 0 && (
                <Button variant="primary" onClick={() => setSettling(true)}>
                  Settle up
                </Button>
              )}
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
                    ? `Open a transaction in Transactions and choose “Split with people” to share it with them. What ${name} splits with you shows up here too once you’re connected.`
                    : 'Open a transaction in Transactions and choose “Split with people” to share it with them.'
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
                      note={inSync(entry.key) ? { label: 'In sync', tone: 'sync' } : undefined}
                      hideKind
                      neutralAmount
                      onClick={() => setViewingShared(entry.key)}
                    />
                  ) : (
                    <LinkedShareRow item={entry.theirs} name={name} categories={categories} onClick={() => setViewingTheirs(entry.theirs)} />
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
        aria-label={`Edit ${name}`}
        items={[
          { label: 'Rename', icon: <PencilIcon />, onSelect: () => setRenaming(true) },
          link
            ? { label: link.status === 'pending' ? 'Cancel request' : 'Unlink from Frugal', icon: <LinkIcon />, onSelect: () => setUnlinking(true) }
            : { label: 'Connect on Frugal', icon: <LinkIcon />, onSelect: () => setLinking(true) },
          // Only once a link is out: in case it went to the wrong person.
          ...(!link && listed?.invite ? [{ label: 'Reset invite link', icon: <InviteIcon />, onSelect: () => setResettingInvite(true) }] : []),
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
      <ConfirmDialog
        open={resettingInvite}
        onClose={() => setResettingInvite(false)}
        title={`Reset ${name}’s invite link?`}
        confirmLabel="Reset link"
        tone="primary"
        onConfirm={async () => {
          await peopleApi.renewInvite(contactId)
          setInviting(true)
        }}
      >
        <p>The link you sent stops working, so no one else can use it. You’ll get a new invite to send {name}.</p>
      </ConfirmDialog>
      {inviting && summary && (
        <InviteDialog
          contactId={contactId}
          name={name}
          balance={{ amount: summary.net, currencyCode: summary.homeCurrencyCode }}
          onClose={() => setInviting(false)}
        />
      )}
      {linking && <LinkPersonSheet contactId={contactId} name={name} onClose={() => setLinking(false)} />}
      {renaming && <RenameSheet contactId={contactId} name={name} onClose={() => setRenaming(false)} />}
      {settling && summary && <SettleUpWizard summary={summary} onClose={() => setSettling(false)} />}
      {viewingTheirs && <LinkedShareModal item={viewingTheirs} name={name} onClose={() => setViewingTheirs(null)} />}
      {viewingShared && (
        <SharedModal transactionId={viewingShared} accounts={accounts} onClose={() => setViewingShared(null)} />
      )}
    </section>
  )
}
