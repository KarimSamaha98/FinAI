import { useState } from 'react'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, useContacts, useOpenPayments, usePeople } from '../../hooks/usePeople'
import { useExpenseGroup, useExpenseGroups } from '../../hooks/useExpenseGroups'
import { PersonInitials } from '../people/PersonInitials'
import { GroupAvatar } from '../expense-groups/GroupDetail'
import { EntryEditor } from '../expense-groups/EntryEditor'
import { Modal } from '../../components/Modal'
import { RecordedMatchCard } from '../shared/RecordedMatchCard'
import { linkRecorded } from '../shared/linkRecorded'

/** The money that moved: in (they paid you back) or out (you paid them back). */
export interface PayBackTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
  date: string
}

interface PayBackWizardProps {
  transaction: PayBackTransaction
  /** Changing who it was from: the person it's from now. */
  currentContactId?: string
  onClose: () => void
}

type Pick = { kind: 'match'; id: string } | { kind: 'person'; id: string } | { kind: 'group'; id: string }

/**
 * A reimbursement, either way, all of the money:
 * - money in, "Someone paid you back": it comes off what they owe;
 * - money out, "You paid someone back": it comes off what you owe them.
 *
 * Shared… on money in opens it directly; on money out, Shared… → Pay back.
 * One step, the same for people and groups, every option the same card:
 * - **Already recorded** (the recommended links): payments of exactly this
 *   money that aren't in your accounts yet, with a person (recorded by you
 *   or by them) or in a group (a trip, an event). Picking one links this
 *   transaction to it, so it counts once (the closest likely one is picked
 *   to start with).
 * - **Or a new payback**: the people and groups the balance runs the right
 *   way with (they owe you for money in, you owe them for money out). A
 *   person records a new payment with them; a group opens its payment
 *   form, with the member the group suggests settling with.
 */
