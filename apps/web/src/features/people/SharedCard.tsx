import { Card } from '../../components/Card'
import { SkeletonList } from '../../components/Skeleton'
import { usePeople } from '../../hooks/usePeople'
import { useExpenseGroups } from '../../hooks/useExpenseGroups'
import { GroupAvatar } from '../expense-groups/GroupDetail'
import { groupMembersLine } from '../expense-groups/groupText'
import { PersonInitials } from './PersonInitials'
import { SharedRow } from './SharedRow'

const MAX_GROUPS = 4
const MAX_PEOPLE = 5

/**
 * Home's Shared card, laid out like the Accounts card beside it: the
 * user's open groups (biggest balance first) and the people they have an
 * open balance with, under Groups and People titles. Rows open the Shared
 * page with that group or person selected.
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
  const shownGroups = groups
    .filter((g) => !g.archived)
    .sort((a, b) => Math.abs(b.yourNetHome) - Math.abs(a.yourNetHome) || b.lastActivity.localeCompare(a.lastActivity))
    .slice(0, MAX_GROUPS)
  const shownPeople = people.people.slice(0, MAX_PEOPLE)
  const empty = shownGroups.length === 0 && shownPeople.length === 0

  return (
    <Card className="people-card" title="Shared" flush={!empty}>
      {empty ? (
        <p className="people-card-empty">
          You’re settled up with everyone. Open a group for a trip or an event on Shared, or split a transaction from Transactions.
        </p>
      ) : (
        <>
          {shownGroups.length > 0 && (
            <section className="home-bucket" aria-label="Groups">
              <h3 className="home-bucket-label">Groups</h3>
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
            <section className="home-bucket" aria-label="People">
              <h3 className="home-bucket-label">People</h3>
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
        </>
      )}
    </Card>
  )
}
