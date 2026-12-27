import { useState } from 'react'
import { WizardModal, type WizardStepDef } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, useContacts, useOpenPayments, usePeople } from '../../hooks/usePeople'
import { expenseGroupsApi, useExpenseGroup, useExpenseGroups } from '../../hooks/useExpenseGroups'
import { PersonInitials } from '../people/PersonInitials'
import { GroupAvatar } from '../expense-groups/GroupDetail'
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
 *   person records a new payment with them; a group asks who in it, right
 *   there (the member its settle-up suggests is picked to start with), and
 *   records the payment: amount, currency and date are the transaction's,
 *   which is linked, so there's no form to fill.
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
  // Picking a group asks who in it, right there: the transaction already says how much, in what and when.
  const [pickedMember, setPickedMember] = useState<string | null>(null)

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
  const { group: pickedGroup, loading: groupLoading } = useExpenseGroup(pick?.kind === 'group' ? pick.id : null)
  const me = pickedGroup?.members.find((m) => m.isYou)?.id ?? null
  const memberNet = (m: { net: { currencyCode: string; amount: number }[] }) => m.net.find((n) => n.currencyCode === currency)?.amount ?? 0
  // Money in: whoever paid you, those who owe the group first. Money out: whoever you paid, those the group owes first.
  const rightWay = (m: { net: { currencyCode: string; amount: number }[] }) => (incoming ? memberNet(m) < 0 : memberNet(m) > 0)
  const groupMembers = (pickedGroup?.members ?? []).filter((m) => !m.isYou).sort((a, b) => Number(rightWay(b)) - Number(rightWay(a)) || Math.abs(memberNet(b)) - Math.abs(memberNet(a)))
  const suggested = pickedGroup?.suggestions
    .filter((sg) => sg.currencyCode === currency && (incoming ? sg.to === me : sg.from === me))
    .sort((a, b) => b.amount - a.amount)[0]
  const suggestedMember = incoming ? suggested?.from : suggested?.to
  const memberId =
    pick?.kind === 'group'
      ? (pickedMember && groupMembers.some((m) => m.id === pickedMember) ? pickedMember : (suggestedMember ?? (groupMembers.length === 1 ? groupMembers[0].id : null)))
      : null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!pick || (pick.kind === 'group' && (!memberId || !me))) return
    setSaving(true)
    setError(null)
    try {
      if (match) await linkRecorded(match, transaction.id)
      else if (pick.kind === 'group') {
        const amount = Math.abs(transaction.amount)
        await expenseGroupsApi.addEntry(pick.id, {
          kind: 'payment',
          date: transaction.date,
          description: '',
          currencyCode: currency,
          amount,
          paidBy: (incoming ? memberId : me)!,
          parts: [{ memberId: (incoming ? me : memberId)!, amount }],
          transactionId: transaction.id,
        })
      } else if (pick.kind === 'person') await peopleApi.saveSplit(transaction.id, { shares: [{ contactId: pick.id, amount: Math.abs(transaction.amount) }], kind: 'payment' })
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
        footer={{ primary: { label: match ? 'Link' : 'Save', disabled: !pick || unchanged || (pick.kind === 'group' && !memberId), loading: saving } }}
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
                        onClick={() => {
                          setPicked({ kind: 'group', id: g.id })
                          setPickedMember(null)
                        }}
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
            {pick?.kind === 'group' && (
              <>
                <h3 className="sheet-section-title">{incoming ? `Who in ${pickedGroup?.group.name ?? 'the group'} paid you?` : `Who in ${pickedGroup?.group.name ?? 'the group'} did you pay?`}</h3>
                {groupLoading || !pickedGroup ? (
                  <SkeletonList rows={2} />
                ) : (
                  <>
                    <p className="wizard-hint">
                      It’s recorded in the group as {formatCurrency(Math.abs(transaction.amount), currency)} on {formatDate(transaction.date)}, the same as this transaction, and linked to it.
                    </p>
                    <div className="option-list" role="radiogroup" aria-label={incoming ? 'Who paid you' : 'Who you paid'}>
                      {groupMembers.map((m) => {
                        const checked = memberId === m.id
                        const net = memberNet(m)
                        const detail = [
                          net < 0 ? `Owes ${formatCurrency(-net, currency)} in the group` : net > 0 ? `Is owed ${formatCurrency(net, currency)} in the group` : 'Settled up',
                          m.id === suggestedMember ? 'Suggested' : null,
                        ]
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                            onClick={() => setPickedMember(m.id)}
                          >
                            <PersonInitials name={m.displayName} />
                            <span className="option-card-text">
                              <span className="option-card-title">{m.displayName}</span>
                              <span className="option-card-detail">{detail.filter(Boolean).join(' · ')}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </WizardStep>
    </WizardModal>
  )
}

