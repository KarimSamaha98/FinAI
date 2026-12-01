import { describe, expect, it } from 'vitest'
import { balancesOf } from '../../src/modules/people/people-store.js'
import {
  canPair,
  findCounterpart,
  isWhole,
  linkedEvents,
  matchedPairs,
  type IncomingShare,
  type OwnLinkedShare,
} from '../../src/modules/people/linked-shares.js'

/**
 * Two linked users, Alice and Bob. Each share is stored once, by the user
 * who owns the transaction, on their contact for the other. Each side reads
 * its own shares as OwnLinkedShare and the other's as IncomingShare.
 */
interface Share {
  id: string
  owner: 'alice' | 'bob'
  amount: number
  transactionAmount: number
  date: string
  currencyCode?: string
  counterpartShareId?: string | null
}

const CONTACT = { alice: 'alice-contact-for-bob', bob: 'bob-contact-for-alice' }

function own(s: Share): OwnLinkedShare {
  return {
    id: s.id,
    contactId: CONTACT[s.owner],
    amount: s.amount,
    counterpartShareId: s.counterpartShareId ?? null,
    currencyCode: s.currencyCode ?? 'USD',
    date: s.date,
    transactionAmount: s.transactionAmount,
  }
}

function incomingFor(viewer: 'alice' | 'bob', s: Share): IncomingShare {
  return {
    shareId: s.id,
    myContactId: CONTACT[viewer],
    amount: s.amount,
    counterpartShareId: s.counterpartShareId ?? null,
    currencyCode: s.currencyCode ?? 'USD',
    date: s.date,
    description: '',
    transactionAmount: s.transactionAmount,
  }
}

/** The viewer's balance with the other, per currency, in cents (what the People page shows). */
function balance(viewer: 'alice' | 'bob', shares: Share[]): Map<string, number> {
  const mine = shares.filter((s) => s.owner === viewer).map(own)
  const theirs = shares.filter((s) => s.owner !== viewer).map((s) => incomingFor(viewer, s))
  return balancesOf([...mine.map((s) => ({ currencyCode: s.currencyCode, amount: s.amount })), ...linkedEvents(mine, theirs)])
}

function negate(m: Map<string, number>): Map<string, number> {
  return new Map([...m].map(([k, v]) => [k, -v]))
}

const dinner: Share = { id: 'a-dinner', owner: 'alice', amount: 25, transactionAmount: -100, date: '2026-11-20' }

