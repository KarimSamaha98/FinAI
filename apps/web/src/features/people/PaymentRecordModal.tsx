import { useState } from 'react'
import type { PaymentRecord } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, usePaymentRecord, useRecordCandidates } from '../../hooks/usePeople'
import { LinkTransactionSection, type LinkCandidate } from '../shared/LinkTransactionSection'
import { PaymentFields } from '../shared/PaymentFields'
import { paymentValid, personParties, personPaymentInput, personPaymentValues, type PaymentValues } from '../shared/payment'
import { PaybackSheet } from './PaybackSheet'
import { missingThem } from './peopleText'

interface PaymentRecordModalProps {
  shareId: string
  onClose: () => void
  /** Open the person's page from their name. */
  onOpenPerson?: (contactId: string) => void
}

/**
 * Any payment with a person (a payback either way), whoever recorded it: one
 * entry in the ledger with them, like a payment in a group. The same payback
 * view as everywhere (PaybackSheet): each side is that person's record or
 * transaction. Anyone links their **own** transaction to it (the same money,
 * closest date first) or unlinks it; only whoever recorded it edits or
 * deletes it. It counts in the balance either way.
 */
export function PaymentRecordModal({ shareId, onClose, onOpenPerson }: PaymentRecordModalProps) {
  const { payment, loading, error } = usePaymentRecord(shareId)
  const linkable = !!payment && !payment.transaction
  const candidates = useRecordCandidates(linkable ? shareId : null)
  const [picked, setPicked] = useState<LinkCandidate | null>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  if (!payment) {
    return (
      <Modal open onClose={onClose} title="Payment">
        {error ? <Alert variant="error">{error}</Alert> : loading && <SkeletonList rows={3} />}
      </Modal>
    )
  }
  if (editing) return <EditPaymentSheet payment={payment} onClose={() => setEditing(false)} />

  const name = payment.contactName
  const transaction = payment.transaction
  const note = payment.description !== 'Payment' ? payment.description : null

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setActionError(null)
    try {
      await action()
      setPicked(null)
    } catch (err) {
      setActionError(apiErrorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PaybackSheet
        open={!deleting}
        onClose={onClose}
        theyPaid={payment.theyPaid}
        name={name}
        date={payment.date}
        currencyCode={payment.currencyCode}
        connected={payment.connected}
        you={{
          who: 'You',
          meta: transaction
            ? [transaction.description, transaction.accountName].filter(Boolean).join(' · ')
            : payment.recordedByYou
              ? 'Recorded here · not in your accounts'
              : 'Not in your accounts yet',
          amount: transaction || payment.recordedByYou ? payment.amount : null,
        }}
        them={{
          who: name,
          onOpenPerson: onOpenPerson ? () => onOpenPerson(payment.contactId) : undefined,
          ...(payment.theirs
            ? { meta: [payment.theirs.description, formatDate(payment.theirs.date)].join(' · '), amount: Math.abs(payment.theirs.transactionAmount) }
            : missingThem(payment.connected)),
        }}
        actions={
          <>
            {payment.recordedByYou ? (
              <>
                <Button variant="danger" onClick={() => setDeleting(true)}>
                  Delete
                </Button>
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  Edit payment
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={onClose}>
                Not now
              </Button>
            )}
            {transaction ? (
              <Button variant="secondary" loading={busy} onClick={() => void run(() => peopleApi.unlinkPayment(shareId))}>
                Unlink transaction
              </Button>
            ) : (
              <Button variant="primary" disabled={!picked} loading={busy} onClick={() => picked && void run(() => peopleApi.linkPayment(shareId, picked.id))}>
                Link transaction
              </Button>
            )}
          </>
        }
      >
        {note && <p className="wizard-hint">{note}</p>}
        {linkable && (
          <LinkTransactionSection
            candidates={candidates.candidates}
            loading={candidates.loading}
            error={candidates.error}
            selectedId={picked?.id ?? null}
            onPick={setPicked}
            hint={
              payment.recordedByYou
                ? `It counts in your balance already. When the ${payment.theyPaid ? 'money you received' : 'money you sent'} is in your accounts, link it here.`
                : `${name} recorded it, and it counts in your balance already. Link the ${payment.theyPaid ? 'money you received' : 'money you sent'}, so it’s confirmed by both.`
            }
            emptyText={`No ${formatCurrency(payment.amount, payment.currencyCode)} ${payment.theyPaid ? 'coming in' : 'going out'} in your accounts yet. Cash? Then there’s nothing to link.`}
          />
        )}
        {transaction && <p className="add-person-hint">Unlinking keeps the payment; the transaction stays in your accounts as your own.</p>}
        {!payment.recordedByYou && <p className="add-person-hint">Only {name} can change or delete it.</p>}
        {actionError && <Alert variant="error">{actionError}</Alert>}
      </PaybackSheet>
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this payment?"
        confirmLabel="Delete payment"
        onConfirm={async () => {
          await peopleApi.deletePayment(shareId)
          onClose()
        }}
      >
        <p>
          It goes for both of you and stops counting in your balance with {name}
          {transaction ? `. “${transaction.description}” stays in your accounts as your own.` : '.'}
        </p>
      </ConfirmDialog>
    </>
  )
}

function EditPaymentSheet({ payment, onClose }: { payment: PaymentRecord; onClose: () => void }) {
  const [values, setValues] = useState<PaymentValues>(() => personPaymentValues(payment))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Anyone's transaction on it fixes the money.
  const locked = !!payment.transaction || payment.inTheirAccounts

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await peopleApi.updatePayment(payment.shareId, personPaymentInput(values))
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Edit payment" description={payment.contactName}>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <PaymentFields values={values} onChange={setValues} parties={personParties(payment.contactName)} lockMoney={locked} lockFrom={locked} lockTo={locked} />
        {locked && <p className="wizard-hint">A transaction is linked to it, so who paid, the amount and the currency stay. Unlink it to change them.</p>}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!paymentValid(values)}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
