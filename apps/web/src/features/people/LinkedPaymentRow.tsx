import { useState, type CSSProperties } from 'react'
import { CategoryIconKeySchema, type Category, type LinkedPaymentItem, type SettleUpCandidate } from 'shared-types'
import { MoreIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { categoryColor } from '../../lib/categoryColor'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate, formatShortDate } from '../../lib/formatDate'
import { EmptyState } from '../../components/EmptyState'
import { SkeletonList } from '../../components/Skeleton'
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

interface LinkedPaymentRowProps {
  item: LinkedPaymentItem
  /** The person who recorded it (the user's name for them). */
  name: string
  categories: Category[]
  onClick: () => void
}

/**
 * A reimbursement a connected person recorded and the user hasn't matched,
 * in the list of transactions with them, laid out like every card there:
 * category tile, their description, the category, "Only … recorded it", and the
 * full amount (neutral). It already counts in the balance; opening it offers
 * Link a transaction.
 */
export function LinkedPaymentRow({ item, name, categories, onClick }: LinkedPaymentRowProps) {
  const description = item.description || 'No description'
  const total = formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)
  const category = categoryFor(item, categories)
  return (
    <li className="txn-item">
      <button
        type="button"
        className="txn-row"
        aria-haspopup="dialog"
        aria-label={`${description}, ${total}, ${paymentSentence(item, name)}, only ${name} recorded it: link your transaction`}
        onClick={onClick}
      >
        <span className={`txn-category${category ? '' : ' is-empty'}`} style={category?.tint ? ({ '--category-color': category.tint } as CSSProperties) : undefined} aria-hidden="true">
          <CategoryIcon name={category?.icon ?? null} size={16} />
        </span>
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{description}</span>
          </span>
          <span className="txn-meta">
            <span className={`txn-meta-category${category ? '' : ' is-empty'}`}>{category?.label ?? 'Uncategorized'}</span>
            <span className="txn-meta-note is-recorded">Only {name} recorded it</span>
          </span>
        </span>
        <span className="txn-amount">{total}</span>
        <span className="txn-more" aria-hidden="true">
          <MoreIcon />
        </span>
      </button>
    </li>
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
  const [picked, setPicked] = useState<SettleUpCandidate | null>(null)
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
      <section className="sheet-section" aria-labelledby="link-payment-title">
        <h3 id="link-payment-title" className="sheet-section-title">
          Link your transaction
        </h3>
        <p className="add-person-hint">It already counts in your balance. Pick the {theyPaid ? 'money you received' : 'money you sent'}, so it’s confirmed by both.</p>
        {error ? (
          <Alert variant="error">{error}</Alert>
        ) : loading ? (
          <SkeletonList rows={2} />
        ) : candidates.length === 0 ? (
          <EmptyState
            title="Nothing to link yet"
            description={`No ${amount} ${theyPaid ? 'coming in' : 'going out'} in your accounts yet. Link it when it shows up; it counts in your balance meanwhile.`}
          />
        ) : (
          // Usually one or two: a plain list (closest date first), no search.
          <div className="select-table" role="radiogroup" aria-label="Your transactions">
            {candidates.map((c) => {
              const checked = picked?.id === c.id
              return (
                <label key={c.id} className={`select-row${checked ? ' is-selected' : ''}`}>
                  <input type="radio" name="link-payment" checked={checked} onChange={() => setPicked(c)} />
                  <span className="select-row-date">{formatShortDate(c.date)}</span>
                  <span className="select-row-main">
                    <span className="select-row-title">{c.description || 'Untitled'}</span>
                    <span className="select-row-meta">{c.accountName}</span>
                  </span>
                  <span className={`mono select-row-amount${c.amount > 0 ? ' is-income' : ''}`}>{formatCurrency(c.amount, c.currencyCode)}</span>
                </label>
              )
            })}
          </div>
        )}
      </section>
      {saveError && <Alert variant="error">{saveError}</Alert>}
    </PaybackSheet>
  )
}
