import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import type { InsightMode, TrendPoint } from 'shared-types'
import { shiftPeriod } from '../../lib/period'
import { apiClient, isFxUnavailable } from '../../lib/apiClient'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { IconButton } from '../../components/IconButton'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { PeriodPicker } from '../../components/PeriodPicker'
import { SegmentedControl } from '../../components/SegmentedControl'
import { ChevronLeftIcon, ChevronRightIcon, InfoIcon, InsightsIcon } from '../../components/icons'
import { useProfile } from '../../hooks/useProfile'
import { useCategories } from '../../hooks/useCategories'
import { useCategoryBreakdown } from '../../hooks/useCategoryBreakdown'
import { useHeatmap } from '../../hooks/useHeatmap'
import { useDashboardSummary } from '../../hooks/useDashboardSummary'
import { useImportantThings } from '../../hooks/useImportantThings'
import { useTrend } from '../../hooks/useTrend'
import { useUrlState } from '../../hooks/useUrlState'
import { useScrollRestoreWhenReady } from '../../hooks/useScrollRestoreWhenReady'
import { CalendarHeatmap } from './CalendarHeatmap'
import { CategoryBreakdown } from './CategoryBreakdown'
import { HighlightsCard, SummaryCard } from './DashboardMetrics'
import { IncomeExpenseChart } from './IncomeExpenseChart'
import { InsightDrillPanel } from './InsightDrillPanel'
import { MonthlyBarChart } from './MonthlyBarChart'
import { SplitPanelCard } from './SplitPanelCard'
import { TopPayees } from './TopPayees'
import { breakdownDetails, currentPeriod, readInsightsView, type ActiveSplit, type FlowTab } from './insightsView'

/** Columns in the trend chart, and how far one press of its arrows moves. */
const TREND_WINDOW = { monthly: 12, yearly: 5 } as const
const TREND_STEP = { monthly: 4, yearly: 1 } as const
/** Short period name for captions and ranges: "Nov" / "Nov 2025" / "2025". */
function shortPeriod(mode: InsightMode, period: string, withYear = false): string {
  if (mode === 'yearly') return period
  return format(parseISO(period + '-01'), withYear ? 'MMM yyyy' : 'MMM')
}

