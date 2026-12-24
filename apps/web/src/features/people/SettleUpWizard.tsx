import { useState, type ReactNode } from 'react'
import type { PersonSummary } from 'shared-types'
import { CategorySelect } from '../../components/CategorySelect'
import { useCategories } from '../../hooks/useCategories'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { ChoiceCard } from '../../components/ChoiceCard'
import { Alert } from '../../components/Alert'
import { AccountSelect } from '../../components/AccountSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { LinkIcon, PencilLineIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { useAccounts } from '../../hooks/useAccounts'
import { apiErrorMessage, peopleApi, useSettleUpCandidates } from '../../hooks/usePeople'
import { TransactionPicker, type PickableTransaction } from '../groups/TransactionPicker'
import { OtherCurrencies } from '../../components/Balance'

type Step = 'how' | 'match' | 'new'

const STEPS: WizardStepDef[] = [
  { key: 'how', label: 'How' },
  { key: 'details', label: 'Details' },
]

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

interface SettleUpWizardProps {
  summary: PersonSummary
  onClose: () => void
}

/**
 * Settle up with a person: record the money that moved, either a
 * transaction already in your accounts or a new one. It's theirs, all of
 * it, so it comes off the balance (any amount: what's left stays owed). To
 * let someone off instead, edit the split of what they owe for.
 */
export function SettleUpWizard({ summary, onClose }: SettleUpWizardProps) {
  const { contact, net, homeCurrencyCode } = summary
  const name = contact.displayName
  const theyOwe = net > 0
  const owed = formatCurrency(Math.abs(net), homeCurrencyCode)
  const [step, setStep] = useState<Step>('how')
  const [payment, setPayment] = useState<PickableTransaction | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function settle(input: Parameters<typeof peopleApi.settleUp>[1]) {
    setSaving(true)
    setError(null)
    try {
      await peopleApi.settleUp(contact.id, input)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t settle up. Try again.'))
      setSaving(false)
    }
  }

  const back = { label: 'Back', onClick: () => setStep('how') }
  const errorAlert = error && <Alert variant="error">{error}</Alert>

  return (
    <WizardModal
      open
      title={`Settle up with ${name}`}
      subtitle={theyOwe ? `${name} owes you ${owed}` : `You owe ${name} ${owed}`}
      steps={STEPS}
      currentStep={step === 'how' ? 'how' : 'details'}
      stepKey={step}
      dirty={step !== 'how'}
      onClose={onClose}
    >
      {step === 'how' && (
        <WizardStep footer={{}}>
          <section className="wizard-question">
            <h2>How do you want to settle up?</h2>
            <div className="wizard-choices wizard-choices--stacked">
              <ChoiceCard
                icon={<LinkIcon />}
                title="Match a transaction"
                detail={theyOwe ? `Money ${name} sent you, already in your accounts` : `Money you sent ${name}, already in your accounts`}
                selected={false}
                onSelect={() => setStep('match')}
              />
              <ChoiceCard
                icon={<PencilLineIcon />}
                title="Add a new transaction"
                detail="Cash, or a payment that isn’t in your accounts yet"
                selected={false}
                onSelect={() => setStep('new')}
              />
            </div>
            <OtherCurrencies className="wizard-hint" balances={summary.balances} homeCurrencyCode={summary.homeCurrencyCode} />
            <p className="wizard-hint">To let {name} off instead, edit the split of what they owe for.</p>
          </section>
        </WizardStep>
      )}

      {step === 'match' && (
        <MatchStep
          contactId={contact.id}
          theyOwe={theyOwe}
          name={name}
          selected={payment}
          back={back}
          saving={saving}
          error={errorAlert}
          onPick={setPayment}
          onSave={() => payment && void settle({ method: 'match', transactionId: payment.id })}
        />
      )}

      {step === 'new' && (
        <NewStep
          summary={summary}
          back={back}
          saving={saving}
          error={errorAlert}
          onSave={(input) => void settle({ method: 'new', ...input })}
        />
      )}
    </WizardModal>
  )
}

interface DetailStepProps {
  back: { label: string; onClick: () => void }
  saving: boolean
  error: ReactNode
}

