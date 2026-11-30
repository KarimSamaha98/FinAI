import { useMemo, useState } from 'react'
import type { Account, Category, Group, Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { SearchInput } from '../../components/SearchInput'
import { EmptyState } from '../../components/EmptyState'
import { formatDate } from '../../lib/formatDate'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { formatCurrency } from '../../lib/formatCurrency'

interface ReconcilePickerProps {
  open: boolean
  onClose: () => void
  anchor: Transaction
  /** The link the anchor is already in, if any: picked transactions join it. */
  existingGroup: Group | null
  /** Every group (links and transfers): their transactions can't be picked. */
  allGroups: Group[]
  transactions: Transaction[]
  categories: Category[]
  accounts: Account[]
  onCreateGroup: (label: string | null, transactionIds: string[]) => Promise<void>
  onAddMembers: (groupId: string, transactionIds: string[]) => Promise<void>
}

function categoryName(categories: Category[], categoryId: string | null) {
  return categories.find((c) => c.id === categoryId)?.name ?? 'Uncategorized'
}

function accountName(accounts: Account[], accountId: string | null) {
  return accounts.find((a) => a.id === accountId)?.name ?? null
}

export function ReconcilePicker({
  open,
  onClose,
  anchor,
  existingGroup,
  allGroups,
  transactions,
  categories,
  accounts,
  onCreateGroup,
  onAddMembers,
}: ReconcilePickerProps) {
  const [label, setLabel] = useState('')
  const [search, setSearch] = useState('')
  const [accountFilter, setAccountFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const alreadyGroupedIds = useMemo(
    () => new Set(allGroups.flatMap((g) => g.members.map((m) => m.transactionId))),
    [allGroups],
  )

  const candidates = useMemo(() => {
    const term = search.trim().toLowerCase()
    return transactions.filter((t) => {
      if (t.id === anchor.id) return false
      if (alreadyGroupedIds.has(t.id)) return false
      if (t.currencyCode !== anchor.currencyCode) return false
      if (accountFilter && t.accountId !== accountFilter) return false
      if (term && !t.description.toLowerCase().includes(term)) return false
      return true
    })
  }, [transactions, anchor, alreadyGroupedIds, search, accountFilter])

  function toggle(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  async function handleConfirm() {
    if (!selectedIds.length) return
    setSubmitting(true)
    setError(null)
    try {
      if (existingGroup) {
        await onAddMembers(existingGroup.id, selectedIds)
      } else {
        await onCreateGroup(label.trim() || null, [anchor.id, ...selectedIds])
      }
      setSelectedIds([])
      setLabel('')
      setSearch('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t link these transactions. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const selected = candidates.filter((t) => selectedIds.includes(t.id))
  const net = anchor.amount + selected.reduce((sum, t) => sum + t.amount, 0)

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={existingGroup ? 'Add linked transactions' : 'Link transactions'}
      description="Linked transactions show as one row with their net amount, for example a bill you paid and a friend’s repayment, or a transfer between two of your accounts."
    >
      <div className="link-anchor">
        <span className="link-anchor-label">{existingGroup ? 'Adding to the group with' : 'Linking with'}</span>
        <span className="link-anchor-description">{anchor.description || 'No description'}</span>
        <span className="link-anchor-meta">
          {formatDate(anchor.date)}
          {accountName(accounts, anchor.accountId) ? ` · ${accountName(accounts, anchor.accountId)}` : ''}
        </span>
        <span className="mono link-anchor-amount">{formatCurrency(anchor.amount, anchor.currencyCode)}</span>
      </div>

      {!existingGroup && (
        <label>
          Name for the linked row (optional)
          <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={anchor.description} />
        </label>
      )}

      <div className="filter-bar">
        <SearchInput value={search} onChange={setSearch} aria-label="Search transactions to link" />
        <div className="link-account-filter">
          <FieldSelect
            value={accountFilter}
            aria-label="Account"
            options={[{ value: '', label: 'All accounts' }, ...accounts.map((account) => ({ value: account.id, label: account.name }))]}
            onChange={setAccountFilter}
          />
        </div>
      </div>

      <div className="select-table" role="group" aria-label="Transactions you can link">
        {candidates.length === 0 ? (
          <EmptyState title="No transactions to link" description={`Only unlinked transactions in ${anchor.currencyCode} can be linked. Try another search or account.`} />
        ) : (
          candidates.map((t) => {
            const checked = selectedIds.includes(t.id)
            return (
              <label key={t.id} className={`select-row${checked ? ' is-selected' : ''}`}>
                <input type="checkbox" checked={checked} onChange={() => toggle(t.id)} />
                <span className="select-row-date">{formatShortDate(t.date)}</span>
                <span className="select-row-main">
                  <span className="select-row-title">{t.description || 'No description'}</span>
                  <span className="select-row-meta">
                    {[accountName(accounts, t.accountId), categoryName(categories, t.categoryId)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className={`mono select-row-amount${t.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(t.amount, t.currencyCode)}</span>
              </label>
            )
          })
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="sheet-actions sheet-actions--split">
        <span className="sheet-actions-summary">
          {selected.length > 0 ? (
            <>
              {selected.length} selected · net <span className="mono">{formatCurrency(net, anchor.currencyCode)}</span>
            </>
          ) : (
            'Select the transactions to link'
          )}
        </span>
        <div className="cluster">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleConfirm} disabled={!selectedIds.length} loading={submitting}>
            {existingGroup ? 'Add to group' : 'Link transactions'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function formatShortDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
