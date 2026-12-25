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
import { LinkIcon, PencilLineIcon, PeopleIcon } from '../../components/icons'
import { SegmentedControl } from '../../components/SegmentedControl'
import { PaymentFields } from '../shared/PaymentFields'
import { paymentValid, personParties, personPaymentInput, personPaymentValues, type PaymentValues } from '../shared/payment'
import { formatCurrency } from '../../lib/formatCurrency'
import { useAccounts } from '../../hooks/useAccounts'
import { apiErrorMessage, peopleApi, useSettleUpCandidates } from '../../hooks/usePeople'
import { TransactionPicker, type PickableTransaction } from '../groups/TransactionPicker'
import { OtherCurrencies } from '../../components/Balance'

type Step = 'how' | 'match' | 'new' | 'record'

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
 * Record a payment with a person (settling up, or any money between you),
 * like Record payment in a group. First who paid (preset from the balance),
 * then how:
 * - match a transaction already in your accounts;
 * - add a new transaction on an account;
 * - just record it here (cash, or not imported yet): it counts in the
 *   balance now, and the transaction can be linked to it later.
 * It's theirs, all of it, so it comes off the balance (any amount: what's
 * left stays owed). To let someone off instead, edit the split.
 */
export function SettleUpWizard({ summary, onClose }: SettleUpWizardProps) {
  const { contact, net, homeCurrencyCode } = summary
  const name = contact.displayName
  const owed = formatCurrency(Math.abs(net), homeCurrencyCode)
  // Who paid: whoever owes, by default.
  const [theyPaid, setTheyPaid] = useState(net >= 0)
  const theyOwe = theyPaid
  const [step, setStep] = useState<Step>('how')
  const [payment, setPayment] = useState<PickableTransaction | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function settle(input: Parameters<typeof peopleApi.settleUp>[1]) {
    setSaving(true)
    setError(null)
    try {
      await peopleApi.settleUp(contact.id, { ...input, theyPaid })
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
      title={`Record a payment with ${name}`}
      subtitle={net > 0 ? `${name} owes you ${owed}` : net < 0 ? `You owe ${name} ${owed}` : `You’re settled up with ${name}`}
      steps={STEPS}
      currentStep={step === 'how' ? 'how' : 'details'}
      stepKey={step}
      dirty={step !== 'how'}
      onClose={onClose}
    >
      {step === 'how' && (
        <WizardStep footer={{}}>
          <section className="wizard-question">
            <h2>Who paid?</h2>
            <SegmentedControl
              value={theyPaid ? 'them' : 'you'}
              options={[
                { value: 'them', label: `${name} paid you` },
                { value: 'you', label: `You paid ${name}` },
              ]}
              onChange={(v) => setTheyPaid(v === 'them')}
              ariaLabel="Who paid"
            />
            <h2>How do you want to record it?</h2>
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
                detail="Put it in one of your accounts now"
                selected={false}
                onSelect={() => setStep('new')}
              />
              <ChoiceCard
                icon={<PeopleIcon />}
                title="Just record it"
                detail="Cash, or money that isn’t in your accounts yet. Link the transaction later."
                selected={false}
                onSelect={() => setStep('record')}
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
          theyPaid={theyPaid}
          back={back}
          saving={saving}
          error={errorAlert}
          onSave={(input) => void settle({ method: 'new', ...input })}
        />
      )}

      {step === 'record' && <RecordStep summary={summary} theyPaid={theyPaid} back={back} onSaved={onClose} />}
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
  const { candidates, loading } = useSettleUpCandidates(contactId, theyOwe)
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
  theyPaid,
  back,
  saving,
  error,
  onSave,
}: DetailStepProps & {
  summary: PersonSummary
  theyPaid: boolean
  onSave: (input: { accountId: string; amount: number; date: string; description: string; categoryId: string | null }) => void
}) {
  const { accounts } = useAccounts()
  const { categories } = useCategories()
  const open = accounts.filter((a) => !a.isArchived)
  const name = summary.contact.displayName
  const theyOwe = theyPaid
  const [accountId, setAccountId] = useState<string | null>(null)
  const [amount, setAmount] = useState<string | null>(null)
  const [date, setDate] = useState(todayISO())
  const [description, setDescription] = useState(theyOwe ? `From ${name}` : `To ${name}`)
  const [categoryId, setCategoryId] = useState<string | null>(null)

  const account = open.find((a) => a.id === accountId) ?? null
  const amountValue = amount ?? suggestedAmount(summary, theyPaid, account?.currencyCode)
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

/** Starts from what's owed in that currency, when the payment goes the way of the balance. */
function suggestedAmount(summary: PersonSummary, theyPaid: boolean, currencyCode: string | undefined): string {
  if (!currencyCode) return ''
  const owed = (amount: number) => (amount !== 0 && amount > 0 === theyPaid ? String(Math.abs(amount)) : '')
  const balance = summary.balances.find((b) => b.currencyCode === currencyCode)
  if (balance) return owed(balance.amount)
  return currencyCode === summary.homeCurrencyCode ? owed(summary.net) : ''
}

/** "Just record it": the payment on its own, like a payment in a group; link the transaction to it later. */
function RecordStep({ summary, theyPaid, back, onSaved }: { summary: PersonSummary; theyPaid: boolean; back: { label: string; onClick: () => void }; onSaved: () => void }) {
  const name = summary.contact.displayName
  const currencyCode = summary.balances.find((b) => b.amount !== 0 && b.amount > 0 === theyPaid)?.currencyCode ?? summary.homeCurrencyCode
  const [values, setValues] = useState<PaymentValues>(() =>
    personPaymentValues({ theyPaid, amount: Number(suggestedAmount(summary, theyPaid, currencyCode)) || 0, currencyCode, date: todayISO(), description: 'Payment' }),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await peopleApi.recordPayment(summary.contact.id, personPaymentInput(values))
      onSaved()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t record it. Try again.'))
      setSaving(false)
    }
  }

  const value = Number(values.amount)
  return (
    <WizardStep onSubmit={() => paymentValid(values) && void save()} footer={{ back, primary: { label: 'Record payment', disabled: !paymentValid(values), loading: saving } }}>
      <section className="wizard-question">
        <h2>The payment</h2>
        <div className="form-stack">
          <PaymentFields values={values} onChange={setValues} parties={personParties(name)} />
        </div>
        {value > 0 && (
          <p className="wizard-hint">
            {formatCurrency(value, values.currencyCode)} comes off what {values.from === 'them' ? `${name} owes you` : `you owe ${name}`}. It isn’t in your accounts: link the transaction from the payment when it shows up.
          </p>
        )}
      </section>
      {error && <Alert variant="error">{error}</Alert>}
    </WizardStep>
  )
}
