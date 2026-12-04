import type { CSSProperties } from 'react'
import { CategoryIconKeySchema, type Category, type CategoryIconKey, type LinkedShareItem } from 'shared-types'
import { LinkIcon, MoreIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import { Modal } from '../../components/Modal'
import { categoryColor } from '../../lib/categoryColor'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'

/**
 * Their category, as the user sees it: categories are per user, so the
 * user's own category of the same name (its icon and colour) when they have
 * one; otherwise their icon in neutral grey; null when they left it
 * uncategorized.
 */
function categoryFor(item: LinkedShareItem, categories: Category[]): { label: string; icon: CategoryIconKey | null; tint: string | undefined } | null {
  if (!item.categoryName) return null
  const mine = categories.find((c) => c.name.toLowerCase() === item.categoryName!.toLowerCase())
  if (mine) return { label: mine.name, icon: mine.icon, tint: categoryColor(mine.id, categories) }
  const icon = CategoryIconKeySchema.safeParse(item.categoryIcon)
  return { label: item.categoryName, icon: icon.success ? icon.data : null, tint: undefined }
}

interface LinkedShareRowProps {
  item: LinkedShareItem
  /** The person who paid it (the user's name for them). */
  name: string
  categories: Category[]
  onClick: () => void
}

/**
 * A cost a connected person paid and split with you, in your list of
 * transactions with them, laid out like your own cards there: the category
 * tile, their description, the category, In sync, and the transaction's
 * full amount (like your own cards). Your part, and who paid what, are in
 * the view it opens (who paid, how it's split).
 */
export function LinkedShareRow({ item, name, categories, onClick }: LinkedShareRowProps) {
  const description = item.description || 'No description'
  // The full amount of the transaction, like every card on a person's page (your part is in the view it opens).
  // No sign and no income colour, like every card on a person's page: a history; the direction is in the view it opens.
  const total = formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)
  const paid = `${name} paid ${formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)}`
  const yours = formatCurrency(Math.abs(item.amount), item.currencyCode)
  const category = categoryFor(item, categories)
  return (
    <li className="txn-item">
      <button type="button" className="txn-row" aria-haspopup="dialog" aria-label={`${description}, ${total}, ${paid}, your part ${yours}, ${category?.label ?? 'Uncategorized'}, in sync`} onClick={onClick}>
        <span className={`txn-category${category ? '' : ' is-empty'}`} style={category?.tint ? ({ '--category-color': category.tint } as CSSProperties) : undefined} aria-hidden="true">
          <CategoryIcon name={category?.icon ?? null} size={16} />
        </span>
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{description}</span>
          </span>
          <span className="txn-meta">
            <span className={`txn-meta-category${category ? '' : ' is-empty'}`}>{category?.label ?? 'Uncategorized'}</span>
            <span className="txn-meta-note is-sync">
              <LinkIcon />
              In sync
            </span>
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

/**
 * Who paid and how it's split, for a cost a connected person split with
 * you: the same view as your own shared transactions, read-only (it's
 * their transaction; only they can change the split). Anyone else on it
 * shows as one line, unnamed.
 */
export function LinkedShareModal({ item, name, onClose }: { item: LinkedShareItem; name: string; onClose: () => void }) {
  const currency = item.currencyCode
  const row = (key: string, who: string, meta: string, amount: number) => (
    <div key={key} className="select-row is-static select-row--undated">
      <span className="select-row-main">
        <span className="select-row-title">{who}</span>
        <span className="select-row-meta">{meta}</span>
      </span>
      <span className="mono select-row-amount">{formatCurrency(amount, currency)}</span>
    </div>
  )
  return (
    <Modal open onClose={onClose} title={item.description || 'Untitled'} description={[formatDate(item.date), `Shared by ${name}`, 'In sync'].join(' · ')}>
      <section className="sheet-section" aria-labelledby="linked-paid">
        <h3 id="linked-paid" className="sheet-section-title">
          Who paid
        </h3>
        <div className="select-table">{row('paid', name, 'Paid it all', Math.abs(item.transactionAmount))}</div>
      </section>
      <section className="sheet-section" aria-labelledby="linked-split">
        <h3 id="linked-split" className="sheet-section-title">
          How it’s split
        </h3>
        <div className="select-table">
          {row('me', 'You', 'Your part', Math.abs(item.amount))}
          {row('payer', name, 'Their part', item.payerPart)}
          {item.othersPart > 0 && row('others', 'Other people', `Others ${name} split it with`, item.othersPart)}
        </div>
      </section>
      <p className="add-person-hint">This is {name}’s transaction: only {name} can change how it’s split.</p>
    </Modal>
  )
}
