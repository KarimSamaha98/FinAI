import { useMemo, useState } from 'react'
import type { Account, DuplicateSet } from 'shared-types'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage } from '../../hooks/usePeople'
import { deleteTransactions, dismissDuplicates } from './cleanupApi'

interface DuplicatesPanelProps {
  sets: DuplicateSet[]
  loading: boolean
  error: string | null
  accounts: Account[]
}

/** The copies a "Remove extra copies" deletes: all but the first (the one to keep), never a linked or shared copy. */
function extrasOf(set: DuplicateSet): string[] {
  return set.transactions.slice(1).filter((t) => !t.isLinked).map((t) => t.id)
}

/**
 * Duplicate sets, reviewed before categorizing so nothing gets categorized
 * only to be deleted. Ticking sets enables the two bulk actions: remove the
 * extra copies (asks first — it can't be undone) or mark them as not
 * duplicates (remembered, so they don't come back).
 */
export function DuplicatesPanel({ sets, loading, error, accounts }: DuplicatesPanelProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const accountName = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts])
  const chosen = sets.filter((s) => selected.has(s.key))
  const extraIds = chosen.flatMap(extrasOf)
  const allSelected = sets.length > 0 && chosen.length === sets.length

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setActionError(null)
    try {
      await action()
      setSelected(new Set())
    } catch (err) {
      setActionError(apiErrorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <Card>
        <SkeletonList rows={5} />
      </Card>
    )
  }
  if (error) return <Alert variant="error">{error}</Alert>
  if (sets.length === 0) {
    return (
      <Card>
        <EmptyState title="No duplicates" description="No two transactions share an account, date, amount and description." />
      </Card>
    )
  }

  return (
    <>
      <Card
        flush
        title={`${sets.length} possible duplicate ${sets.length === 1 ? 'set' : 'sets'}`}
        description="Same account, date, amount and description. Some are real repeats, like two transit fares in a day, so check each before removing."
      >
        <div className="cleanup-toolbar">
          <label className="cleanup-check">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = chosen.length > 0 && !allSelected
              }}
              onChange={() => setSelected(allSelected ? new Set() : new Set(sets.map((s) => s.key)))}
            />
            {chosen.length > 0 ? `${chosen.length} selected` : 'Select all'}
          </label>
          <div className="cleanup-toolbar-actions">
            <Button size="sm" variant="ghost" disabled={chosen.length === 0 || busy} onClick={() => run(() => dismissDuplicates(chosen.flatMap((s) => s.transactions.map((t) => t.id))))}>
              Not duplicates
            </Button>
            <Button size="sm" variant="danger" disabled={extraIds.length === 0 || busy} onClick={() => setConfirming(true)}>
              {extraIds.length > 0 ? `Remove ${extraIds.length} extra ${extraIds.length === 1 ? 'copy' : 'copies'}` : 'Remove extra copies'}
            </Button>
          </div>
        </div>
        {actionError && <Alert variant="error">{actionError}</Alert>}
        <ul className="cleanup-list" aria-label="Possible duplicates">
          {sets.map((set) => {
            const linkedCount = set.transactions.filter((t) => t.isLinked).length
            const categorized = set.transactions.some((t) => t.categoryId)
            return (
              <li key={set.key} className={`cleanup-row${selected.has(set.key) ? ' is-selected' : ''}`}>
                <label className="cleanup-check">
                  <input type="checkbox" checked={selected.has(set.key)} onChange={() => toggle(set.key)} aria-label={`Select ${set.description} on ${formatDate(set.date)}`} />
                </label>
                <div className="cleanup-row-text">
                  <span className="cleanup-row-title">{set.description}</span>
                  <span className="cleanup-row-meta">
                    {formatDate(set.date)}
                    {set.accountId && accountName.get(set.accountId) ? ` · ${accountName.get(set.accountId)}` : ''}
                    {categorized ? ' · one copy is categorized (it’s the one kept)' : ''}
                    {linkedCount > 0 ? ` · ${linkedCount} linked or shared (never removed)` : ''}
                  </span>
                </div>
                <span className="cleanup-row-count" aria-label={`${set.transactions.length} copies`}>
                  ×{set.transactions.length}
                </span>
                <span className="cleanup-row-amount mono">{formatCurrency(set.amount, set.currencyCode)}</span>
              </li>
            )
          })}
        </ul>
      </Card>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Remove ${extraIds.length} extra ${extraIds.length === 1 ? 'copy' : 'copies'}?`}
        confirmLabel={`Remove ${extraIds.length} ${extraIds.length === 1 ? 'transaction' : 'transactions'}`}
        // Errors stay in the dialog (it shows them); success clears the selection and refreshes.
        onConfirm={async () => {
          await deleteTransactions(extraIds)
          setSelected(new Set())
        }}
        alternative={{
          label: 'Mark as not duplicates',
          onSelect: async () => {
            await dismissDuplicates(chosen.flatMap((s) => s.transactions.map((t) => t.id)))
            setSelected(new Set())
          },
        }}
      >
        {chosen.length === 1 ? 'One copy stays. ' : `One copy of each of the ${chosen.length} sets stays. `}
        {extraIds.length === 1 ? 'The extra copy is' : `The other ${extraIds.length} are`} deleted for good, and{' '}
        {extraIds.length === 1 ? 'its amount comes' : 'their amounts come'} off the account balance. This can’t be undone.
      </ConfirmDialog>
    </>
  )
}
