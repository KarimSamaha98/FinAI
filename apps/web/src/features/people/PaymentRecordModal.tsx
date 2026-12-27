import { useState } from 'react'
import type { PaymentRecord } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, usePaymentRecord, useRecordCandidates } from '../../hooks/usePeople'
import { LinkTransactionSection } from '../shared/LinkTransactionSection'
import { useLinkAction } from '../shared/useLinkAction'
import { PaymentFields } from '../shared/PaymentFields'
import { paymentValid, personParties, personPaymentInput, personPaymentValues, type PaymentValues } from '../shared/payment'
import { PaymentView } from '../shared/PaymentView'
import type { PaymentSide } from '../shared/accountsStatus'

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
  const linking = useLinkAction({
    linked: !linkable,
    link: (transactionId) => peopleApi.linkPayment(shareId, transactionId),
    unlink: () => peopleApi.unlinkPayment(shareId),
  })
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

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

  return (
    <>
      <PaymentView
        open={!deleting}
        onClose={onClose}
        title={payment.theyPaid ? `${name} paid you` : `You paid ${name}`}
        date={payment.date}
        context={`With ${name}`}
        recordedBy={payment.recordedByYou ? null : name}
        amount={payment.amount}
        currencyCode={payment.currencyCode}
        note={payment.description !== 'Payment' ? payment.description : null}
        payer={payment.theyPaid ? them : you}
        receiver={payment.theyPaid ? you : them}
        actions={
          <>
            {payment.recordedByYou && (
              <>
                <Button variant="danger" onClick={() => setDeleting(true)}>
                  Delete
                </Button>
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  Edit payment
                </Button>
              </>
            )}
            {linking.button}
          </>
        }
      >
        {linkable && (
          <LinkTransactionSection
            candidates={candidates.candidates}
            loading={candidates.loading}
            error={candidates.error}
            selectedId={linking.picked?.id ?? null}
            onPick={linking.setPicked}
            emptyText={`No ${formatCurrency(payment.amount, payment.currencyCode)} ${payment.theyPaid ? 'coming in' : 'going out'} in your accounts yet. Paid in cash? Then there’s nothing to link.`}
          />
        )}
        {linking.error}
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
        <p>It goes for both of you and stops counting in your balance with {name}. Your transactions stay in your accounts.</p>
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
        {locked && <p className="wizard-hint">A transaction is linked, so only the note and date can change.</p>}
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
