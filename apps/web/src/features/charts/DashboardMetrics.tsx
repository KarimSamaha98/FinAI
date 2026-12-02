import type { CategoryChange, DashboardSummary, TrendPoint } from 'shared-types'
import { Card } from '../../components/Card'
import { StatDelta, StatGroup } from '../../components/Stat'
import { Skeleton } from '../../components/Skeleton'
import { formatCompactCurrency, formatCurrency } from '../../lib/formatCurrency'
import { StatTiles, type StatTileItem } from './StatGrid'
import { significantChangeTiles } from './categoryChanges'

/** Placeholder tiles while a card loads. */
function SkeletonTiles() {
  return (
    <StatGroup columns={2}>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} shape="block" height="5.25rem" />
      ))}
    </StatGroup>
  )
}

function directionOf(delta: number): 'up' | 'down' | 'flat' {
  return delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
}

/**
 * "↓ 61% vs Oct" for a total against the previous period; nothing when there's
 * no base to compare with. `upIsGood` says which way is good news.
 */
function percentDelta(name: string, current: number, previous: number | undefined, label: string, upIsGood: boolean) {
  if (previous === undefined || previous === 0) return undefined
  const pct = Math.round(((current - previous) / previous) * 100)
  const direction = directionOf(pct)
  const description = pct === 0 ? `${name}: same as ${label}` : `${name}: ${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than ${label}`
  return (
    <StatDelta direction={direction} good={direction === 'up' ? upIsGood : !upIsGood} suffix={`vs ${label}`} description={description}>
      {pct === 0 ? 'Same' : `${Math.abs(pct)}%`}
    </StatDelta>
  )
}

interface SummaryCardProps {
  current: DashboardSummary
  loading?: boolean
  /** The period before the selected one, from the trend series; null when it isn't loaded. */
  previous: TrendPoint | null
  /** How to name the previous period: "Oct" or "2025". */
  previousLabel: string
  currencyCode: string
}

/** The period's four totals, each with how it moved since the period before. */
export function SummaryCard({ current, loading, previous, previousLabel, currencyCode }: SummaryCardProps) {
  const prevNet = previous ? previous.totalIncome - previous.totalExpense : undefined
  const netDelta = prevNet === undefined ? undefined : current.netIncome - prevNet
  const rateDelta =
    previous?.savingsRate != null && current.savingsRate !== null ? Math.round((current.savingsRate - previous.savingsRate) * 100) : undefined

  const items: StatTileItem[] = [
    {
      key: 'expense',
      label: 'Spent',
      value: formatCurrency(current.totalExpense, currencyCode),
      caption: percentDelta('Spending', current.totalExpense, previous?.totalExpense, previousLabel, false),
    },
    {
      key: 'income',
      label: 'Earned',
      value: formatCurrency(current.totalIncome, currencyCode),
      tone: current.totalIncome > 0 ? 'income' : 'neutral',
      caption: percentDelta('Income', current.totalIncome, previous?.totalIncome, previousLabel, true),
    },
    {
      key: 'net',
      label: current.netIncome < 0 ? 'Overspent' : 'Saved',
      value: formatCurrency(Math.abs(current.netIncome), currencyCode),
      tone: current.netIncome < 0 ? 'negative' : current.netIncome > 0 ? 'income' : 'neutral',
      caption:
        netDelta === undefined ? undefined : (
          <StatDelta
            direction={directionOf(Math.round(netDelta))}
            good={netDelta > 0}
            suffix={`vs ${previousLabel}`}
            description={`Net: ${formatCurrency(Math.abs(netDelta), currencyCode)} ${netDelta >= 0 ? 'better' : 'worse'} than ${previousLabel}`}
          >
            {Math.round(netDelta) === 0 ? 'Same' : formatCompactCurrency(Math.abs(netDelta), currencyCode)}
          </StatDelta>
        ),
    },
    {
      key: 'savings',
      label: 'Savings rate',
      value: current.savingsRate === null ? '—' : `${Math.round(current.savingsRate * 100)}%`,
      tone: current.savingsRate === null ? 'neutral' : current.savingsRate < 0 ? 'negative' : 'positive',
      caption:
        current.savingsRate === null ? (
          'No income'
        ) : rateDelta === undefined ? undefined : (
          <StatDelta
            direction={directionOf(rateDelta)}
            good={rateDelta > 0}
            suffix={`vs ${previousLabel}`}
            description={`Savings rate: ${rateDelta === 0 ? 'same as' : `${Math.abs(rateDelta)} points ${rateDelta > 0 ? 'higher' : 'lower'} than`} ${previousLabel}`}
          >
            {rateDelta === 0 ? 'Same' : `${Math.abs(rateDelta)} pts`}
          </StatDelta>
        ),
    },
  ]

  return (
    <Card title="Summary" description={`Compared with ${previousLabel}.`}>
      {loading ? <SkeletonTiles /> : <StatTiles items={items} columns={2} />}
    </Card>
  )
}

interface HighlightsCardProps {
  changes: CategoryChange[]
  loading?: boolean
  /** "month" or "year". */
  unit: 'month' | 'year'
  currencyCode: string
}

/** The categories that moved the most against their usual level. */
export function HighlightsCard({ changes, loading, unit, currencyCode }: HighlightsCardProps) {
  const tiles = significantChangeTiles(changes, currencyCode, unit)
  return (
    <Card title="Highlights" description={`The biggest moves this ${unit}.`}>
      {loading ? (
        <SkeletonTiles />
      ) : tiles.length > 0 ? (
        <StatTiles items={tiles} columns={2} />
      ) : (
        <p className="insights-empty">Nothing out of the ordinary: every category is close to its usual level.</p>
      )}
    </Card>
  )
}
