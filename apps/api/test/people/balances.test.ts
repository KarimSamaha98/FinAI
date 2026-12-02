import { describe, expect, it } from 'vitest'
import { splitNet } from 'shared-types'
import { balancesOf } from '../../src/modules/people/people-store.js'

const usd = (amount: number) => ({ currencyCode: 'USD', amount })

describe('balance with a person (Σ their shares, no links)', () => {
  it('their parts of expenses minus what they paid back', () => {
    // Dinner 30 + tickets 45, paid back with one 75 e-transfer: settled.
    expect(balancesOf([usd(30), usd(45), usd(-75)])).toEqual(new Map())
  })

  it('a partial payment leaves the rest owed', () => {
    expect(balancesOf([usd(30), usd(-20)])).toEqual(new Map([['USD', 1000]]))
  })

  it('paying back more than owed means the user owes them', () => {
    expect(balancesOf([usd(30), usd(-50)])).toEqual(new Map([['USD', -2000]]))
  })

  it('keeps currencies apart', () => {
    expect(balancesOf([usd(30), { currencyCode: 'CAD', amount: -30 }])).toEqual(
      new Map([
        ['USD', 3000],
        ['CAD', -3000],
      ]),
    )
  })

  it('a reimbursement is money in wholly theirs: nothing of it is the user’s', () => {
    expect(splitNet(75, [-75])).toBe(0)
  })
})
