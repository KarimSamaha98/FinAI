import { Link } from 'react-router-dom'
import type { Category, DisplayRow } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import { useInsightTransactions } from '../../hooks/useInsightTransactions'
import { CategoryIcon } from '../../components/categoryIcons'
import { IconButton } from '../../components/IconButton'
import { Skeleton } from '../../components/Skeleton'
import { ChevronRightIcon, CloseIcon } from '../../components/icons'
import { byHomeValue } from './insightsView'

/** At most this many transactions render in the panel; "Show all" opens the full list. */
const MAX_VISIBLE_ROWS = 10

interface InsightDrillPanelProps {
  range: { from: string; to: string }
  match: (row: DisplayRow) => boolean
  categories: Category[]
  currencyCode: string
  title: string
  /** The full list of this breakdown (Insights' /insights/transactions sub-page). */
  showAllHref?: string
  onClose: () => void
}


/**
 * The transactions behind a selected bar, category or day. Fetches its own
 * rows for the range so it never shows data captured at click time. Rows are a
 * compact single-line ledger row, largest first, capped at ten; "Show all"
 * opens the whole breakdown as a sub-page of Insights, whose back button
 * returns here with the panel still open.
 */
export function InsightDrillPanel({ range, match, categories, currencyCode, title, showAllHref, onClose }: InsightDrillPanelProps) {
  const { rows, loading, error } = useInsightTransactions(range)
  const filtered = rows.filter(match).sort(byHomeValue)
  const total = filtered.reduce((sum, row) => sum + (row.convertedValue ?? row.amount), 0)
  const visible = filtered.slice(0, MAX_VISIBLE_ROWS)
  const countLabel = `${filtered.length} ${filtered.length === 1 ? 'transaction' : 'transactions'}`

  return (
    <div className="insight-drill-content">
      <div className="insight-drill-top">
        <div className="insight-drill-heading">
          <p className="insight-drill-title">{title}</p>
          {!loading && !error && (
            <p className="insight-drill-summary">
              {countLabel} · <span className="mono">{formatCurrency(Math.abs(total), currencyCode)}</span>
            </p>
          )}
        </div>
        <IconButton variant="plain" size="small" icon={<CloseIcon />} label="Close transactions" onClick={onClose} />
      </div>

      {loading && (
        <div className="drill-txn-list" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="drill-txn">
              <Skeleton shape="circle" width={14} height={14} />
              <Skeleton width={`${55 + ((i * 17) % 30)}%`} />
              <Skeleton width={56} />
            </div>
          ))}
        </div>
      )}
      {error && <p className="insight-drill-note">{error}</p>}
      {!loading && !error && filtered.length === 0 && <p className="insight-drill-note">No transactions.</p>}

      {!loading && visible.length > 0 && (
        <ul className="drill-txn-list">
          {visible.map((row, index) => {
            const category = categories.find((c) => c.id === row.categoryId)
            return (
              <li key={`${row.kind}-${index}-${row.sourceTransactionIds[0]}`} className="drill-txn">
                <span className="drill-txn-icon" aria-hidden="true">
                  <CategoryIcon name={category?.icon ?? null} />
                </span>
                <span className="drill-txn-desc" title={row.description}>
                  {row.description || 'No description'}
                </span>
                <span className={`drill-txn-amount${row.amount > 0 ? ' is-income' : ''}${row.amount === 0 ? ' is-zero' : ''}`}>
                  {formatCurrency(row.amount, row.currencyCode)}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {!loading && !error && filtered.length > 0 && showAllHref && (
        <Link to={showAllHref} className="drill-show-all">
          {filtered.length === 1 ? 'Show transaction' : `Show all ${filtered.length} transactions`}
          <ChevronRightIcon />
        </Link>
      )}
    </div>
  )
}
