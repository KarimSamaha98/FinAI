import type { AccountSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { useCombinedBalance } from '../../hooks/useCombinedBalance'
import { formatCurrency } from '../../lib/formatCurrency'

interface SelectionSummaryProps {
  /** The accounts currently selected (every account when allSelected). */
  accounts: AccountSummary[]
  allSelected: boolean
}

/** Shown below the cards when more than one account is in view: their combined total in the home currency. */
export function SelectionSummary({ accounts, allSelected }: SelectionSummaryProps) {
  const { total, homeCurrency } = useCombinedBalance(accounts)

  return (
    <Card className="balance-card">
      <div className="balance-card-head">
        <h2 className="balance-card-title">{allSelected ? 'All accounts' : `${accounts.length} accounts`}</h2>
        <span className="balance-card-meta">
          {allSelected ? 'Every transaction, across every account' : accounts.map((a) => a.name).join(' · ')}
        </span>
      </div>
      <p className={`mono balance-card-amount${total < 0 ? ' is-negative' : ''}`}>{formatCurrency(total, homeCurrency)}</p>
    </Card>
  )
}
