import { useState } from 'react'
import type { DuplicateSet, Transaction } from 'shared-types'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { SegmentedControl } from '../../components/SegmentedControl'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useAccounts } from '../../hooks/useAccounts'
import { useCategories } from '../../hooks/useCategories'
import { DuplicatesPanel } from './DuplicatesPanel'
import { CategorizePanel } from './CategorizePanel'

type Step = 'duplicates' | 'categorize'

const EMPTY_TRANSACTIONS: Transaction[] = []
const EMPTY_SETS: DuplicateSet[] = []

/**
 * Clean up a backlog of transactions: first remove duplicates (so nothing is
 * categorized only to be deleted), then categorize what's left a merchant at
 * a time. Opened from the "uncategorized" notice on Transactions.
 */
export function CleanupPage() {
  const all = useApiQuery<Transaction[]>('/transactions', { keepPrevious: true })
  const duplicates = useApiQuery<DuplicateSet[]>('/transactions/duplicates', { keepPrevious: true })
  const { accounts } = useAccounts()
  const { activeCategories } = useCategories()

  const transactions = all.data ?? EMPTY_TRANSACTIONS
  const uncategorized = transactions.filter((t) => !t.categoryId)
  const categorized = transactions.filter((t) => t.categoryId)
  const sets = duplicates.data ?? EMPTY_SETS

  // Start on duplicates when there are any; the user can switch either way.
  const [chosenStep, setChosenStep] = useState<Step | null>(null)
  const step: Step = chosenStep ?? (duplicates.loading || sets.length > 0 ? 'duplicates' : 'categorize')

  return (
    <Page>
      <PageHeader
        backTo="/accounts"
        title="Clean up transactions"
        description="Remove duplicates, then categorize what’s left a merchant at a time."
      />
      <SegmentedControl
        value={step}
        onChange={setChosenStep}
        ariaLabel="Clean-up step"
        className="cleanup-steps"
        options={[
          { value: 'duplicates', label: duplicates.loading ? '1. Duplicates' : `1. Duplicates (${sets.length.toLocaleString()})` },
          { value: 'categorize', label: all.loading ? '2. Categorize' : `2. Categorize (${uncategorized.length.toLocaleString()})` },
        ]}
      />
      {step === 'duplicates' ? (
        <DuplicatesPanel sets={sets} loading={duplicates.loading} error={duplicates.error} accounts={accounts} />
      ) : (
        <CategorizePanel uncategorized={uncategorized} categorized={categorized} categories={activeCategories} loading={all.loading} error={all.error} />
      )}
    </Page>
  )
}
