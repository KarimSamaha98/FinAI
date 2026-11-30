import type { ComponentPropsWithRef } from 'react'
import { Spinner } from './Spinner'

export type ButtonVariant = 'primary' | 'secondary' | 'tinted' | 'danger' | 'ghost'

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  /** Shows a spinner, keeps the label (so the button doesn't change width) and blocks clicks. */
  loading?: boolean
}

export function Button({ variant = 'secondary', size = 'md', loading, disabled, children, className, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={['btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {loading && <Spinner size={14} tone="inherit" />}
      {children}
    </button>
  )
}
