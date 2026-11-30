import type { HTMLAttributes } from 'react'

export type PageWidth = 'narrow' | 'default' | 'wide'

interface PageProps extends HTMLAttributes<HTMLElement> {
  /**
   * narrow (640px): forms, settings, single-column flows.
   * default (960px): lists and mixed content.
   * wide (1120px): dashboards with side-by-side cards.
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
