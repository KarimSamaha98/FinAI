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
import { LinkTransactionSection } from '../shared/LinkTransactionSection'
import { EntryEditor } from './EntryEditor'
import { memberName, paymentTitle } from './groupText'

interface EntryModalProps {
  group: ExpenseGroupDetail
  entry: ExpenseGroupEntry
  onClose: () => void
}

/**
 * One transaction in a group, laid out like a transaction shared with
 * people (SharedModal): the description as the title, the date and group
 * under it, then **Who paid** and **How it's split** (a payment: **Who paid**
 * and **Who got it**), each person with their amount. Whoever recorded it
 * can edit or delete it. On the user's own side, their row says whether it's
 * in their accounts, with Link / Unlink.
 */
export function EntryModal({ group, entry, onClose }: EntryModalProps) {
  const members = group.members
  const me = members.find((m) => m.isYou)?.id
  const isCost = entry.kind === 'cost'
  const receiver = entry.parts[0]?.memberId ?? null
  // The user's own side of it: they paid it, or received the payment.
  const mySide = entry.paidBy === me || (!isCost && receiver === me)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (editing) return <EntryEditor group={group} kind={entry.kind} entry={entry} onClose={onClose} />

  const currency = entry.currencyCode
  const title = isCost ? entry.description || 'Untitled' : paymentTitle(entry, members)
  const note = !isCost && entry.description && entry.description !== 'Payment' ? entry.description : null
  const recordedBy = entry.recordedBy ? memberName(members, entry.recordedBy) : 'someone who left Frugal'

  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true)
    setError(null)
    try {
      await action()
      after?.()
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  // Whose accounts it's in, for the person who paid (or received) it.
  const accountsMeta = (memberId: string | null, fallback: string) => {
    if (memberId === me) return entry.yourTransactionId ? 'In your accounts' : 'Not in your accounts'
    return memberId && entry.inAccountsOf.includes(memberId) ? 'In their accounts' : fallback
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

  return (
    <>
      <Modal
        open={!deleting}
        onClose={onClose}
        title={title}
        description={[formatDate(entry.date), group.group.name, `Recorded by ${recordedBy}`].join(' · ')}
      >
        {note && <p className="wizard-hint">{note}</p>}

        <section className="sheet-section" aria-labelledby="entry-paid">
          <h3 id="entry-paid" className="sheet-section-title">
            Who paid
          </h3>
          <div className="select-table">{personRow('paid', entry.paidBy, accountsMeta(entry.paidBy, isCost ? 'Paid it all' : 'Paid'), entry.amount)}</div>
        </section>

        <section className="sheet-section" aria-labelledby="entry-split">
          <h3 id="entry-split" className="sheet-section-title">
            {isCost ? 'How it’s split' : 'Who got it'}
          </h3>
          <div className="select-table">
            {isCost
              ? entry.parts.map((p) => personRow(p.memberId, p.memberId, p.memberId === me ? 'Your part' : 'Their part', p.amount))
              : personRow('got', receiver, accountsMeta(receiver, 'Received'), entry.amount)}
          </div>
        </section>

        {mySide &&
          (linking ? (
            <LinkPicker
              groupId={group.group.id}
              entry={entry}
              mine={isCost || entry.paidBy === me ? 'out' : 'in'}
              onPick={(transactionId) => void run(() => expenseGroupsApi.linkTransaction(group.group.id, entry.id, transactionId), () => setLinking(false))}
            />
          ) : (
            <p className="add-person-hint">
              {entry.yourTransactionId ? (
                <>
                  {isCost ? 'Only your part counts in your budget. ' : ''}
                  <button type="button" className="text-button" disabled={busy} onClick={() => void run(() => expenseGroupsApi.unlinkTransaction(group.group.id, entry.id))}>
                    Unlink your transaction
                  </button>
                </>
              ) : (
                <button type="button" className="text-button" onClick={() => setLinking(true)}>
                  Link your transaction
                </button>
              )}
            </p>
          ))}
        {!entry.recordedByYou && <p className="add-person-hint">Only {memberName(members, entry.recordedBy, false)} can change it.</p>}
        {error && <Alert variant="error">{error}</Alert>}

        {entry.recordedByYou && (
          <div className="sheet-actions sheet-actions--split">
            <Button variant="danger" onClick={() => setDeleting(true)}>
              Delete
            </Button>
            <Button variant="primary" onClick={() => setEditing(true)}>
              {isCost ? 'Edit split' : 'Edit payment'}
            </Button>
          </div>
        )}
      </Modal>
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
    </>
  )
}

/** The same "Link your transaction" list as a payment with a person: the same money, closest date first; picking one links it. */
function LinkPicker({ groupId, entry, mine, onPick }: { groupId: string; entry: ExpenseGroupEntry; mine: 'in' | 'out'; onPick: (transactionId: string) => void }) {
  const { candidates, loading } = useEntryCandidates(groupId, entry.id)
  return (
    <LinkTransactionSection
      candidates={candidates}
      loading={loading}
      selectedId={null}
      onPick={(c) => onPick(c.id)}
      hint={`Pick the ${mine === 'out' ? 'money you paid' : 'money you received'}. The group counts it either way; linking puts it in your books.`}
      emptyText={`No ${formatCurrency(entry.amount, entry.currencyCode)} ${mine === 'out' ? 'going out' : 'coming in'} in your accounts yet. Import or add it, then link it here.`}
    />
  )
}
