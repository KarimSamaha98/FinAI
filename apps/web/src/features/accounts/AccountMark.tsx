import type { CSSProperties } from 'react'
import type { AccountType } from 'shared-types'
import { accountTypeIcon } from '../../lib/accountIcons'

interface AccountMarkProps {
  type: AccountType
  /** The account's colour: the square's fill. */
  color: string
  /** xs 16px (inline, e.g. transaction rows) · sm 28px (tiles) · md 32px (lists) · lg 44px (headers, previews). */
  size?: 'xs' | 'sm' | 'md' | 'lg'
}

/**
 * The account's identity everywhere it appears: a solid square in its colour
 * with a white type icon. Colour is what tells accounts apart at a glance, so
 * it's a full fill (the palette is chosen to keep white icons legible); the
 * name always sits next to it, so colour is never the only cue.
 */
export function AccountMark({ type, color, size = 'md' }: AccountMarkProps) {
  return (
    <span className={`account-mark account-mark--${size}`} style={{ '--account-color': color } as CSSProperties} aria-hidden="true">
      {accountTypeIcon(type)}
    </span>
  )
}
