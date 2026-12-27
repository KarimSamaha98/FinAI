import type { CSSProperties, ReactNode } from 'react'
import { MoreIcon } from '../../components/icons'
import { CategoryIcon } from '../../components/categoryIcons'
import type { CardCategory } from './theirCategory'
import { formatCurrency } from '../../lib/formatCurrency'
import { accountsSummary, type AccountsSide } from './accountsStatus'
import { AccountsCue } from './AccountsCue'

interface SharedEntryCardProps {
  title: string
  /** The tile: a category, or an icon (a group's cost or payment). */
  tile: { category: CardCategory | null } | { icon: ReactNode }
  /** The first meta item: the category ("Uncategorized" without one), "Paid by Priya", "Payment". */
  meta?: string
  /** Who could have their own transaction behind it: the AccountsCue. Omit where there's nothing to link. */
  sides?: AccountsSide[]
  /** A magnitude, neutral like every card in Shared: which way the money went is in the popup. */
  amount: number
  currencyCode: string
  onClick: () => void
}

/**
 * Something in Shared that isn't one of the user's own transaction rows,
 * laid out exactly like one (TransactionRow with hideKind and neutralAmount):
 * a tile, the title, a meta line ending in the AccountsCue, and the amount.
 * Used for every entry in a group, and on a person's page for a cost they
 * split with you or a payment without your transaction behind it.
 */
export function SharedEntryCard({ title, tile, meta, sides, amount, currencyCode, onClick }: SharedEntryCardProps) {
  const category = 'category' in tile ? tile.category : null
  const metaLabel = meta ?? ('category' in tile ? (category?.label ?? 'Uncategorized') : undefined)
  const cue = sides ? accountsSummary(sides) : null
  const formatted = formatCurrency(Math.abs(amount), currencyCode)
  return (
    <li className="txn-item">
      <button type="button" className="txn-row" aria-haspopup="dialog" aria-label={[title, formatted, metaLabel, cue?.label].filter(Boolean).join(', ')} onClick={onClick}>
        {'icon' in tile ? (
          <span className="txn-category group-entry-tile" aria-hidden="true">
            {tile.icon}
          </span>
        ) : (
          <span className={`txn-category${category ? '' : ' is-empty'}`} style={category?.tint ? ({ '--category-color': category.tint } as CSSProperties) : undefined} aria-hidden="true">
            <CategoryIcon name={category?.icon ?? null} size={16} />
          </span>
        )}
        <span className="txn-main">
          <span className="txn-title">
            <span className="txn-description">{title}</span>
          </span>
          <span className="txn-meta">
            {metaLabel && <span className={`txn-meta-category${'category' in tile && !category ? ' is-empty' : ''}`}>{metaLabel}</span>}
            {sides && <AccountsCue sides={sides} />}
          </span>
        </span>
        <span className="txn-amount">{formatted}</span>
        <span className="txn-more" aria-hidden="true">
          <MoreIcon />
        </span>
      </button>
    </li>
  )
}
