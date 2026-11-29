import type { CSSProperties } from 'react'
import type { AccountType } from 'shared-types'
import { accountTypeIcon } from '../../lib/accountIcons'

interface AccountMarkProps {
  type: AccountType
  /** The account's colour: drawn as a quiet tint, never a full fill. */
  color: string
  /** An uploaded logo/photo, shown instead of the type icon. */
  imageUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
}

/**
 * The small square that stands for an account everywhere (tiles, pickers,
 * lists): its logo when it has one, otherwise its type icon on a soft tint
 * of its colour. Colour is an accent, not decoration.
 */
export function AccountMark({ type, color, imageUrl, size = 'md' }: AccountMarkProps) {
  return (
    <span className={`account-mark account-mark--${size}${imageUrl ? ' has-image' : ''}`} style={{ '--account-color': color } as CSSProperties} aria-hidden="true">
      {imageUrl ? <img src={imageUrl} alt="" /> : accountTypeIcon(type)}
    </span>
  )
}
