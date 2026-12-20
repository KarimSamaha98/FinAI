import { describe, expect, it } from 'vitest'
import { entryEffect, entryProblem, entryUserPart, memberNets, netOf, settleSuggestions, splitAmong, spentBy, totalSpent, type EntryLike } from 'shared-types'

const cost = (paidBy: string, amount: number, parts: [string, number][], currencyCode = 'EUR'): EntryLike => ({
  kind: 'cost',
  currencyCode,
  amount,
  paidBy,
  parts: parts.map(([memberId, a]) => ({ memberId, amount: a })),
})
const payment = (from: string, to: string, amount: number, currencyCode = 'EUR'): EntryLike => ({
  kind: 'payment',
  currencyCode,
  amount,
  paidBy: from,
  parts: [{ memberId: to, amount }],
})

// A trip: Alice paid the hotel (300, three ways), Bob dinner (90, three ways), Carol a taxi (30, Alice and Carol).
const trip = [cost('alice', 300, [['alice', 100], ['bob', 100], ['carol', 100]]), cost('bob', 90, [['alice', 30], ['bob', 30], ['carol', 30]]), cost('carol', 30, [['alice', 15], ['carol', 15]])]

describe('memberNets / netOf', () => {
  it('is what each paid less their parts, and sums to zero', () => {
    const nets = memberNets(trip).get('EUR')!
    expect(nets.get('alice')).toBe(30000 - 14500)
    expect(nets.get('bob')).toBe(9000 - 13000)
    expect(nets.get('carol')).toBe(3000 - 14500)
    expect([...nets.values()].reduce((a, b) => a + b, 0)).toBe(0)
  })

  it('a payment moves money from the payer’s debt to the receiver’s credit', () => {
    const entries = [...trip, payment('carol', 'alice', 115)]
    expect(netOf(entries, 'alice')).toEqual([{ currencyCode: 'EUR', amount: 40 }])
    expect(netOf(entries, 'carol')).toEqual([])
  })

  it('keeps currencies apart', () => {
    const entries = [cost('alice', 10, [['bob', 10]], 'EUR'), cost('bob', 20, [['alice', 20]], 'USD')]
    expect(netOf(entries, 'alice')).toEqual([
      { currencyCode: 'USD', amount: -20 },
      { currencyCode: 'EUR', amount: 10 },
    ])
  })
})

describe('settleSuggestions', () => {
  it('settles everyone in at most members − 1 payments', () => {
    const suggestions = settleSuggestions(trip)
    expect(suggestions.length).toBeLessThanOrEqual(2)
    const after = [...trip, ...suggestions.map((s) => payment(s.from, s.to, s.amount, s.currencyCode))]
    for (const id of ['alice', 'bob', 'carol']) expect(netOf(after, id)).toEqual([])
  })

  it('has the biggest debtor pay the biggest creditor', () => {
    expect(settleSuggestions(trip)[0]).toEqual({ from: 'carol', to: 'alice', currencyCode: 'EUR', amount: 115 })
  })

  it('is empty when everyone is square', () => {
    expect(settleSuggestions([cost('alice', 10, [['alice', 10]])])).toEqual([])
  })

  it('simplifies a chain: A owes B, B owes C → A pays C', () => {
    const entries = [cost('bob', 10, [['alice', 10]]), cost('carol', 10, [['bob', 10]])]
    expect(settleSuggestions(entries)).toEqual([{ from: 'alice', to: 'carol', currencyCode: 'EUR', amount: 10 }])
  })
})

describe('spentBy / totalSpent', () => {
  it('counts parts of costs, not payments', () => {
    const entries = [...trip, payment('carol', 'alice', 115)]
    expect(spentBy(entries, 'alice')).toEqual([{ currencyCode: 'EUR', amount: 145 }])
    expect(totalSpent(entries)).toEqual([{ currencyCode: 'EUR', amount: 420 }])
  })
})

describe('entryEffect', () => {
  it('is paid less own part', () => {
    expect(entryEffect(trip[0], 'alice')).toBe(20000)
    expect(entryEffect(trip[0], 'bob')).toBe(-10000)
    expect(entryEffect(payment('bob', 'alice', 5), 'alice')).toBe(-500)
    expect(entryEffect(payment('bob', 'alice', 5), 'bob')).toBe(500)
  })
})

describe('entryUserPart', () => {
  it('a cost the user paid counts only their part', () => {
    expect(entryUserPart(-300, trip[0], 'alice')).toBe(-100)
  })
  it('a cost paid wholly for others counts nothing', () => {
    expect(entryUserPart(-10, cost('alice', 10, [['bob', 10]]), 'alice')).toBe(0)
  })
  it('a payment made counts in full; one received counts nothing', () => {
    expect(entryUserPart(-50, payment('alice', 'bob', 50), 'alice')).toBe(-50)
    expect(entryUserPart(50, payment('bob', 'alice', 50), 'alice')).toBe(0)
  })
})

describe('entryProblem', () => {
  const members = ['alice', 'bob', 'carol']
  it('accepts a cost whose parts add up', () => {
    expect(entryProblem(trip[0], members)).toBeNull()
  })
  it('refuses parts that don’t add up', () => {
    expect(entryProblem(cost('alice', 300, [['bob', 100]]), members)).toBe('parts_mismatch')
  })
  it('refuses strangers and duplicates', () => {
    expect(entryProblem(cost('dave', 10, [['bob', 10]]), members)).toBe('not_a_member')
    expect(entryProblem(cost('alice', 10, [['bob', 5], ['bob', 5]]), members)).toBe('duplicate_member')
  })
  it('a payment has one receiver who isn’t the payer', () => {
    expect(entryProblem(payment('alice', 'alice', 5), members)).toBe('self_payment')
    expect(entryProblem({ ...payment('alice', 'bob', 10), parts: [{ memberId: 'bob', amount: 5 }, { memberId: 'carol', amount: 5 }] }, members)).toBe('payment_shape')
  })
})

describe('splitAmong', () => {
  it('splits equally to the cent, leftover to the first members in', () => {
    expect(splitAmong(100, 'equal', [1, 1, 1])).toEqual({ amounts: [33.34, 33.33, 33.33], problem: null })
  })
  it('leaves out members weighted 0', () => {
    expect(splitAmong(10, 'equal', [0, 1, 1]).amounts).toEqual([0, 5, 5])
  })
  it('weights by shares', () => {
    expect(splitAmong(90, 'equal', [2, 1]).amounts).toEqual([60, 30])
  })
  it('amounts must add up to the total', () => {
    expect(splitAmong(10, 'amount', [4, 6]).problem).toBeNull()
    expect(splitAmong(10, 'amount', [4, 5]).problem).toBe('under_total')
    expect(splitAmong(10, 'amount', [5, 6]).problem).toBe('over_total')
  })
  it('percentages must add up to 100', () => {
    expect(splitAmong(10, 'percent', [50, 50])).toEqual({ amounts: [5, 5], problem: null })
    expect(splitAmong(10, 'percent', [50, 40]).problem).toBe('percent_not_100')
    expect(splitAmong(0.1, 'percent', [33.3, 33.3, 33.4]).amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(0.1, 5)
  })
  it('nobody in is a problem', () => {
    expect(splitAmong(10, 'equal', [0, 0]).problem).toBe('nobody')
  })
})
