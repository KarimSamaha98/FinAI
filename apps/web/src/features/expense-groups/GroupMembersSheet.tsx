import { useState } from 'react'
import type { ExpenseGroupDetail } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { IconButton } from '../../components/IconButton'
import { PencilIcon, TrashIcon } from '../../components/icons'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { ContactPicker } from '../people/ContactPicker'
import { PersonInitials } from '../people/PersonInitials'

/**
 * Who's in a group: each member (on Frugal, or a name waiting to join),
 * rename or take out someone with nothing in the ledger, and add people
 * from the user's People.
 */
export function GroupMembersSheet({ group, onClose }: { group: ExpenseGroupDetail; onClose: () => void }) {
  const groupId = group.group.id
  const [adding, setAdding] = useState<string[]>([])
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const involved = new Set(group.entries.flatMap((e) => [e.paidBy, ...e.parts.map((p) => p.memberId)]))

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      return true
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Members" description={group.group.name}>
      <ul className="group-member-list" aria-label="Members">
        {group.members.map((m) => (
          <li key={m.id} className="group-member-row">
            <PersonInitials name={m.displayName} />
            {renaming?.id === m.id ? (
              <form
                className="group-member-rename"
                onSubmit={(e) => {
                  e.preventDefault()
                  const value = renaming.value.trim()
                  if (!value || value === m.displayName) return setRenaming(null)
                  void run(() => expenseGroupsApi.renameMember(groupId, m.id, value)).then((ok) => ok && setRenaming(null))
                }}
              >
                <input type="text" maxLength={80} value={renaming.value} autoFocus aria-label={`New name for ${m.displayName}`} onChange={(e) => setRenaming({ id: m.id, value: e.target.value })} />
                <Button size="sm" variant="primary" type="submit" loading={busy}>
                  Save
                </Button>
              </form>
            ) : (
              <span className="group-member-name">
                <span>{m.isYou ? `${m.displayName} (you)` : m.displayName}</span>
                <span className="group-member-meta">{m.onFrugal ? (m.username ? `On Frugal · @${m.username}` : 'On Frugal') : 'Not on Frugal yet: can join with the group’s link'}</span>
              </span>
            )}
            {renaming?.id !== m.id && (
              <span className="group-member-actions">
                <IconButton variant="plain" size="small" label={`Rename ${m.displayName}`} icon={<PencilIcon />} onClick={() => setRenaming({ id: m.id, value: m.displayName })} />
                {!m.isYou && !m.onFrugal && !involved.has(m.id) && (
                  <IconButton variant="plain" size="small" label={`Take ${m.displayName} out`} icon={<TrashIcon />} onClick={() => void run(() => expenseGroupsApi.removeMember(groupId, m.id))} />
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="field-group">
        <span className="field-label">Add people</span>
        <ContactPicker multiple selectedIds={adding} onChange={setAdding} />
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
        <Button
          variant="primary"
          disabled={adding.length === 0}
          loading={busy}
          onClick={() =>
            void run(async () => {
              for (const contactId of adding) await expenseGroupsApi.addMember(groupId, { contactId })
            }).then((ok) => ok && setAdding([]))
          }
        >
          Add {adding.length > 1 ? `${adding.length} people` : 'to group'}
        </Button>
      </div>
    </Modal>
  )
}