export function ChartsPage() {
  // The whole view lives in the URL (see insightsView.ts), so "Show all" and
  // Back, or a reload, restore it exactly.
  const [params, updateParams] = useUrlState()
  const location = useLocation()
  const { mode, period, trendAnchor, flowTab: flow, activeSplit } = readInsightsView(params)

  const periodPatch = (nextPeriod: string, nextMode: InsightMode) => (nextPeriod === currentPeriod(nextMode) ? null : nextPeriod)
  const trendPatch = (nextAnchor: string, forPeriod: string) => (nextAnchor === forPeriod ? null : nextAnchor)
  const closeSplit = () => updateParams({ drill: null })

  const { profile } = useProfile()
  const { categories } = useCategories()

  const summary = useDashboardSummary(mode, period)
  const expenseByCategory = useCategoryBreakdown(mode, period, 'expense')
  const incomeByCategory = useCategoryBreakdown(mode, period, 'income')
  const expenseHeatmap = useHeatmap(mode, period, 'expense')
  const incomeHeatmap = useHeatmap(mode, period, 'income')
  const importantThings = useImportantThings(mode, period)
  const trend = useTrend(mode, trendAnchor)

  const queries = [summary, expenseByCategory, incomeByCategory, expenseHeatmap, incomeHeatmap, importantThings, trend]
  const errors = queries.map((q) => q.error).filter((e): e is string => Boolean(e))
  const allLoaded = queries.every((q) => !q.loading)

  // Back from "Show all" lands where the page was scrolled, once its sections have loaded.
  useScrollRestoreWhenReady(allLoaded)
  const [retrying, setRetrying] = useState(false)

  const retryAll = async () => {
    setRetrying(true)
    // An exchange-rate outage may have left rows unpriced at write time:
    // repair them first so the retry can actually recover (as Transactions does).
    if (errors.some(isFxUnavailable)) await apiClient.post('/fx/sync').catch(() => {})
    await Promise.all(queries.map((q) => q.refresh()))
    setRetrying(false)
  }

  // Clicking outside the open drill panel (or Escape) closes it, except
  // inside a chart, where clicks belong to the chart's own select/toggle logic.
  useEffect(() => {
    if (!activeSplit) return
    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (target.closest('.split-panel-drawer, .insight-chart')) return
      closeSplit()
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSplit()
    }
    document.addEventListener('mousedown', handleDocClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleDocClick)
      document.removeEventListener('keydown', handleKey)
    }
    // closeSplit only patches the URL; re-subscribing when it changes identity would be noise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSplit?.type, activeSplit?.itemKey])

  const currencyCode = profile?.homeCurrencyCode ?? 'USD'
  const unit = mode === 'monthly' ? 'month' : 'year'

  const handleModeChange = (nextMode: InsightMode) => {
    if (nextMode === mode) return
    // Monthly → Yearly keeps the selected month's year; Yearly → Monthly opens this month.
    const nextPeriod = nextMode === 'yearly' ? period.slice(0, 4) : currentPeriod('monthly')
    updateParams({ mode: nextMode === 'monthly' ? null : nextMode, period: periodPatch(nextPeriod, nextMode), trend: null, drill: null })
  }

  const handlePeriodChange = (nextPeriod: string) => {
    // Keep the trend window still when the period is already in view.
    const nextAnchor = trend.points.some((p) => p.period === nextPeriod) ? trendAnchor : nextPeriod
    updateParams({ period: periodPatch(nextPeriod, mode), trend: trendPatch(nextAnchor, nextPeriod), drill: null })
  }

  const handleFlowChange = (next: FlowTab) => {
    updateParams({ tab: next === 'expense' ? null : next, drill: null })
  }

  const handleSplitSelect = (type: ActiveSplit['type'], itemKey: string) => {
    const isOpen = activeSplit?.type === type && activeSplit.itemKey === itemKey
    updateParams({ drill: isOpen ? null : `${type}:${itemKey}` })
  }

  // ── Trend window ──────────────────────────────────────────────────────
  // Always TREND_WINDOW columns ending at the anchor; periods the API didn't
  // return (outside the data) are drawn as empty columns.
  const { earliestPeriod, latestPeriod } = trend
  const windowPeriods = Array.from({ length: TREND_WINDOW[mode] }, (_, i) => shiftPeriod(mode, trendAnchor, i - TREND_WINDOW[mode] + 1))
  const trendPoints: TrendPoint[] = windowPeriods.map((p) => {
    const existing = trend.points.find((pt) => pt.period === p)
    return existing ?? { period: p, label: shortPeriod(mode, p), totalIncome: 0, totalExpense: 0, savingsRate: null }
  })
  const windowStart = windowPeriods[0]
  const canPageBack = earliestPeriod !== null && windowStart > earliestPeriod
  const canPageForward = latestPeriod !== null && trendAnchor < latestPeriod

  const pageBack = () => {
    if (!earliestPeriod) return
    const stepped = shiftPeriod(mode, trendAnchor, -TREND_STEP[mode])
    const fullWindowFromStart = shiftPeriod(mode, earliestPeriod, TREND_WINDOW[mode] - 1)
    updateParams({ trend: trendPatch(stepped > fullWindowFromStart ? stepped : fullWindowFromStart, period) })
  }

  const pageForward = () => {
    if (!latestPeriod) return
    const stepped = shiftPeriod(mode, trendAnchor, TREND_STEP[mode])
    updateParams({ trend: trendPatch(stepped < latestPeriod ? stepped : latestPeriod, period) })
  }

  const trendRange = `${shortPeriod(mode, windowStart, true)} – ${shortPeriod(mode, trendAnchor, true)}`

  // The period before the selected one, for the summary's comparisons.
  const previousPeriod = shiftPeriod(mode, period, -1)
  const previousPoint = trend.loading ? null : (trend.points.find((p) => p.period === previousPeriod) ?? null)

  // ── Drill-down panel ──────────────────────────────────────────────────
  const drillPanel = (type: ActiveSplit['type']) => {
    if (!activeSplit || activeSplit.type !== type) return null
    const { range, match, title } = breakdownDetails(activeSplit, mode, period, categories)
    return (
      <InsightDrillPanel
        range={range}
        match={match}
        categories={categories}
        currencyCode={currencyCode}
        title={title}
        // The full list, as a sub-page of Insights with the same params; its back button returns here.
        showAllHref={`/insights/transactions${location.search}`}
        onClose={closeSplit}
      />
    )
  }

  const header = (
    <PageHeader
      title="Insights"
      description="Where your money came from and where it went."
      actions={<PeriodPicker mode={mode} period={period} max={currentPeriod(mode)} onModeChange={handleModeChange} onPeriodChange={handlePeriodChange} />}
    />
  )

  // Totals can't be computed without exchange rates: fail loudly with a retry
  // rather than show partial numbers (same as Home and Transactions).
  if (errors.some(isFxUnavailable)) {
    return (
      <Page width="wide">
        {header}
        <Card>
          <EmptyState
            tone="error"
            icon={<InfoIcon />}
            title="Fetching data failed"
            description="We couldn’t fetch exchange rates, so your totals and charts can’t be shown right now."
            action={
              <Button variant="primary" loading={retrying} onClick={retryAll}>
                Try again
              </Button>
            }
          />
        </Card>
      </Page>
    )
  }

  // No transactions at all yet: one clear next step instead of a page of empty charts.
  if (!trend.loading && !trend.error && earliestPeriod === null) {
    return (
      <Page width="wide">
        {header}
        <Card>
          <EmptyState
            icon={<InsightsIcon />}
            title="No transactions to analyze yet"
            description="Import a statement or add transactions, and your trends, totals and top categories show up here."
            action={
              <Link to="/import" className="btn btn-primary">
                Import transactions
              </Link>
            }
          />
        </Card>
      </Page>
    )
  }

  const byCategory = flow === 'expense' ? expenseByCategory : incomeByCategory
  const heatmap = flow === 'expense' ? expenseHeatmap : incomeHeatmap
  const selectedKey = (type: ActiveSplit['type']) => (activeSplit?.type === type ? activeSplit.itemKey : null)
  const flowNoun = flow === 'expense' ? 'spending' : 'income'

  return (
    <Page width="wide">
      {header}

      {errors.length > 0 && (
        <Alert variant="error" role="alert">
          <p>{errors[0]}</p>
          <Button size="sm" loading={retrying} onClick={retryAll}>
            Try again
          </Button>
        </Alert>
      )}

      <Card
        title="Income and expenses"
        description={`Select a ${unit} to see its details below.`}
        action={
          <div className="trend-pager">
            <IconButton variant="plain" size="small" icon={<ChevronLeftIcon />} label="Show earlier periods" onClick={pageBack} disabled={!canPageBack} />
            <span className="trend-pager-range">{trendRange}</span>
            <IconButton variant="plain" size="small" icon={<ChevronRightIcon />} label="Show later periods" onClick={pageForward} disabled={!canPageForward} />
          </div>
        }
      >
        <IncomeExpenseChart
          mode={mode}
          points={trendPoints}
          currencyCode={currencyCode}
          currentPeriod={period}
          loading={trend.loading}
          onSelectPeriod={handlePeriodChange}
        />
      </Card>

      <div className="insights-overview">
        <SummaryCard
          current={summary}
          loading={summary.loading}
          previous={previousPoint}
          previousLabel={shortPeriod(mode, previousPeriod)}
          currencyCode={currencyCode}
        />
        <HighlightsCard changes={importantThings.categoryChanges} loading={importantThings.loading} unit={unit} currencyCode={currencyCode} />
      </div>

      {/* Breakdown: every section below belongs to the selected side. */}
      <section className="insights-breakdown" aria-labelledby="insights-breakdown-title">
        <header className="insights-section-head">
          <div className="insights-section-heading">
            <h2 id="insights-breakdown-title" className="insights-section-title">
              Breakdown
            </h2>
            <p className="insights-section-description">Your {flowNoun} by category, by date and by payee.</p>
          </div>
          <SegmentedControl
            value={flow}
            options={[
              { value: 'expense', label: 'Expenses' },
              { value: 'income', label: 'Income' },
            ]}
            onChange={handleFlowChange}
            ariaLabel="Break down expenses or income"
          />
        </header>

        <SplitPanelCard
          title="By category"
          description="Select a category to see its transactions."
          isSplit={activeSplit?.type === 'category'}
          details={drillPanel('category')}
        >
          <CategoryBreakdown
            points={byCategory.points}
            kind={flow}
            categories={categories}
            currencyCode={currencyCode}
            loading={byCategory.loading}
            selectedKey={selectedKey('category')}
            onSelect={(key) => handleSplitSelect('category', key)}
          />
        </SplitPanelCard>

        <SplitPanelCard
          title={mode === 'monthly' ? 'By day' : 'By month'}
          description={`Select a ${mode === 'monthly' ? 'day' : 'month'} to see its transactions.`}
          isSplit={activeSplit?.type === 'calendar'}
          details={drillPanel('calendar')}
        >
          {mode === 'yearly' ? (
            <MonthlyBarChart
              year={period}
              days={heatmap.days}
              kind={flow}
              currencyCode={currencyCode}
              loading={heatmap.loading}
              selectedKey={selectedKey('calendar')}
              onSelect={(monthKey) => handleSplitSelect('calendar', monthKey)}
            />
          ) : (
            <CalendarHeatmap
              month={period}
              days={heatmap.days}
              kind={flow}
              currencyCode={currencyCode}
              loading={heatmap.loading}
              selectedKey={selectedKey('calendar')}
              onSelect={(date) => handleSplitSelect('calendar', date)}
            />
          )}
        </SplitPanelCard>

        <Card
          title={flow === 'expense' ? 'Top payees' : 'Top income sources'}
          description={
            flow === 'expense'
              ? 'Who you paid the most this period, all payments combined.'
              : 'Who paid you the most this period, all deposits combined.'
          }
        >
          <TopPayees
            items={flow === 'expense' ? importantThings.topExpenses : importantThings.topIncome}
            kind={flow}
            categories={categories}
            currencyCode={currencyCode}
            loading={importantThings.loading}
          />
        </Card>
      </section>
    </Page>
  )
}
