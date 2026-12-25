import { useState } from 'react'
import type { ExpenseGroupSummary } from 'shared-types'
import { SharedRow } from '../people/SharedRow'
import { GroupAvatar } from './GroupDetail'
import { groupMembersLine } from './groupText'

interface GroupsListProps {
  groups: ExpenseGroupSummary[]
  selectedId: string | null
  onSelect: (groupId: string) => void
}

/**
 * The Groups section of the Shared page's list (one card, Groups then
 * People under titles, like Home's Accounts card): each group with who's in
 * it and the user's balance in it. Archived groups fold away under "Show
 * archived".
 */
export function GroupsList({ groups, selectedId, onSelect }: GroupsListProps) {
  const [showArchived, setShowArchived] = useState(false)
  const active = groups.filter((g) => !g.archived)
  const archived = groups.filter((g) => g.archived)
  const shown = showArchived ? [...active, ...archived] : active

  return (
    <section className="shared-bucket" aria-labelledby="shared-groups-title">
      <h2 id="shared-groups-title" className="home-bucket-label">
        Groups
      </h2>
      {shown.length === 0 ? (
        <p className="shared-section-hint">
          {archived.length ? 'All your groups are archived.' : 'For a trip or an event: everyone adds what they paid, and Frugal works out who owes whom.'}
        </p>
      ) : (
        <ul className="shared-list">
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
    </section>
  )
}
