import type { CSSProperties } from 'react'
import type { AmountKind, Category, CategoryBreakdownPoint } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import { categoryColor } from '../../lib/categoryColor'
import { CategoryIcon } from '../../components/categoryIcons'
import { EmptyState } from '../../components/EmptyState'
import { Skeleton } from '../../components/Skeleton'
import { categoryKey } from './drillDown'

interface CategoryBreakdownProps {
  points: CategoryBreakdownPoint[]
  kind: AmountKind
  categories: Category[]
  currencyCode: string
  loading?: boolean
  /** Called with the category key when a row is picked. */
  onSelect?: (key: string) => void
  /** The selected category key; the other rows recede. */
  selectedKey?: string | null
}

const BAR_COLOR: Record<AmountKind, string> = {
  expense: 'var(--outflow)',
  income: 'var(--amount-positive)',
}

/**
 * Categories ranked by total: each row is the category tile (its ledger
 * colour), name, amount and share, over a bar scaled to the largest
 * category. Rows are buttons, so the breakdown works with a keyboard and the
 * figures are readable without hovering.
 */
export function CategoryBreakdown({ points, kind, categories, currencyCode, loading, onSelect, selectedKey }: CategoryBreakdownProps) {
  if (loading) {
    return (
      <div className="category-breakdown" aria-busy="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="category-breakdown-skeleton">
            <Skeleton shape="block" width={32} height={32} />
            <div className="category-breakdown-skeleton-text">
              <Skeleton width={`${40 + ((i * 13) % 30)}%`} />
              <Skeleton height="0.4rem" width={`${90 - i * 15}%`} />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (points.length === 0) {
    return (
      <EmptyState
        title={kind === 'expense' ? 'No spending in this period' : 'No income in this period'}
        description="Pick another period, or import transactions for this one."
      />
    )
  }

  const sorted = [...points].sort((a, b) => b.total - a.total)
  const max = sorted[0].total || 1
  const sum = sorted.reduce((s, p) => s + p.total, 0) || 1

  return (
    <ul className="category-breakdown insight-chart">
      {sorted.map((point) => {
        const key = categoryKey(point.categoryId)
        const category = categories.find((c) => c.id === point.categoryId)
        const tint = categoryColor(point.categoryId, categories)
        const selected = selectedKey === key
        const share = Math.round((point.total / sum) * 100)
        const amount = formatCurrency(point.total, currencyCode)
        return (
          <li key={key}>
            <button
              type="button"
              className={`category-bar${selected ? ' is-selected' : ''}${selectedKey && !selected ? ' is-dimmed' : ''}`}
              aria-pressed={onSelect ? selected : undefined}
              aria-label={`${point.categoryName}: ${amount}, ${share}% of ${kind === 'expense' ? 'spending' : 'income'}`}
              onClick={onSelect ? () => onSelect(key) : undefined}
              disabled={!onSelect}
            >
              <span
                className={`txn-category category-bar-icon${point.categoryId ? '' : ' is-empty'}`}
                style={tint ? ({ '--category-color': tint } as CSSProperties) : undefined}
                aria-hidden="true"
              >
                <CategoryIcon name={category?.icon ?? null} size={16} />
              </span>
              <span className="category-bar-body">
                <span className="category-bar-head">
                  <span className="category-bar-name">{point.categoryName}</span>
                  <span className="category-bar-share">{share}%</span>
                  <span className="category-bar-amount">{amount}</span>
                </span>
                <span className="category-bar-track" aria-hidden="true">
                  <span className="category-bar-fill" style={{ width: `${(point.total / max) * 100}%`, background: BAR_COLOR[kind] }} />
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
