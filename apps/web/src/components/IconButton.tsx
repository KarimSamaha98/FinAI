import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type IconButtonVariant = 'filled' | 'plain' | 'danger'

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Required: an icon has no visible text, so this is its accessible name (and tooltip). */
  label: string
  icon: ReactNode
  /** filled: gray circle (toolbar). plain: no fill until hover (row actions). danger: plain, red on hover. */
  variant?: IconButtonVariant
  size?: 'regular' | 'small'
}

/** A round, icon-only button. Grows to the 44pt hit target on touch screens. */
export function IconButton({ label, icon, variant = 'filled', size = 'regular', className, title, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title ?? label}
      className={['icon-button', `icon-button--${variant}`, size === 'small' && 'icon-button--small', className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {icon}
    </button>
  )
}