describe('linked people: one balance, mirrored', () => {
  it('a split by Alice shows on Bob’s side as what he owes her', () => {
    expect(balance('alice', [dinner])).toEqual(new Map([['USD', 2500]]))
    expect(balance('bob', [dinner])).toEqual(new Map([['USD', -2500]]))
  })

  it('splits on both sides add up', () => {
    const taxi: Share = { id: 'b-taxi', owner: 'bob', amount: 10, transactionAmount: -20, date: '2026-11-21' }
    expect(balance('alice', [dinner, taxi])).toEqual(new Map([['USD', 1500]]))
    expect(balance('bob', [dinner, taxi])).toEqual(new Map([['USD', -1500]]))
  })

  it('a payment recorded only by the payer settles both sides', () => {
    const paid: Share = { id: 'b-paid', owner: 'bob', amount: 25, transactionAmount: -25, date: '2026-11-22' }
    expect(balance('alice', [dinner, paid])).toEqual(new Map())
    expect(balance('bob', [dinner, paid])).toEqual(new Map())
  })

  it('a payment recorded only by the payee settles both sides', () => {
    const received: Share = { id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-22' }
    expect(balance('alice', [dinner, received])).toEqual(new Map())
    expect(balance('bob', [dinner, received])).toEqual(new Map())
  })

  it('a payment recorded on both sides, unmatched, counts twice (why matching exists)', () => {
    const paid: Share = { id: 'b-paid', owner: 'bob', amount: 25, transactionAmount: -25, date: '2026-11-22' }
    const received: Share = { id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-23' }
    expect(balance('alice', [dinner, paid, received])).toEqual(new Map([['USD', -2500]]))
  })

  it('once matched — from either side — it counts once and both sides stay mirrors', () => {
    const paid: Share = { id: 'b-paid', owner: 'bob', amount: 25, transactionAmount: -25, date: '2026-11-22' }
    const received: Share = { id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-23' }
    for (const shares of [
      [dinner, paid, { ...received, counterpartShareId: 'b-paid' }],
      [dinner, { ...paid, counterpartShareId: 'a-received' }, received],
    ]) {
      expect(balance('alice', shares)).toEqual(new Map())
      expect(balance('bob', shares)).toEqual(new Map())
    }
  })

  it('stays mirrored across a mixed history, matched or not', () => {
    const shares: Share[] = [
      dinner,
      { id: 'b-taxi', owner: 'bob', amount: 10, transactionAmount: -20, date: '2026-11-21' },
      { id: 'b-hotel', owner: 'bob', amount: 80, transactionAmount: -160, date: '2026-11-21', currencyCode: 'EUR' },
      { id: 'b-paid', owner: 'bob', amount: 15, transactionAmount: -15, date: '2026-11-22' },
      { id: 'a-received', owner: 'alice', amount: -15, transactionAmount: 15, date: '2026-11-22', counterpartShareId: 'b-paid' },
      { id: 'a-paid-eur', owner: 'alice', amount: 30, transactionAmount: -30, date: '2026-11-25', currencyCode: 'EUR' },
    ]
    expect(balance('bob', shares)).toEqual(negate(balance('alice', shares)))
  })

  it('a pair edited out of shape stops counting as matched', () => {
    const paid: Share = { id: 'b-paid', owner: 'bob', amount: 20, transactionAmount: -20, date: '2026-11-22' }
    const received: Share = { id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-22', counterpartShareId: 'b-paid' }
    expect(matchedPairs([own(received)], [incomingFor('alice', paid)])).toEqual(new Map())
    expect(balance('bob', [dinner, paid, received])).toEqual(negate(balance('alice', [dinner, paid, received])))
  })
})

describe('pairing rules', () => {
  const received = own({ id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-22' })
  const paid = incomingFor('alice', { id: 'b-paid', owner: 'bob', amount: 25, transactionAmount: -25, date: '2026-11-20' })

  it('whole shares only', () => {
    expect(isWhole(25, -25)).toBe(true)
    expect(isWhole(25, -100)).toBe(false)
    expect(canPair(received, { ...paid, transactionAmount: -100 })).toBe(false)
  })

  it('equal and opposite, same currency, same people', () => {
    expect(canPair(received, paid)).toBe(true)
    expect(canPair(received, { ...paid, amount: -25, transactionAmount: 25 })).toBe(false)
    expect(canPair(received, { ...paid, currencyCode: 'EUR' })).toBe(false)
    expect(canPair(received, { ...paid, myContactId: 'someone-else' })).toBe(false)
  })
})

describe('findCounterpart (auto-match on save)', () => {
  const received = own({ id: 'a-received', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-22' })
  const paidOn = (id: string, date: string, extra: Partial<IncomingShare> = {}) => ({
    ...incomingFor('alice', { id, owner: 'bob', amount: 25, transactionAmount: -25, date }),
    ...extra,
  })

  it('picks the closest-dated payment within the window', () => {
    expect(findCounterpart(received, [received], [paidOn('far', '2026-11-16'), paidOn('near', '2026-11-21')])).toBe('near')
  })

  it('nothing outside the window', () => {
    expect(findCounterpart(received, [received], [paidOn('old', '2026-11-10')])).toBeNull()
  })

  it('skips a payment already matched to another share', () => {
    const other = own({ id: 'a-other', owner: 'alice', amount: -25, transactionAmount: 25, date: '2026-11-21', counterpartShareId: 'p1' })
    expect(findCounterpart(received, [received, other], [paidOn('p1', '2026-11-21'), paidOn('p2', '2026-11-23')])).toBe('p2')
    expect(findCounterpart(received, [received], [paidOn('p1', '2026-11-21', { counterpartShareId: 'a-other' })])).toBeNull()
  })

  it('nothing to write when they already matched it from their side', () => {
    expect(findCounterpart(received, [received], [paidOn('p1', '2026-11-21', { counterpartShareId: 'a-received' })])).toBeNull()
  })

  it('a split never matches a payment', () => {
    expect(findCounterpart(own(dinner), [own(dinner)], [paidOn('p1', '2026-11-20', { amount: -25, transactionAmount: 25 })])).toBeNull()
  })
})
