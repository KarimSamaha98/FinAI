import { useState, type FormEvent } from 'react'
import type { AccountSummary, Category, CreateTransactionInput } from 'shared-types'
import { CategorySelect } from '../../components/CategorySelect'
import { AccountSelect } from '../../components/AccountSelect'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { SegmentedControl } from '../../components/SegmentedControl'
import { useProfile } from '../../hooks/useProfile'
import { useCurrencies } from '../../hooks/useCurrencies'
import { useFxRate } from '../../hooks/useFxRate'

export interface TransactionFormValues {
  date: string
  type: 'expense' | 'income'
  amount: string
  currencyCode: string
  description: string
  categoryId: string | null
  accountId: string | null
  /** How the currency → home rate is chosen (only editable when overriding is allowed). */
  fxMode: 'auto' | 'manual'
  /** Manual currency → home rate; only meaningful when fxMode is 'manual'. */
  fxRateOverride: string
}

function getDefaultCurrencyForAccount(accountId: string | null, accounts: AccountSummary[], homeCurrency: string): string {
  if (!accountId) return homeCurrency
  
  const account = accounts.find((a) => a.id === accountId)
  if (!account) return homeCurrency
  
  const isMultiCurrency = account.balanceCurrencyCode !== account.currencyCode
  return isMultiCurrency ? homeCurrency : account.currencyCode
}

function emptyValues(fixedAccountId: string | null, accounts: AccountSummary[], homeCurrency: string): TransactionFormValues {
  return {
    date: new Date().toISOString().slice(0, 10),
    type: 'expense',
    amount: '',
    currencyCode: getDefaultCurrencyForAccount(fixedAccountId, accounts, homeCurrency),
    description: '',
    categoryId: null,
    accountId: fixedAccountId,
    fxMode: 'auto',
    fxRateOverride: '',
  }
}

/** The stored precision is numeric(18,8); round to it so the field shows clean digits. */
function formatRate(rate: number): string {
  return Number(rate.toFixed(8)).toString()
}

interface TransactionFormProps {
  categories: Category[]
  accounts: AccountSummary[]
  /** When set (a specific account is selected, not "ALL"), the account is fixed and not shown as a picker. */
  fixedAccountId: string | null
  initialValues?: TransactionFormValues
  /** Show the Auto/Manual exchange-rate override — only on editing an existing transaction. */
  allowFxOverride?: boolean
  onSubmit: (input: CreateTransactionInput) => Promise<void>
  onCancel: () => void
}

export function TransactionForm({
  categories,
  accounts,
  fixedAccountId,
  initialValues,
  allowFxOverride = false,
  onSubmit,
  onCancel,
}: TransactionFormProps) {
  const { profile } = useProfile()
  const { options: currencyOptions } = useCurrencies()
  const homeCurrency = profile?.homeCurrencyCode ?? null
  const [values, setValues] = useState<TransactionFormValues>(
    initialValues ?? emptyValues(fixedAccountId, accounts, homeCurrency ?? 'USD')
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Until the user picks a currency, it follows the chosen account (its own currency,
  // or the home currency for a mixed-currency account), including when the profile
  // or the accounts finish loading after the form opens. Editing keeps the saved one.
  const [currencyChosen, setCurrencyChosen] = useState(!!initialValues)
  const currencyCode = currencyChosen ? values.currencyCode : getDefaultCurrencyForAccount(values.accountId, accounts, homeCurrency ?? 'USD')

  const foreign = !!homeCurrency && currencyCode !== homeCurrency
  const showFx = allowFxOverride && foreign
  const { rate: autoRate, loading: rateLoading } = useFxRate(
    showFx ? currencyCode : null,
    showFx ? homeCurrency : null,
    showFx ? values.date : null,
  )

  function handleModeChange(mode: 'auto' | 'manual') {
    // Entering Manual: seed the field with the current market rate (or keep what's typed).
    const seed = mode === 'manual' && values.fxRateOverride.trim() === '' && autoRate != null ? formatRate(autoRate) : values.fxRateOverride
    setValues({ ...values, fxMode: mode, fxRateOverride: seed })
  }

  /** A new account brings its currency back, replacing any earlier pick. */
  function handleAccountChange(accountId: string | null) {
    setValues({ ...values, accountId })
    setCurrencyChosen(false)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    const amount = Number(values.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a positive amount')
      return
    }
    if (!values.accountId) {
      setError('Choose an account')
      return
    }
    let fxRateOverride: number | null = null
    if (showFx && values.fxMode === 'manual') {
      const parsed = Number(values.fxRateOverride)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError('Enter a valid exchange rate')
        return
      }
      fxRateOverride = parsed
    }
    setSubmitting(true)
    try {
      await onSubmit({
        date: values.date,
        amount: values.type === 'expense' ? -amount : amount,
        currencyCode,
        description: values.description,
        categoryId: values.categoryId,
        accountId: values.accountId,
        // null = let the API use the automatic market rate for the date.
        fxRateOverride,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We couldn’t save transaction. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="form-stack">
      {/* Account first: its currency fills in the Currency field below. */}
      {!fixedAccountId && (
        <label>
          Account
          <AccountSelect accounts={accounts} value={values.accountId} onChange={handleAccountChange} />
        </label>
      )}
      <SegmentedControl
        className="segmented--block"
        ariaLabel="Type"
        value={values.type}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' },
        ]}
        onChange={(type) => setValues({ ...values, type })}
      />
      <div className="field-row field-row--amount">
        <label>
          Amount
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            required
            placeholder="0.00"
            value={values.amount}
            onChange={(e) => setValues({ ...values, amount: e.target.value })}
          />
        </label>
        <label>
          Currency
          <FieldSelect
            value={currencyCode}
            options={currencyOptions}
            onChange={(picked) => {
              setValues({ ...values, currencyCode: picked })
              setCurrencyChosen(true)
            }}
          />
        </label>
      </div>
      <label>
        Description
        <input type="text" placeholder="e.g. Whole Foods" value={values.description} onChange={(e) => setValues({ ...values, description: e.target.value })} />
      </label>
      <div className="field-row">
        <label>
          Category
          <CategorySelect categories={categories} value={values.categoryId} onChange={(categoryId) => setValues({ ...values, categoryId })} />
        </label>
        <label>
          Date
          <FieldDatePicker required value={values.date} onChange={(date) => setValues({ ...values, date })} />
        </label>
      </div>
      {showFx && (
        <div className="field-group">
          <span className="field-label">Exchange rate to your home currency</span>
          <div className="fx-rate-row">
            <input
              className="fx-rate-input"
              type="number"
              step="any"
              min="0"
              disabled={values.fxMode === 'auto'}
              placeholder={values.fxMode === 'auto' ? (rateLoading ? '…' : 'N/A') : 'rate'}
              value={values.fxMode === 'auto' ? (autoRate != null ? formatRate(autoRate) : '') : values.fxRateOverride}
              onChange={(e) => setValues({ ...values, fxRateOverride: e.target.value })}
            />
            <SegmentedControl
              value={values.fxMode}
              ariaLabel="Exchange rate mode"
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'manual', label: 'Manual' },
              ]}
              onChange={handleModeChange}
            />
          </div>
        </div>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={submitting}>
          Save transaction
        </Button>
      </div>
    </form>
  )
}
