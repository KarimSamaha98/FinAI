import { useState } from 'react'
import type { ExpenseGroupSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { PlusIcon } from '../../components/icons'
import { SharedRow } from '../people/SharedRow'
import { GroupAvatar } from './GroupDetail'
import { groupMembersLine } from './groupText'

interface GroupsListProps {
  groups: ExpenseGroupSummary[]
  selectedId: string | null
  onSelect: (groupId: string) => void
  onCreate: () => void
}

/**
 * The user's groups on the Shared page, beside their people and laid out
 * the same way: each with who's in it and the user's balance in it.
 * Archived groups fold away under "Show archived".
 */
export function GroupsList({ groups, selectedId, onSelect, onCreate }: GroupsListProps) {
  const [showArchived, setShowArchived] = useState(false)
  const active = groups.filter((g) => !g.archived)
  const archived = groups.filter((g) => g.archived)
  const shown = showArchived ? [...active, ...archived] : active

  return (
    <Card className="people-list">
      <div className="shared-section-head">
        <h2 className="shared-section-title">Groups</h2>
        <button type="button" className="text-button" onClick={onCreate}>
          <PlusIcon /> New group
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="shared-section-hint">
          {archived.length ? 'All your groups are archived.' : 'For a trip or an event: everyone adds what they paid, and Frugal works out who owes whom.'}
        </p>
      ) : (
        <ul className="shared-list" aria-label="Groups">
          {shown.map((group) => (
            <li key={group.id}>
              <SharedRow
                avatar={<GroupAvatar />}
                title={group.name}
                subtitle={groupMembersLine(group)}
                balance={{ amount: group.yourNetHome, currencyCode: group.homeCurrencyCode, subject: 'you' }}
                selected={group.id === selectedId}
                archived={group.archived}
                onClick={() => onSelect(group.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <button type="button" className="text-button group-list-archived" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
        </button>
      )}
    </Card>
  )
}
