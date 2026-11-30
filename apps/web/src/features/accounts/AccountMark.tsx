import type { AccountType } from 'shared-types'
import { accountTypeIcon } from '../../lib/accountIcons'

interface AccountMarkProps {
  type: AccountType
  /** xs 16px (inline, e.g. transaction rows) · sm 28px (tiles) · md 32px (lists) · lg 44px. */
  size?: 'xs' | 'sm' | 'md' | 'lg'
}

/**
 * How an account is represented everywhere: its type icon (checking, credit,
 * investment, cash, other) on a neutral tile, always beside its name. No
 * per-account colour: Frugal AI is about seeing every account in one place,
 * so accounts stay visually equal and colour is kept for categories and money.
 */
export function AccountMark({ type, size = 'md' }: AccountMarkProps) {
  return (
    <span className={`account-mark account-mark--${size}`} aria-hidden="true">
      {accountTypeIcon(type)}
    </span>
  )
}
