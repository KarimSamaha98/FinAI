import type { LinkedShareItem } from 'shared-types'
import { Card } from '../../components/Card'
import { Badge } from '../../components/Badge'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

/**
 * What a linked person shared with you, from their side: their transaction's
 * description, date and total, and what it does to your balance. A payment
 * you both recorded shows here too, marked "Counted once": your own record
 * of it already counts.
 */
export function LinkedShares({ name, items }: { name: string; items: LinkedShareItem[] }) {
  if (items.length === 0) return null
  return (
    <Card title={`Shared by ${name}`} description={`From ${name}’s own transactions on Frugal. They show up here as soon as ${name} saves them.`} flush>
      <ul className="linked-shares" aria-label={`Shared by ${name}`}>
        {items.map((item) => (
          <li key={item.shareId} className={`linked-share${item.counted ? '' : ' is-not-counted'}`}>
            <span className="linked-share-text">
              <span className="linked-share-title">{item.description}</span>
              <span className="linked-share-meta">
                {formatDate(item.date)} · {item.transactionAmount < 0 ? `${name} paid` : `${name} received`} {formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)}
              </span>
            </span>
            <span className="linked-share-effect">
              <span className={`mono linked-share-amount ${item.amount < 0 ? 'is-owe' : 'is-owed'}`}>
                {item.amount < 0 ? 'You owe ' : 'Owes you '}
                {formatCurrency(Math.abs(item.amount), item.currencyCode)}
              </span>
              {!item.counted && <Badge title="You recorded this payment too: it counts once.">Counted once</Badge>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
