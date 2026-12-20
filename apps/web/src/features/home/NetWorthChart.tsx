import { format, parseISO } from 'date-fns'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { BucketGranularity, NetWorthSeriesPoint } from 'shared-types'
import { formatCurrency, maskedCurrency } from '../../lib/formatCurrency'
import { usePrivacy } from '../../context/PrivacyContext'
import { ChartTooltip } from '../../components/ChartTooltip'
import { EmptyState } from '../../components/EmptyState'

interface NetWorthChartProps {
  points: NetWorthSeriesPoint[]
  granularity: BucketGranularity
  currencyCode: string
  height?: number
}

function NetWorthTooltip({
  active,
  payload,
  currencyCode,
  hidden,
}: {
  active?: boolean
  payload?: { value: number; payload: NetWorthSeriesPoint }[]
  currencyCode: string
  hidden: boolean
}) {
  if (!active || !payload?.length) return null
  return <ChartTooltip title={payload[0].payload.bucketLabel} rows={[{ value: hidden ? maskedCurrency(currencyCode) : formatCurrency(payload[0].value, currencyCode) }]} />
}

/**
 * Net worth over time: one metric, so one hue (the brand), drawn as an area
 * so the trend reads at a glance. Points are dense (daily up to ~6 months, see
 * the API's `netWorthSamples`) and joined with straight lines, so hovering
 * anywhere reads that day's actual balance rather than an interpolated curve. The value axis fits the data rather than
 * starting at zero: net worth is a level, and the change is the story. In
 * privacy mode the trend stays; the axis labels read "—" and the tooltip is masked.
 */
export function NetWorthChart({ points, granularity, currencyCode, height = 260 }: NetWorthChartProps) {
  const { hidden } = usePrivacy()
  if (points.length === 0) {
    return <EmptyState title="No history for this range" description="Pick a longer range, or add transactions to an account." />
  }

  const compactCurrency = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    notation: 'compact',
    maximumFractionDigits: 1,
  })

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="net-worth-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.22} />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--separator)" strokeDasharray="2 4" vertical={false} />
        <XAxis
          dataKey="bucketStart"
          tickFormatter={(start: string) => format(parseISO(start), granularity === 'monthly' ? 'MMM yyyy' : 'MMM d')}
          axisLine={false}
          tickLine={false}
          tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
          minTickGap={24}
        />
        <YAxis
          orientation="right"
          axisLine={false}
          tickLine={false}
          tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
          width={60}
          domain={['auto', 'auto']}
          tickFormatter={(value: number) => (hidden ? '—' : compactCurrency.format(value))}
        />
        <Tooltip content={<NetWorthTooltip currencyCode={currencyCode} hidden={hidden} />} cursor={{ stroke: 'var(--separator-opaque)' }} isAnimationActive={false} />
        <Area
          dataKey="total"
          name={`Net worth (${granularity})`}
          type="linear"
          stroke="var(--series-1)"
          strokeWidth={2.25}
          fill="url(#net-worth-fill)"
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)' }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
