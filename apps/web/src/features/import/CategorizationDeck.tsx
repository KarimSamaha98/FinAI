import { useState } from 'react'
import type { Category, CandidateRow } from 'shared-types'
import { EmptyState } from '../../components/EmptyState'
import { IconButton } from '../../components/IconButton'
import { ChevronLeftIcon } from '../../components/icons'
import { Button } from '../../components/Button'
import { CategoryIcon } from '../../components/categoryIcons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

export interface CategorizedRow {
  rowIndex: number
  /** null = import as Uncategorized (categorization skipped). */
  categoryId: string | null
}

interface CategorizationDeckProps {
  rows: CandidateRow[]
  categories: Category[]
  onDone: (categorized: CategorizedRow[]) => void
  /** Called after every choice with the rows so far, so a parent can save them if the deck is closed early. */
  onProgress?: (categorized: CategorizedRow[]) => void
  /** Hide Skip All where closing the deck already does the same (default: shown). */
  showSkipAll?: boolean
  /** Note under the Skip buttons; defaults to the import wording. */
  skipHint?: string
}

export function CategorizationDeck({ rows, categories, onDone, onProgress, showSkipAll = true, skipHint }: CategorizationDeckProps) {
  const [cursor, setCursor] = useState(0)
  const [choices, setChoices] = useState<Record<number, string | null>>({})

  const currentRow = rows[cursor]
  // Every category is shown, in the order the user arranged them in Settings.
  const allCategories = categories
  const selectedCategoryId = currentRow ? choices[currentRow.rowIndex] : undefined

  function toCategorized(next: Record<number, string | null>): CategorizedRow[] {
    return rows.map((row) => ({ rowIndex: row.rowIndex, categoryId: next[row.rowIndex] ?? null }))
  }

  function finish(next: Record<number, string | null>) {
    onDone(toCategorized(next))
  }

  function choose(categoryId: string | null) {
    const next = { ...choices, [currentRow.rowIndex]: categoryId }
    setChoices(next)
    onProgress?.(toCategorized(next))
    if (cursor + 1 >= rows.length) {
      finish(next)
      return
    }
    setCursor(cursor + 1)
  }

  function goBack() {
    if (cursor > 0) setCursor(cursor - 1)
  }

  /** Import this row and every remaining one as Uncategorized, keeping choices already made for earlier rows. */
  function skipRemaining() {
    const next = { ...choices }
    for (const row of rows.slice(cursor)) next[row.rowIndex] = null
    finish(next)
  }

  if (rows.length === 0) {
    return <EmptyState title="Nothing to categorize" description="Every row in this file is already in your transactions." />
  }

  const isIncome = currentRow.amount > 0
  const remaining = rows.length - cursor

  return (
    <div className="categorize-deck">
      <div className="categorize-deck-progress">
        <IconButton variant="plain" size="small" label="Previous transaction" icon={<ChevronLeftIcon />} onClick={goBack} disabled={cursor === 0} />
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={cursor} aria-label="Categorized">
          <span style={{ width: `${(cursor / rows.length) * 100}%` }} />
        </div>
        <span className="categorize-deck-count">
          {cursor + 1} of {rows.length}
        </span>
      </div>

      <div className="categorize-deck-txn">
        <div className="categorize-deck-txn-text">
          <span className="categorize-deck-description">{currentRow.description || 'No description'}</span>
          <span className="categorize-deck-date">{formatDate(currentRow.date)}</span>
        </div>
        <span className={`mono categorize-deck-amount${isIncome ? ' is-income' : ''}`}>{formatCurrency(currentRow.amount, currentRow.currencyCode)}</span>
      </div>

      <div role="group" aria-label="Choose a category" className="categorize-deck-options">
        {allCategories.map((category) => {
          const isSelected = category.id === selectedCategoryId
          return (
            <button
              key={category.id}
              type="button"
              className={`category-option${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              onClick={() => choose(category.id)}
            >
              <CategoryIcon name={category.icon} />
              <span>{category.name}</span>
            </button>
          )
        })}
      </div>

      <div className="categorize-deck-footer">
        <p className="categorize-deck-hint">{skipHint ?? 'Skipped transactions import as Uncategorized. You can categorize them later.'}</p>
        <div className="cluster">
          {showSkipAll && remaining > 1 && (
            <Button variant="ghost" onClick={skipRemaining}>
              Skip remaining {remaining}
            </Button>
          )}
          <Button variant="secondary" onClick={() => choose(null)}>
            Skip
          </Button>
        </div>
      </div>
    </div>
  )
}
