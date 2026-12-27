import { useState } from 'react'
import type { Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { useExpenseGroup, useExpenseGroups } from '../../hooks/useExpenseGroups'
import { apiErrorMessage, useContacts, useOpenEntries } from '../../hooks/usePeople'
import { EntryEditor } from '../expense-groups/EntryEditor'
import { NewGroupSheet } from '../expense-groups/NewGroupSheet'
import { SharedRow } from '../people/SharedRow'
import { GroupAvatar } from '../expense-groups/GroupDetail'
import { groupMembersLine } from '../expense-groups/groupText'
import { RecordedMatchCard } from './RecordedMatchCard'
import { linkRecorded } from './linkRecorded'

/** What the flow needs of the transaction. */
export type SplitFlowTransaction = Pick<Transaction, 'id' | 'date' | 'description' | 'amount' | 'currencyCode'>

/**
 * Shared… → Split on money out:
 * - **Already recorded** (the recommended links): costs the user paid that
 *   are in Shared without their transaction, with a person or in a group,
 *   the same money. Link this transaction to one.
 * - Or something new, "Who's it with?": **People** (the split wizard) or
 *   one of the user's **groups** (a cost paid by the user, amount, currency
 *   and date from the transaction, the transaction attached, so Insights
 *   counts only the user's part).
 */
export function SplitFlow({ transaction, onClose, onPickPeople }: { transaction: SplitFlowTransaction; onClose: () => void; onPickPeople: () => void }) {
  const { groups, loading } = useExpenseGroups()
  const { matches, loading: matchesLoading } = useOpenEntries(transaction.id)
  const { contacts } = useContacts()
  const [groupId, setGroupId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = groups.filter((g) => !g.archived)
  const costs = matches.filter((m) => m.kind === 'cost')
  const selectedId = picked ?? costs.find((m) => m.likely)?.shareId ?? null
  const selected = costs.find((m) => m.shareId === selectedId) ?? null

  if (creating) return <NewGroupSheet onClose={() => setCreating(false)} onCreated={(id) => setGroupId(id)} />
  if (groupId) return <GroupCostStep groupId={groupId} transaction={transaction} onClose={onClose} />

  async function link() {
    if (!selected) return
    setSaving(true)
    setError(null)
    try {
      await linkRecorded(selected, transaction.id)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t link it. Try again.'))
      setSaving(false)
    }
  }

  const amount = formatCurrency(Math.abs(transaction.amount), transaction.currencyCode)
  return (
    <Modal open onClose={onClose} title="Split" description={`${transaction.description || 'Untitled'} · ${amount}`}>
      {matchesLoading ? (
        <SkeletonList rows={1} />
      ) : (
        costs.length > 0 && (
          <section className="sheet-section" aria-labelledby="split-recorded-title">
            <h3 id="split-recorded-title" className="sheet-section-title">
              Already recorded
            </h3>
            <p className="add-person-hint">The same {amount}, recorded in Shared as paid by you, without your transaction. Link this one to it, so it counts once.</p>
            <div className="option-list" role="radiogroup" aria-label="Already recorded">
              {costs.map((m) => (
                <RecordedMatchCard
                  key={m.shareId}
                  match={m}
                  contactName={contacts.find((c) => c.id === m.contactId)?.displayName ?? 'Someone'}
                  incoming={false}
                  checked={m.shareId === selectedId}
                  onSelect={() => setPicked(m.shareId)}
                />
              ))}
            </div>
          </section>
        )
      )}
      <section className="sheet-section" aria-labelledby="split-people-title">
        <h3 id="split-people-title" className="sheet-section-title">
          {costs.length > 0 ? 'Or split it with people' : 'With people'}
        </h3>
        <ul className="shared-list" aria-label="With people">
          <li>
            <SharedRow avatar={<GroupAvatar />} title="People" subtitle="One or more people: their parts add to what they owe you" onClick={onPickPeople} />
          </li>
        </ul>
      </section>
      <section className="sheet-section" aria-labelledby="split-group-title">
        <h3 id="split-group-title" className="sheet-section-title">
          {costs.length > 0 ? 'Or in a group' : 'In a group'}
        </h3>
        {loading ? (
          <SkeletonList rows={3} />
        ) : active.length === 0 ? (
          <EmptyState icon={<PeopleIcon />} title="No groups yet" description="Open one for a trip or an event, then add this to it." />
        ) : (
          <ul className="shared-list" aria-label="Your groups">
            {active.map((g) => (
              <li key={g.id}>
                <SharedRow avatar={<GroupAvatar />} title={g.name} subtitle={groupMembersLine(g)} onClick={() => setGroupId(g.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="add-person-hint">Either way, choose who it’s for next. Only your part counts in Insights.</p>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={() => setCreating(true)}>
          New group
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {costs.length > 0 && (
          <Button variant="primary" onClick={() => void link()} disabled={!selected} loading={saving}>
            Link
          </Button>
        )}
      </div>
    </Modal>
  )
}

/** A cost in the group paid by the user: the group's editor, prefilled from the transaction. */
function GroupCostStep({ groupId, transaction, onClose }: { groupId: string; transaction: SplitFlowTransaction; onClose: () => void }) {
  const { group, loading } = useExpenseGroup(groupId)
  const me = group?.members.find((m) => m.isYou)?.id
  if (loading || !group || !me) {
    return (
      <Modal open onClose={onClose} title="Split">
        <SkeletonList rows={3} />
      </Modal>
    )
  }
  return (
    <EntryEditor
      group={group}
      kind="cost"
      prefill={{
        amount: Math.abs(transaction.amount),
        currencyCode: transaction.currencyCode,
        date: transaction.date,
        description: transaction.description,
        transactionId: transaction.id,
        paidBy: me,
      }}
      onClose={onClose}
    />
  )
}
