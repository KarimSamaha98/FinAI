import { describe, expect, it } from 'vitest'
import { balancesOf } from '../../src/modules/people/people-store.js'
import { linkStatus, mirrorSplits, shareKindFor, type IncomingSplit } from '../../src/modules/people/linked-shares.js'

/**
 * Two connected users, Alice and Bob. Each share is stored once, by the user
 * who owns the transaction, on their contact for the other. Each side reads
 * all its own shares, and only the other's splits (mirrored).
 */
interface Share {
  owner: 'alice' | 'bob'
  kind: 'split' | 'payment'
  amount: number
  currencyCode?: string
}

const CONTACT = { alice: 'alice-contact-for-bob', bob: 'bob-contact-for-alice' }

function incoming(viewer: 'alice' | 'bob', s: Share, n: number): IncomingSplit {
  return {
    shareId: `s${n}`,
    myContactId: CONTACT[viewer],
    amount: s.amount,
    currencyCode: s.currencyCode ?? 'USD',
    date: '2026-11-20',
    description: '',
    transactionAmount: -s.amount * 2,
    categoryName: null,
    categoryIcon: null,
    payerPart: -s.amount,
    othersPart: 0,
  }
}

/** The viewer's balance with the other, per currency, in cents (what the People page shows). */
function balance(viewer: 'alice' | 'bob', shares: Share[]): Map<string, number> {
  const mine = shares.filter((s) => s.owner === viewer).map((s) => ({ currencyCode: s.currencyCode ?? 'USD', amount: s.amount }))
  // linked_incoming_shares() returns splits only.
  const theirSplits = shares.filter((s) => s.owner !== viewer && s.kind === 'split').map((s, n) => incoming(viewer, s, n))
  return balancesOf([...mine, ...mirrorSplits(theirSplits)])
}

const negate = (m: Map<string, number>) => new Map([...m].map(([k, v]) => [k, -v]))

const dinner: Share = { owner: 'alice', kind: 'split', amount: 25 }

describe('connected people: splits sync, payments stay in each user’s books', () => {
  it('a split by Alice shows on Bob’s side as what he owes her', () => {
    expect(balance('alice', [dinner])).toEqual(new Map([['USD', 2500]]))
    expect(balance('bob', [dinner])).toEqual(new Map([['USD', -2500]]))
  })

  it('splits on both sides add up, and the balances agree', () => {
    const shares: Share[] = [dinner, { owner: 'bob', kind: 'split', amount: 10 }, { owner: 'bob', kind: 'split', amount: 40, currencyCode: 'EUR' }]
    expect(balance('bob', shares)).toEqual(negate(balance('alice', shares)))
    expect(balance('alice', shares)).toEqual(new Map([['USD', 1500], ['EUR', -4000]]))
  })

  it('a payment only Bob recorded settles Bob’s side, not Alice’s', () => {
    const paid: Share = { owner: 'bob', kind: 'payment', amount: 25 }
    expect(balance('bob', [dinner, paid])).toEqual(new Map())
    expect(balance('alice', [dinner, paid])).toEqual(new Map([['USD', 2500]]))
  })

  it('once Alice records it too, both sides agree again', () => {
    const paid: Share = { owner: 'bob', kind: 'payment', amount: 25 }
    const received: Share = { owner: 'alice', kind: 'payment', amount: -25 }
    expect(balance('alice', [dinner, paid, received])).toEqual(new Map())
    expect(balance('bob', [dinner, paid, received])).toEqual(new Map())
  })

  it('with every payment recorded on both sides, the balances are always mirrors', () => {
    const shares: Share[] = [
      dinner,
      { owner: 'bob', kind: 'split', amount: 80 },
      { owner: 'bob', kind: 'payment', amount: 15 },
      { owner: 'alice', kind: 'payment', amount: -15 },
      { owner: 'alice', kind: 'payment', amount: 30 },
      { owner: 'bob', kind: 'payment', amount: -30 },
    ]
    expect(balance('bob', shares)).toEqual(negate(balance('alice', shares)))
  })
})

describe('linkStatus', () => {
  it('connected whenever they link back', () => {
    expect(linkStatus(true, null)).toBe('connected')
    expect(linkStatus(true, 'declined')).toBe('connected')
  })

  it('otherwise follows the request the user sent', () => {
    expect(linkStatus(false, 'pending')).toBe('pending')
    expect(linkStatus(false, 'declined')).toBe('declined')
    expect(linkStatus(false, 'accepted')).toBe('disconnected')
    expect(linkStatus(false, 'cancelled')).toBe('disconnected')
    expect(linkStatus(false, null)).toBe('disconnected')
  })
})

describe('shareKindFor', () => {
  it('money out is a split, money in a payment, unless told otherwise', () => {
    expect(shareKindFor(-100)).toBe('split')
    expect(shareKindFor(25)).toBe('payment')
    expect(shareKindFor(-25, 'payment')).toBe('payment')
    // Money in is always someone paying the user back.
    expect(shareKindFor(25, 'split')).toBe('payment')
  })
})
