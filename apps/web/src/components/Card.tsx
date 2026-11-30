import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Section title (Headline style). Giving one renders the card as a <section> with a header. */
  title?: ReactNode
  /** One supporting line under the title: what the section shows or how to use it. */
  description?: ReactNode
  /** A control aligned with the title, e.g. a range filter or a tinted button. */
  action?: ReactNode
  /** Drops the inner padding, for edge-to-edge content such as lists. */
  flush?: boolean
}

/**
 * A grouped section: the raised surface on the grouped page background. With
 * a `title`, it gets the standard section header, so every card in the app
 * introduces itself the same way.
 */
export function Card({ title, description, action, flush, className, children, ...rest }: CardProps) {
  const classes = ['card', flush && 'card--flush', className].filter(Boolean).join(' ')
  if (title === undefined) {
    return (
      <div className={classes} {...rest}>
        {children}
      </div>
    )
  }
  return (
    <section className={classes} {...rest}>
      <header className="card-header">
        <div className="card-heading">
          <h2 className="card-title">{title}</h2>
          {description && <p className="card-description">{description}</p>}
        </div>
        {action && <div className="card-action">{action}</div>}
      </header>
      {children}
    </section>
  )
}
