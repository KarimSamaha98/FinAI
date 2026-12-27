import type { CSSProperties } from 'react'
import { CategoryIconKeySchema, type Category, type CategoryIconKey, type LinkedPaymentItem } from 'shared-types'
import { MoreIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import { categoryColor } from '../../lib/categoryColor'
import { formatCurrency } from '../../lib/formatCurrency'
import { paymentSentence } from './peopleText'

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
      // The same cue as everywhere: they recorded it, so it's waiting on your transaction.
      note={{ label: item.inTheirAccounts ? `Only in ${name}’s accounts` : 'Not in anyone’s accounts yet', tone: 'recorded' }}
      amount={Math.abs(item.transactionAmount)}
      currencyCode={item.currencyCode}
      ariaLabel={`${description}, ${total}, ${paymentSentence(item, name)}, ${name} recorded it: link your transaction`}
      onClick={onClick}
    />
  )
}
