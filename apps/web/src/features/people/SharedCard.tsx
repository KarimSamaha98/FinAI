import { Link } from 'react-router-dom'
import { Card } from '../../components/Card'
import { SkeletonList } from '../../components/Skeleton'
import { Balance } from '../../components/Balance'
import { usePeople } from '../../hooks/usePeople'
import { useExpenseGroups } from '../../hooks/useExpenseGroups'
import { GroupAvatar } from '../expense-groups/GroupDetail'
import { groupMembersLine } from '../expense-groups/groupText'
import { PersonInitials } from './PersonInitials'
import { SharedRow } from './SharedRow'

const MAX_GROUPS = 4
const MAX_PEOPLE = 5

/**
 * Home's Shared card, beside Accounts: where the user stands overall, then
 * their groups (open ones, biggest balance first) and the people they have
 * an open balance with, laid out the same way. Rows open the Shared page
 * with that group or person selected.
 */
export function SharedCard() {
  const { people, loading: peopleLoading } = usePeople()
  const { groups, loading: groupsLoading } = useExpenseGroups()

  if (peopleLoading || groupsLoading) {
    return (
      <Card className="people-card" title="Shared">
        <SkeletonList rows={3} />
      </Card>
    )
  }
  if (!people) return null
  const currency = people.homeCurrencyCode
  const active = groups
    .filter((g) => !g.archived)
    .sort((a, b) => Math.abs(b.yourNetHome) - Math.abs(a.yourNetHome) || b.lastActivity.localeCompare(a.lastActivity))
  const shownGroups = active.slice(0, MAX_GROUPS)
  const shownPeople = people.people.slice(0, MAX_PEOPLE)
  const overall = people.people.reduce((sum, p) => sum + p.net, 0) + active.reduce((sum, g) => sum + g.yourNetHome, 0)
  const empty = shownGroups.length === 0 && shownPeople.length === 0

  return (
    <Card
      className="people-card"
      title="Shared"
      action={
        <Link to="/shared" className="text-button">
          See all
        </Link>
      }
      flush={!empty}
    >
      {empty ? (
        <p className="people-card-empty">
          You’re settled up with everyone. Open a group for a trip or an event on Shared, or split a transaction from Transactions.
        </p>
      ) : (
        <div className="shared-card-body">
          <div className="shared-card-overall">
            <span className="shared-card-overall-label">Overall</span>
            <Balance subject="you" amount={overall} currencyCode={currency} />
          </div>
          {shownGroups.length > 0 && (
            <section aria-label="Groups">
              <div className="shared-section-head">
                <h3 className="shared-section-title">Groups</h3>
              </div>
              <ul className="shared-list">
                {shownGroups.map((g) => (
                  <li key={g.id}>
                    <SharedRow
                      to={`/shared?group=${g.id}`}
                      avatar={<GroupAvatar />}
                      title={g.name}
                      subtitle={groupMembersLine(g)}
                      balance={{ amount: g.yourNetHome, currencyCode: g.homeCurrencyCode, subject: 'you' }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {shownPeople.length > 0 && (
            <section aria-label="People">
              <div className="shared-section-head">
                <h3 className="shared-section-title">People</h3>
              </div>
              <ul className="shared-list">
                {shownPeople.map((p) => (
                  <li key={p.contact.id}>
                    <SharedRow
                      to={`/shared?selected=${p.contact.id}`}
                      avatar={<PersonInitials name={p.contact.displayName} />}
                      title={p.contact.displayName}
                      balance={{ amount: p.net, currencyCode: currency, subject: 'person' }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Card>
  )
}
