import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { InsightMode, TrendPoint } from 'shared-types'
import { formatCompactCurrency, formatCurrency } from '../../lib/formatCurrency'
import { formatPeriod } from '../../lib/period'
import { ChartTooltip } from '../../components/ChartTooltip'
import { Skeleton } from '../../components/Skeleton'
import { ChartLegend } from './ChartLegend'
import { ColumnHitTargets } from './ColumnHitTargets'

const CHART_HEIGHT = 280
const INCOME_COLOR = 'var(--amount-positive)'
const EXPENSE_COLOR = 'var(--outflow)'
/** Unselected periods recede so the selected one reads as "you are here". */
const IDLE_OPACITY = 0.4

interface IncomeExpenseChartProps {
  mode: InsightMode
  points: TrendPoint[]
  currencyCode: string
  /** The period the rest of the page is showing: drawn at full strength with a bold label. */
  currentPeriod?: string
  onSelectPeriod?: (period: string) => void
  loading?: boolean
}

interface ChartDatum extends TrendPoint {
  income: number
  /** Drawn below the axis, so negative. */
  expense: number
  title: string
}

function TrendTooltip({ active, payload, currencyCode }: { active?: boolean; payload?: { payload: ChartDatum }[]; currencyCode: string }) {
  if (!active || !payload?.length) return null
  const { title, totalIncome, totalExpense } = payload[0].payload
  const net = totalIncome - totalExpense

  let footer: string | undefined
  if (totalIncome > 0 && net >= 0) footer = `Saved ${formatCurrency(net, currencyCode)} (${Math.round((net / totalIncome) * 100)}% of income)`
  else if (net < 0) footer = `Overspent by ${formatCurrency(-net, currencyCode)}`

  return (
    <ChartTooltip
      title={title}
      rows={[
        { color: INCOME_COLOR, value: formatCurrency(totalIncome, currencyCode), label: 'Income' },
        { color: EXPENSE_COLOR, value: formatCurrency(totalExpense, currencyCode), label: 'Expenses' },
      ]}
      footer={footer}
    />
  )
}

/** A round step (1, 2, 2.5 or 5 × 10ⁿ) at least `raw`, so axis ticks land on readable values. */
function niceStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * magnitude >= raw) return m * magnitude
  }
  return 10 * magnitude
}

/**
 * Income above the axis, expenses mirrored below, one column per period.
 * Clicking a column (anywhere in its band) selects that period.
 */
export function IncomeExpenseChart({ mode, points, currencyCode, currentPeriod, onSelectPeriod, loading }: IncomeExpenseChartProps) {
  if (loading) {
    return (
      <div className="trend-chart" aria-busy="true">
        <Skeleton shape="block" height={CHART_HEIGHT} />
      </div>
    )
  }

  const data: ChartDatum[] = points.map((p) => ({
    ...p,
    income: p.totalIncome,
    expense: -p.totalExpense,
    title: formatPeriod(mode, p.period),
  }))

  // Symmetric axis: up to three ticks each side of zero, on round values.
  const maxAbs = Math.max(...data.map((p) => Math.max(p.totalIncome, p.totalExpense)), 1)
  const step = niceStep(maxAbs / 3)
  const yMax = step * Math.ceil(maxAbs / step)
  const ticks: number[] = []
  for (let v = -yMax; v <= yMax; v += step) ticks.push(v)

  const isSelected = (p: ChartDatum) => p.period === currentPeriod

  return (
    <div className="trend-chart">
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart data={data} stackOffset="sign" margin={{ top: 8, right: 4, left: 0, bottom: 0 }} style={onSelectPeriod ? { cursor: 'pointer' } : undefined}>
          <CartesianGrid stroke="var(--separator)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="period"
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={({ x, y, index }) => {
              const selected = data[index]?.period === currentPeriod
              return (
                <text
                  x={x}
                  y={Number(y) + 12}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight={selected ? 600 : 400}
                  fill={selected ? 'var(--text)' : 'var(--text-muted)'}
                >
                  {data[index]?.label}
                </text>
              )
            }}
          />
          <YAxis
            orientation="right"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            width={60}
            domain={[-yMax, yMax]}
            ticks={ticks}
            tickFormatter={(v: number) => (v === 0 ? '0' : formatCompactCurrency(v, currencyCode))}
          />
          <ReferenceLine y={0} stroke="var(--separator-opaque)" />
          <Tooltip content={<TrendTooltip currencyCode={currencyCode} />} cursor={{ fill: 'var(--fill-quaternary)' }} isAnimationActive={false} />
          <Bar dataKey="income" stackId="flow" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((p) => (
              <Cell key={p.period} fill={INCOME_COLOR} fillOpacity={currentPeriod && !isSelected(p) ? IDLE_OPACITY : 1} />
            ))}
          </Bar>
          <Bar dataKey="expense" stackId="flow" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((p) => (
              <Cell key={p.period} fill={EXPENSE_COLOR} fillOpacity={currentPeriod && !isSelected(p) ? IDLE_OPACITY : 1} />
            ))}
          </Bar>
          {onSelectPeriod && <ColumnHitTargets count={data.length} onPick={(i) => onSelectPeriod(data[i].period)} />}
        </BarChart>
      </ResponsiveContainer>
      <ChartLegend
        items={[
          { label: 'Income', color: INCOME_COLOR },
          { label: 'Expenses', color: EXPENSE_COLOR },
        ]}
      />
    </div>
  )
}
