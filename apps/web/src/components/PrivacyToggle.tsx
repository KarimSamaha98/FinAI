import { usePrivacy } from '../context/PrivacyContext'
import { IconButton } from './IconButton'
import { EyeIcon, EyeOffIcon } from './icons'

interface PrivacyToggleProps {
  className?: string
  /** filled + regular in a page header (PageHeader's `privacyToggle`); plain + small inline, e.g. in a story. */
  variant?: 'plain' | 'filled'
  size?: 'small' | 'regular'
}

/**
 * The Hide/Show balances eye: hides or shows your balances app-wide (every
 * instance flips the same setting). An IconButton; pressed = hidden. Screens
 * don't place it themselves: PageHeader's `privacyToggle` puts it first among
 * the page actions, so it's in the same spot on every screen.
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
