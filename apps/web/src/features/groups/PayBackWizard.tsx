import { useState } from 'react'
import { WizardModal } from '../../components/WizardModal'
import { WizardStep } from '../../components/WizardFooter'
import { Alert } from '../../components/Alert'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
import { PeopleIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { apiErrorMessage, peopleApi, usePeople } from '../../hooks/usePeople'
import { PersonInitials } from '../people/PersonInitials'
import { SharePicker } from './SharePicker'

/** The money that came in (an e-transfer, cash deposited). */
export interface PayBackTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

interface PayBackWizardProps {
  transaction: PayBackTransaction
  onClose: () => void
}

/**
 * "Someone paid you back": money coming in matched to what one person owes.
 * In People, money in only ever means a person paying you back (it can't be
 * split). Pick who it's from, then which of their pending shares it pays,
 * each in full; the oldest that fit are ticked to start with, and whatever
 * isn't used stays in your transactions as it is.
 */
export function PayBackWizard({ transaction, onClose }: PayBackWizardProps) {
  const { people, loading } = usePeople()
  // People who owe something in this currency.
  const owing = (people?.people ?? []).filter((p) => p.balances.some((b) => b.currencyCode === transaction.currencyCode && b.amount > 0))
  const [chosen, setChosen] = useState<string | null>(null)
  const contactId = chosen ?? (owing.length === 1 ? owing[0].contact.id : null)
  const [shareIds, setShareIds] = useState<string[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = owing.find((p) => p.contact.id === contactId)?.contact.displayName ?? ''

  async function save() {
    if (!contactId || !shareIds) return
    setSaving(true)
    setError(null)
    try {
      await peopleApi.settleUp(contactId, { method: 'match', transactionId: transaction.id, shareIds })
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  return (
    <WizardModal
      open
      title="Someone paid you back"
      subtitle={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, transaction.currencyCode)}`}
      steps={[{ key: 'payback', label: 'Pay back' }]}
      currentStep="payback"
      size="sm"
      dirty={shareIds !== null}
      onClose={onClose}
    >
      <WizardStep
        onSubmit={() => void save()}
        footer={{ primary: { label: 'Save', disabled: !contactId || !shareIds, loading: saving } }}
      >
        {loading ? (
          <SkeletonList rows={3} />
        ) : owing.length === 0 ? (
          <EmptyState
            icon={<PeopleIcon />}
            title={`No one owes you anything in ${transaction.currencyCode}`}
            description="Split an expense with people first; their shares show up here to be paid back."
          />
        ) : (
          <>
            <section className="wizard-question">
              <h2>Who paid you back?</h2>
              <div className="option-list" role="radiogroup" aria-label="Who paid you back">
                {owing.map((p) => {
                  const owed = p.balances.find((b) => b.currencyCode === transaction.currencyCode)?.amount ?? 0
                  const checked = contactId === p.contact.id
                  return (
                    <button
                      key={p.contact.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      className={`option-card option-card--person${checked ? ' is-selected' : ''}`}
                      onClick={() => {
                        setChosen(p.contact.id)
                        setShareIds(null)
                      }}
                    >
                      <PersonInitials name={p.contact.displayName} />
                      <span className="option-card-text">
                        <span className="option-card-title">{p.contact.displayName}</span>
                        <span className="option-card-detail">Owes you {formatCurrency(owed, transaction.currencyCode)}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>
            {contactId && (
              <section className="wizard-question">
                <h2>What does it pay for?</h2>
                <SharePicker key={contactId} contactId={contactId} name={name} available={transaction.amount} currencyCode={transaction.currencyCode} onChange={setShareIds} />
              </section>
            )}
          </>
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </WizardStep>
    </WizardModal>
  )
}
