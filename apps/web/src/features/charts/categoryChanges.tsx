import type { CategoryChange } from 'shared-types'
import { formatCurrencyWhole } from '../../lib/formatCurrency'
import type { StatTileItem } from './StatGrid'

const MAX_TILES = 4
/** How many earlier periods the API averages over (ChartAggregationService.getImportantThings). */
export const CHANGES_LOOKBACK = 6

/**
 * The period's biggest category moves (income and expense) as stat tiles,
 * largest first, at most four. Red marks a change for the worse (spending
 * up, income down); teal a change for the better. The caption only says what
 * the percentage is measured against ("vs 6-month average"); the amounts are
 * in its tooltip. The side is only spelled out when the same category shows
 * up on both sides (e.g. transfers in and out).
 */
export function significantChangeTiles(changes: CategoryChange[], currencyCode: string, unit: 'month' | 'year'): StatTileItem[] {
  const top = [...changes].sort((a, b) => Math.abs(b.percentChange) - Math.abs(a.percentChange)).slice(0, MAX_TILES)
  const nameCounts = new Map<string, number>()
  for (const c of top) nameCounts.set(c.categoryName, (nameCounts.get(c.categoryName) ?? 0) + 1)

  return top.map((change) => {
    const side = change.kind === 'expense' ? 'spending' : 'income'
    const current = formatCurrencyWhole(change.currentTotal, currencyCode)
    const usual = formatCurrencyWhole(change.previousTotal, currencyCode)
    return {
      key: `${change.categoryId ?? 'uncategorized'}-${change.type}`,
      label: (nameCounts.get(change.categoryName) ?? 0) > 1 ? `${change.categoryName} (${side})` : change.categoryName,
      value: `${change.percentChange > 0 ? '+' : '−'}${Math.abs(change.percentChange).toFixed(0)}%`,
      tone: change.type === 'expense_spike' || change.type === 'income_reduction' ? 'negative' : 'positive',
      caption: (
        <span title={`${change.categoryName} ${side}: ${current} this ${unit}, against a ${CHANGES_LOOKBACK}-${unit} average of ${usual}`}>
          vs {CHANGES_LOOKBACK}-{unit} average
        </span>
      ),
    }
  })
}
