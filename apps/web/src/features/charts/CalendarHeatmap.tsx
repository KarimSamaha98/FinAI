import { useMemo, useState, type CSSProperties } from 'react'
import { addDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns'
import type { AmountKind, HeatmapDay } from 'shared-types'
import { ChartTooltip } from '../../components/ChartTooltip'
import { EmptyState } from '../../components/EmptyState'
import { Skeleton } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'

interface CalendarHeatmapProps {
  /** The month shown ('yyyy-MM'). */
  month: string
  days: HeatmapDay[]
  kind: AmountKind
  currencyCode: string
  loading?: boolean
  /** Called with the date ('yyyy-MM-dd') when a day with activity is picked. */
  onSelect?: (date: string) => void
  /** The selected date: drawn with the accent ring. */
  selectedKey?: string | null
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Faintest fill for a day with any activity, so small days still register. */
const MIN_INTENSITY = 0.15
const LEGEND_STEPS = [0.15, 0.35, 0.55, 0.78, 1]

type DayCell = { date: string; dayNum: number; day: HeatmapDay | null } | null

/** The month as weeks of seven cells; null pads the first and last week. */
function buildMonthGrid(monthStart: Date, daysByDate: Map<string, HeatmapDay>): DayCell[] {
  const cells: DayCell[] = Array.from({ length: monthStart.getDay() }, () => null)
  const total = endOfMonth(monthStart).getDate()
  for (let dayNum = 1; dayNum <= total; dayNum++) {
    const date = format(addDays(monthStart, dayNum - 1), 'yyyy-MM-dd')
    cells.push({ date, dayNum, day: daysByDate.get(date) ?? null })
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/**
 * Monthly view of "by date": a calendar whose days fill in proportion to how
 * much moved that day (square-root scaled, so one big day doesn't wash out the
 * rest). Days with activity are buttons; hover or focus shows the amount.
 */
export function CalendarHeatmap({ month, days, kind, currencyCode, loading, onSelect, selectedKey }: CalendarHeatmapProps) {
  const [tooltip, setTooltip] = useState<{ date: string; amount: string; x: number; y: number } | null>(null)

  const daysByDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days])
  const maxAmount = useMemo(() => Math.max(...days.map((d) => d.total), 1), [days])
  const cells = useMemo(() => buildMonthGrid(startOfMonth(parseISO(month + '-01')), daysByDate), [month, daysByDate])

  if (loading) {
    return (
      <div className="heatmap" aria-busy="true">
        <div className="heatmap-grid">
          {Array.from({ length: 35 }).map((_, i) => (
            <Skeleton key={i} shape="block" height={40} />
          ))}
        </div>
      </div>
    )
  }

  if (days.length === 0) {
    return (
      <EmptyState
        title={kind === 'expense' ? 'No spending in this month' : 'No income in this month'}
        description="Pick another month, or import transactions for this one."
      />
    )
  }

  const color = kind === 'expense' ? 'var(--outflow)' : 'var(--amount-positive)'
  const showTooltip = (el: HTMLElement, date: string, total: number) => {
    const rect = el.getBoundingClientRect()
    setTooltip({ date, amount: formatCurrency(total, currencyCode), x: rect.left + rect.width / 2, y: rect.top - 8 })
  }

  return (
    <div className="heatmap insight-chart" style={{ '--heatmap-color': color } as CSSProperties}>
      <div className="heatmap-grid heatmap-weekdays" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="heatmap-grid">
        {cells.map((cell, i) => {
          if (!cell) return <span key={i} className="heatmap-day is-pad" aria-hidden="true" />
          const { date, dayNum, day } = cell
          if (!day) {
            return (
              <span key={date} className="heatmap-day">
                <span className="heatmap-day-num">{dayNum}</span>
              </span>
            )
          }
          const intensity = Math.max(MIN_INTENSITY, Math.sqrt(day.total / maxAmount))
          const amount = formatCurrency(day.total, currencyCode)
          return (
            <button
              key={date}
              type="button"
              className={`heatmap-day has-data${selectedKey === date ? ' is-selected' : ''}`}
              aria-pressed={onSelect ? selectedKey === date : undefined}
              aria-label={`${format(parseISO(date), 'EEEE, MMMM d')}: ${amount}`}
              disabled={!onSelect}
              onClick={() => onSelect?.(date)}
              onMouseEnter={(e) => showTooltip(e.currentTarget, date, day.total)}
              onMouseLeave={() => setTooltip(null)}
              onFocus={(e) => showTooltip(e.currentTarget, date, day.total)}
              onBlur={() => setTooltip(null)}
            >
              <span className="heatmap-day-fill" style={{ opacity: intensity }} aria-hidden="true" />
              <span className="heatmap-day-num">{dayNum}</span>
            </button>
          )
        })}
      </div>

      <div className="heatmap-legend" aria-hidden="true">
        <span>Less</span>
        {LEGEND_STEPS.map((o) => (
          <span key={o} className="heatmap-legend-swatch" style={{ opacity: o }} />
        ))}
        <span>More</span>
      </div>

      {tooltip && (
        <div className="chart-tooltip-anchor" style={{ left: tooltip.x, top: tooltip.y }}>
          <ChartTooltip title={format(parseISO(tooltip.date), 'EEE, MMM d')} rows={[{ value: tooltip.amount }]} />
        </div>
      )}
    </div>
  )
}
