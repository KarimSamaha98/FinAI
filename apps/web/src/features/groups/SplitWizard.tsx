import { useMemo, useState } from 'react'
import { computeSplit, shareAmount, type SplitGroup, type SplitMode } from 'shared-types'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { IconButton } from '../../components/IconButton'
import { Button } from '../../components/Button'
import { Skeleton } from '../../components/Skeleton'
import { CloseIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, useContacts, useSplitGroup, useSplitPaymentCandidates } from '../../hooks/usePeople'
import { ContactPicker } from '../people/ContactPicker'
import { TransactionPicker } from './TransactionPicker'
import { PersonCard } from './PersonCard'
import { personStatusText } from './personStatus'

interface SplitMainTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

interface SplitWizardProps {
  /** The transaction to share (or whose split to edit). */
  transactionId: string
  /** Open straight on picking this person's payment (Mark as paid on the group sheet). */
  payFor?: string
  onClose: () => void
}

/** The transaction that paid a share in full. */
interface Payment {
  transactionId: string
  description: string
  date: string
}

interface PersonDraft {
  contactId: string
  value: string
  /** Null while pending. */
  payment: Payment | null
}

type Step = 'with' | 'split'

const MODE_OPTIONS: { value: SplitMode; label: string }[] = [
  { value: 'equal', label: 'Equal' },
  { value: 'amount', label: 'Amount' },
  { value: 'percent', label: '%' },
]

const PROBLEMS = {
  over_total: 'The amounts add up to more than the total.',
  zero_share: 'Everyone needs a share above zero.',
  percent_over_100: 'The percentages add up to more than 100%.',
  no_shares: 'Give at least one person a share.',
} as const

const toCents = (value: number) => Math.round(value * 100)
const today = new Date().toISOString().slice(0, 10)

/**
 * Sharing money you paid out with people: who's in on it, how it's split,
 * and which transaction paid each person's share (in full). Only the amounts
 * are saved; Equal / Amount / % is a calculator. Money coming in isn't split:
 * it can only pay back what someone owes (PayBackWizard). Editing a split
 * opens the same wizard.
 */
export function SplitWizard({ transactionId, payFor, onClose }: SplitWizardProps) {
  const { split, loading } = useSplitGroup(transactionId)
  if (loading || !split) {
    return (
      <WizardModal open title="Split with people" steps={[{ key: 'with', label: 'With' }]} currentStep="with" onClose={onClose}>
        <Skeleton shape="block" width="100%" height="12rem" />
      </WizardModal>
    )
  }
  return <SplitFlow main={split.transaction} split={split} payFor={payFor ?? null} onClose={onClose} />
}

/** Reopening a split: Equal when everyone (and the user, if in) has the same part; otherwise the amounts. */
function initialMode(split: SplitGroup): { mode: SplitMode; includeMe: boolean } {
  if (split.shares.length === 0) return { mode: 'equal', includeMe: true }
  const parts = split.shares.map((s) => toCents(Math.abs(s.amount)))
  const mine = toCents(Math.abs(split.myShare))
  const spread = Math.max(...parts) - Math.min(...parts)
  if (spread <= 1 && mine === 0) return { mode: 'equal', includeMe: false }
  if (spread <= 1 && Math.abs(mine - parts[0]) <= parts.length) return { mode: 'equal', includeMe: true }
  return { mode: 'amount', includeMe: true }
}

interface SplitFlowProps {
  main: SplitMainTransaction
  split: SplitGroup
  payFor: string | null
  onClose: () => void
}

