import { useState } from 'react'
import type { ExpenseGroupDetail, ExpenseGroupEntry } from 'shared-types'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatCurrency } from '../../lib/formatCurrency'
import { expenseGroupsApi, useEntryCandidates } from '../../hooks/useExpenseGroups'
import { LinkTransactionSection } from '../shared/LinkTransactionSection'
import { useLinkAction } from '../shared/useLinkAction'
import { PaymentView } from '../shared/PaymentView'
import { sideLine } from '../shared/accountsStatus'
import { RecordView } from '../shared/RecordView'
import { EntryEditor } from './EntryEditor'
import { entrySide, entrySides, memberName, paymentTitle } from './groupText'

interface EntryModalProps {
  group: ExpenseGroupDetail
  entry: ExpenseGroupEntry
  onClose: () => void
}

/**
 * One transaction in a group, in the one popup layout (RecordView):
 * - a payment: the same view as a payback with a person (PaymentView);
 * - a cost: Who paid (their status: yours is which transaction) and How
 *   it's split.
 * Either way, on your own side: Link your transaction (the same money,
 * closest date first) or Unlink it. Whoever recorded it can edit or delete it.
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
  const linking = useLinkAction({
    linked: !!entry.yourTransactionId,
    link: (transactionId) => expenseGroupsApi.linkTransaction(group.group.id, entry.id, transactionId),
    unlink: () => expenseGroupsApi.unlinkTransaction(group.group.id, entry.id),
  })
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (editing) return <EntryEditor group={group} kind={entry.kind} entry={entry} onClose={onClose} />

  const currency = entry.currencyCode
  const recordedBy = entry.recordedByYou ? null : entry.recordedBy ? memberName(members, entry.recordedBy, false) : 'someone who left Frugal'
  const hasActions = entry.recordedByYou || mySide
  const actions = hasActions && (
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
      {mySide && linking.button}
    </>
  )
  const below = (
    <>
      {linkable && (
        <LinkTransactionSection
          candidates={candidates}
          loading={candidatesLoading}
          selectedId={linking.picked?.id ?? null}
          onPick={linking.setPicked}
          emptyText={`No ${formatCurrency(entry.amount, currency)} ${entry.paidBy === me ? 'going out' : 'coming in'} in your accounts yet. Paid in cash? Then there’s nothing to link.`}
        />
      )}
      {linking.error}
    </>
  )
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

  const shared = { open: !deleting, onClose, date: entry.date, context: group.group.name, recordedBy, currencyCode: currency, actions: actions || undefined }

  if (!isCost) {
    return (
      <>
        <PaymentView
          {...shared}
          title={paymentTitle(entry, members)}
          amount={entry.amount}
          note={entry.description && entry.description !== 'Payment' ? entry.description : null}
          payer={entrySide(group, entry, entry.paidBy)}
          receiver={entrySide(group, entry, receiver)}
        >
          {below}
        </PaymentView>
        {confirm}
      </>
    )
  }

  return (
    <>
      <RecordView
        {...shared}
        title={entry.description || 'Untitled'}
        sides={entrySides(group, entry)}
        sections={[
          { title: 'Who paid', lines: [sideLine('paid', entrySide(group, entry, entry.paidBy), entry.amount)] },
          {
            title: 'How it’s split',
            lines: entry.parts.map((p) => ({ key: p.memberId, name: memberName(members, p.memberId), meta: p.memberId === me ? 'Your part' : 'Their part', amount: p.amount })),
          },
        ]}
      >
        {below}
      </RecordView>
      {confirm}
    </>
  )
}
