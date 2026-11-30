import { useEffect, useState } from 'react'
import type { Account, Category, ReconciliationGroupWithComputed, Transaction } from 'shared-types'
import { apiClient } from '../../lib/apiClient'
import { Skeleton } from '../../components/Skeleton'
import { Alert } from '../../components/Alert'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Badge } from '../../components/Badge'
import { IconButton } from '../../components/IconButton'
import { CloseIcon, PlusIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

interface ReconciliationGroupModalProps {
  open: boolean
  onClose: () => void
  group: ReconciliationGroupWithComputed
  transactions: Transaction[]
  categories: Category[]
  accounts: Account[]
  onRemoveMember: (groupId: string, transactionId: string) => Promise<void>
  onDeleteGroup: (groupId: string) => Promise<void>
  /** Opens the picker to link more transactions into this group (passed its main transaction). */
  onAddMembers: (anchor: Transaction) => void
}

function categoryName(categories: Category[], categoryId: string | null): string {
  return categories.find((c) => c.id === categoryId)?.name ?? 'Uncategorized'
}

function accountName(accounts: Account[], accountId: string | null): string {
  return accounts.find((a) => a.id === accountId)?.name ?? 'No account'
}

export function ReconciliationGroupModal({
  open,
  onClose,
  group,
  transactions,
  categories,
  accounts,
  onRemoveMember,
  onDeleteGroup,
  onAddMembers,
}: ReconciliationGroupModalProps) {
  // `transactions` only holds what the ledger loaded for its current filters
  // (date range, categories). Members outside them, e.g. a repayment dated last
  // month, are fetched by id so the group always shows every member.
  const [fetched, setFetched] = useState<Record<string, Transaction>>({})
  const [fetchError, setFetchError] = useState<string | null>(null)
  const memberKey = group.memberTransactionIds.join(',')
  useEffect(() => {
    const loaded = new Set(transactions.map((t) => t.id))
    const missing = group.memberTransactionIds.filter((id) => !loaded.has(id))
    if (missing.length === 0) return
    let cancelled = false
    Promise.all(missing.map((id) => apiClient.get<Transaction>(`/transactions/${id}`)))
      .then((rows) => {
        if (!cancelled) setFetched(Object.fromEntries(rows.map((t) => [t.id, t])))
      })
      .catch((err) => {
        if (!cancelled) setFetchError(err instanceof Error ? err.message : 'We couldn’t load every linked transaction.')
      })
    return () => {
      cancelled = true
    }
    // memberKey stands in for the member id list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberKey, transactions])
  const findMember = (id: string) => transactions.find((t) => t.id === id) ?? fetched[id]

  // All members share one currency (enforced at creation). Despite its name,
  // netAmountHomeCurrency is in that shared currency, not the user's home
  // currency; the anchor's own currencyCode is the correct one to display it in.
  const anchor = findMember(group.anchorTransactionId)
  const netCurrency = anchor?.currencyCode ?? 'USD'

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={group.label || 'Manage linked transactions'}
      description={`These ${group.memberTransactionIds.length} transactions show as one row in your ledger, at their net amount, under the main transaction’s category (${categoryName(categories, group.anchorCategoryId)}). Unlinking never deletes a transaction.`}
    >
      {fetchError && <Alert variant="error">{fetchError}</Alert>}
      <div className="select-table">
        {group.memberTransactionIds.map((id) => {
          const member = findMember(id)
          if (!member) {
            return (
              <div key={id} className="select-row is-static" aria-busy="true">
                <Skeleton width="5rem" />
                <Skeleton width="60%" />
                <Skeleton width="4.5rem" />
                <span />
              </div>
            )
          }
          const isMain = id === group.anchorTransactionId
          return (
            <div key={id} className="select-row is-static">
              <span className="select-row-date">{formatDate(member.date)}</span>
              <span className="select-row-main">
                <span className="select-row-title">
                  {member.description || 'No description'} {isMain && <Badge variant="accent">Main</Badge>}
                </span>
                <span className="select-row-meta">{accountName(accounts, member.accountId)}</span>
              </span>
              <span className={`mono select-row-amount${member.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(member.amount, member.currencyCode)}</span>
              <IconButton variant="plain" size="small" label={`Unlink ${member.description || 'transaction'}`} title="Unlink" icon={<CloseIcon />} onClick={() => onRemoveMember(group.id, id)} />
            </div>
          )
        })}
        <div className="select-row is-static select-row--total">
          <span className="select-row-date" />
          <span className="select-row-main">
            <span className="select-row-title">Net</span>
          </span>
          <span className="mono select-row-amount">{formatCurrency(group.netAmountHomeCurrency, netCurrency)}</span>
          <span style={{ width: 32 }} />
        </div>
      </div>

      <div>
        <Button variant="ghost" size="sm" disabled={!anchor} onClick={() => anchor && onAddMembers(anchor)}>
          <PlusIcon />
          Add transactions
        </Button>
      </div>

      <div className="sheet-actions sheet-actions--split">
        <Button variant="danger" onClick={() => onDeleteGroup(group.id)}>
          Unlink all
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  )
}
