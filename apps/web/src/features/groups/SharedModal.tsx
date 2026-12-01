import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Account, PersonShare } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Badge } from '../../components/Badge'
import { IconButton } from '../../components/IconButton'
import { Menu } from '../../components/Menu'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { CheckIcon, MoreIcon, PeopleIcon, TrashIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatShortDate } from '../../lib/formatDate'
import { peopleApi, useSplitGroup } from '../../hooks/usePeople'

interface SharedModalProps {
  transactionId: string
  accounts: Account[]
  onEdit: () => void
  /** Pick the transaction that paid this person's share (opens the split wizard on it). */
  onMarkPaid: (contactId: string) => void
  onClose: () => void
}

function names(people: string[]): string {
  if (people.length <= 1) return people.join('')
  return `${people.slice(0, -1).join(', ')} and ${people[people.length - 1]}`
}

/**
 * A transaction shared with people, shown as a group, laid out like the
 * linked-transactions dialog. "Who paid" lists the transaction (you paid it),
 * each payment that paid someone back, and each share still owed as a
 * pending line until a payment is matched to it or it's forgiven. "How it's
 * split" lists everyone's part. Changes go through Edit split.
 */
export function SharedModal({ transactionId, accounts, onEdit, onMarkPaid, onClose }: SharedModalProps) {
  const { split, loading } = useSplitGroup(transactionId)
  const navigate = useNavigate()
  const [pendingMenu, setPendingMenu] = useState<{ share: PersonShare; anchor: HTMLElement } | null>(null)
  const [forgiving, setForgiving] = useState<PersonShare | null>(null)
  const [stopping, setStopping] = useState(false)
  const accountName = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? null

  if (loading || !split) {
    return (
      <Modal open onClose={onClose} size="lg" title="Shared transaction">
        <SkeletonList rows={4} />
      </Modal>
    )
  }

  const { transaction } = split
  const currency = transaction.currencyCode
  const paid = split.shares.flatMap((share) => (share.payment ? [{ share, payment: share.payment }] : []))
  const pending = split.shares.filter((share) => !share.payment)
  const description = transaction.description || 'Untitled'

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={description}
      description={`Shared with ${names(split.shares.map((s) => s.contactName))}. Each share stays pending until a payment from them is matched to it.`}
    >
      <section className="sheet-section" aria-labelledby="shared-paid">
        <h3 id="shared-paid" className="sheet-section-title">
          Who paid
        </h3>
        <div className="select-table">
          <div className="select-row is-static">
            <span className="select-row-date">{formatShortDate(transaction.date)}</span>
            <span className="select-row-main">
              <span className="select-row-title">
                {description} <Badge variant="accent">You paid</Badge>
              </span>
              <span className="select-row-meta">{accountName(transaction.accountId) ?? 'The whole amount'}</span>
            </span>
            <span className={`mono select-row-amount${transaction.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(transaction.amount, currency)}</span>
            <span />
          </div>
          {paid.map(({ share, payment }) => (
            <div key={`${share.shareId}-${payment.transactionId}`} className="select-row is-static">
              <span className="select-row-date">{formatShortDate(payment.date)}</span>
              <span className="select-row-main">
                <span className="select-row-title">{payment.description || 'Untitled'}</span>
                <span className="select-row-meta">
                  {[
                    share.amount > 0 ? `${share.contactName} paid you back` : `You paid ${share.contactName} back`,
                    accountName(payment.accountId),
                    Math.abs(payment.transactionAmount) !== Math.abs(share.amount) ? `of ${formatCurrency(payment.transactionAmount, currency)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {/* The share it paid, signed like the money that moved: + in when they paid the user. */}
              <span className={`mono select-row-amount${share.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(share.amount, currency)}</span>
              <span />
            </div>
          ))}
          {pending.map((share) => (
            <div key={share.shareId} className="select-row is-static is-pending">
              <span className="select-row-date">Pending</span>
              <span className="select-row-main">
                <span className="select-row-title">{share.amount > 0 ? `From ${share.contactName}` : `To ${share.contactName}`}</span>
                <span className="select-row-meta">Not paid back yet</span>
              </span>
              <span className="mono select-row-amount">{formatCurrency(share.outstanding, currency)}</span>
              <IconButton
                variant="plain"
                size="small"
                label={`Actions for ${share.contactName}’s share`}
                icon={<MoreIcon />}
                aria-haspopup="menu"
                onClick={(e) => setPendingMenu({ share, anchor: e.currentTarget })}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="sheet-section" aria-labelledby="shared-split">
        <h3 id="shared-split" className="sheet-section-title">
          How it’s split
        </h3>
        <div className="select-table">
          <div className="select-row is-static">
            <span className="select-row-date" />
            <span className="select-row-main">
              <span className="select-row-title">You</span>
              <span className="select-row-meta">Your part</span>
            </span>
            <span className="mono select-row-amount">{formatCurrency(Math.abs(split.myShare), currency)}</span>
            <span />
          </div>
          {split.shares.map((share) => (
            <div key={share.shareId} className="select-row is-static">
              <span className="select-row-date" />
              <span className="select-row-main">
                <span className="select-row-title">{share.contactName}</span>
                <span className="select-row-meta">{share.payment ? 'Paid back' : 'Pending'}</span>
              </span>
              <span className="mono select-row-amount">{formatCurrency(Math.abs(share.amount), currency)}</span>
              <span />
            </div>
          ))}
          <div className="select-row is-static select-row--total">
            <span className="select-row-date" />
            <span className="select-row-main">
              <span className="select-row-title">Total</span>
            </span>
            <span className="mono select-row-amount">{formatCurrency(Math.abs(transaction.amount), currency)}</span>
            <span />
          </div>
        </div>
      </section>

      <div className="sheet-actions sheet-actions--split">
        <Button variant="danger" onClick={() => setStopping(true)}>
          Stop sharing
        </Button>
        <Button variant="primary" onClick={onEdit}>
          Edit split
        </Button>
      </div>

      <Menu
        open={!!pendingMenu}
        anchor={pendingMenu?.anchor ?? null}
        onClose={() => setPendingMenu(null)}
        aria-label={pendingMenu ? `${pendingMenu.share.contactName}’s share` : undefined}
        items={
          pendingMenu
            ? [
                { label: pendingMenu.share.amount > 0 ? 'Mark as paid' : 'Mark as paid back', icon: <CheckIcon />, onSelect: () => onMarkPaid(pendingMenu.share.contactId) },
                { label: `Open ${pendingMenu.share.contactName}`, icon: <PeopleIcon />, onSelect: () => navigate(`/people?selected=${pendingMenu.share.contactId}`) },
                { label: 'Forgive', icon: <TrashIcon />, danger: true, onSelect: () => setForgiving(pendingMenu.share) },
              ]
            : []
        }
      />
      <ConfirmDialog
        open={!!forgiving}
        onClose={() => setForgiving(null)}
        title={`Forgive ${forgiving?.contactName ?? ''}’s share?`}
        confirmLabel="Forgive share"
        onConfirm={() => (forgiving ? peopleApi.forgive(forgiving.contactId, forgiving.shareId) : undefined)}
      >
        {forgiving && (
          <p>
            {forgiving.contactName} won’t owe you <strong>{formatCurrency(Math.abs(forgiving.outstanding), currency)}</strong> for “{description}” any more. Their share comes off,
            so the full amount counts as yours.
          </p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={stopping}
        onClose={() => setStopping(false)}
        title="Stop sharing?"
        confirmLabel="Stop sharing"
        onConfirm={async () => {
          await peopleApi.saveSplit(transaction.id, { shares: [] })
          onClose()
        }}
      >
        <p>The people come off “{description}”, so the full amount counts as yours. Payments they made stay in your transactions on their own.</p>
      </ConfirmDialog>
    </Modal>
  )
}