function SplitFlow({ main, split, payFor, onClose }: SplitFlowProps) {
  const { contacts } = useContacts()
  const { candidates, loading: candidatesLoading } = useSplitPaymentCandidates(main.id)
  const currency = main.currencyCode
  const editing = split.shares.length > 0
  const initial = useMemo(() => initialMode(split), [split])

  const [step, setStep] = useState<Step>(payFor ? 'split' : 'with')
  const [people, setPeople] = useState<PersonDraft[]>(() =>
    split.shares.map((s) => ({
      contactId: s.contactId,
      value: String(Math.abs(s.amount)),
      payment: s.payment ? { transactionId: s.payment.transactionId, description: s.payment.description, date: s.payment.date } : null,
    })),
  )
  const [mode, setMode] = useState<SplitMode>(initial.mode)
  const [includeMe, setIncludeMe] = useState(initial.includeMe)
  /** Picking the transaction that paid this person's share: its own screen. */
  const [payingFor, setPayingFor] = useState<string | null>(payFor)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const total = main.amount
  const result = useMemo(
    () => (people.length ? computeSplit(total, mode, people.map((p) => Number(p.value) || 0), { myValue: includeMe ? 1 : 0 }) : null),
    [total, mode, includeMe, people],
  )
  const nameOf = (id: string) => contacts.find((c) => c.id === id)?.displayName ?? '…'
  const title = editing ? 'Edit split' : 'Split with people'
  const subtitle = `${main.description || 'Untitled'} · ${formatCurrency(main.amount, currency)}`

  function setSelected(ids: string[]) {
    setPeople((list) => {
      const kept = list.filter((p) => ids.includes(p.contactId))
      const added = ids.filter((id) => !list.some((p) => p.contactId === id)).map((id) => ({ contactId: id, value: '0', payment: null }))
      return [...kept, ...added]
    })
    setDirty(true)
  }

  /** Switching mode starts each person from a sensible value for it. */
  function changeMode(next: SplitMode) {
    const current = result?.shares ?? []
    setPeople((list) =>
      list.map((p, i) => ({
        ...p,
        value: next === 'amount' ? String(current[i] ?? 0) : next === 'percent' ? String(Math.floor(100 / (list.length + (includeMe ? 1 : 0)))) : p.value,
      })),
    )
    setMode(next)
    setDirty(true)
  }

  function setPayment(contactId: string, payment: Payment | null) {
    setPeople((list) => list.map((p) => (p.contactId === contactId ? { ...p, payment } : p)))
    setPayingFor(null)
    setDirty(true)
  }

  async function save() {
    if (result?.problem) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.saveSplit(main.id, {
        shares: people.map((p, i) => ({
          contactId: p.contactId,
          amount: result!.shares[i],
          paidByTransactionId: p.payment?.transactionId ?? null,
        })),
      })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  const steps: WizardStepDef[] = [
    { key: 'with', label: 'With' },
    { key: 'split', label: 'Split' },
  ]
  const stopSharing = editing && people.length === 0

  return (
    <WizardModal open title={title} subtitle={subtitle} steps={steps} currentStep={step} stepKey={payingFor && step === 'split' ? 'pay' : step} dirty={dirty} onClose={onClose}>
      {step === 'with' && (
        <WizardStep
          onSubmit={() => (stopSharing ? void save() : setStep('split'))}
          footer={{ primary: stopSharing ? { label: 'Stop sharing', loading: saving } : { label: 'Continue', disabled: people.length === 0 } }}
        >
          <section className="wizard-question">
            <h2>Who’s in on it?</h2>
            <ContactPicker multiple selectedIds={people.map((p) => p.contactId)} onChange={setSelected} />
            <p className="wizard-hint">
              Each person owes you their part until a payment from them is matched to it.
            </p>
          </section>
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}

      {step === 'split' && result && payingFor && (() => {
        const i = people.findIndex((p) => p.contactId === payingFor)
        const p = people[i]
        if (!p) return null
        const share = shareAmount(total, result.shares[i] ?? 0)
        // A payment has happened: nothing dated in the future. It pays the
        // whole share, so it needs that much left (shares this split's other
        // people are paid with count against it too). Exactly the share is
        // the likely one, so it comes first.
        const usedHere = (id: string) =>
          people.reduce((sum, d, j) => sum + (j !== i && d.payment?.transactionId === id ? Math.abs(toCents(result.shares[j] ?? 0)) : 0), 0)
        const payable = candidates
          .filter((c) => Math.sign(c.available) === Math.sign(share) && c.date <= today && Math.abs(toCents(c.available)) - usedHere(c.id) >= Math.abs(toCents(share)))
          .map((c) => ({ ...c, likely: toCents(Math.abs(c.available)) === toCents(Math.abs(share)) }))
          .sort((a, b) => Number(b.likely) - Number(a.likely))
        const name = nameOf(p.contactId)
        return (
          <WizardStep footer={{ back: { label: 'Cancel', onClick: () => setPayingFor(null) } }}>
            <section className="wizard-question">
              <h2>{share > 0 ? `Which transaction is ${name}’s payment?` : `Which transaction paid ${name}?`}</h2>
              <p className="wizard-hint">
                {formatCurrency(Math.abs(share), currency)} to pay in full. {share > 0 ? 'Money you received' : 'Money you sent'}, up to today, with at least that much left; any
                rest of it stays as it is.
              </p>
              <TransactionPicker
                items={payable}
                loading={candidatesLoading}
                onPick={(item) => setPayment(p.contactId, { transactionId: item.id, description: item.description, date: item.date })}
                emptyText={share > 0 ? 'No money received that covers it.' : 'No payment that covers it.'}
              />
            </section>
          </WizardStep>
        )
      })()}

      {step === 'split' && result && !payingFor && (
        <WizardStep
          onSubmit={() => void save()}
          footer={{ back: { label: 'Back', onClick: () => setStep('with') }, primary: { label: 'Save', disabled: !!result.problem, loading: saving } }}
        >
          <section className="wizard-question">
            <h2>How is it split?</h2>
            <SegmentedControl value={mode} options={MODE_OPTIONS} onChange={changeMode} ariaLabel="How to split" />
            <ul className="person-cards">
              <PersonCard
                name="You"
                isMe
                status="Your share"
                amount={result.myShare}
                currencyCode={currency}
                control={
                  mode === 'equal' ? (
                    <label className="split-row-include">
                      <input
                        type="checkbox"
                        checked={includeMe}
                        onChange={(e) => {
                          setIncludeMe(e.target.checked)
                          setDirty(true)
                        }}
                      />
                      Include me
                    </label>
                  ) : undefined
                }
              />
              {people.map((p, i) => {
                const share = shareAmount(total, result.shares[i] ?? 0)
                const name = nameOf(p.contactId)
                const pending = !p.payment && !result.problem
                return (
                  <PersonCard
                    key={p.contactId}
                    name={name}
                    status={result.problem ? (share > 0 ? 'Their share' : 'You owe them') : personStatusText(share, !!p.payment)}
                    amount={result.shares[i] ?? 0}
                    currencyCode={currency}
                    expected={pending}
                    control={
                      mode !== 'equal' ? (
                        <input
                          className="split-row-input"
                          inputMode="decimal"
                          aria-label={`${name} ${mode === 'amount' ? 'amount' : 'percent'}`}
                          value={p.value}
                          onChange={(e) => {
                            const value = e.target.value
                            setPeople((list) => list.map((d, j) => (j === i ? { ...d, value } : d)))
                            setDirty(true)
                          }}
                        />
                      ) : undefined
                    }
                    actions={
                      pending ? (
                        <Button variant="secondary" onClick={() => setPayingFor(p.contactId)}>
                          {share > 0 ? 'Mark as paid' : 'Mark as paid back'}
                        </Button>
                      ) : undefined
                    }
                  >
                    {p.payment && (
                      <li className="person-card-line">
                        <span>
                          Paid · {p.payment.description || 'Untitled'} · {formatDate(p.payment.date)}
                        </span>
                        <IconButton
                          variant="plain"
                          size="small"
                          label={`Remove ${p.payment.description || 'Untitled'} from ${name}`}
                          icon={<CloseIcon />}
                          onClick={() => setPayment(p.contactId, null)}
                        />
                      </li>
                    )}
                  </PersonCard>
                )
              })}
            </ul>
            {result.problem && <Alert variant="error">{PROBLEMS[result.problem]}</Alert>}
          </section>
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}
    </WizardModal>
  )
}
