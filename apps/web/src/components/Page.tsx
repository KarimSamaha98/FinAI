import type { HTMLAttributes } from 'react'

export type PageWidth = 'narrow' | 'default' | 'wide'

interface PageProps extends HTMLAttributes<HTMLElement> {
  /**
   * Every screen in the main menu is `wide` (1120px), so the header doesn't
   * move when you switch tabs; narrow content goes in a PageColumn.
   * Sub-pages and flows reached with a back button may pick their own:
   * narrow (640px) for forms and single-column flows, default (960px) for lists.
   */
  width?: PageWidth
}

/**
 * The content column of every routed screen: centred, padded, with the page's
 * sections stacked at one consistent gap. Put a PageHeader first.
 */
export function Page({ width = 'default', className, ...rest }: PageProps) {
  return <main className={['page', `page--${width}`, className].filter(Boolean).join(' ')} {...rest} />
}

/**
 * Narrow content (settings, a list of notifications) on a main-menu screen:
 * a left-aligned 640px column under the page's wide header, its sections
 * stacked at the page's gap. Keeps cards readable without moving the header.
 */
export function PageColumn({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={['page-column', className].filter(Boolean).join(' ')} {...rest} />
}
