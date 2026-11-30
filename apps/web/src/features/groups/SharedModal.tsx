import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Account, PersonShare } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, useSplitGroup } from '../../hooks/usePeople'

interface SharedModalProps {
  transactionId: string
  accounts: Account[]
  onEdit: () => void
  /** Pick the transaction that paid this person's share (opens the split wizard on it). */
  onMarkPaid: (contactId: string) => void
  onClose: () => void
}

/**
 * A transaction shared with people, shown as a group: the transaction, each
 * payment that settled someone's share as a real transaction, and each share
 * still owed as a pending one (dashed) until a payment is matched to it or
 * it's forgiven. Changes go through Edit (the wizard that made it).
 */
export function SharedModal({ transactionId, accounts, onEdit, onMarkPaid, onClose }: SharedModalProps) {
  const { split, loading } = useSplitGroup(transactionId)
  const navigate = useNavigate()
  const [confirmStop, setConfirmStop] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const accountName = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? null

  async function run(action: () => Promise<unknown>, failure: string, close = false) {
    setBusy(true)
    setError(null)
    try {
      await action()
      if (close) onClose()
    } catch (err) {
      setError(apiErrorMessage(err, failure))
    } finally {
      setBusy(false)
    }
  }

  if (loading || !split) {
    return (
      <Modal open onClose={onClose} title="Group">
        <Skeleton shape="block" width="100%" height="12rem" />
      </Modal>
    )
  }

  const { transaction } = split
  const currency = transaction.currencyCode
  const paid = split.shares.flatMap((share) => (share.payment ? [{ share, payment: share.payment }] : []))
  const pending = split.shares.filter((s) => !s.payment)

  return (
    <Modal open onClose={onClose} title={transaction.description || 'Group'}>
      <div className="group-sheet">
        <section className="group-sheet-section">
          <h3>Transactions</h3>
          <ul className="group-items">
            <li className="group-item">
              <span className="group-item-main">
                <span className="group-item-title">{transaction.description || 'Untitled'}</span>
                <span className="group-item-sub">{[formatDate(transaction.date), accountName(transaction.accountId)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="mono">{formatCurrency(transaction.amount, currency)}</span>
            </li>
            {paid.map(({ share, payment }) => (
              <li key={`${share.shareId}-${payment.transactionId}`} className="group-item">
                <span className="group-item-main">
                  <span className="group-item-title">{payment.description || 'Untitled'}</span>
                  <span className="group-item-sub">
                    {[
                      share.amount > 0 ? `${share.contactName} paid` : `Paid ${share.contactName}`,
                      formatDate(payment.date),
                      accountName(payment.accountId),
                      Math.abs(payment.transactionAmount) !== Math.abs(share.amount) ? `of ${formatCurrency(payment.transactionAmount, currency)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                {/* The share it paid, signed like the money that moved: + in when they paid the user. */}
                <span className="mono">{formatCurrency(share.amount, currency)}</span>
              </li>
            ))}
            {pending.map((share) => (
              <PendingItem
                key={share.shareId}
                share={share}
                currencyCode={currency}
                busy={busy}
                onOpen={() => navigate(`/people?selected=${share.contactId}`)}
                onMarkPaid={() => onMarkPaid(share.contactId)}
                onForgive={() => void run(() => peopleApi.forgive(share.contactId, share.shareId), 'We couldn’t forgive it. Try again.')}
              />
            ))}
          </ul>
        </section>

        <section className="group-sheet-section">
          <h3>Split</h3>
          <ul className="group-items">
            {split.shares.map((share) => (
              <li key={share.shareId} className="group-item">
                <span className="group-item-main">
                  <button type="button" className="group-item-title text-button" onClick={() => navigate(`/people?selected=${share.contactId}`)}>
                    {share.contactName}
                  </button>
                  <span className="group-item-sub">{share.payment ? (share.amount > 0 ? 'Paid' : 'Paid back') : 'Pending'}</span>
                </span>
                <span className="mono">{formatCurrency(Math.abs(share.amount), currency)}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="group-sheet-total">
          <span>Your part</span>
          <span className="mono">{formatCurrency(split.myShare, currency)}</span>
        </div>

        {error && <Alert variant="error">{error}</Alert>}

        <div className="group-sheet-actions">
          {confirmStop ? (
            <>
              <span className="group-sheet-confirm">Stop sharing? The people come off this transaction; their payments go back to being on their own.</span>
              <Button variant="secondary" onClick={() => setConfirmStop(false)}>
                Cancel
              </Button>
              <Button variant="danger" loading={busy} onClick={() => void run(() => peopleApi.saveSplit(transaction.id, { shares: [] }), 'We couldn’t stop sharing it. Try again.', true)}>
                Stop sharing
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setConfirmStop(true)}>
                Stop sharing
              </Button>
              <Button variant="primary" onClick={onEdit}>
                Edit split
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

interface PendingItemProps {
  share: PersonShare
  currencyCode: string
  busy: boolean
  onOpen: () => void
  onMarkPaid: () => void
  onForgive: () => void
}

/** What a person still owes (or is owed), as a transaction that hasn't happened yet. */
function PendingItem({ share, currencyCode, busy, onOpen, onMarkPaid, onForgive }: PendingItemProps) {
  const theyOwe = share.amount > 0
  return (
    <li className="group-item is-pending">
      <span className="group-item-main">
        <button type="button" className="group-item-title text-button" onClick={onOpen}>
          {theyOwe ? `From ${share.contactName}` : `To ${share.contactName}`}
        </button>
        <span className="group-item-sub">Pending</span>
        <span className="group-item-actions">
          <Button variant="secondary" disabled={busy} onClick={onMarkPaid}>
            {theyOwe ? 'Mark as paid' : 'Mark as paid back'}
          </Button>
          <button type="button" className="text-button" disabled={busy} onClick={onForgive}>
            Forgive
          </button>
        </span>
      </span>
      {/* Signed like the money that will move: + coming in when they owe the user. */}
      <span className="mono">{formatCurrency(share.outstanding, currencyCode)}</span>
    </li>
  )
}
