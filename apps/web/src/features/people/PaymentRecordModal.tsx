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
 * A payment with a person the user recorded in Shared, like a payment in a
 * group: the same payback view as everywhere (PaybackSheet), with the user's
 * own side either their linked transaction or "Not in your accounts". From
 * here: link the transaction (the same money, closest date first) or unlink
 * it, edit the payment, or delete it. It counts in the balance either way.
 */
export function PaymentRecordModal({ shareId, onClose, onOpenPerson }: PaymentRecordModalProps) {
  const { payment, loading, error } = usePaymentRecord(shareId)
  const linkable = !!payment && payment.record && !payment.transaction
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
          meta: transaction ? [transaction.description, transaction.accountName].filter(Boolean).join(' · ') : 'Recorded here · not in your accounts',
          amount: payment.amount,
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
            <Button variant="danger" onClick={() => setDeleting(true)}>
              Delete
            </Button>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit payment
            </Button>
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
            hint={`It counts in your balance already. When the ${payment.theyPaid ? 'money you received' : 'money you sent'} is in your accounts, link it here.`}
            emptyText={`No ${formatCurrency(payment.amount, payment.currencyCode)} ${payment.theyPaid ? 'coming in' : 'going out'} in your accounts yet. Cash? Then there’s nothing to link.`}
          />
        )}
        {transaction && <p className="add-person-hint">Unlinking keeps the payment; the transaction stays in your accounts as your own.</p>}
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
          It stops counting in your balance with {name}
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
  const locked = !!payment.transaction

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
        {locked && <p className="wizard-hint">Your transaction is linked, so who paid, the amount and the currency come from it. Unlink it to change them.</p>}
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
