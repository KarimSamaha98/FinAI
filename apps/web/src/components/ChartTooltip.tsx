import type { ReactNode } from 'react'

export interface ChartTooltipRow {
  /** Series name, shown muted after the value. */
  label?: ReactNode
  value: ReactNode
  /** Series color: draws the leading key swatch. */
  color?: string
}

interface ChartTooltipProps {
  /** What the hovered point is: a date, month or category. */
  title: ReactNode
  rows: ChartTooltipRow[]
  /** A muted closing line, e.g. a derived figure or a "click to…" hint. */
  footer?: ReactNode
}

/**
 * The one tooltip every chart uses (pass it to a recharts <Tooltip content>).
 * Floats in the glass layer like the other popovers.
 */
export function ChartTooltip({ title, rows, footer }: ChartTooltipProps) {
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{title}</div>
      {rows.map((row, i) => (
        <div key={i} className="chart-tooltip-row">
          {row.color && <span className="chart-tooltip-key" style={{ background: row.color }} />}
          <span className="chart-tooltip-value">{row.value}</span>
          {row.label && <span className="chart-tooltip-label">{row.label}</span>}
        </div>
      ))}
      {footer && <div className="chart-tooltip-footer">{footer}</div>}
    </div>
  )
}
