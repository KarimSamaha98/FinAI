import type { ReactNode } from 'react'

/**
 * How a value reads. income/expense are the money-flow hues (teal/coral);
 * negative is the status red, for "worse than before" or an overdraft.
 */
export type StatTone = 'neutral' | 'income' | 'expense' | 'positive' | 'negative'

interface StatProps {
  label: ReactNode
  value: ReactNode
  tone?: StatTone
  /** Optional small line under the value, e.g. "vs. last month". */
  caption?: ReactNode
}

/** A labelled figure on a tinted tile. Group them with StatGroup. */
export function Stat({ label, value, tone = 'neutral', caption }: StatProps) {
  return (
    <div className={`stat stat--${tone}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {caption && <span className="stat-caption">{caption}</span>}
    </div>
  )
}

/** Equal-width tiles: four across, two across on narrow screens. */
export function StatGroup({ children }: { children: ReactNode }) {
  return <div className="stat-group">{children}</div>
}
