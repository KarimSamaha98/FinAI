import { useMemo, useState } from 'react'
import { computeSplit, type SplitGroup, type SplitMode } from 'shared-types'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, useContacts, useSplitGroup } from '../../hooks/usePeople'
import { ContactPicker } from '../people/ContactPicker'
import { PersonCard } from './PersonCard'
import { InviteLinkPanel } from '../invite/InviteLinkPanel'

interface SplitMainTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

interface SplitWizardProps {
  /** The transaction to share (or whose split to edit). */
  transactionId: string
  onClose: () => void
}

interface PersonDraft {
  contactId: string
  value: string
}

type Step = 'with' | 'split' | 'invite'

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

/**
 * Sharing money you paid out with people: who's in on it, then how it's
 * split. Only the amounts are saved; Equal / Amount / % is a calculator.
 * Each person's part adds to what they owe you; what they pay back is
 * recorded separately (PayBackWizard) and the balance is the sum. Editing a
 * split opens the same wizard; taking someone off lets them off.
 */
export function SplitWizard({ transactionId, onClose }: SplitWizardProps) {
  const { split, loading } = useSplitGroup(transactionId)
  if (loading || !split) {
    return (
      <WizardModal open title="Split with people" steps={[{ key: 'with', label: 'With' }]} currentStep="with" onClose={onClose}>
        <SkeletonList rows={3} />
      </WizardModal>
    )
  }
  return <SplitFlow main={split.transaction} split={split} onClose={onClose} />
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
  onClose: () => void
}

function SplitFlow({ main, split, onClose }: SplitFlowProps) {
  const { contacts } = useContacts()
  const currency = main.currencyCode
  const editing = split.shares.length > 0
  const initial = useMemo(() => initialMode(split), [split])

  const [step, setStep] = useState<Step>('with')
  const [people, setPeople] = useState<PersonDraft[]>(() => split.shares.map((s) => ({ contactId: s.contactId, value: String(Math.abs(s.amount)) })))
  const [mode, setMode] = useState<SplitMode>(initial.mode)
  const [includeMe, setIncludeMe] = useState(initial.includeMe)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const total = main.amount
  const result = useMemo(
    () => (people.length ? computeSplit(total, mode, people.map((p) => Number(p.value) || 0), { myValue: includeMe ? 1 : 0 }) : null),
    [total, mode, includeMe, people],
  )
  const nameOf = (id: string) => contacts.find((c) => c.id === id)?.displayName ?? '…'
  // People in the split who aren't on Frugal: once it's saved, the wizard ends on their invite links.
  const notOnFrugal = people.filter((p) => {
    const contact = contacts.find((c) => c.id === p.contactId)
    return contact !== undefined && contact.link === null
  })
  const [invited, setInvited] = useState<{ contactId: string; name: string; part: number }[]>([])
  const title = editing ? 'Edit split' : 'Split with people'
  const subtitle = `${main.description || 'Untitled'} · ${formatCurrency(main.amount, currency)}`

  function setSelected(ids: string[]) {
    setPeople((list) => {
      const kept = list.filter((p) => ids.includes(p.contactId))
      const added = ids.filter((id) => !list.some((p) => p.contactId === id)).map((id) => ({ contactId: id, value: '0' }))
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

  async function save() {
    if (result?.problem) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.saveSplit(main.id, {
        shares: people.map((p, i) => ({ contactId: p.contactId, amount: result!.shares[i] })),
      })
      const toInvite = people
        .map((p, i) => ({ contactId: p.contactId, name: nameOf(p.contactId), part: result!.shares[i] }))
        .filter((p) => notOnFrugal.some((n) => n.contactId === p.contactId))
      if (toInvite.length === 0) return onClose()
      setInvited(toInvite)
      setDirty(false)
      setSaving(false)
      setStep('invite')
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  const steps: WizardStepDef[] = [
    { key: 'with', label: 'With' },
    { key: 'split', label: 'Split' },
    ...(notOnFrugal.length > 0 || step === 'invite' ? [{ key: 'invite', label: 'Invite' }] : []),
  ]
  const stopSharing = editing && people.length === 0

  return (
    <WizardModal open title={title} subtitle={subtitle} steps={steps} currentStep={step} dirty={dirty} onClose={onClose}>
      {step === 'with' && (
        <WizardStep
          onSubmit={() => (stopSharing ? void save() : setStep('split'))}
          footer={{ primary: stopSharing ? { label: 'Stop sharing', loading: saving } : { label: 'Continue', disabled: people.length === 0 } }}
        >
          <section className="wizard-question">
            <h2>Who’s in on it?</h2>
            <ContactPicker multiple selectedIds={people.map((p) => p.contactId)} onChange={setSelected} />
            <p className="wizard-hint">
              Each person’s part adds to what they owe you. When they pay you back, use “Someone paid you back” on that money.
            </p>
          </section>
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}

      {step === 'split' && result && (
        <WizardStep
          onSubmit={() => void save()}
          footer={{ back: { label: 'Back', onClick: () => setStep('with') }, primary: { label: notOnFrugal.length > 0 ? 'Save and invite' : 'Save', disabled: !!result.problem, loading: saving } }}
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
                const name = nameOf(p.contactId)
                return (
                  <PersonCard
                    key={p.contactId}
                    name={name}
                    status="Their share"
                    amount={result.shares[i] ?? 0}
                    currencyCode={currency}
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
                  />
                )
              })}
            </ul>
            {result.problem && <Alert variant="error">{PROBLEMS[result.problem]}</Alert>}
          </section>
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}

      {step === 'invite' && (
        <WizardStep onSubmit={onClose} footer={{ back: null, primary: { label: 'Done' } }}>
          <section className="wizard-question">
            <h2>{invited.length === 1 ? `${invited[0].name} isn’t on Frugal yet` : 'They aren’t on Frugal yet'}</h2>
            <p className="wizard-hint">
              Saved. Send {invited.length === 1 ? 'them' : 'each of them'} a link: they’ll see their share of {main.description || 'this'} and can join in a minute. Once they do, what you split stays in sync for
              both of you.
            </p>
            <ul className="split-invites">
              {invited.map((p) => (
                <li key={p.contactId} className="split-invite">
                  <span className="split-invite-name">
                    {p.name} <span className="split-invite-part">· their part {formatCurrency(p.part, currency)}</span>
                  </span>
                  <InviteLinkPanel contactId={p.contactId} name={p.name} cost={{ description: main.description || 'a cost', part: formatCurrency(p.part, currency) }} />
                </li>
              ))}
            </ul>
          </section>
        </WizardStep>
      )}
    </WizardModal>
  )
}
