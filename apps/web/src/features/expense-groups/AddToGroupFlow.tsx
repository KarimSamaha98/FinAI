import { useState } from 'react'
import type { Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { useExpenseGroup, useExpenseGroups } from '../../hooks/useExpenseGroups'
import { EntryEditor } from './EntryEditor'
import { NewGroupSheet } from './NewGroupSheet'

/**
 * "Add to a group" on one of the user's transactions: pick the group, then
 * the expense (money out: paid by the user, split between members) or the
 * payment (money in: someone in the group paid the user back), with the
 * amount, currency and date taken from the transaction and the transaction
 * attached, so Insights counts only the user's part.
 */
export function AddToGroupFlow({ transaction, onClose }: { transaction: Transaction; onClose: () => void }) {
  const { groups, loading } = useExpenseGroups()
  const [groupId, setGroupId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const active = groups.filter((g) => !g.archived)

  if (creating) return <NewGroupSheet onClose={() => setCreating(false)} onCreated={(id) => setGroupId(id)} />
  if (groupId) return <EntryStep groupId={groupId} transaction={transaction} onClose={onClose} />

  const amount = formatCurrency(Math.abs(transaction.amount), transaction.currencyCode)
  return (
    <Modal open onClose={onClose} title="Add to a group" description={`${transaction.description || 'Untitled'} · ${amount}`}>
      {loading ? (
        <SkeletonList rows={3} />
      ) : active.length === 0 ? (
        <EmptyState icon={<PeopleIcon />} title="No groups yet" description="Open one for a trip or an event, then add this to it." />
      ) : (
        <ul className="people-list group-pick-list" aria-label="Your groups">
          {active.map((g) => (
            <li key={g.id}>
              <button type="button" className="people-list-row" onClick={() => setGroupId(g.id)}>
                <span className="avatar avatar-fallback person-initials group-tile" aria-hidden="true">
                  <PeopleIcon />
                </span>
                <span className="people-list-name">
                  <span className="people-list-title">{g.name}</span>
                  <span className="people-list-status">{g.otherNames.length ? `With ${g.otherNames.join(', ')}` : 'Just you so far'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="add-person-hint">
        {transaction.amount < 0
          ? 'It’s added as an expense you paid; choose who it’s for next. Only your part counts in Insights.'
          : 'It’s added as someone in the group paying you back; choose who next.'}
      </p>
      <div className="sheet-actions">
        <Button variant="secondary" onClick={() => setCreating(true)}>
          New group
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Modal>
  )
}

function EntryStep({ groupId, transaction, onClose }: { groupId: string; transaction: Transaction; onClose: () => void }) {
  const { group, loading } = useExpenseGroup(groupId)
  const me = group?.members.find((m) => m.isYou)?.id
  if (loading || !group || !me) {
    return (
      <Modal open onClose={onClose} title="Add to a group">
        <SkeletonList rows={3} />
      </Modal>
    )
  }
  const out = transaction.amount < 0
  return (
    <EntryEditor
      group={group}
      kind={out ? 'cost' : 'payment'}
      prefill={{
        amount: Math.abs(transaction.amount),
        currencyCode: transaction.currencyCode,
        date: transaction.date,
        description: out ? transaction.description : '',
        transactionId: transaction.id,
        ...(out ? { paidBy: me } : { to: me, paidBy: group.members.find((m) => !m.isYou)?.id }),
      }}
      onClose={onClose}
    />
  )
}
