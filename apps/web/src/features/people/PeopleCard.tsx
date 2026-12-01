import { Link } from 'react-router-dom'
import { Card } from '../../components/Card'
import { SkeletonList } from '../../components/Skeleton'
import { PrivateAmount } from '../../components/PrivateAmount'
import { usePeople } from '../../hooks/usePeople'
import { PersonInitials } from './PersonInitials'
import { personStatus } from './peopleText'

/** Home's People table: one row per person with an open balance — they owe you or you owe them — and the amount. */
export function PeopleCard() {
  const { people, loading } = usePeople()

  if (loading) {
    return (
      <Card className="people-card" title="People">
        <SkeletonList rows={3} />
      </Card>
    )
  }
  if (!people) return null
  const currency = people.homeCurrencyCode

  return (
    <Card
      className="people-card"
      title="People"
     
      action={
        <Link to="/people" className="text-button">
          See all
        </Link>
      }
      flush={people.people.length > 0}
    >
      {people.people.length === 0 ? (
        <p className="people-card-empty">
          You’re settled up with everyone. To share a cost, open a transaction in Transactions and choose “Split with people”.
        </p>
      ) : (
        <div className="people-table" role="table" aria-label="People">
          {people.people.map((person) => {
            const status = personStatus(person)
            return (
              <Link key={person.contact.id} to={`/people?selected=${person.contact.id}`} className="people-row" role="row">
                <PersonInitials name={person.contact.displayName} />
                <span className="people-row-name" role="cell">
                  {person.contact.displayName}
                </span>
                <span className={`person-status is-${status.tone}`} role="cell">
                  {status.label}
                </span>
                <span role="cell" className="people-row-amount">
                  {person.net !== 0 && <PrivateAmount className="mono" amount={Math.abs(person.net)} currencyCode={currency} />}
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </Card>
  )
}
