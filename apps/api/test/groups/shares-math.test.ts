import { describe, expect, it } from 'vitest'
import { allocationProblem, pickSharesInOrder, sharesProblem, splitNet, transferFit } from 'shared-types'

describe('splitNet', () => {
  it('a dinner shared three ways shows the user’s third, paid or not', () => {
    // −90 dinner; Sam and Alex each owe 30. Their payments don't change it.
    expect(splitNet(-90, [30, 30])).toBe(-30)
  })

  it('removing a share (letting someone off) puts it back on the user', () => {
    expect(splitNet(-90, [30])).toBe(-60)
  })

  it('a loan nets to nothing', () => {
    expect(splitNet(-100, [100])).toBe(0)
  })

  it('money borrowed nets to nothing', () => {
    expect(splitNet(100, [-100])).toBe(0)
  })

  it('adds to the cent', () => {
    expect(splitNet(-0.3, [0.1])).toBe(-0.2)
  })
})

describe('sharesProblem', () => {
  it('accepts shares opposite to the transaction that fit inside it', () => {
    expect(sharesProblem(-90, [30, 30])).toBeNull()
    expect(sharesProblem(-90, [90])).toBeNull()
    expect(sharesProblem(100, [-40])).toBeNull()
    expect(sharesProblem(-90, [])).toBeNull()
  })

  it('refuses shares over the total', () => {
    expect(sharesProblem(-90, [60, 30.01])).toBe('over_total')
  })

  it('refuses a share the same way round as the transaction, or zero', () => {
    expect(sharesProblem(-90, [-30])).toBe('wrong_sign')
    expect(sharesProblem(-90, [0])).toBe('wrong_sign')
  })

  it('refuses sharing a zero transaction', () => {
    expect(sharesProblem(0, [10])).toBe('zero_amount')
  })
})

describe('allocationProblem', () => {
  it('fits parts that add up to no more than the transaction', () => {
    expect(allocationProblem(75, [30, 45])).toBeNull()
    expect(allocationProblem(-75, [30])).toBeNull()
  })

  it('refuses parts over the amount', () => {
    expect(allocationProblem(75, [30, 45.01])).toBe('over_amount')
  })
})

describe('pickSharesInOrder', () => {
  it('one e-transfer pays the oldest shares first, each in full', () => {
    // Sam's $50 covers Pizza ($30) and Sushi ($20).
    expect(pickSharesInOrder(50, [30, 20])).toEqual([true, true])
  })

  it('skips a share that no longer fits, takes a smaller later one', () => {
    expect(pickSharesInOrder(50, [30, 40, 15])).toEqual([true, false, true])
  })

  it('never pays part of a share', () => {
    expect(pickSharesInOrder(25, [30])).toEqual([false])
  })

  it('works on magnitudes', () => {
    expect(pickSharesInOrder(-40, [-25, -15])).toEqual([true, true])
  })
})

describe('transferFit', () => {
  const out = { amount: -500, currencyCode: 'CAD', accountId: 'chequing', date: '2026-11-10' }

  it('the same amount into another account a few days later is a likely match', () => {
    expect(transferFit(out, { amount: 500, currencyCode: 'CAD', accountId: 'savings', date: '2026-11-12' })).toEqual({ score: 2, likely: true })
  })

  it('can’t be the same direction or the same account', () => {
    expect(transferFit(out, { amount: -500, currencyCode: 'CAD', accountId: 'savings', date: '2026-11-10' })).toBeNull()
    expect(transferFit(out, { amount: 500, currencyCode: 'CAD', accountId: 'chequing', date: '2026-11-10' })).toBeNull()
  })

  it('another currency can match, but is never "likely"', () => {
    const fit = transferFit(out, { amount: 367.5, currencyCode: 'USD', accountId: 'usd', date: '2026-11-10' })
    expect(fit?.likely).toBe(false)
  })

  it('ranks likely matches first, then by how close in date', () => {
    const score = (c: { amount: number; currencyCode: string; date: string }) => transferFit(out, { ...c, accountId: 'other' })!.score
    const likely = score({ amount: 500, currencyCode: 'CAD', date: '2026-11-16' })
    const otherCurrencySameDay = score({ amount: 360, currencyCode: 'USD', date: '2026-11-10' })
    const differentAmountNextDay = score({ amount: 495, currencyCode: 'CAD', date: '2026-11-11' })
    const sameAmountLate = score({ amount: 500, currencyCode: 'CAD', date: '2026-12-20' })
    expect(likely).toBeLessThan(otherCurrencySameDay)
    expect(otherCurrencySameDay).toBeLessThan(differentAmountNextDay)
    expect(differentAmountNextDay).toBeLessThan(sameAmountLate)
    expect(transferFit(out, { amount: 500, currencyCode: 'CAD', accountId: 'other', date: '2026-12-20' })!.likely).toBe(false)
  })
})
