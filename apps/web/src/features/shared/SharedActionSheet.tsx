import { useState } from 'react'
import type { PaymentMatch } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { apiErrorMessage, peopleApi, useContacts, useOpenEntries } from '../../hooks/usePeople'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { PersonInitials } from '../people/PersonInitials'
import { GroupAvatar } from '../expense-groups/GroupDetail'

/** The transaction the Shared action was used on. */
export interface SharedActionTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

/** Something new to do with it in Shared, handed to the existing wizards. */
export type SharedAction = 'split' | 'payback' | 'group'

interface SharedActionSheetProps {
  transaction: SharedActionTransaction
  onChoose: (action: SharedAction) => void
  onClose: () => void
}

/**
 * "Shared…" on a transaction that isn't in Shared yet: every way it can be,
 * in one place, so the transaction menu has a single Shared entry.
 * - **Already recorded**: costs the user paid and payments (with a person or
 *   in a group) that are the same money and have no transaction of theirs
 *   yet. Linking puts this transaction behind it, so it counts once.
 * - **Or something new**: money out is split with people, pays someone back
 *   or goes into a group; money in is someone paying the user back or a
 *   payment in a group. Each opens its own wizard.
 */
export function SharedActionSheet({ transaction, onChoose, onClose }: SharedActionSheetProps) {
  const { matches, loading, error: loadError } = useOpenEntries(transaction.id)
  const { contacts } = useContacts()
  const out = transaction.amount < 0
  const [picked, setPicked] = useState<string | null>(null)
  const selectedId = picked ?? matches.find((m) => m.likely)?.shareId ?? null
  const selected = matches.find((m) => m.shareId === selectedId) ?? null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function link() {
    if (!selected) return
    setSaving(true)
    setError(null)
    try {
      if (selected.group) await expenseGroupsApi.linkTransaction(selected.group.groupId, selected.shareId, transaction.id)
      else await peopleApi.linkPayment(selected.shareId, transaction.id)
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t link it. Try again.'))
      setSaving(false)
    }
  }

  const contactName = (id: string | null) => contacts.find((c) => c.id === id)?.displayName ?? 'Someone'

  function matchCard(m: PaymentMatch) {
    const other = m.group ? m.group.otherName : contactName(m.contactId)
    const checked = m.shareId === selectedId
    const title = m.kind === 'cost' ? m.description : out ? `You paid ${other}` : `${other} paid you`
    const detail = [
      m.group ? m.group.groupName : `With ${other}`,
      m.kind === 'cost' ? 'You paid' : m.description !== 'Payment' ? m.description : null,
      m.mine ? 'Recorded by you' : `Recorded by ${other}`,
      formatDate(m.date),
      m.likely ? null : 'a while apart',
    ]
    return (
      <button key={m.shareId} type="button" role="radio" aria-checked={checked} className={`option-card option-card--person${checked ? ' is-selected' : ''}`} onClick={() => setPicked(m.shareId)}>
        {m.group ? <GroupAvatar /> : <PersonInitials name={other} />}
        <span className="option-card-text">
          <span className="option-card-title">{title}</span>
          <span className="option-card-detail">{detail.filter(Boolean).join(' · ')}</span>
        </span>
      </button>
    )
  }

  const actions: { action: SharedAction; title: string; detail: string }[] = out
    ? [
        { action: 'split', title: 'Split with people', detail: 'Their parts add to what they owe you.' },
        { action: 'payback', title: 'You paid someone back', detail: 'All of it comes off what you owe them.' },
        { action: 'group', title: 'Add to a group', detail: 'A cost you paid on a trip or an event.' },
      ]
    : [
        { action: 'payback', title: 'Someone paid you back', detail: 'All of it comes off what they owe you.' },
        { action: 'group', title: 'Add to a group', detail: 'Someone in a trip or an event paying you back.' },
      ]

  return (
    <Modal open onClose={onClose} title="Shared" description={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, transaction.currencyCode)}`}>
      {loading ? (
        <SkeletonList rows={2} />
      ) : loadError ? (
        <Alert variant="error">{loadError}</Alert>
      ) : (
        matches.length > 0 && (
          <section className="sheet-section" aria-labelledby="shared-recorded-title">
            <h3 id="shared-recorded-title" className="sheet-section-title">
              Already recorded
            </h3>
            <p className="add-person-hint">
              The same {formatCurrency(Math.abs(transaction.amount), transaction.currencyCode)}, recorded in Shared without your transaction. Link this one to it, so it counts once.
            </p>
            <div className="option-list" role="radiogroup" aria-label="Already recorded">
              {matches.map(matchCard)}
            </div>
          </section>
        )
      )}
      <section className="sheet-section" aria-labelledby="shared-new-title">
        <h3 id="shared-new-title" className="sheet-section-title">
          {matches.length > 0 ? 'Or something new' : 'Share it'}
        </h3>
        <div className="option-list">
          {actions.map((a) => (
            <button key={a.action} type="button" className="option-card option-card--person" onClick={() => onChoose(a.action)}>
              <GroupAvatar />
              <span className="option-card-text">
                <span className="option-card-title">{a.title}</span>
                <span className="option-card-detail">{a.detail}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {matches.length > 0 && (
          <Button variant="primary" onClick={() => void link()} disabled={!selected} loading={saving}>
            Link
          </Button>
        )}
      </div>
    </Modal>
  )
}
