import { useState, type CSSProperties } from 'react'
import { CategoryIconKeySchema, type Category, type CategoryIconKey, type LinkedPaymentItem } from 'shared-types'
import { MoreIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { categoryColor } from '../../lib/categoryColor'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { LinkTransactionSection, type LinkCandidate } from '../shared/LinkTransactionSection'
import { apiErrorMessage, peopleApi, usePaymentCandidates } from '../../hooks/usePeople'
import { paymentSentence } from './peopleText'
import { PaybackSheet } from './PaybackSheet'

/** Their category as the user sees it: the user's own of the same name, else their icon in grey. */
function categoryFor(item: LinkedPaymentItem, categories: Category[]) {
  if (!item.categoryName) return null
  const mine = categories.find((c) => c.name.toLowerCase() === item.categoryName!.toLowerCase())
  if (mine) return { label: mine.name, icon: mine.icon, tint: categoryColor(mine.id, categories) }
  const icon = CategoryIconKeySchema.safeParse(item.categoryIcon)
  return { label: item.categoryName, icon: icon.success ? icon.data : null, tint: undefined }
}

interface PaymentCardProps {
  description: string
  /** The tile and label: a category, or none ("Payment"). */
  category: { label: string; icon: CategoryIconKey | null; tint?: string } | null
  /** The label without a category. */
  emptyLabel?: string
  /** The note beside it: whose record it is, whether it's in the user's accounts. */
  note: { label: string; tone: 'sync' | 'local' | 'recorded' }
  /** A magnitude, in the neutral colour like every card on a person's page. */
  amount: number
  currencyCode: string
  ariaLabel: string
  onClick: () => void
}

/**
 * A payment that isn't (yet) one of the user's transactions, in the list of
 * transactions with a person, laid out like every card there: category
 * tile, description, category or "Payment", a note, and the full amount.
 * Used for paybacks the other person recorded and payments the user
 * recorded in Shared without a transaction.
 */
export function PaymentCard({ description, category, emptyLabel = 'Payment', note, amount, currencyCode, ariaLabel, onClick }: PaymentCardProps) {
  return (
    <li className="txn-item">
      <button type="button" className="txn-row" aria-haspopup="dialog" aria-label={ariaLabel} onClick={onClick}>
        <span className={`txn-category${category ? '' : ' is-empty'}`} style={category?.tint ? ({ '--category-color': category.tint } as CSSProperties) : undefined} aria-hidden="true">
          <CategoryIcon name={category?.icon ?? null} size={16} />
        </span>
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{description}</span>
          </span>
          <span className="txn-meta">
            <span className={`txn-meta-category${category ? '' : ' is-empty'}`}>{category?.label ?? emptyLabel}</span>
            <span className={`txn-meta-note is-${note.tone}`}>{note.label}</span>
          </span>
        </span>
        <span className="txn-amount">{formatCurrency(amount, currencyCode)}</span>
        <span className="txn-more" aria-hidden="true">
          <MoreIcon />
        </span>
      </button>
    </li>
  )
}

interface LinkedPaymentRowProps {
  item: LinkedPaymentItem
  /** The person who recorded it (the user's name for them). */
  name: string
  categories: Category[]
  onClick: () => void
}

/**
 * A reimbursement a connected person recorded and the user hasn't matched:
 * "Only … recorded it". It already counts in the balance; opening it offers
 * Link a transaction.
 */
export function LinkedPaymentRow({ item, name, categories, onClick }: LinkedPaymentRowProps) {
  const description = item.description || 'No description'
  const total = formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)
  return (
    <PaymentCard
      description={description}
      category={categoryFor(item, categories)}
      emptyLabel="Uncategorized"
      note={{ label: `Only ${name} recorded it`, tone: 'recorded' }}
      amount={Math.abs(item.transactionAmount)}
      currencyCode={item.currencyCode}
      ariaLabel={`${description}, ${total}, ${paymentSentence(item, name)}, only ${name} recorded it: link your transaction`}
      onClick={onClick}
    />
  )
}

interface LinkPaymentModalProps {
  item: LinkedPaymentItem
  contactId: string
  name: string
  onClose: () => void
}

/**
 * A reimbursement the other person recorded: what it was, that it already
 * counts in the balance, and Link a transaction — the user's side of the same
 * money (same amount and currency, the other direction), closest in date
 * first. Linking puts it in the user's books and the two count once.
 */
export function LinkPaymentModal({ item, contactId, name, onClose }: LinkPaymentModalProps) {
  const { candidates, loading, error } = usePaymentCandidates(contactId, item.shareId)
  const [picked, setPicked] = useState<LinkCandidate | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const theyPaid = item.transactionAmount < 0
  const amount = formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)

  async function link() {
    if (!picked) return
    setSaving(true)
    setSaveError(null)
    try {
      await peopleApi.saveSplit(picked.id, { shares: [{ contactId, amount: Math.abs(picked.amount) }], kind: 'payment', counterpartShareId: item.shareId })
      onClose()
    } catch (err) {
      setSaveError(apiErrorMessage(err, 'We couldn’t link it. Try again.'))
      setSaving(false)
    }
  }

  // The same payback view as everywhere (PaybackSheet), with your side still to link.
  return (
    <PaybackSheet
      onClose={onClose}
      theyPaid={theyPaid}
      name={name}
      date={item.date}
      currencyCode={item.currencyCode}
      connected
      you={{ who: 'You', meta: 'Not in your accounts yet', amount: null }}
      them={{ who: name, meta: [item.description, formatDate(item.date)].filter(Boolean).join(' · '), amount: Math.abs(item.transactionAmount) }}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Not now
          </Button>
          <Button variant="primary" disabled={!picked} loading={saving} onClick={() => void link()}>
            Link transaction
          </Button>
        </>
      }
    >
      <LinkTransactionSection
        candidates={candidates}
        loading={loading}
        error={error}
        selectedId={picked?.id ?? null}
        onPick={setPicked}
        hint={`It already counts in your balance. Pick the ${theyPaid ? 'money you received' : 'money you sent'}, so it’s confirmed by both.`}
        emptyText={`No ${amount} ${theyPaid ? 'coming in' : 'going out'} in your accounts yet. Link it when it shows up; it counts in your balance meanwhile.`}
      />
      {saveError && <Alert variant="error">{saveError}</Alert>}
    </PaybackSheet>
  )
}
