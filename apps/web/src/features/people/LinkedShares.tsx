import type { LinkedShareItem } from 'shared-types'
import { Card } from '../../components/Card'
import { LinkIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

/**
 * The costs a connected person split with you, from their side: their
 * transaction's description, date and total, and your share. In sync: they
 * show up as soon as they save them, and you both see the same.
 */
export function LinkedShares({ name, items }: { name: string; items: LinkedShareItem[] }) {
  if (items.length === 0) return null
  return (
    <Card title={`Split by ${name}`} description={`Costs ${name} paid and split with you. In sync: you both see these.`} flush>
      <ul className="linked-shares" aria-label={`Split by ${name}`}>
        {items.map((item) => (
          <li key={item.shareId} className="linked-share">
            <span className="linked-share-text">
              <span className="linked-share-title">{item.description}</span>
              <span className="linked-share-meta">
                {formatDate(item.date)} · {name} paid {formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)}
                <span className="txn-meta-note is-sync">
                  <LinkIcon />
                  In sync
                </span>
              </span>
            </span>
            <span className={`mono linked-share-amount ${item.amount < 0 ? 'is-owe' : 'is-owed'}`}>
              {item.amount < 0 ? 'You owe ' : 'Owes you '}
              {formatCurrency(Math.abs(item.amount), item.currencyCode)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
