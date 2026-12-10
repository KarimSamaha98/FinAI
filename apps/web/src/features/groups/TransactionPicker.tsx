import { useState } from 'react'
import { EmptyState } from '../../components/EmptyState'
import { SearchInput } from '../../components/SearchInput'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatShortDate } from '../../lib/formatDate'
import { Badge } from '../../components/Badge'

export interface PickableTransaction {
  id: string
  date: string
  description: string
  amount: number
  /** What's not in a group yet, signed like amount (omitted: all of it). */
  available?: number
  currencyCode: string
  accountName: string | null
  /** Shown with a "Likely match" chip. */
  likely?: boolean
}

interface TransactionPickerProps {
  items: PickableTransaction[]
  loading: boolean
  selectedId?: string | null
  onPick: (item: PickableTransaction) => void
  emptyText: string
  /**
   * Search on the server instead: the field is controlled, and `items` are
   * taken as already matching it (no filtering here). Omitted: `items` are
   * filtered by description as the user types.
   */
  search?: { query: string; onChange: (query: string) => void }
}

/** Search the user's transactions and pick one. A transaction partly in another group shows what's left of it. */
export function TransactionPicker({ items, loading, selectedId = null, onPick, emptyText, search }: TransactionPickerProps) {
  const [localQuery, setLocalQuery] = useState('')
  const query = search ? search.query : localQuery
  const setQuery = search ? search.onChange : setLocalQuery
  const term = query.trim().toLowerCase()
  const visible = !search && term ? items.filter((c) => c.description.toLowerCase().includes(term)) : items

  return (
    <>
      <SearchInput value={query} onChange={setQuery} aria-label="Search transactions" />
      {loading ? (
        <SkeletonList rows={4} />
      ) : visible.length === 0 ? (
        <EmptyState title="No transactions to pick" description={emptyText} />
      ) : (
        <div className="select-table" role="radiogroup" aria-label="Transactions">
          {visible.slice(0, 100).map((c) => {
            const checked = selectedId === c.id
            return (
              <label key={c.id} className={`select-row${checked ? ' is-selected' : ''}`}>
                <input type="radio" name="transaction-picker" checked={checked} onChange={() => onPick(c)} />
                <span className="select-row-date">{formatShortDate(c.date)}</span>
                <span className="select-row-main">
                  <span className="select-row-title">
                    {c.description || 'Untitled'}
                    {c.likely && <Badge variant="accent">Likely match</Badge>}
                  </span>
                  <span className="select-row-meta">
                    {[c.accountName, c.available !== undefined && c.available !== c.amount ? `${formatCurrency(Math.abs(c.available), c.currencyCode)} left` : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className={`mono select-row-amount${c.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(c.amount, c.currencyCode)}</span>
              </label>
            )
          })}
        </div>
      )}
    </>
  )
}
