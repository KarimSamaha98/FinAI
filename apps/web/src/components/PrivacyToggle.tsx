import { usePrivacy } from '../context/PrivacyContext'
import { IconButton } from './IconButton'
import { EyeIcon, EyeOffIcon } from './icons'

interface PrivacyToggleProps {
  className?: string
  /** plain + small beside a balance (default); filled + regular in a toolbar, next to other controls. */
  variant?: 'plain' | 'filled'
  size?: 'small' | 'regular'
}

/**
 * The eye beside a balance: hides or shows your balances app-wide (every
 * instance flips the same setting). An IconButton; pressed = hidden.
 */
export function PrivacyToggle({ className, variant = 'plain', size = 'small' }: PrivacyToggleProps) {
  const { hidden, toggle } = usePrivacy()
  return (
    <IconButton
      variant={variant}
      size={size}
      className={['privacy-toggle', className].filter(Boolean).join(' ')}
      aria-pressed={hidden}
      label={hidden ? 'Show balances' : 'Hide balances'}
      icon={hidden ? <EyeOffIcon /> : <EyeIcon />}
      onClick={toggle}
    />
  )
}
