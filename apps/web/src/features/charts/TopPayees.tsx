import type { CSSProperties } from 'react'
import type { AmountKind, Category, TopTransaction } from 'shared-types'
import { categoryColor } from '../../lib/categoryColor'
import { formatCurrency } from '../../lib/formatCurrency'
import { CategoryIcon } from '../../components/categoryIcons'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'

interface TopPayeesProps {
  items: TopTransaction[]
  kind: AmountKind
  categories: Category[]
  /** The API totals each payee in the home currency, whatever the payments' own currency. */
  currencyCode: string
  loading?: boolean
}

function shortDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/**
 * Who the money went to (or came from): payees ranked by their combined
 * total for the period. Drawn like a static ledger row; the meta line says
 * how many payments make up the total and when the last one was.
 */
export function TopPayees({ items, kind, categories, currencyCode, loading }: TopPayeesProps) {
  if (loading) return <SkeletonList rows={5} />
  if (items.length === 0) {
    return <EmptyState title={kind === 'expense' ? 'No spending in this period' : 'No income in this period'} />
  }

  return (
    <ul className="txn-list top-payees">
      {items.map((item) => {
        const category = categories.find((c) => c.id === item.categoryId)
        const tint = categoryColor(item.categoryId, categories)
        const categoryLabel = category?.name ?? item.categoryName ?? 'Uncategorized'
        const noun = kind === 'expense' ? 'payment' : 'deposit'
        const count = `${item.occurrenceCount} ${noun}${item.occurrenceCount === 1 ? '' : 's'}`
        const signed = kind === 'expense' ? -Math.abs(item.amount) : Math.abs(item.amount)
        const amount = formatCurrency(signed, currencyCode)
        const description = item.description || 'No description'
        return (
          <li key={`${item.description}-${item.currencyCode}`} className="txn-item">
            <div className="txn-row is-static">
              <span
                className={`txn-category${category ? '' : ' is-empty'}`}
                style={tint ? ({ '--category-color': tint } as CSSProperties) : undefined}
                aria-hidden="true"
              >
                <CategoryIcon name={category?.icon ?? item.categoryIcon ?? null} size={16} />
              </span>
              <span className="txn-main">
                <span className="txn-title">
                  <span className="txn-description">{description}</span>
                </span>
                <span className="txn-meta">
                  <span className={`txn-meta-category${category ? '' : ' is-empty'}`}>{categoryLabel}</span>
                  <span>{count}</span>
                  <span>Last {shortDate(item.mostRecentDate)}</span>
                </span>
              </span>
              <span className={`txn-amount${kind === 'income' ? ' is-income' : ''}`}>{amount}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
