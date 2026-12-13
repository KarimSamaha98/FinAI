import { describe, expect, it } from 'vitest'
import { balancesOf } from '../../src/modules/people/people-store.js'
import { canMatch, linkStatus, matchedPayments, mirrorPayments, mirrorSplits, shareKindFor, type IncomingPayment, type IncomingSplit } from '../../src/modules/people/linked-shares.js'

/**
 * Two connected users, Alice and Bob. Each share is stored once, by the user
 * who owns the transaction, on their contact for the other. Each side reads
 * all its own shares, and the other's splits and payments (mirrored); a
 * payment both recorded is matched (`matches` points one share at the
 * other's) and counts once.
 */
interface Share {
  id?: string
  owner: 'alice' | 'bob'
  kind: 'split' | 'payment'
  amount: number
  currencyCode?: string
  /** This share's counterpart (the other person's share for the same payment). */
  matches?: string
}

const CONTACT = { alice: 'alice-contact-for-bob', bob: 'bob-contact-for-alice' }

function incomingSplit(viewer: 'alice' | 'bob', s: Share, n: number): IncomingSplit {
  return {
    shareId: s.id ?? `s${n}`,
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

function incomingPayment(viewer: 'alice' | 'bob', s: Share, n: number): IncomingPayment {
  return {
    shareId: s.id ?? `p${n}`,
    myContactId: CONTACT[viewer],
    amount: s.amount,
    currencyCode: s.currencyCode ?? 'USD',
    date: '2026-11-21',
    description: '',
    transactionAmount: -s.amount,
    categoryName: null,
    categoryIcon: null,
    counterpartShareId: s.matches ?? null,
    createdAt: '2026-11-21T00:00:00Z',
  }
}

/** The viewer's balance with the other, per currency, in cents (what the People page shows). */
function balance(viewer: 'alice' | 'bob', shares: Share[]): Map<string, number> {
  const mine = shares.filter((s) => s.owner === viewer)
  const theirs = shares.filter((s) => s.owner !== viewer)
  const own = mine.map((s) => ({ currencyCode: s.currencyCode ?? 'USD', amount: s.amount }))
  const ownPayments = mine.filter((s) => s.kind === 'payment').map((s, n) => ({ shareId: s.id ?? `own${n}`, counterpartShareId: s.matches ?? null }))
  const splits = theirs.filter((s) => s.kind === 'split').map((s, n) => incomingSplit(viewer, s, n))
  const payments = theirs.filter((s) => s.kind === 'payment').map((s, n) => incomingPayment(viewer, s, n))
  return balancesOf([...own, ...mirrorSplits(splits), ...mirrorPayments(payments, ownPayments)])
}

const negate = (m: Map<string, number>) => new Map([...m].map(([k, v]) => [k, -v]))

const dinner: Share = { owner: 'alice', kind: 'split', amount: 25 }

describe('connected people: splits and payments sync; a payment both recorded counts once', () => {
  it('a split by Alice shows on Bob’s side as what he owes her', () => {
    expect(balance('alice', [dinner])).toEqual(new Map([['USD', 2500]]))
    expect(balance('bob', [dinner])).toEqual(new Map([['USD', -2500]]))
  })

  it('splits on both sides add up, and the balances agree', () => {
    const shares: Share[] = [dinner, { owner: 'bob', kind: 'split', amount: 10 }, { owner: 'bob', kind: 'split', amount: 40, currencyCode: 'EUR' }]
    expect(balance('bob', shares)).toEqual(negate(balance('alice', shares)))
    expect(balance('alice', shares)).toEqual(new Map([['USD', 1500], ['EUR', -4000]]))
  })

  it('a payment only Bob recorded settles both sides', () => {
    const paid: Share = { owner: 'bob', kind: 'payment', amount: 25 }
    expect(balance('bob', [dinner, paid])).toEqual(new Map())
    expect(balance('alice', [dinner, paid])).toEqual(new Map())
  })

  it('the same payment recorded by both, unmatched, counts twice (why the app asks to match)', () => {
    const paid: Share = { id: 'bob-paid', owner: 'bob', kind: 'payment', amount: 25 }
    const received: Share = { id: 'alice-got', owner: 'alice', kind: 'payment', amount: -25 }
    expect(balance('alice', [dinner, paid, received])).toEqual(new Map([['USD', -2500]]))
    expect(balance('bob', [dinner, paid, received])).toEqual(new Map([['USD', 2500]]))
  })

  it('matched by either side, it counts once, and both sides agree', () => {
    const paid: Share = { id: 'bob-paid', owner: 'bob', kind: 'payment', amount: 25 }
    // Alice links her money in to Bob's record…
    const aliceLinks: Share = { id: 'alice-got', owner: 'alice', kind: 'payment', amount: -25, matches: 'bob-paid' }
    expect(balance('alice', [dinner, paid, aliceLinks])).toEqual(new Map())
    expect(balance('bob', [dinner, paid, aliceLinks])).toEqual(new Map())
    // …or Bob links his money out to Alice's record: the same.
    const bobLinks: Share = { ...paid, matches: 'alice-got' }
    const received: Share = { id: 'alice-got', owner: 'alice', kind: 'payment', amount: -25 }
    expect(balance('alice', [dinner, bobLinks, received])).toEqual(new Map())
    expect(balance('bob', [dinner, bobLinks, received])).toEqual(new Map())
  })

  it('whatever is recorded, the balances are always mirrors', () => {
    const shares: Share[] = [
      dinner,
      { owner: 'bob', kind: 'split', amount: 80 },
      { id: 'b1', owner: 'bob', kind: 'payment', amount: 15 },
      { id: 'a1', owner: 'alice', kind: 'payment', amount: -15, matches: 'b1' },
      { id: 'a2', owner: 'alice', kind: 'payment', amount: 30 },
      { id: 'b2', owner: 'bob', kind: 'payment', amount: -12, currencyCode: 'EUR' },
    ]
    expect(balance('bob', shares)).toEqual(negate(balance('alice', shares)))
  })
})

describe('matchedPayments / canMatch', () => {
  it('finds pairs whichever side pointed', () => {
    const { theirs, mine } = matchedPayments(
      [
        { shareId: 't1', counterpartShareId: null },
        { shareId: 't2', counterpartShareId: 'm2' },
        { shareId: 't3', counterpartShareId: 'gone' },
      ],
      [
        { shareId: 'm1', counterpartShareId: 't1' },
        { shareId: 'm2', counterpartShareId: null },
        { shareId: 'm3', counterpartShareId: 'deleted' },
      ],
    )
    expect([...theirs].sort()).toEqual(['t1', 't2'])
    expect([...mine].sort()).toEqual(['m1', 'm2'])
  })

  it('matches the same money from both sides only, and only once', () => {
    expect(canMatch({ amount: -25, currencyCode: 'USD' }, { amount: 25, currencyCode: 'USD' }, false)).toBe(true)
    expect(canMatch({ amount: -25, currencyCode: 'USD' }, { amount: 25, currencyCode: 'USD' }, true)).toBe(false)
    expect(canMatch({ amount: -25, currencyCode: 'USD' }, { amount: 24.5, currencyCode: 'USD' }, false)).toBe(false)
    expect(canMatch({ amount: -25, currencyCode: 'USD' }, { amount: 25, currencyCode: 'EUR' }, false)).toBe(false)
    expect(canMatch({ amount: 25, currencyCode: 'USD' }, { amount: 25, currencyCode: 'USD' }, false)).toBe(false)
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
