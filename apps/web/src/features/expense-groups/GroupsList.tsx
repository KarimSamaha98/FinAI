import { useState } from 'react'
import type { ExpenseGroupSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { PrivateAmount } from '../../components/PrivateAmount'
import { PeopleIcon, PlusIcon } from '../../components/icons'
import { groupStatus } from './groupText'

interface GroupsListProps {
  groups: ExpenseGroupSummary[]
  selectedId: string | null
  onSelect: (groupId: string) => void
  onCreate: () => void
}

/**
 * The user's groups on the People page, above their people: each with
 * who's in it and the user's balance in it. Archived groups fold away
 * under "Archived".
 */
export function GroupsList({ groups, selectedId, onSelect, onCreate }: GroupsListProps) {
  const [showArchived, setShowArchived] = useState(false)
  const active = groups.filter((g) => !g.archived)
  const archived = groups.filter((g) => g.archived)
  const shown = showArchived ? [...active, ...archived] : active

  return (
    <Card className="people-list group-list">
      <div className="group-list-head">
        <h2 className="group-list-title">Groups</h2>
        <button type="button" className="text-button group-list-new" onClick={onCreate}>
          <PlusIcon /> New
        </button>
      </div>
      {shown.length === 0 ? (
        <p className="add-person-hint group-list-empty">
          {archived.length ? 'All your groups are archived.' : 'For a trip or an event: everyone adds what they paid, and Frugal works out who owes whom.'}
        </p>
      ) : (
        <ul aria-label="Groups">
          {shown.map((group) => {
            const status = groupStatus(group.yourNetHome)
            return (
              <li key={group.id}>
                <button
                  type="button"
                  className={`people-list-row${group.id === selectedId ? ' is-selected' : ''}${group.archived ? ' is-archived' : ''}`}
                  aria-current={group.id === selectedId ? 'true' : undefined}
                  onClick={() => onSelect(group.id)}
                >
                  <span className="avatar avatar-fallback person-initials group-tile" aria-hidden="true">
                    <PeopleIcon />
                  </span>
                  <span className="people-list-name">
                    <span className="people-list-title">{group.name}</span>
                    <span className={`people-list-status is-${status.tone}`}>
                      {status.label}
                      {group.otherNames.length > 0 && <span className="group-list-names"> · {group.otherNames.join(', ')}</span>}
                    </span>
                  </span>
                  {status.tone !== 'settled' && <PrivateAmount className="mono people-list-amount" amount={Math.abs(group.yourNetHome)} currencyCode={group.homeCurrencyCode} />}
                </button>
              </li>
            )
          })}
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
