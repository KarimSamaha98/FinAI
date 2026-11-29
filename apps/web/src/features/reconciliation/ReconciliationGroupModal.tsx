import type { Account, Category, ReconciliationGroupWithComputed, Transaction } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Badge } from '../../components/Badge'
import { IconButton } from '../../components/IconButton'
import { CloseIcon } from '../../components/icons'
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
}: ReconciliationGroupModalProps) {
  // All members share one currency (enforced at creation) — despite its name,
  // netAmountHomeCurrency is in that shared currency, not the user's home
  // currency; the anchor's own currencyCode is the correct one to display it in.
  const anchor = transactions.find((t) => t.id === group.anchorTransactionId)
  const netCurrency = anchor?.currencyCode ?? 'USD'

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={group.label || 'Linked transactions'}
      description={`These ${group.memberTransactionIds.length} transactions show as one row in your ledger, at their net amount, under the main transaction’s category (${categoryName(categories, group.anchorCategoryId)}). Unlinking never deletes a transaction.`}
    >
      <div className="select-table">
        {group.memberTransactionIds.map((id) => {
          const member = transactions.find((t) => t.id === id)
          if (!member) return null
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
