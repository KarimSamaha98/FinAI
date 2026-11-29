import type { CategoryChange, DashboardSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { StatGroup } from '../../components/Stat'
import { Skeleton } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { StatTiles, type StatTileItem } from './StatGrid'
import { significantChangeTiles } from './categoryChanges'

interface SummaryCardProps {
  current: DashboardSummary
  loading?: boolean
  changes: CategoryChange[]
  changesLoading?: boolean
  currencyCode: string
}

/** Placeholder tiles while a group loads. */
function SkeletonTiles() {
  return (
    <StatGroup>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} shape="block" height="4.75rem" />
      ))}
    </StatGroup>
  )
}

/**
 * The period at a glance: the four totals, then — below a keyline, in the
 * same card — the categories that changed the most.
 */
export function SummaryCard({ current, loading, changes, changesLoading, currencyCode }: SummaryCardProps) {
  const items: StatTileItem[] = [
    { key: 'expense', label: 'Spent', value: formatCurrency(current.totalExpense, currencyCode) },
    {
      key: 'income',
      label: 'Earned',
      value: formatCurrency(current.totalIncome, currencyCode),
      tone: current.totalIncome > 0 ? 'income' : 'neutral',
    },
    {
      key: 'net',
      label: 'Net',
      value: formatCurrency(current.netIncome, currencyCode),
      tone: current.netIncome < 0 ? 'negative' : 'income',
    },
    {
      key: 'savings',
      label: 'Savings rate',
      value: current.savingsRate === null ? '—' : `${(current.savingsRate * 100).toFixed(1)}%`,
      tone: current.savingsRate !== null && current.savingsRate < 0 ? 'negative' : 'income',
    },
  ]
  const changeTiles = significantChangeTiles(changes)

  return (
    <Card title="Summary" description="Where this period’s money came from and went.">
      {loading ? <SkeletonTiles /> : <StatTiles items={items} />}

      <hr className="insights-keyline" />

      <div className="card-header">
        <div className="card-heading">
          <h3 className="card-title">Biggest changes</h3>
          <p className="card-description">Categories that moved the most against recent periods.</p>
        </div>
      </div>
      {changesLoading ? (
        <SkeletonTiles />
      ) : changeTiles.length > 0 ? (
        <StatTiles items={changeTiles} />
      ) : (
        <p className="insights-empty">No big changes compared with recent periods.</p>
      )}
    </Card>
  )
}
