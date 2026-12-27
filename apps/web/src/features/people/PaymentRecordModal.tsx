import { useState } from 'react'
import type { PaymentRecord } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, usePaymentRecord, useRecordCandidates } from '../../hooks/usePeople'
import { LinkTransactionSection, type LinkCandidate } from '../shared/LinkTransactionSection'
import { PaymentFields } from '../shared/PaymentFields'
import { paymentValid, personParties, personPaymentInput, personPaymentValues, type PaymentValues } from '../shared/payment'
import { PaymentView, type PaymentSide } from '../shared/PaymentView'

interface PaymentRecordModalProps {
  shareId: string
  onClose: () => void
  /** Open the person's page from their name. */
  onOpenPerson?: (contactId: string) => void
}

/**
 * Any payment with a person (a payback either way), whoever recorded it: one
 * entry in the ledger with them, shown exactly like a payment in a group
 * (PaymentView: who paid, who got it, whether it's in both accounts, and your
 * own transaction). Anyone links their **own** transaction to it (the same money,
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
  const you: PaymentSide = { name: 'You', you: true, status: transaction ? 'in' : 'not-yet', transaction }
  const them: PaymentSide = {
    name,
    you: false,
    status: !payment.connected ? 'off-frugal' : payment.inTheirAccounts ? 'in' : 'not-yet',
    onOpen: onOpenPerson ? () => onOpenPerson(payment.contactId) : undefined,
  }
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
      <PaymentView
        open={!deleting}
        onClose={onClose}
        title={payment.theyPaid ? `${name} paid you` : `You paid ${name}`}
        date={payment.date}
        context={`With ${name}`}
        recordedBy={payment.recordedByYou ? 'Recorded by you' : `Recorded by ${name}`}
        amount={payment.amount}
        currencyCode={payment.currencyCode}
        note={note}
        payer={payment.theyPaid ? them : you}
        receiver={payment.theyPaid ? you : them}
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
                : `${name} recorded it, and it counts in your balance already. Link the ${payment.theyPaid ? 'money you received' : 'money you sent'}, so it’s in both accounts.`
            }
            emptyText={`No ${formatCurrency(payment.amount, payment.currencyCode)} ${payment.theyPaid ? 'coming in' : 'going out'} in your accounts yet. Cash? Then there’s nothing to link.`}
          />
        )}
        {transaction && <p className="add-person-hint">Unlinking keeps the payment; the transaction stays in your accounts as your own.</p>}
        {!payment.recordedByYou && <p className="add-person-hint">Only {name} can change or delete it.</p>}
        {actionError && <Alert variant="error">{actionError}</Alert>}
      </PaymentView>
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
