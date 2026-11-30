import { useState } from 'react'
import type { AccountSummary, UpdateAccountInput } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldDatePicker } from '../../components/FieldDatePicker'

interface UpdateBalanceModalProps {
  open: boolean
  onClose: () => void
  account: AccountSummary
  updateAccount: (id: string, input: Omit<UpdateAccountInput, 'id'>) => Promise<void>
}

/**
 * Re-baselines the account exactly like the initial "current balance" step at
 * account creation: sets a new starting_balance as of a chosen date, so the
 * displayed balance matches what the user's bank/third-party app shows right
 * now, without touching any existing transaction. Transactions dated strictly
 * after this date are the only ones that move the balance from here on —
 * anything dated on or before it is treated as already reflected in the
 * figure just entered. See AccountsService.toSummary.
 */
export function UpdateBalanceModal({ open, onClose, account, updateAccount }: UpdateBalanceModalProps) {
  const [balance, setBalance] = useState(account.balance.toFixed(2))
  const [balanceAsOf, setBalanceAsOf] = useState(new Date().toISOString().slice(0, 10))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit() {
    setError(null)
    const value = Number(balance)
    if (!Number.isFinite(value)) {
      setError('Enter a valid balance')
      return
    }
    setSubmitting(true)
    try {
      await updateAccount(account.id, { startingBalance: value, balanceAsOf })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t update the balance. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update balance"
      description={`Enter the balance your bank shows for ${account.name}. Only transactions dated after the balance date change it from here on.`}
    >
      <div className="form-stack">
        <div className="field-row">
          <label>
            Balance ({account.currencyCode})
            <input type="number" step="0.01" value={balance} onChange={(e) => setBalance(e.target.value)} />
          </label>
          <label>
            Balance date
            <FieldDatePicker required value={balanceAsOf} onChange={setBalanceAsOf} />
          </label>
        </div>
        <p className="field-hint">Tip: if the balance already includes today’s transactions, use yesterday’s date so they aren’t counted twice.</p>

        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} loading={submitting}>
            Update balance
          </Button>
        </div>
      </div>
    </Modal>
  )
}
