import type { ReactNode } from 'react'
import { ArrowDownIcon, ArrowUpIcon } from './icons'

/**
 * How a value reads. income/expense are the money-flow hues (teal/coral);
 * negative is the status red, for "worse than before" or an overdraft.
 */
export type StatTone = 'neutral' | 'income' | 'expense' | 'positive' | 'negative'

interface StatProps {
  label: ReactNode
  value: ReactNode
  tone?: StatTone
  /** Optional small line under the value: a StatDelta, or a few words. Keep it short. */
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

/** Equal-width tiles: four across (two on narrow screens), or `columns={2}` for a 2×2 grid in a half-width card. */
export function StatGroup({ children, columns = 4 }: { children: ReactNode; columns?: 2 | 4 }) {
  return <div className={`stat-group${columns === 2 ? ' stat-group--2' : ''}`}>{children}</div>
}

interface StatDeltaProps {
  /** Which way the figure moved. */
  direction: 'up' | 'down' | 'flat'
  /** Whether the move is good news (teal) or bad (red); omit for neutral. */
  good?: boolean
  /** The size of the move, e.g. "61%" or "4 pts". */
  children: ReactNode
  /** What it's compared with, muted after the value, e.g. "vs Oct". */
  suffix?: ReactNode
  /** The whole comparison as a sentence: the hover tooltip and what screen readers hear. */
  description: string
}

/**
 * A compact change marker for a Stat caption: "↓ 61% vs Oct". The arrow says
 * which way the figure moved; the colour says whether that's good or bad
 * (spending down is good, income down is bad).
 */
export function StatDelta({ direction, good, children, suffix, description }: StatDeltaProps) {
  const tone = good === undefined || direction === 'flat' ? 'neutral' : good ? 'good' : 'bad'
  return (
    <span className={`stat-delta stat-delta--${tone}`} title={description}>
      <span className="visually-hidden">{description}</span>
      <span className="stat-delta-value" aria-hidden="true">
        {direction === 'up' && <ArrowUpIcon />}
        {direction === 'down' && <ArrowDownIcon />}
        {children}
      </span>
      {suffix && (
        <span className="stat-delta-suffix" aria-hidden="true">
          {suffix}
        </span>
      )}
    </span>
  )
}
