import type { ReactNode } from 'react'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatShortDate } from '../../lib/formatDate'

/** One of the user's transactions that could be their side of a record: the same money. */
export interface LinkCandidate {
  id: string
  date: string
  description: string
  amount: number
  currencyCode: string
  accountName: string | null
  /** Within a week of the record. */
  likely?: boolean
}

interface LinkTransactionSectionProps {
  candidates: LinkCandidate[]
  loading: boolean
  error?: string | null
  selectedId: string | null
  onPick: (candidate: LinkCandidate) => void
  /** Under the title, only when something needs saying. */
  hint?: ReactNode
  /** When there's nothing to link yet. */
  emptyText: string
  title?: string
}

/**
 * "Link your transaction", everywhere something recorded in Shared can have
 * the user's own transaction behind it: a group entry, a payment with a
 * person, or a payback the other person recorded. Only the same money
 * qualifies (same currency and amount, the right direction), so it's usually
 * one or two rows: a plain list, closest date first, no search.
 */
export function LinkTransactionSection({ candidates, loading, error, selectedId, onPick, hint, emptyText, title = 'Link your transaction' }: LinkTransactionSectionProps) {
  return (
    <section className="sheet-section" aria-labelledby="link-transaction-title">
      <h3 id="link-transaction-title" className="sheet-section-title">
        {title}
      </h3>
      {hint && <p className="add-person-hint">{hint}</p>}
      {error ? (
        <Alert variant="error">{error}</Alert>
      ) : loading ? (
        <SkeletonList rows={2} />
      ) : candidates.length === 0 ? (
        <EmptyState title="Nothing to link yet" description={emptyText} />
      ) : (
        <div className="select-table" role="radiogroup" aria-label="Your transactions">
          {candidates.map((c) => {
            const checked = selectedId === c.id
            return (
              <label key={c.id} className={`select-row${checked ? ' is-selected' : ''}`}>
                <input type="radio" name="link-transaction" checked={checked} onChange={() => onPick(c)} />
                <span className="select-row-date">{formatShortDate(c.date)}</span>
                <span className="select-row-main">
                  <span className="select-row-title">
                    {c.description || 'Untitled'}
                    {c.likely && <Badge variant="accent">Likely match</Badge>}
                  </span>
                  <span className="select-row-meta">{c.accountName}</span>
                </span>
                <span className={`mono select-row-amount${c.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(c.amount, c.currencyCode)}</span>
              </label>
            )
          })}
        </div>
      )}
    </section>
  )
}
