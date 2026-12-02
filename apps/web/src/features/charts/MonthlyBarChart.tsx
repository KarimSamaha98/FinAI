import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AmountKind, HeatmapDay } from 'shared-types'
import { ChartTooltip } from '../../components/ChartTooltip'
import { EmptyState } from '../../components/EmptyState'
import { Skeleton } from '../../components/Skeleton'
import { formatCompactCurrency, formatCurrency } from '../../lib/formatCurrency'
import { formatPeriod } from '../../lib/period'
import { ColumnHitTargets } from './ColumnHitTargets'
import { useAnimateOnDataChange } from './useAnimateOnDataChange'

const CHART_HEIGHT = 240
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface MonthlyBarChartProps {
  /** The year shown ('yyyy'): all twelve months get a column, empty ones included. */
  year: string
  days: HeatmapDay[]
  kind: AmountKind
  currencyCode: string
  loading?: boolean
  /** Called with the month key ('yyyy-MM') when a column is clicked. */
  onSelect?: (monthKey: string) => void
  /** The selected month key; the other columns recede. */
  selectedKey?: string | null
}

interface MonthDatum {
  monthKey: string
  monthLabel: string
  total: number
}

function MonthTooltip({ active, payload, currencyCode }: { active?: boolean; payload?: { payload: MonthDatum }[]; currencyCode: string }) {
  if (!active || !payload?.length) return null
  const { monthKey, total } = payload[0].payload
  return <ChartTooltip title={formatPeriod('monthly', monthKey)} rows={[{ value: formatCurrency(total, currencyCode) }]} />
}

/** Yearly view of "by date": one column per month of the year. */
export function MonthlyBarChart({ year, days, kind, currencyCode, loading, onSelect, selectedKey }: MonthlyBarChartProps) {
  const monthlyData = useMemo<MonthDatum[]>(() => {
    const totals = new Map<string, number>()
    for (const day of days) {
      const monthKey = day.date.slice(0, 7)
      totals.set(monthKey, (totals.get(monthKey) ?? 0) + day.total)
    }
    return MONTH_LABELS.map((monthLabel, i) => {
      const monthKey = `${year}-${String(i + 1).padStart(2, '0')}`
      return { monthKey, monthLabel, total: totals.get(monthKey) ?? 0 }
    })
  }, [days, year])
  const barAnimation = useAnimateOnDataChange(monthlyData)

  if (loading) {
    return <Skeleton shape="block" height={CHART_HEIGHT} />
  }

  if (days.length === 0) {
    return (
      <EmptyState
        title={kind === 'expense' ? 'No spending in this year' : 'No income in this year'}
        description="Pick another year, or import transactions for this one."
      />
    )
  }

  const barColor = kind === 'expense' ? 'var(--outflow)' : 'var(--amount-positive)'
  const pickable = (i: number) => monthlyData[i].total > 0

  return (
    <div className="insight-chart">
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart data={monthlyData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} style={onSelect ? { cursor: 'pointer' } : undefined}>
          <CartesianGrid stroke="var(--separator)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="monthLabel" axisLine={false} tickLine={false} interval={0} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
          <YAxis
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            tickFormatter={(v: number) => (v === 0 ? '0' : formatCompactCurrency(v, currencyCode))}
            width={60}
          />
          <Tooltip content={<MonthTooltip currencyCode={currencyCode} />} cursor={{ fill: 'var(--fill-quaternary)' }} isAnimationActive={false} />
          <Bar dataKey="total" maxBarSize={32} radius={[4, 4, 0, 0]} {...barAnimation}>
            {monthlyData.map((m) => (
              <Cell key={m.monthKey} fill={barColor} fillOpacity={selectedKey && selectedKey !== m.monthKey ? 0.4 : 1} />
            ))}
          </Bar>
          {onSelect && (
            <ColumnHitTargets
              count={monthlyData.length}
              onPick={(i) => {
                if (pickable(i)) onSelect(monthlyData[i].monthKey)
              }}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
