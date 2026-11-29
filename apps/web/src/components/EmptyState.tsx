import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: ReactNode
  description?: ReactNode
  /** A glyph from components/icons, shown in a soft circle above the title. */
  icon?: ReactNode
  /** The way forward: usually one Button. */
  action?: ReactNode
  /** 'error' tints the icon red, for "couldn't load" states. */
  tone?: 'neutral' | 'error'
}

/**
 * What a screen or section shows when it has nothing to show: no data yet,
 * no filter matches, or a failed load. Always say why, and offer the next step.
 */
export function EmptyState({ title, description, icon, action, tone = 'neutral' }: EmptyStateProps) {
  return (
    <div className={`empty-state empty-state--${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      {icon && <span className="empty-state-icon">{icon}</span>}
      <p className="empty-state-title">{title}</p>
      {description && <p className="empty-state-description">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  )
}
