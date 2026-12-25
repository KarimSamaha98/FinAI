import type { ReactNode } from 'react'
import { BackButton } from './BackButton'
import { PrivacyToggle } from './PrivacyToggle'

interface PageHeaderProps {
  title: ReactNode
  /** One line under the title saying what the page is for. */
  description?: ReactNode
  /** Page-level actions, right-aligned (at most one primary Button). */
  actions?: ReactNode
  /**
   * Shows the back button (leading, before the title) and is where it
   * goes when there is no earlier in-app page to return to.
   */
  backTo?: string
  /** Always go to `backTo` instead of the previous page (e.g. leaving a multi-step flow). */
  backAlways?: boolean
  /**
   * Show the Hide/Show balances eye. Every screen with balances on it sets this,
   * so the eye always sits in the same place: the first page action, top right.
   */
  privacyToggle?: boolean
}

/** The header every screen starts with: optional back button, page title, description and actions. */
export function PageHeader({ title, description, actions, backTo, backAlways = false, privacyToggle = false }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header-main">
        {backTo && <BackButton fallback={backTo} alwaysFallback={backAlways} />}
        <div className="page-header-text">
          <h1 className="page-title">{title}</h1>
          {description && <p className="page-description">{description}</p>}
        </div>
      </div>
      {(actions || privacyToggle) && (
        <div className="page-header-actions">
          {privacyToggle && <PrivacyToggle variant="filled" size="regular" />}
          {actions}
        </div>
      )}
    </header>
  )
}
