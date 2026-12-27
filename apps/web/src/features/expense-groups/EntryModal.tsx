import { useState } from 'react'
import type { ExpenseGroupDetail, ExpenseGroupEntry } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { expenseGroupsApi, useEntryCandidates } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { LinkTransactionSection, type LinkCandidate } from '../shared/LinkTransactionSection'
import { PaymentView, type PaymentSide } from '../shared/PaymentView'
import { sideMeta } from '../shared/accountsStatus'
import { EntryEditor } from './EntryEditor'
import { memberName, paymentTitle } from './groupText'

interface EntryModalProps {
  group: ExpenseGroupDetail
  entry: ExpenseGroupEntry
  onClose: () => void
}

/**
 * One transaction in a group.
 * - A payment opens the same view as a payback with a person (PaymentView):
 *   who paid, who got it, whether it's in both accounts, and your own
 *   transaction.
 * - A cost keeps Who paid / How it's split; the payer's row says whether
 *   it's in their accounts (yours: which transaction).
 * Either way, on your own side: Link your transaction (the same money,
 * closest date first) or Unlink it. Whoever recorded it can edit or delete
 * it.
 */
export function EntryModal({ group, entry, onClose }: EntryModalProps) {
  const members = group.members
  const me = members.find((m) => m.isYou)?.id
  const isCost = entry.kind === 'cost'
  const receiver = entry.parts[0]?.memberId ?? null
  // The user's own side of it: they paid it, or received the payment.
  const mySide = entry.paidBy === me || (!isCost && receiver === me)
  const linkable = mySide && !entry.yourTransactionId
  const { candidates, loading: candidatesLoading } = useEntryCandidates(group.group.id, linkable ? entry.id : null)
  const [picked, setPicked] = useState<LinkCandidate | null>(null)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (editing) return <EntryEditor group={group} kind={entry.kind} entry={entry} onClose={onClose} />

  const currency = entry.currencyCode
  const recordedBy = entry.recordedBy ? memberName(members, entry.recordedBy, false) : 'someone who left Frugal'
  const note = !isCost && entry.description && entry.description !== 'Payment' ? entry.description : null

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setPicked(null)
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  /** A member's side: whether it's in their accounts (yours: which transaction). */
  const side = (memberId: string | null): PaymentSide => {
    const member = members.find((m) => m.id === memberId)
    if (memberId === me) return { name: 'You', you: true, status: entry.yourTransactionId ? 'in' : 'not-yet', transaction: entry.yourTransaction }
    return {
      name: member?.displayName ?? 'Someone',
      you: false,
      status: !member?.onFrugal ? 'off-frugal' : memberId && entry.inAccountsOf.includes(memberId) ? 'in' : 'not-yet',
    }
  }

  const linkSection = linkable && (
    <LinkTransactionSection
      candidates={candidates}
      loading={candidatesLoading}
      selectedId={picked?.id ?? null}
      onPick={setPicked}
      hint={`Pick the ${entry.paidBy === me ? 'money you paid' : 'money you received'}. The group counts it either way; linking puts it in your accounts too.`}
      emptyText={`No ${formatCurrency(entry.amount, currency)} ${entry.paidBy === me ? 'going out' : 'coming in'} in your accounts yet. Cash? Then there’s nothing to link.`}
    />
  )
  const actions = (
    <>
      {entry.recordedByYou && (
        <>
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Delete
          </Button>
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {isCost ? 'Edit split' : 'Edit payment'}
          </Button>
        </>
      )}
      {mySide &&
        (entry.yourTransactionId ? (
          <Button variant="secondary" loading={busy} onClick={() => void run(() => expenseGroupsApi.unlinkTransaction(group.group.id, entry.id))}>
            Unlink transaction
          </Button>
        ) : (
          <Button variant="primary" disabled={!picked} loading={busy} onClick={() => picked && void run(() => expenseGroupsApi.linkTransaction(group.group.id, entry.id, picked.id))}>
            Link transaction
          </Button>
        ))}
    </>
  )
  const hints = (
    <>
      {entry.yourTransactionId && (
        <p className="add-person-hint">{isCost ? 'Only your part counts in your budget. ' : ''}Unlinking keeps the entry; the transaction stays in your accounts as your own.</p>
      )}
      {!entry.recordedByYou && <p className="add-person-hint">Only {memberName(members, entry.recordedBy, false)} can change it.</p>}
      {error && <Alert variant="error">{error}</Alert>}
    </>
  )
  const hasActions = entry.recordedByYou || mySide

  const confirm = (
    <ConfirmDialog
      open={deleting}
      onClose={() => setDeleting(false)}
      title={isCost ? `Delete ${entry.description || 'this transaction'}?` : 'Delete this payment?'}
      confirmLabel="Delete"
      onConfirm={async () => {
        await expenseGroupsApi.deleteEntry(group.group.id, entry.id)
        onClose()
      }}
    >
      <p>It goes for everyone in {group.group.name}, and the balances change. Transactions attached to it stay in everyone’s accounts.</p>
    </ConfirmDialog>
  )

  if (!isCost) {
    return (
      <>
        <PaymentView
          open={!deleting}
          onClose={onClose}
          title={paymentTitle(entry, members)}
          date={entry.date}
          context={group.group.name}
          recordedBy={`Recorded by ${recordedBy}`}
          amount={entry.amount}
          currencyCode={currency}
          note={note}
          payer={side(entry.paidBy)}
          receiver={side(receiver)}
          actions={hasActions ? actions : undefined}
        >
          {linkSection}
          {hints}
        </PaymentView>
        {confirm}
      </>
    )
  }

  const personRow = (key: string, memberId: string | null, meta: string, amount: number) => (
    <div key={key} className="select-row is-static select-row--undated">
      <span className="select-row-main">
        <span className="select-row-title">{memberName(members, memberId)}</span>
        <span className="select-row-meta">{meta}</span>
      </span>
      <span className="mono select-row-amount">{formatCurrency(amount, currency)}</span>
    </div>
  )
  const payer = side(entry.paidBy)

  return (
    <>
      <Modal open={!deleting} onClose={onClose} title={entry.description || 'Untitled'} description={[formatDate(entry.date), group.group.name, `Recorded by ${recordedBy}`].join(' · ')}>
        <section className="sheet-section" aria-labelledby="entry-paid">
          <h3 id="entry-paid" className="sheet-section-title">
            Who paid
          </h3>
          <div className="select-table">{personRow('paid', entry.paidBy, sideMeta(payer, payer.transaction), entry.amount)}</div>
        </section>

        <section className="sheet-section" aria-labelledby="entry-split">
          <h3 id="entry-split" className="sheet-section-title">
            How it’s split
          </h3>
          <div className="select-table">{entry.parts.map((p) => personRow(p.memberId, p.memberId, p.memberId === me ? 'Your part' : 'Their part', p.amount))}</div>
        </section>

        {linkSection}
        {hints}
        {hasActions && <div className="sheet-actions sheet-actions--split">{actions}</div>}
      </Modal>
      {confirm}
    </>
  )
}
