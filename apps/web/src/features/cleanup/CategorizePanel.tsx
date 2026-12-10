import { useMemo, useState } from 'react'
import type { Category, Transaction } from 'shared-types'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { EmptyState } from '../../components/EmptyState'
import { SearchInput } from '../../components/SearchInput'
import { CategorySelect } from '../../components/CategorySelect'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatMonthYear } from '../../lib/formatDate'
import { apiErrorMessage } from '../../hooks/usePeople'
import { categorizeMany } from './cleanupApi'
import { buildMerchantGroups, type AmountGroup, type MerchantGroup } from './merchantGroups'

/** Groups shown at once; "Show more" adds this many. */
const PAGE_SIZE = 50
/** Amounts listed under a split group; the rest are offered together. */
const MAX_AMOUNTS = 8

interface CategorizePanelProps {
  uncategorized: Transaction[]
  /** Every categorized transaction, for "you picked … before" suggestions. */
  categorized: Transaction[]
  categories: Category[]
  loading: boolean
  error: string | null
}

/** The last apply, so it can be undone. */
interface Applied {
  transactionIds: string[]
  label: string
  categoryName: string
}

function dateSpan(first: string, last: string): string {
  const a = formatMonthYear(first)
  const b = formatMonthYear(last)
  return a === b ? a : `${a} – ${b}`
}

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`
}

/**
 * Categorize uncategorized transactions a merchant at a time: one pick
 * applies to every transaction in the group (or in one of its amounts).
 * Largest groups come first, so a few picks clear most of the list.
 */
export function CategorizePanel({ uncategorized, categorized, categories, loading, error }: CategorizePanelProps) {
  const [search, setSearch] = useState('')
  const [picks, setPicks] = useState<Record<string, string | null>>({})
  const [toggledSplit, setToggledSplit] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkCategory, setBulkCategory] = useState<string | null>(null)
  const [visible, setVisible] = useState(PAGE_SIZE)
  // Applied rows disappear straight away, before the refreshed list arrives.
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [lastApplied, setLastApplied] = useState<Applied | null>(null)
  const [doneThisVisit, setDoneThisVisit] = useState(0)

  const activeIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories])
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories])
  const remaining = useMemo(() => uncategorized.filter((t) => !hidden.has(t.id)), [uncategorized, hidden])
  const groups = useMemo(() => {
    const history = categorized.filter((t) => t.categoryId && activeIds.has(t.categoryId))
    return buildMerchantGroups(remaining, history)
  }, [remaining, categorized, activeIds])

  const query = search.trim().toLowerCase()
  const shown = query
    ? groups.filter((g) => g.key.includes(query) || g.label.toLowerCase().includes(query) || g.variants.some((v) => v.toLowerCase().includes(query)))
    : groups

  // Selection keys are group ids ("g:…") and amount ids ("a:…"); ids → their transactions.
  const idsBySelection = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const g of groups) {
      map.set(g.id, g.transactionIds)
      for (const a of g.amounts) map.set(a.id, a.transactionIds)
    }
    return map
  }, [groups])
  const selectedIds = [...new Set([...selected].flatMap((key) => idsBySelection.get(key) ?? []))]

  const isSplit = (g: MerchantGroup) => g.amounts.length > 1 && g.isGeneric !== toggledSplit.has(g.id)
  const pickFor = (id: string, suggestion: string | null) => (id in picks ? picks[id] : suggestion)

  function toggle(set: Set<string>, key: string) {
    const next = new Set(set)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  }

  async function apply(key: string, transactionIds: string[], categoryId: string | null, label: string) {
    if (!categoryId || transactionIds.length === 0) return
    setBusy(key)
    setActionError(null)
    try {
      await categorizeMany(transactionIds, categoryId)
      setHidden((prev) => new Set([...prev, ...transactionIds]))
      setSelected((prev) => new Set([...prev].filter((k) => !(idsBySelection.get(k) ?? []).some((id) => transactionIds.includes(id)))))
      setDoneThisVisit((n) => n + transactionIds.length)
      setLastApplied({ transactionIds, label, categoryName: categoryName.get(categoryId) ?? 'a category' })
    } catch (err) {
      setActionError(apiErrorMessage(err, 'Those transactions weren’t categorized. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  async function undo() {
    if (!lastApplied) return
    setBusy('undo')
    setActionError(null)
    try {
      await categorizeMany(lastApplied.transactionIds, null)
      setHidden((prev) => new Set([...prev].filter((id) => !lastApplied.transactionIds.includes(id))))
      setDoneThisVisit((n) => Math.max(0, n - lastApplied.transactionIds.length))
      setLastApplied(null)
    } catch (err) {
      setActionError(apiErrorMessage(err, 'That couldn’t be undone. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <SkeletonList rows={8} />
  if (error) return <Alert variant="error">{error}</Alert>

  // Overall completion: categorized out of every transaction, so it carries over between visits.
  const total = uncategorized.length + categorized.length
  const progress = total > 0 ? (total - remaining.length) / total : 1
  const percent = Math.floor(progress * 100)

  // Every group matching the search, not just the ones shown so far.
  const shownIds = shown.map((g) => g.id)
  const allShownSelected = shownIds.length > 0 && shownIds.every((id) => selected.has(id))

  return (
    <div className="cleanup-panel">
      <section className="cleanup-progress-block">
        <div className="cleanup-progress">
          <div>
            <span className="cleanup-progress-value">{percent}%</span>
            <span className="cleanup-progress-label"> categorized</span>
          </div>
          <span className="cleanup-progress-detail">
            {`${remaining.length.toLocaleString()} left in ${count(groups.length, 'group', 'groups')}`}
            {doneThisVisit > 0 && ` · ${count(doneThisVisit, 'transaction', 'transactions')} this time`}
          </span>
        </div>
        <div className="cleanup-progress-track" role="progressbar" aria-label="Categorized" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div className="cleanup-progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
        {lastApplied && (
          <div className="cleanup-undo" role="status">
            <span>
              {count(lastApplied.transactionIds.length, 'transaction', 'transactions')} from “{lastApplied.label}” set to {lastApplied.categoryName}.
            </span>
            <Button size="sm" variant="ghost" loading={busy === 'undo'} onClick={undo}>
              Undo
            </Button>
          </div>
        )}
      </section>

      {remaining.length === 0 ? (
        <EmptyState title="Everything is categorized" description="Nothing is waiting for a category. New imports will show up here if you skip any." />
      ) : (
        <section className="cleanup-merchants" aria-label="By merchant">
          <div className="cleanup-toolbar">
            <SearchInput value={search} onChange={(v) => { setSearch(v); setVisible(PAGE_SIZE) }} aria-label="Search merchants" />
            {query && shown.length > 0 && (
              <label className="cleanup-check">
                <input
                  type="checkbox"
                  checked={allShownSelected}
                  onChange={() =>
                    setSelected((prev) => {
                      const next = new Set(prev)
                      for (const id of shownIds) {
                        if (allShownSelected) next.delete(id)
                        else next.add(id)
                      }
                      return next
                    })
                  }
                />
                Select all {count(shown.length, 'match', 'matches')}
              </label>
            )}
          </div>
          {actionError && <Alert variant="error">{actionError}</Alert>}
          {shown.length === 0 ? (
            <EmptyState title="No matching merchants" description="Try a shorter search." />
          ) : (
            <ul className="cleanup-list" aria-label="Uncategorized merchants">
              {shown.slice(0, visible).map((g) => (
                <MerchantGroupRow
                  key={g.id}
                  group={g}
                  categories={categories}
                  split={isSplit(g)}
                  selected={selected}
                  busy={busy}
                  pickFor={pickFor}
                  onToggleSelect={(key) => setSelected((prev) => toggle(prev, key))}
                  onToggleSplit={() => setToggledSplit((prev) => toggle(prev, g.id))}
                  onPick={(key, id) => setPicks((prev) => ({ ...prev, [key]: id }))}
                  onApply={apply}
                />
              ))}
            </ul>
          )}
          {shown.length > visible && (
            <div className="cleanup-more">
              <Button size="sm" variant="secondary" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Show {Math.min(PAGE_SIZE, shown.length - visible)} more of {shown.length - visible}
              </Button>
            </div>
          )}

          {/* Always present (disabled until something is ticked), so ticking a box doesn't resize the modal. */}
          <div className={`cleanup-bulk${selected.size > 0 ? '' : ' is-idle'}`} role="region" aria-label="Selected merchants">
            <span className="cleanup-bulk-count">
              {selected.size > 0 ? `${count(selectedIds.length, 'transaction', 'transactions')} selected` : 'Tick merchants to categorize them together'}
            </span>
            <CategorySelect categories={categories} value={bulkCategory} onChange={setBulkCategory} aria-label="Category for the selected merchants" />
            <Button size="sm" variant="ghost" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!bulkCategory || selected.size === 0}
              loading={busy === 'bulk'}
              onClick={() => apply('bulk', selectedIds, bulkCategory, `${selected.size} selected`)}
            >
              {selected.size > 0 ? `Apply to ${count(selectedIds.length, 'transaction', 'transactions')}` : 'Apply'}
            </Button>
          </div>
        </section>
      )}
    </div>
  )
}

interface MerchantGroupRowProps {
  group: MerchantGroup
  categories: Category[]
  split: boolean
  selected: Set<string>
  busy: string | null
  pickFor: (id: string, suggestion: string | null) => string | null
  onToggleSelect: (key: string) => void
  onToggleSplit: () => void
  onPick: (key: string, categoryId: string | null) => void
  onApply: (key: string, transactionIds: string[], categoryId: string | null, label: string) => void
}

function MerchantGroupRow({ group: g, categories, split, selected, busy, pickFor, onToggleSelect, onToggleSplit, onPick, onApply }: MerchantGroupRowProps) {
  const pick = pickFor(g.id, g.suggestedCategoryId)
  const listed = g.amounts.slice(0, MAX_AMOUNTS)
  const rest = g.amounts.slice(MAX_AMOUNTS)
  const others: AmountGroup | null =
    rest.length > 0
      ? {
          id: `${g.id}|rest`,
          amount: 0,
          currencyCode: g.currencyCode,
          transactionIds: rest.flatMap((a) => a.transactionIds),
          firstDate: rest.map((a) => a.firstDate).sort()[0],
          lastDate: rest.map((a) => a.lastDate).sort().reverse()[0],
          suggestedCategoryId: g.suggestedCategoryId,
        }
      : null

  return (
    <li className="cleanup-group">
      <div className={`cleanup-row${selected.has(g.id) ? ' is-selected' : ''}`}>
        <label className="cleanup-check">
          <input type="checkbox" checked={selected.has(g.id)} onChange={() => onToggleSelect(g.id)} aria-label={`Select ${g.label}`} />
        </label>
        <div className="cleanup-row-text">
          <span className="cleanup-row-title">{g.label}</span>
          <span className="cleanup-row-meta">
            {count(g.transactionIds.length, 'transaction', 'transactions')} · {formatCurrency(g.total, g.currencyCode)} · {dateSpan(g.firstDate, g.lastDate)}
          </span>
          {g.variants.length > 0 && (
            <span className="cleanup-row-meta">
              Also: {g.variants.slice(0, 2).join(', ')}
              {g.variants.length > 2 ? ` and ${g.variants.length - 2} more` : ''}
            </span>
          )}
        </div>
        <div className="cleanup-row-actions">
          {!split && g.suggestedCategoryId && pick === g.suggestedCategoryId && <Badge variant="accent">Suggested</Badge>}
          {!split && <CategorySelect categories={categories} value={pick} onChange={(id) => onPick(g.id, id)} aria-label={`Category for ${g.label}`} />}
          {g.amounts.length > 1 && (
            <Button size="sm" variant="ghost" aria-expanded={split} onClick={onToggleSplit}>
              {split ? 'Treat as one' : `Split by amount (${g.amounts.length})`}
            </Button>
          )}
          {!split && (
            <Button size="sm" variant="secondary" disabled={!pick} loading={busy === g.id} onClick={() => onApply(g.id, g.transactionIds, pick, g.label)}>
              Apply to {g.transactionIds.length.toLocaleString()}
            </Button>
          )}
        </div>
      </div>

      {split && (
        <ul className="cleanup-amounts" aria-label={`${g.label} by amount`}>
          {[...listed, ...(others ? [others] : [])].map((a) => {
            const amountPick = pickFor(a.id, a.suggestedCategoryId)
            const name = a === others ? `${count(rest.length, 'other amount', 'other amounts')}` : formatCurrency(a.amount, a.currencyCode)
            return (
              <li key={a.id} className={`cleanup-row cleanup-row--amount${selected.has(a.id) ? ' is-selected' : ''}`}>
                <label className="cleanup-check">
                  <input type="checkbox" checked={selected.has(a.id)} onChange={() => onToggleSelect(a.id)} aria-label={`Select ${g.label}, ${name}`} />
                </label>
                <div className="cleanup-row-text">
                  <span className="cleanup-row-title mono">{name}</span>
                  <span className="cleanup-row-meta">
                    {count(a.transactionIds.length, 'transaction', 'transactions')} · {dateSpan(a.firstDate, a.lastDate)}
                  </span>
                </div>
                <div className="cleanup-row-actions">
                  <CategorySelect categories={categories} value={amountPick} onChange={(id) => onPick(a.id, id)} aria-label={`Category for ${g.label}, ${name}`} />
                  <Button size="sm" variant="secondary" disabled={!amountPick} loading={busy === a.id} onClick={() => onApply(a.id, a.transactionIds, amountPick, `${g.label}, ${name}`)}>
                    Apply to {a.transactionIds.length.toLocaleString()}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}