function MatchStep({
  contactId,
  theyOwe,
  name,
  selected,
  back,
  saving,
  error,
  onPick,
  onSave,
}: DetailStepProps & {
  contactId: string
  theyOwe: boolean
  name: string
  selected: PickableTransaction | null
  onPick: (item: PickableTransaction) => void
  onSave: () => void
}) {
  const { candidates, loading } = useSettleUpCandidates(contactId)
  return (
    <WizardStep onSubmit={onSave} footer={{ back, primary: { label: 'Save', disabled: !selected, loading: saving } }}>
      <section className="wizard-question">
        <h2>{theyOwe ? `Which transaction is the money from ${name}?` : `Which transaction is the money you sent ${name}?`}</h2>
        <TransactionPicker
          items={candidates}
          loading={loading}
          selectedId={selected?.id ?? null}
          onPick={onPick}
          emptyText={theyOwe ? 'No money received to match.' : 'No money sent to match.'}
        />
        {selected && (
          <p className="wizard-hint">
            All {formatCurrency(Math.abs(selected.amount), selected.currencyCode)} comes off what {theyOwe ? `${name} owes you` : `you owe ${name}`}.
          </p>
        )}
      </section>
      {error}
    </WizardStep>
  )
}

function NewStep({
  summary,
  back,
  saving,
  error,
  onSave,
}: DetailStepProps & {
  summary: PersonSummary
  onSave: (input: { accountId: string; amount: number; date: string; description: string; categoryId: string | null }) => void
}) {
  const { accounts } = useAccounts()
  const { categories } = useCategories()
  const open = accounts.filter((a) => !a.isArchived)
  const name = summary.contact.displayName
  const theyOwe = summary.net > 0
  const [accountId, setAccountId] = useState<string | null>(null)
  const [amount, setAmount] = useState<string | null>(null)
  const [date, setDate] = useState(todayISO())
  const [description, setDescription] = useState(theyOwe ? `From ${name}` : `To ${name}`)
  const [categoryId, setCategoryId] = useState<string | null>(null)

  const account = open.find((a) => a.id === accountId) ?? null
  /** Starts from what's owed in the account's currency. */
  function suggested(currencyCode: string | undefined): string {
    if (!currencyCode) return ''
    const balance = summary.balances.find((b) => b.currencyCode === currencyCode)
    if (balance) return String(Math.abs(balance.amount))
    return currencyCode === summary.homeCurrencyCode ? String(Math.abs(summary.net)) : ''
  }
  const amountValue = amount ?? suggested(account?.currencyCode)
  const value = Number(amountValue)
  const valid = !!account && value > 0 && !!date && description.trim().length > 0

  return (
    <WizardStep
      onSubmit={() => valid && onSave({ accountId: account.id, amount: value, date, description: description.trim(), categoryId })}
      footer={{ back, primary: { label: 'Save', disabled: !valid, loading: saving } }}
    >
      <section className="wizard-question">
        <h2>{theyOwe ? `Where did ${name}’s money go?` : `Which account did you pay from?`}</h2>
        <div className="form-stack">
          <label>
            Account
            <AccountSelect accounts={open} value={accountId} onChange={setAccountId} required />
          </label>
          <div className="field-row">
            <label>
              Amount{account ? ` (${account.currencyCode})` : ''}
              <input type="text" inputMode="decimal" value={amountValue} placeholder="0.00" onChange={(e) => setAmount(e.target.value)} />
            </label>
            <label>
              Date
              <FieldDatePicker value={date} onChange={setDate} max={todayISO()} />
            </label>
          </div>
          <label>
            Description
            <input type="text" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label>
            Category
            <CategorySelect categories={categories} value={categoryId} onChange={setCategoryId} aria-label="Category" />
          </label>
        </div>
        {account && value > 0 && (
          <p className="wizard-hint">
            {formatCurrency(value, account.currencyCode)} comes off what {theyOwe ? `${name} owes you` : `you owe ${name}`} in {account.currencyCode}.
          </p>
        )}
      </section>
      {error}
    </WizardStep>
  )
}
