import type { ExpenseGroupEntry } from 'shared-types'

export type SpendGranularity = 'day' | 'week' | 'month'

export interface SpendBucket {
  /** The bucket's first day ('yyyy-MM-dd'). */
  start: string
  /** Σ expenses in it. */
  total: number
}

const DAY = 86_400_000
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`)
const toDate = (time: number) => new Date(time).toISOString().slice(0, 10)

/** Monday of the date's week. */
function weekStart(date: string): string {
  const t = toTime(date)
  const weekday = (new Date(t).getUTCDay() + 6) % 7
  return toDate(t - weekday * DAY)
}

const monthStart = (date: string) => `${date.slice(0, 7)}-01`

function nextStart(start: string, g: SpendGranularity): string {
  if (g === 'day') return toDate(toTime(start) + DAY)
  if (g === 'week') return toDate(toTime(start) + 7 * DAY)
  const [y, m] = start.split('-').map(Number)
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
}

/** Days for a trip (up to a month), weeks up to half a year, months beyond. */
export function spendGranularity(first: string, last: string): SpendGranularity {
  const days = (toTime(last) - toTime(first)) / DAY
  return days <= 31 ? 'day' : days <= 182 ? 'week' : 'month'
}

/** At least this many days on the daily chart, so a short trip doesn't get a few very wide bars. */
export const MIN_DAYS = 14

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * What the group spent over time in one currency: its expenses (not
 * payments, which only move money between members) summed per day, week or
 * month, from the first expense to the last, empty buckets included.
 * A daily chart shows at least MIN_DAYS: the span is padded with empty days
 * around it (after it only up to today). `span` is how many buckets the
 * transactions themselves cover (for the average).
 */
export function spendingSeries(entries: ExpenseGroupEntry[], currencyCode: string, today = todayISO()): { granularity: SpendGranularity; buckets: SpendBucket[]; span: number } {
  const costs = entries.filter((e) => e.kind === 'cost' && e.currencyCode === currencyCode)
  if (costs.length === 0) return { granularity: 'day', buckets: [], span: 0 }
  const dates = costs.map((e) => e.date).sort()
  const granularity = spendGranularity(dates[0], dates[dates.length - 1])
  const bucketOf = (date: string) => (granularity === 'day' ? date : granularity === 'week' ? weekStart(date) : monthStart(date))
  const totals = new Map<string, number>()
  for (const e of costs) totals.set(bucketOf(e.date), (totals.get(bucketOf(e.date)) ?? 0) + e.amount)
  let first = bucketOf(dates[0])
  let last = bucketOf(dates[dates.length - 1])
  const span = granularity === 'day' ? (toTime(last) - toTime(first)) / DAY + 1 : 0
  if (granularity === 'day' && span < MIN_DAYS) {
    const missing = MIN_DAYS - span
    // Half the padding after the last day (never past today), the rest before the first.
    const after = Math.max(0, Math.min(Math.floor(missing / 2), (toTime(today) - toTime(last)) / DAY))
    last = toDate(toTime(last) + after * DAY)
    first = toDate(toTime(first) - (missing - after) * DAY)
  }
  const buckets: SpendBucket[] = []
  for (let start = first; start <= last; start = nextStart(start, granularity)) {
    buckets.push({ start, total: Math.round((totals.get(start) ?? 0) * 100) / 100 })
  }
  return { granularity, buckets, span: granularity === 'day' ? span : buckets.length }
}

/** A bucket's axis label: "12 Jun" (day, week) or "Jun 2026" (month). */
export function bucketLabel(start: string, granularity: SpendGranularity, long = false): string {
  const date = new Date(`${start}T00:00:00Z`)
  if (granularity === 'month') return date.toLocaleDateString(undefined, { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' })
  const day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return long && granularity === 'week' ? `Week of ${day}` : day
}

/** Per member, in one currency: what they paid for (expenses) and their share of them. */
export function memberTotals(entries: ExpenseGroupEntry[], memberIds: string[], currencyCode: string): Map<string, { paid: number; share: number }> {
  const result = new Map(memberIds.map((id) => [id, { paid: 0, share: 0 }]))
  for (const e of entries) {
    if (e.kind !== 'cost' || e.currencyCode !== currencyCode) continue
    const payer = result.get(e.paidBy)
    if (payer) payer.paid += e.amount
    for (const p of e.parts) {
      const m = result.get(p.memberId)
      if (m) m.share += p.amount
    }
  }
  for (const v of result.values()) {
    v.paid = Math.round(v.paid * 100) / 100
    v.share = Math.round(v.share * 100) / 100
  }
  return result
}
