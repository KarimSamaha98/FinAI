import type { CandidateRow, Category } from 'shared-types'
import { Button } from '../../components/Button'
import { Badge } from '../../components/Badge'
import { Card } from '../../components/Card'
import { Stat, StatGroup } from '../../components/Stat'
import { CategorySelect } from '../../components/CategorySelect'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

interface ImportReviewProps {
  rows: CandidateRow[]
  /** Rows dropped because they look like transactions already imported. */
  skippedDuplicates?: number
  categories: Category[]
  /** rowIndex → chosen category (null = Uncategorized). */
  choices: Record<number, string | null>
  onChange: (rowIndex: number, categoryId: string | null) => void
  onConfirm: () => void
  committing: boolean
}

/**
 * The last step of an import: every row with the category it will be saved
 * with — picked in the deck, or filled in from an earlier transaction with
 * the same name ("Auto") — each still changeable before the import is approved.
 */
export function ImportReview({ rows, skippedDuplicates = 0, categories, choices, onChange, onConfirm, committing }: ImportReviewProps) {
  const autoCount = rows.filter((row) => row.suggestedCategoryId && choices[row.rowIndex] === row.suggestedCategoryId).length
  const uncategorizedCount = rows.filter((row) => !choices[row.rowIndex]).length
  const currency = rows[0]?.currencyCode ?? 'USD'
  const singleCurrency = rows.every((row) => row.currencyCode === currency)
  const moneyOut = rows.filter((row) => row.amount < 0).reduce((sum, row) => sum + row.amount, 0)
  const moneyIn = rows.filter((row) => row.amount > 0).reduce((sum, row) => sum + row.amount, 0)

  return (
    <div className="stack">
      <Card>
        <StatGroup>
          <Stat label="Transactions" value={rows.length} caption={skippedDuplicates > 0 ? `${skippedDuplicates} duplicates skipped` : undefined} />
          <Stat label="Money out" value={singleCurrency ? formatCurrency(moneyOut, currency) : '—'} />
          <Stat label="Money in" value={singleCurrency ? formatCurrency(moneyIn, currency) : '—'} tone={moneyIn > 0 ? 'income' : 'neutral'} />
          <Stat label="Uncategorized" value={uncategorizedCount} caption={autoCount > 0 ? `${autoCount} auto-categorized` : undefined} />
        </StatGroup>
      </Card>

      <ul className="import-review-list">
        {rows.map((row) => {
          const categoryId = choices[row.rowIndex] ?? null
          const isAuto = !!row.suggestedCategoryId && categoryId === row.suggestedCategoryId
          return (
            <li key={row.rowIndex} className="import-review-row">
              <div className="import-review-main">
                <span className="import-review-description">{row.description || 'Untitled'}</span>
                <span className="import-review-date">{formatDate(row.date)}</span>
              </div>
              <span className={`mono import-review-amount${row.amount > 0 ? ' is-income' : ''}`}>
                {formatCurrency(row.amount, row.currencyCode)}
              </span>
              <div className="import-review-category">
                <CategorySelect categories={categories} value={categoryId} onChange={(id) => onChange(row.rowIndex, id)} />
                {isAuto ? (
                  <Badge variant="accent" title="Filled in from an earlier transaction with the same name">
                    Auto
                  </Badge>
                ) : (
                  <span />
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="wizard-nav wizard-nav--end">
        <Button variant="primary" onClick={onConfirm} loading={committing}>
          Import {rows.length} {rows.length === 1 ? 'transaction' : 'transactions'}
        </Button>
      </div>
    </div>
  )
}
