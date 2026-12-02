import { Link, useNavigate } from 'react-router-dom'
import type { ImportLocationState } from '../import/ImportWizardPage'
import type { AccountSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { accountTypeLabel } from '../../lib/accountTypes'
import { PrivateAmount } from '../../components/PrivateAmount'
import { PrivacyToggle } from '../../components/PrivacyToggle'
import { formatDate } from '../../lib/formatDate'

interface AccountHeaderProps {
  account: AccountSummary
  /** Whether the account can already read CSVs; null while unknown (no button flashes in). */
  hasProfile: boolean | null
}

/** The selected account's balance, details and shortcuts, above its transactions. */
export function AccountHeader({ account, hasProfile }: AccountHeaderProps) {
  const navigate = useNavigate()
  const setupState: ImportLocationState = { setupAccountId: account.id }

  return (
    <Card className="balance-card">
      <div className="balance-card-head">
        <h2 className="balance-card-title">{account.name}</h2>
        <span className="balance-card-meta">
          {accountTypeLabel(account.type)}
          {account.institution ? ` · ${account.institution}` : ''}
        </span>
      </div>
      <div className="balance-line">
        <PrivateAmount
          amount={account.balance}
          currencyCode={account.balanceCurrencyCode}
          className={`mono balance-card-amount${account.balance < 0 ? ' is-negative' : ''}`}
        />
        <PrivacyToggle />
      </div>
      <div className="balance-card-foot">
        <span className="balance-card-meta">
          Last updated {account.lastTransactionUpdatedAt ? formatDate(account.lastTransactionUpdatedAt.slice(0, 10)) : 'never'}
        </span>
        <div className="cluster">
          {hasProfile === false && (
            <Button variant="tinted" onClick={() => navigate('/import', { state: setupState })}>
              Add CSV profile
            </Button>
          )}
          <Link to={`/accounts/${account.id}/settings`} className="btn btn-secondary">
            Account settings
          </Link>
        </div>
      </div>
    </Card>
  )
}
