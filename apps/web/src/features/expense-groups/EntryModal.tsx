import { useState } from 'react'
import type { ExpenseGroupDetail, ExpenseGroupEntry } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { CheckIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { expenseGroupsApi, useEntryCandidates } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { PersonInitials } from '../people/PersonInitials'
import { TransactionPicker } from '../groups/TransactionPicker'
import { EntryEditor } from './EntryEditor'
import { memberName } from './groupText'

interface EntryModalProps {
  group: ExpenseGroupDetail
  entry: ExpenseGroupEntry
  onClose: () => void
}

/**
 * One expense or payment in a group: who paid, who it's for, who recorded
 * it, and whose accounts it's in. Whoever recorded it can edit or delete
 * it; whoever paid it (or received a payment) can attach their own
 * transaction, so their budget counts only their part.
 */
export function EntryModal({ group, entry, onClose }: EntryModalProps) {
  const members = group.members
  const me = members.find((m) => m.isYou)?.id
  const isCost = entry.kind === 'cost'
  const mySide = entry.paidBy === me || (entry.kind === 'payment' && entry.parts[0]?.memberId === me)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (editing) return <EntryEditor group={group} kind={entry.kind} entry={entry} onClose={onClose} />

  const title = isCost ? entry.description : `${memberName(members, entry.paidBy)} paid ${memberName(members, entry.parts[0]?.memberId ?? null, false)}`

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

  return (
    <>
      <Modal open={!deleting} onClose={onClose} title={title} description={`${formatDate(entry.date)} · ${group.group.name}`}>
        <div className="group-entry-view">
          <p className="group-entry-total mono">{formatCurrency(entry.amount, entry.currencyCode)}</p>
          {!isCost && entry.description && entry.description !== 'Payment' && <p className="wizard-hint">{entry.description}</p>}

          {isCost && (
            <section aria-label="How it’s split">
              <h3 className="group-entry-heading">Paid by {memberName(members, entry.paidBy, false)}, for</h3>
              <ul className="group-split-list">
                {entry.parts.map((p) => {
                  const m = members.find((x) => x.id === p.memberId)
                  return (
                    <li key={p.memberId} className="group-split-row">
                      <PersonInitials name={m?.displayName ?? '?'} />
                      <span className="group-split-name">{memberName(members, p.memberId)}</span>
                      <span className="group-split-amount mono">{formatCurrency(p.amount, entry.currencyCode)}</span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <dl className="group-entry-facts">
            <dt>Recorded by</dt>
            <dd>{entry.recordedBy ? memberName(members, entry.recordedBy) : 'Someone who left Frugal'}</dd>
            {entry.inAccountsOf.length > 0 && (
              <>
                <dt>In the accounts of</dt>
                <dd>{entry.inAccountsOf.map((id) => memberName(members, id)).join(', ')}</dd>
              </>
            )}
          </dl>

          {mySide && (
            <section className="group-entry-mine" aria-label="Your transaction">
              {entry.yourTransactionId ? (
                <p className="group-entry-linked">
                  <CheckIcon /> In your accounts. {isCost ? 'Only your part counts in your budget.' : entry.paidBy === me ? 'It counts as your spending.' : 'It isn’t counted as income.'}
                  <button type="button" className="text-button" disabled={busy} onClick={() => void run(() => expenseGroupsApi.unlinkTransaction(group.group.id, entry.id))}>
                    Unlink
                  </button>
                </p>
              ) : linking ? (
                <LinkPicker
                  groupId={group.group.id}
                  entryId={entry.id}
                  onPick={(transactionId) => void run(() => expenseGroupsApi.linkTransaction(group.group.id, entry.id, transactionId), () => setLinking(false))}
                />
              ) : (
                <p className="add-person-hint">
                  Not in your accounts yet.{' '}
                  <button type="button" className="text-button" onClick={() => setLinking(true)}>
                    Link your transaction
                  </button>
                </p>
              )}
            </section>
          )}
          {!entry.recordedByYou && <p className="add-person-hint">Only {memberName(members, entry.recordedBy, false)} can change it.</p>}
          {error && <Alert variant="error">{error}</Alert>}
        </div>
        <div className="sheet-actions">
          {entry.recordedByYou && (
            <>
              <Button variant="danger" onClick={() => setDeleting(true)}>
                Delete
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
            </>
          )}
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Modal>
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={isCost ? `Delete ${entry.description}?` : 'Delete this payment?'}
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

function LinkPicker({ groupId, entryId, onPick }: { groupId: string; entryId: string; onPick: (transactionId: string) => void }) {
  const { candidates, loading } = useEntryCandidates(groupId, entryId)
  return (
    <TransactionPicker
      items={candidates}
      loading={loading}
      onPick={(item) => onPick(item.id)}
      emptyText="No transaction of yours with the same amount and currency yet. Import or add it, then link it here."
    />
  )
}
