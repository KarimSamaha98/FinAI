import { describe, expect, it } from 'vitest'
import { netWorthSamples, resolveNetWorthGranularity } from '../../src/modules/reporting/buckets.js'

describe('net worth granularity', () => {
  it('is daily up to about six months, weekly up to two years, monthly beyond', () => {
    expect(resolveNetWorthGranularity('2026-12-01', '2026-12-20')).toBe('daily')
    expect(resolveNetWorthGranularity('2026-06-20', '2026-12-20')).toBe('daily')
    expect(resolveNetWorthGranularity('2025-12-20', '2026-12-20')).toBe('weekly')
    expect(resolveNetWorthGranularity('2024-12-21', '2026-12-20')).toBe('weekly')
    expect(resolveNetWorthGranularity('2023-01-01', '2026-12-20')).toBe('monthly')
  })
})

describe('net worth samples', () => {
  it('samples every day of a six-month range, ending on `to`', () => {
    const { granularity, samples } = netWorthSamples('2026-06-20', '2026-12-20')
    expect(granularity).toBe('daily')
    expect(samples).toHaveLength(184)
    expect(samples[0]).toEqual({ start: '2026-06-20', date: '2026-06-20', label: 'Jun 20, 2026' })
    expect(samples.at(-1)!.date).toBe('2026-12-20')
  })

  it('samples weekly at each week’s last day, the last one clipped to `to`', () => {
    const { granularity, samples } = netWorthSamples('2025-12-20', '2026-12-20')
    expect(granularity).toBe('weekly')
    expect(samples[0]).toEqual({ start: '2025-12-20', date: '2025-12-26', label: 'Dec 26, 2025' })
    expect(samples.at(-1)!.date).toBe('2026-12-20')
  })

  it('never samples monthly balances past `to`', () => {
    const { granularity, samples } = netWorthSamples('2023-01-15', '2026-12-20')
    expect(granularity).toBe('monthly')
    expect(samples[0]).toEqual({ start: '2023-01-01', date: '2023-01-31', label: 'Jan 2023' })
    expect(samples.at(-1)).toEqual({ start: '2026-12-01', date: '2026-12-20', label: 'Dec 2026' })
  })
})
