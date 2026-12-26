import { useState } from 'react'
import type { PaymentMatch } from 'shared-types'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, useContacts, useOpenPayments, usePeople } from '../../hooks/usePeople'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { PersonInitials } from '../people/PersonInitials'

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

type Step = 'who' | 'link'

/**
 * A reimbursement, either way, all of the money and one person — or, when a
 * group (a trip, an event) already has this payment, that group's entry
 * ("Recorded in a group": linking makes the transaction the user's side of
 * it, as from the entry itself):
 * - money in, "Someone paid you back": it comes off what they owe;
 * - money out, "You paid someone back": it comes off what you owe them.
 * It isn't matched to any expense; the balance with them is the sum. With
 * someone you're connected with on Frugal it syncs.
 *
 * Two steps, in the standard fixed wizard frame (nothing appears or
 * disappears with a selection):
 * 1. Who: the people the balance runs the right way with, plus anyone who
 *    already recorded this exact payment (their record may have settled the
 *    balance). Settled people with no such record aren't listed.
 * 2. Only when the chosen person recorded it: link to their record (it's
 *    then confirmed by both, and counts once), or record a new payment.
 */
export function PayBackWizard({ transaction, currentContactId, onClose }: PayBackWizardProps) {
  const { people, loading } = usePeople()
  const { contacts } = useContacts()
  const { matches: open, loading: matchesLoading } = useOpenPayments(transaction.id)
  // The user's own payments recorded in Shared can take this transaction, unless it's already a payback (changing who).
  // Changing who it was from (it's a payback already): only people, and not the user's own records.
  const matches = (currentContactId ? open.filter((m) => !m.mine) : open).filter((m) => m.contactId)
  // Payments in groups (trips, events) this transaction could be the user's side of.
  const groupMatches = currentContactId ? [] : open.filter((m) => m.group)
  const incoming = transaction.amount > 0
  const currency = transaction.currencyCode
  const owedIn = (contactId: string) =>
    people?.people.find((p) => p.contact.id === contactId)?.balances.find((b) => b.currencyCode === currency)?.amount ?? 0
  // Changing who it was from: their balance already counts this payment.
  const before = (contactId: string) => owedIn(contactId) + (contactId === currentContactId ? transaction.amount : 0)
  const recordedBy = (contactId: string): PaymentMatch[] => matches.filter((m) => m.contactId === contactId)
  // Money in: people who owe you. Money out: people you owe. Plus whoever recorded this payment already.
  const choices = contacts.filter(
    (c) => c.id === currentContactId || recordedBy(c.id).length > 0 || (incoming ? before(c.id) > 0 : before(c.id) < 0),
  )
  const [step, setStep] = useState<Step>('who')
  const [chosen, setChosen] = useState<string | null>(currentContactId ?? null)
  // A group payment picked instead of a person (its entry id).
  const [pickedGroup, setPickedGroup] = useState<string | null>(null)
  const groupPick = groupMatches.find((m) => m.shareId === pickedGroup) ?? null
  const contactId = groupPick ? null : (chosen ?? (choices.length === 1 && groupMatches.length === 0 ? choices[0].id : null))
  const name = choices.find((c) => c.id === contactId)?.displayName ?? ''
  const theirs = contactId ? recordedBy(contactId) : []
  // On step 2: the id of their record to link to, or 'new'. Defaults to the closest likely one.
  const [choice, setChoice] = useState<string | null>(null)
  const linkTo = choice === 'new' ? null : (theirs.find((m) => m.shareId === choice) ?? theirs.find((m) => m.likely) ?? theirs[0] ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(link: PaymentMatch | null) {
    if (!contactId && !groupPick) return
    setSaving(true)
    setError(null)
    try {
      if (groupPick?.group) {
        // A payment in a group: this transaction is the user's side of it (the group's own link, as from the entry).
        await expenseGroupsApi.linkTransaction(groupPick.group.groupId, groupPick.shareId, transaction.id)
        onClose()
        return
      }
      if (!contactId) return
      if (link) {
        // A payment already in the ledger with them (yours or theirs): this transaction is your side of it.
        await peopleApi.linkPayment(link.shareId, transaction.id)
        onClose()
        return
      }
      await peopleApi.saveSplit(transaction.id, { shares: [{ contactId, amount: Math.abs(transaction.amount) }], kind: 'payment' })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  const balanceLine = (id: string) => {
    const owed = before(id)
    return owed > 0 ? `Owes you ${formatCurrency(owed, currency)}` : owed < 0 ? `You owe ${formatCurrency(-owed, currency)}` : 'Settled up'
  }
  const title = incoming ? (currentContactId ? 'Who paid you back?' : 'Someone paid you back') : currentContactId ? 'Who did you pay back?' : 'You paid someone back'
  // A second step only exists when someone recorded this payment: known per transaction, not per selection.
  const steps: WizardStepDef[] = matches.length > 0 ? [{ key: 'who', label: 'Who' }, { key: 'link', label: 'Record' }] : [{ key: 'who', label: 'Who' }]

  return (
    <WizardModal
      open
      title={title}
      subtitle={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, currency)}`}
      steps={steps}
      currentStep={step}
      dirty={chosen !== (currentContactId ?? null) || pickedGroup !== null}
      onClose={onClose}
    >
      {step === 'who' && (
        <WizardStep
          onSubmit={() => (theirs.length > 0 ? setStep('link') : void save(null))}
          footer={{
            primary: {
              label: groupPick ? 'Link' : theirs.length > 0 ? 'Continue' : 'Save',
              disabled: groupPick ? false : !contactId || (theirs.length === 0 && contactId === currentContactId),
              loading: saving,
            },
          }}
        >
          {loading || matchesLoading ? (
            <SkeletonList rows={3} />
          ) : choices.length === 0 && groupMatches.length === 0 ? (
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
              <p className="wizard-hint">
                A payback of {formatCurrency(Math.abs(transaction.amount), currency)}: pick who it {incoming ? 'came from' : 'went to'}. If they recorded it too, you’ll link to their record next.{groupMatches.length > 0 && ' Paid in a group? Pick the group’s payment below.'}
              </p>
              <div className="option-list" role="radiogroup" aria-label={incoming ? 'Who paid you back' : 'Who did you pay back'}>
                {choices.map((c) => {
                  const checked = contactId === c.id
                  const recorded = recordedBy(c.id)
                  const recordNote = recorded.some((m) => m.mine) ? 'You recorded this payment' : recorded.length > 0 ? 'Recorded this payment' : null
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                      onClick={() => {
                        setChosen(c.id)
                        setPickedGroup(null)
                        setChoice(null)
                      }}
                    >
                      <PersonInitials name={c.displayName} />
                      <span className="option-card-text">
                        <span className="option-card-title">{c.displayName}</span>
                        <span className="option-card-detail">{recordNote ? `${recordNote} · ${balanceLine(c.id)}` : balanceLine(c.id)}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              {groupMatches.length > 0 && (
                <>
                  <h3 className="sheet-section-title">Recorded in a group</h3>
                  <div className="option-list" role="radiogroup" aria-label="Payments recorded in a group">
                    {groupMatches.map((m) => {
                      const checked = pickedGroup === m.shareId
                      const other = m.group!.otherName
                      return (
                        <button
                          key={m.shareId}
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          className={`option-card${checked ? ' is-selected' : ''}`}
                          onClick={() => {
                            setPickedGroup(m.shareId)
                            setChosen(null)
                          }}
                        >
                          <span className="option-card-text">
                            <span className="option-card-title">
                              {incoming ? `${other} paid you` : `You paid ${other}`} · {m.group!.groupName}
                            </span>
                            <span className="option-card-detail">
                              {[formatDate(m.date), m.description !== 'Payment' ? m.description : null, formatCurrency(Math.abs(m.transactionAmount), m.currencyCode), m.likely ? null : 'a while apart']
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </section>
          )}
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}

      {step === 'link' && contactId && (
        <WizardStep
          onSubmit={() => void save(linkTo)}
          footer={{ back: { label: 'Back', onClick: () => setStep('who') }, primary: { label: 'Save', loading: saving } }}
        >
          <section className="wizard-question">
            <h2>{theirs.every((m) => m.mine) ? 'You already recorded this payment' : theirs.some((m) => m.mine) ? 'This payment is already recorded' : `${name} already recorded this payment`}</h2>
            <p className="wizard-hint">
              {theirs.every((m) => m.mine)
                ? 'Link this transaction to it, so the payment is in your accounts too. It counts once.'
                : 'Link yours to it so you both have a transaction for it: it’s then confirmed by both, and counts once.'}
            </p>
            <div className="option-list" role="radiogroup" aria-label={`${name}'s record`}>
              {theirs.map((m) => {
                const checked = linkTo?.shareId === m.shareId
                return (
                  <button key={m.shareId} type="button" role="radio" aria-checked={checked} className={`option-card${checked ? ' is-selected' : ''}`} onClick={() => setChoice(m.shareId)}>
                    <span className="option-card-text">
                      <span className="option-card-title">{m.mine ? 'Link to the payment you recorded' : `Link to ${name}’s record`}</span>
                      <span className="option-card-detail">
                        {[formatDate(m.date), m.description, formatCurrency(Math.abs(m.transactionAmount), m.currencyCode), m.likely ? null : 'a while apart'].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                )
              })}
              <button type="button" role="radio" aria-checked={!linkTo} className={`option-card${!linkTo ? ' is-selected' : ''}`} onClick={() => setChoice('new')}>
                <span className="option-card-text">
                  <span className="option-card-title">Record as a new payment</span>
                  <span className="option-card-detail">A different payment from the one {theirs.every((m) => m.mine) ? 'you' : name} recorded: it counts on its own.</span>
                </span>
              </button>
            </div>
          </section>
          {error && <Alert variant="error">{error}</Alert>}
        </WizardStep>
      )}
    </WizardModal>
  )
}