export function PayBackWizard({ transaction, currentContactId, onClose }: PayBackWizardProps) {
  const { people, loading } = usePeople()
  const { contacts } = useContacts()
  const { matches: open, loading: matchesLoading } = useOpenPayments(transaction.id)
  const incoming = transaction.amount > 0
  const currency = transaction.currencyCode
  // Changing who an existing payback is from: only people, and not the user's own records.
  const matches = currentContactId ? open.filter((m) => m.contactId && !m.mine) : open
  const owedIn = (contactId: string) =>
    people?.people.find((p) => p.contact.id === contactId)?.balances.find((b) => b.currencyCode === currency)?.amount ?? 0
  // Changing who it was from: their balance already counts this payment.
  const before = (contactId: string) => owedIn(contactId) + (contactId === currentContactId ? transaction.amount : 0)
  // Money in: people who owe you. Money out: people you owe.
  const choices = contacts.filter((c) => c.id === currentContactId || (incoming ? before(c.id) > 0 : before(c.id) < 0))
  const contactName = (id: string | null) => contacts.find((c) => c.id === id)?.displayName ?? 'Someone'
  // Groups the user is owed in (money in) or owes in (money out), in this currency. Not when changing who a person's payback is from.
  const { groups, loading: groupsLoading } = useExpenseGroups()
  const groupNet = (g: (typeof groups)[number]) => g.yourNet.find((n) => n.currencyCode === currency)?.amount ?? 0
  const groupChoices = currentContactId ? [] : groups.filter((g) => !g.archived && (incoming ? groupNet(g) > 0 : groupNet(g) < 0))
  const [groupStep, setGroupStep] = useState<string | null>(null)

  const [picked, setPicked] = useState<Pick | null>(null)
  const likely = matches.find((m) => m.likely)
  const pick: Pick | null =
    picked ??
    (likely
      ? { kind: 'match', id: likely.shareId }
      : currentContactId
        ? { kind: 'person', id: currentContactId }
        : matches.length === 0 && choices.length === 1 && groupChoices.length === 0
          ? { kind: 'person', id: choices[0].id }
          : null)
  const match = pick?.kind === 'match' ? (matches.find((m) => m.shareId === pick.id) ?? null) : null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!pick) return
    if (pick.kind === 'group') {
      setGroupStep(pick.id)
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (match) await linkRecorded(match, transaction.id)
      else if (pick.kind === 'person') await peopleApi.saveSplit(transaction.id, { shares: [{ contactId: pick.id, amount: Math.abs(transaction.amount) }], kind: 'payment' })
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
  const steps: WizardStepDef[] = [{ key: 'who', label: 'Who' }]
  const unchanged = pick?.kind === 'person' && pick.id === currentContactId

  if (groupStep) return <GroupPaymentStep groupId={groupStep} transaction={transaction} onClose={onClose} />

  return (
    <WizardModal
      open
      title={title}
      subtitle={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, currency)}`}
      steps={steps}
      currentStep="who"
      dirty={picked !== null}
      onClose={onClose}
    >
      <WizardStep
        onSubmit={() => void save()}
        footer={{ primary: { label: match ? 'Link' : pick?.kind === 'group' ? 'Next' : 'Save', disabled: !pick || unchanged, loading: saving } }}
      >
        {loading || matchesLoading || groupsLoading ? (
          <SkeletonList rows={3} />
        ) : choices.length === 0 && groupChoices.length === 0 && matches.length === 0 ? (
          <EmptyState
            icon={<PeopleIcon />}
            title={incoming ? `No one owes you anything in ${currency}` : `You don’t owe anyone anything in ${currency}`}
            description={
              incoming
                ? 'Split an expense with people or in a group first; then money they send you can come off what they owe.'
                : 'When someone splits a cost with you, or you owe in a group, money you send them can come off what you owe.'
            }
          />
        ) : (
          <section className="wizard-question">
            <h2>{incoming ? 'Who paid you back?' : 'Who did you pay back?'}</h2>
            {matches.length > 0 && (
              <>
                <h3 className="sheet-section-title">Already recorded</h3>
                <p className="wizard-hint">The same {formatCurrency(Math.abs(transaction.amount), currency)}, recorded with a person or in a group. Link this transaction to it, so it counts once.</p>
                <div className="option-list" role="radiogroup" aria-label="Already recorded">
                  {matches.map((m) => (
                    <RecordedMatchCard key={m.shareId} match={m} contactName={contactName(m.contactId)} incoming={incoming} checked={match?.shareId === m.shareId} onSelect={() => setPicked({ kind: 'match', id: m.shareId })} />
                  ))}
                </div>
              </>
            )}
            {(choices.length > 0 || groupChoices.length > 0) && (
              <>
                {matches.length > 0 && <h3 className="sheet-section-title">Or a new payback</h3>}
                <div className="option-list" role="radiogroup" aria-label={incoming ? 'Who paid you back' : 'Who did you pay back'}>
                  {choices.map((c) => {
                    const checked = pick?.kind === 'person' && pick.id === c.id
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                        onClick={() => setPicked({ kind: 'person', id: c.id })}
                      >
                        <PersonInitials name={c.displayName} />
                        <span className="option-card-text">
                          <span className="option-card-title">{c.displayName}</span>
                          <span className="option-card-detail">{balanceLine(c.id)}</span>
                        </span>
                      </button>
                    )
                  })}
                  {groupChoices.map((g) => {
                    const checked = pick?.kind === 'group' && pick.id === g.id
                    const net = Math.abs(groupNet(g))
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                        onClick={() => setPicked({ kind: 'group', id: g.id })}
                      >
                        <GroupAvatar />
                        <span className="option-card-text">
                          <span className="option-card-title">{g.name}</span>
                          <span className="option-card-detail">
                            {incoming ? `The group owes you ${formatCurrency(net, currency)}` : `You owe ${formatCurrency(net, currency)} in the group`}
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
    </WizardModal>
  )
}

/**
 * A new payback in a group: the group's payment form, prefilled from the
 * transaction (attached) with the user's side fixed and the other side the
 * member the group suggests settling with (else the first other member).
 */
function GroupPaymentStep({ groupId, transaction, onClose }: { groupId: string; transaction: PayBackTransaction; onClose: () => void }) {
  const { group, loading } = useExpenseGroup(groupId)
  const me = group?.members.find((m) => m.isYou)?.id
  if (loading || !group || !me) {
    return (
      <Modal open onClose={onClose} title={transaction.amount > 0 ? 'Someone paid you back' : 'You paid someone back'}>
        <SkeletonList rows={3} />
      </Modal>
    )
  }
  const incoming = transaction.amount > 0
  const biggest = group.suggestions
    .filter((s) => s.currencyCode === transaction.currencyCode && (incoming ? s.to === me : s.from === me))
    .sort((a, b) => b.amount - a.amount)[0]
  const other = (incoming ? biggest?.from : biggest?.to) ?? group.members.find((m) => !m.isYou)?.id
  return (
    <EntryEditor
      group={group}
      kind="payment"
      prefill={{
        amount: Math.abs(transaction.amount),
        currencyCode: transaction.currencyCode,
        date: transaction.date,
        description: '',
        transactionId: transaction.id,
        ...(incoming ? { to: me, paidBy: other } : { paidBy: me, to: other }),
      }}
      onClose={onClose}
    />
  )
}
