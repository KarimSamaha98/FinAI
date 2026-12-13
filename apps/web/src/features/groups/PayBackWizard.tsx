import { useState } from 'react'
import { WizardModal } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, useContacts, useOpenPayments, usePeople } from '../../hooks/usePeople'
import { formatDate } from '../../lib/formatDate'
import { PersonInitials } from '../people/PersonInitials'
import { balanceText } from '../people/peopleText'

/** The money that moved: in (they paid you back) or out (you paid them back). */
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
 * A reimbursement, either way, all of the money and one person:
 * - money in, "Someone paid you back": it comes off what they owe;
 * - money out, "You paid someone back": it comes off what you owe them.
 * It isn't matched to any expense; the balance with them is simply the sum.
 * With someone you're connected with on Frugal it syncs: they see it too.
 * If they already recorded the same money (same amount and currency, the
 * other side of it), the wizard offers to link to their record first, so it
 * counts once. Lists the people the balance runs the right way with, in the
 * money's currency (and whoever it is now, when changing it).
 */
export function PayBackWizard({ transaction, currentContactId, onClose }: PayBackWizardProps) {
  const { people, loading } = usePeople()
  const { contacts } = useContacts()
  const incoming = transaction.amount > 0
  const owedIn = (contactId: string) =>
    people?.people.find((p) => p.contact.id === contactId)?.balances.find((b) => b.currencyCode === transaction.currencyCode)?.amount ?? 0
  // Changing who it was from: their balance already counts this payment.
  const before = (contactId: string) => owedIn(contactId) + (contactId === currentContactId ? transaction.amount : 0)
  // Money in: people who owe you. Money out: people you owe. Plus anyone you're connected with: they may
  // have recorded this payment already (it settled the balance), and it can be linked to theirs.
  const choices = contacts.filter((c) => c.id === currentContactId || c.link?.status === 'connected' || (incoming ? owedIn(c.id) > 0 : owedIn(c.id) < 0))
  const [chosen, setChosen] = useState<string | null>(currentContactId ?? null)
  const contactId = chosen ?? (choices.length === 1 ? choices[0].id : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const currency = transaction.currencyCode
  // Connected: did they record this money already? Then linking to theirs comes first.
  const connected = contacts.find((c) => c.id === contactId)?.link?.status === 'connected'
  const { matches } = useOpenPayments(connected ? contactId : null, transaction.id)
  // 'new', or the id of their payment to link to; defaults to the closest likely one.
  const [choice, setChoice] = useState<string | null>(null)
  const suggested = matches.find((m) => m.likely) ?? null
  const linkTo = choice === 'new' ? null : (matches.find((m) => m.shareId === choice) ?? suggested)
  const name = choices.find((c) => c.id === contactId)?.displayName ?? ''
  const after = contactId ? (toCents(before(contactId)) - toCents(transaction.amount)) / 100 : 0

  async function save() {
    if (!contactId) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.saveSplit(transaction.id, {
        shares: [{ contactId, amount: Math.abs(transaction.amount) }],
        kind: 'payment',
        ...(linkTo ? { counterpartShareId: linkTo.shareId } : {}),
      })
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
      title={incoming ? (currentContactId ? 'Who paid you back?' : 'Someone paid you back') : currentContactId ? 'Who did you pay back?' : 'You paid someone back'}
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
            title={incoming ? `No one owes you anything in ${currency}` : `You don’t owe anyone anything in ${currency}`}
            description={
              incoming
                ? 'Split an expense with people first; then money they send you can come off what they owe.'
                : 'When someone splits a cost with you, money you send them can come off what you owe.'
            }
          />
        ) : (
          <section className="wizard-question">
            <h2>{incoming ? 'Who paid you back?' : 'Who did you pay back?'}</h2>
            <div className="option-list" role="radiogroup" aria-label={incoming ? 'Who paid you back' : 'Who did you pay back'}>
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
                    onClick={() => {
                      setChosen(c.id)
                      setChoice(null)
                    }}
                  >
                    <PersonInitials name={c.displayName} />
                    <span className="option-card-text">
                      <span className="option-card-title">{c.displayName}</span>
                      <span className="option-card-detail">
                        {owed > 0 ? `Owes you ${formatCurrency(owed, currency)}` : owed < 0 ? `You owe ${formatCurrency(-owed, currency)}` : 'Settled up'}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
            {contactId && matches.length > 0 && (
              <>
                <h2>{name} already recorded this</h2>
                <div className="option-list" role="radiogroup" aria-label={`Link to ${name}'s payment`}>
                  {matches.map((m) => {
                    const checked = linkTo?.shareId === m.shareId
                    return (
                      <button
                        key={m.shareId}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        className={`option-card${checked ? ' is-selected' : ''}`}
                        onClick={() => setChoice(m.shareId)}
                      >
                        <span className="option-card-text">
                          <span className="option-card-title">Link to {name}’s payment</span>
                          <span className="option-card-detail">
                            {[formatDate(m.date), m.description, formatCurrency(Math.abs(m.transactionAmount), m.currencyCode)].filter(Boolean).join(' · ')}
                            {m.likely ? '' : ' · a while apart'}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!linkTo}
                    className={`option-card${!linkTo ? ' is-selected' : ''}`}
                    onClick={() => setChoice('new')}
                  >
                    <span className="option-card-text">
                      <span className="option-card-title">Record as a new payment</span>
                      <span className="option-card-detail">A different payment from the one {name} recorded.</span>
                    </span>
                  </button>
                </div>
              </>
            )}
            {contactId && (
              <p className="wizard-hint">
                {linkTo
                  ? `It’s the same money ${name} recorded, so it counts once and your balance doesn’t change (${name} ${balanceText(before(contactId), currency)}). Now it’s in your books too.`
                  : `All ${formatCurrency(Math.abs(transaction.amount), currency)} comes off what ${incoming ? `${name} owes` : `you owe ${name}`}: after this, ${name} ${balanceText(after, currency)}.${incoming ? '' : ' It still counts as your spending.'}${connected ? ` ${name} sees it too.` : ''}`}
              </p>
            )}
          </section>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </WizardStep>
    </WizardModal>
  )
}
