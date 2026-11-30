import type { AccountSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { useCombinedBalance } from '../../hooks/useCombinedBalance'
import { PrivateAmount } from '../../components/PrivateAmount'
import { PrivacyToggle } from '../../components/PrivacyToggle'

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
      <div className="balance-line">
        <span className="visually-hidden">Combined total </span>
        <PrivateAmount amount={total} currencyCode={homeCurrency} className={`mono balance-card-amount${total < 0 ? ' is-negative' : ''}`} />
        <PrivacyToggle />
      </div>
    </Card>
  )
}
