import { useState } from 'react'
import { WizardModal } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, useContacts, usePeople } from '../../hooks/usePeople'
import { PersonInitials } from '../people/PersonInitials'
import { balanceText } from '../people/peopleText'

/** The money that came in (an e-transfer, cash deposited). */
export interface PayBackTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

interface PayBackWizardProps {
  transaction: PayBackTransaction
  /** Changing who it was from: the person it's from now. */
  currentContactId?: string
  onClose: () => void
}

const toCents = (value: number) => Math.round(value * 100)

/**
 * "Someone paid you back": money coming in is theirs, all of it, so it comes
 * off what they owe. It isn't matched to any expense; the balance with them
 * is simply the sum. Lists the people who owe something in the money's
 * currency (and whoever it's from now, when changing it).
 */
export function PayBackWizard({ transaction, currentContactId, onClose }: PayBackWizardProps) {
  const { people, loading } = usePeople()
  const { contacts } = useContacts()
  const owedIn = (contactId: string) =>
    people?.people.find((p) => p.contact.id === contactId)?.balances.find((b) => b.currencyCode === transaction.currencyCode)?.amount ?? 0
  // Changing who it was from: their balance already counts this payment.
  const before = (contactId: string) => owedIn(contactId) + (contactId === currentContactId ? transaction.amount : 0)
  const choices = contacts.filter((c) => c.id === currentContactId || owedIn(c.id) > 0)
  const [chosen, setChosen] = useState<string | null>(currentContactId ?? null)
  const contactId = chosen ?? (choices.length === 1 ? choices[0].id : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const currency = transaction.currencyCode
  const name = choices.find((c) => c.id === contactId)?.displayName ?? ''
  const after = contactId ? (toCents(before(contactId)) - toCents(transaction.amount)) / 100 : 0

  async function save() {
    if (!contactId) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.saveSplit(transaction.id, { shares: [{ contactId, amount: Math.abs(transaction.amount) }] })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  return (
    <WizardModal
      open
      size="sm"
      title={currentContactId ? 'Who paid you back?' : 'Someone paid you back'}
      subtitle={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, currency)}`}
      steps={[{ key: 'payback', label: 'Pay back' }]}
      currentStep="payback"
      dirty={chosen !== (currentContactId ?? null)}
      onClose={onClose}
    >
      <WizardStep onSubmit={() => void save()} footer={{ primary: { label: 'Save', disabled: !contactId || contactId === currentContactId, loading: saving } }}>
        {loading ? (
          <SkeletonList rows={3} />
        ) : choices.length === 0 ? (
          <EmptyState
            icon={<PeopleIcon />}
            title={`No one owes you anything in ${currency}`}
            description="Split an expense with people first; then money they send you can come off what they owe."
          />
        ) : (
          <section className="wizard-question">
            <h2>Who paid you back?</h2>
            <div className="option-list" role="radiogroup" aria-label="Who paid you back">
              {choices.map((c) => {
                const checked = contactId === c.id
                const owed = before(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                    onClick={() => setChosen(c.id)}
                  >
                    <PersonInitials name={c.displayName} />
                    <span className="option-card-text">
                      <span className="option-card-title">{c.displayName}</span>
                      <span className="option-card-detail">{owed > 0 ? `Owes you ${formatCurrency(owed, currency)}` : 'Doesn’t owe you anything'}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {contactId && (
              <p className="wizard-hint">
                All {formatCurrency(transaction.amount, currency)} comes off what {name} owes: after this, {name} {balanceText(after, currency)}.
              </p>
            )}
          </section>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </WizardStep>
    </WizardModal>
  )
}
