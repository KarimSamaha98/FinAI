import type { Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { useApiQuery } from '../../hooks/useApiQuery'
import { useCategories } from '../../hooks/useCategories'
import { CategorizePanel } from './CategorizePanel'

const EMPTY: Transaction[] = []

/**
 * Categorize a backlog of uncategorized transactions a merchant at a time.
 * Opened from the "uncategorized" notice on Transactions when there are too
 * many for the one-at-a-time deck. Every apply saves straight away, so
 * closing it loses nothing.
 */
export function CategorizeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const all = useApiQuery<Transaction[]>(open ? '/transactions' : null, { keepPrevious: true })
  const { activeCategories } = useCategories()
  const transactions = all.data ?? EMPTY

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Categorize transactions"
      description="One pick categorizes every transaction from a merchant. Split by amount when the same description means different things."
    >
      <CategorizePanel
        uncategorized={transactions.filter((t) => !t.categoryId)}
        categorized={transactions.filter((t) => t.categoryId)}
        categories={activeCategories}
        loading={all.loading}
        error={all.error}
      />
    </Modal>
  )
}
