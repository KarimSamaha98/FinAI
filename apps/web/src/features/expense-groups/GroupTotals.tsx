import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ExpenseGroupDetail } from 'shared-types'
import { Card } from '../../components/Card'
import { ChartTooltip } from '../../components/ChartTooltip'
import { EmptyState } from '../../components/EmptyState'
import { SegmentedControl } from '../../components/SegmentedControl'
import { Stat, StatGroup } from '../../components/Stat'
import { InsightsIcon } from '../../components/icons'
import { formatCompactCurrency, formatCurrency } from '../../lib/formatCurrency'
import { PersonInitials } from '../people/PersonInitials'
import { useAnimateOnDataChange } from '../charts/useAnimateOnDataChange'
import { bucketLabel, memberTotals, spendingSeries, type SpendBucket, type SpendGranularity } from './groupTotals'

const CHART_HEIGHT = 220
const PER: Record<SpendGranularity, string> = { day: 'per day', week: 'per week', month: 'per month' }

function SpendTooltip({ active, payload, currencyCode, granularity }: { active?: boolean; payload?: { payload: SpendBucket }[]; currencyCode: string; granularity: SpendGranularity }) {
  if (!active || !payload?.length) return null
  const { start, total } = payload[0].payload
  return <ChartTooltip title={bucketLabel(start, granularity, true)} rows={[{ value: formatCurrency(total, currencyCode) }]} />
}

/**
 * A group's Totals tab: what the group spent (expenses only: payments just
 * move money between members), the user's share of it, the spending over
 * time, and what each member paid for and their share. One currency at a
 * time when the group uses several.
 */
export function GroupTotals({ group }: { group: ExpenseGroupDetail }) {
  const currencies = group.group.totalSpent.map((m) => m.currencyCode)
  const [picked, setPicked] = useState<string | null>(null)
  const currency = picked && currencies.includes(picked) ? picked : currencies[0]
  const me = group.members.find((m) => m.isYou)

  const series = currency ? spendingSeries(group.entries, currency) : null
  const perMember = currency ? memberTotals(group.entries, group.members.map((m) => m.id), currency) : null
  // A value, not the array: the series is rebuilt on every render.
  const barAnimation = useAnimateOnDataChange(`${currency}:${JSON.stringify(series?.buckets ?? [])}`)

  if (!currency || !series || !perMember) {
    return (
      <Card>
        <EmptyState icon={<InsightsIcon />} title="Nothing spent yet" description="Once someone adds a transaction, the group’s total and its spending over time show here." />
      </Card>
    )
  }

  const total = group.group.totalSpent.find((m) => m.currencyCode === currency)?.amount ?? 0
  const mine = me ? perMember.get(me.id) : undefined
  const costCount = group.entries.filter((e) => e.kind === 'cost' && e.currencyCode === currency).length
  const average = series.buckets.length ? total / series.buckets.length : 0
  const rows = group.members
    .map((m) => ({ member: m, ...(perMember.get(m.id) ?? { paid: 0, share: 0 }) }))
    .filter((r) => r.paid || r.share)
    .sort((a, b) => Math.max(b.share, b.paid) - Math.max(a.share, a.paid) || a.member.displayName.localeCompare(b.member.displayName))
  const maxValue = Math.max(...rows.map((r) => Math.max(r.paid, r.share)), 1)

  return (
    <>
      {currencies.length > 1 && (
        <SegmentedControl
          ariaLabel="Currency"
          className="group-totals-currency"
          value={currency}
          onChange={setPicked}
          options={currencies.map((c) => ({ value: c, label: c }))}
        />
      )}
      <StatGroup>
        <Stat label="Total spent" value={formatCurrency(total, currency)} caption={`${costCount} ${costCount === 1 ? 'transaction' : 'transactions'}`} />
        {mine && <Stat label="Your share" value={formatCurrency(mine.share, currency)} caption={total ? `${Math.round((mine.share / total) * 100)}% of the total` : undefined} />}
        {mine && <Stat label="You paid for" value={formatCurrency(mine.paid, currency)} />}
        <Stat label={`Average ${PER[series.granularity]}`} value={formatCurrency(average, currency)} />
      </StatGroup>

      <Card title="Spending over time" description={`Spending ${PER[series.granularity]}, from the first transaction to the last.`}>
        <div className="insight-chart">
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            <BarChart data={series.buckets} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--separator)" strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="start"
                axisLine={false}
                tickLine={false}
                minTickGap={12}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                tickFormatter={(v: string) => bucketLabel(v, series.granularity)}
              />
              <YAxis
                orientation="right"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                tickFormatter={(v: number) => (v === 0 ? '0' : formatCompactCurrency(v, currency))}
                width={60}
              />
              <Tooltip content={<SpendTooltip currencyCode={currency} granularity={series.granularity} />} cursor={{ fill: 'var(--fill-quaternary)' }} isAnimationActive={false} />
              <Bar dataKey="total" fill="var(--outflow)" maxBarSize={32} radius={[4, 4, 0, 0]} {...barAnimation} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="By person" description="Each person’s share of the spending, and what they paid for.">
        <div className="group-totals-table" role="table" aria-label="Totals by person">
          <div className="group-totals-row is-head" role="row">
            <span role="columnheader" className="group-totals-person">
              Person
            </span>
            <span role="columnheader">
              <span className="group-totals-key is-share" aria-hidden="true" /> Share
            </span>
            <span role="columnheader">
              <span className="group-totals-key is-paid" aria-hidden="true" /> Paid for
            </span>
          </div>
          {rows.map(({ member, paid, share }) => (
            <div key={member.id} className="group-totals-row" role="row">
              <span role="cell" className="group-totals-person">
                <PersonInitials name={member.displayName} />
                <span className="group-totals-name">{member.isYou ? 'You' : member.displayName}</span>
              </span>
              {(['share', 'paid'] as const).map((kind) => {
                const value = kind === 'share' ? share : paid
                return (
                  <span key={kind} role="cell" className="group-totals-cell">
                    <span className="mono">{formatCurrency(value, currency)}</span>
                    <span className="group-totals-track" aria-hidden="true">
                      <span className={`group-totals-bar is-${kind}`} style={{ width: `${(value / maxValue) * 100}%` }} />
                    </span>
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}
