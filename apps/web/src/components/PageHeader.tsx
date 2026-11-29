import type { ReactNode } from 'react'
import { BackButton } from './BackButton'

interface PageHeaderProps {
  title: ReactNode
  /** One line under the title saying what the page is for. */
  description?: ReactNode
  /** Page-level actions, right-aligned (at most one primary Button). */
  actions?: ReactNode
  /**
   * Shows the back button (leading, like an iOS navigation bar) and is where it
   * goes when there is no earlier in-app page to return to.
   */
  backTo?: string
  /** Always go to `backTo` instead of the previous page (e.g. leaving a multi-step flow). */
  backAlways?: boolean
}

/** The header every screen starts with: optional back button, Large Title, description and actions. */
export function PageHeader({ title, description, actions, backTo, backAlways = false }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header-main">
        {backTo && <BackButton fallback={backTo} alwaysFallback={backAlways} />}
        <div className="page-header-text">
          <h1 className="page-title">{title}</h1>
          {description && <p className="page-description">{description}</p>}
        </div>
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  )
}
