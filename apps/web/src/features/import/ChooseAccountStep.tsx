import type { AccountSummary } from 'shared-types'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Badge } from '../../components/Badge'
import { accountTypeLabel } from '../../lib/accountTypes'
import { PlusIcon } from '../../components/icons'
import { AccountMark } from '../accounts/AccountMark'

interface ChooseAccountStepProps {
  fileName: string
  accounts: AccountSummary[]
  accountIdsWithProfile: Set<string>
  selectedId: string | null
  onSelect: (accountId: string) => void
  /** Create a new account for this file (then set up its CSV profile). */
  onAddAccount: () => void
  onContinue: (accountId: string) => void
}

/** Which account a file belongs to: each account as an option card with its mark and whether imports are already set up. */
export function ChooseAccountStep({ fileName, accounts, accountIdsWithProfile, selectedId, onSelect, onAddAccount, onContinue }: ChooseAccountStepProps) {
  return (
    <Card title="Choose an account" description={<>Transactions from <strong>{fileName}</strong> will be added to this account.</>}>
      {accounts.length === 0 && <p className="muted">You don’t have any accounts yet. Add one to import these transactions into.</p>}

      <div className="account-choices" role="radiogroup" aria-label="Account">
        {accounts.map((account) => {
          const selected = account.id === selectedId
          const hasProfile = accountIdsWithProfile.has(account.id)
          return (
            <button
              key={account.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`account-choice${selected ? ' is-selected' : ''}`}
              onClick={() => onSelect(account.id)}
            >
              <AccountMark type={account.type} color={account.cardColor} imageUrl={account.cardImageUrl} />
              <span className="account-choice-text">
                <span className="account-choice-name">{account.name}</span>
                <span className="account-choice-status">{account.institution ?? accountTypeLabel(account.type)}</span>
              </span>
              {hasProfile && <Badge variant="accent">Set up</Badge>}
            </button>
          )
        })}
      </div>

      <div className="wizard-nav">
        <Button variant="ghost" onClick={onAddAccount}>
          <PlusIcon />
          New account
        </Button>
        <Button variant="primary" disabled={!selectedId} onClick={() => selectedId && onContinue(selectedId)}>
          Continue
        </Button>
      </div>
    </Card>
  )
}
