import type { ReactNode } from 'react'

export interface ChartLegendItem {
  label: ReactNode
  /** Series colour (a token reference such as `var(--outflow)`). */
  color: string
}

/** A centred key under a chart: swatch + series name. */
export function ChartLegend({ items }: { items: ChartLegendItem[] }) {
  return (
    <ul className="chart-legend">
      {items.map((item, i) => (
        <li key={i} className="chart-legend-item">
          <span className="chart-legend-key" style={{ background: item.color }} aria-hidden="true" />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
