import { useEffect, useRef } from 'react'
import type { AccountSummary } from 'shared-types'
import { accountTypeLabel } from '../../lib/accountTypes'
import { formatCurrency } from '../../lib/formatCurrency'
import { AccountMark } from './AccountMark'

interface AccountTilesProps {
  accounts: AccountSummary[]
  /** Empty means every account is selected. */
  selectedIds: string[]
  onToggle: (id: string) => void
  /** Clears the selection back to every account. */
  onSelectAll?: () => void
}

/**
 * The account switcher above the ledger: one compact tile per account (mark,
 * name, balance) in a scrolling row, led by "All accounts". Tiles toggle, so
 * several accounts can be in view at once.
 */
export function AccountTiles({ accounts, selectedIds, onToggle, onSelectAll }: AccountTilesProps) {
  const allSelected = selectedIds.length === 0
  const rowRef = useRef<HTMLDivElement>(null)

  // Bring a newly selected tile into view (e.g. arriving from Home with ?selected=).
  useEffect(() => {
    const id = selectedIds[selectedIds.length - 1]
    if (!id) return
    rowRef.current?.querySelector<HTMLElement>(`[data-account-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [selectedIds])

  return (
    <div ref={rowRef} className="account-tiles" role="group" aria-label="Accounts">
      {onSelectAll && (
        <button type="button" className={`account-tile account-tile--all${allSelected ? ' is-selected' : ''}`} aria-pressed={allSelected} onClick={onSelectAll}>
          <span className="account-tile-name">All accounts</span>
          <span className="account-tile-meta">{accounts.length} accounts</span>
        </button>
      )}
      {accounts.map((account) => {
        const selected = !allSelected && selectedIds.includes(account.id)
        return (
          <button
            key={account.id}
            data-account-id={account.id}
            type="button"
            className={`account-tile${selected ? ' is-selected' : ''}`}
            aria-pressed={selected}
            title={`${account.name} · ${accountTypeLabel(account.type)}${account.institution ? ` · ${account.institution}` : ''}`}
            onClick={() => onToggle(account.id)}
          >
            <AccountMark type={account.type} color={account.cardColor} imageUrl={account.cardImageUrl} size="sm" />
            <span className="account-tile-text">
              <span className="account-tile-name">{account.name}</span>
              <span className={`account-tile-meta mono${account.balance < 0 ? ' is-negative' : ''}`}>
                {formatCurrency(account.balance, account.balanceCurrencyCode)}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
