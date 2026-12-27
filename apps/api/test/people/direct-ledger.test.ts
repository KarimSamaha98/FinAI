import { describe, expect, it } from 'vitest'
import { entryEffect, type EntryLike } from 'shared-types'
import { balancesOf } from '../../src/modules/people/people-store.js'
import { directUserPart, entryForShare, fitsEntry, mySideAmount, paymentDraft, shareAmountOf, theyPaidIn, withMembers } from '../../src/modules/people/direct-ledger.js'

/**
 * Alice and Bob share one two-member ledger (members 'a' and 'b'). Whoever
 * records an entry writes it from their side ("me"); both read the same
 * entries, so their balances are mirrors by construction.
 */
const A = 'a'
const B = 'b'
const byAlice = (draft: ReturnType<typeof paymentDraft>, currency = 'USD') => withMembers(draft, A, B, currency)
const byBob = (draft: ReturnType<typeof paymentDraft>, currency = 'USD') => withMembers(draft, B, A, currency)
const balance = (entries: EntryLike[], me: string) => balancesOf(entries.map((e) => ({ currencyCode: e.currencyCode, amount: shareAmountOf(e, me) })))

describe('a person is a two-member ledger', () => {
  it('a split Alice paid: Bob owes his part, the rest is hers', () => {
    const e = byAlice(entryForShare({ kind: 'split', transactionAmount: -90, share: 30 }))
    expect(e).toMatchObject({ kind: 'cost', amount: 90, paidBy: A })
    expect(e.parts).toEqual([
      { memberId: B, amount: 30 },
      { memberId: A, amount: 60 },
    ])
    expect(shareAmountOf(e, A)).toBe(30)
    expect(shareAmountOf(e, B)).toBe(-30)
  })

  it('a split with several people: one entry each, everyone else counted in the payer’s part', () => {
    // $90 split three ways with Bob and Priya: Bob's entry.
    const draft = entryForShare({ kind: 'split', transactionAmount: -90, share: 30, outside: 30 })
    expect(draft.outsideAmount).toBe(30)
    const e = byAlice(draft)
    expect(entryEffect(e, B)).toBe(-3000)
    expect(e.parts.reduce((sum, p) => sum + p.amount, 0)).toBe(90)
  })

  it('a split paid wholly for them has no part for the payer', () => {
    const e = byAlice(entryForShare({ kind: 'split', transactionAmount: -40, share: 40 }))
    expect(e.parts).toEqual([{ memberId: B, amount: 40 }])
  })

  it('paybacks: money in is them paying, money out is paying them', () => {
    const paidMe = byAlice(entryForShare({ kind: 'payment', transactionAmount: 25, share: 25 }))
    expect(theyPaidIn(paidMe, A)).toBe(true)
    expect(shareAmountOf(paidMe, A)).toBe(-25)
    const paidThem = byAlice(entryForShare({ kind: 'payment', transactionAmount: -25, share: 25 }))
    expect(theyPaidIn(paidThem, A)).toBe(false)
    expect(shareAmountOf(paidThem, A)).toBe(25)
  })

  it('balances agree whoever records what', () => {
    const entries = [
      byAlice(entryForShare({ kind: 'split', transactionAmount: -120, share: 60 })),
      byBob(entryForShare({ kind: 'split', transactionAmount: -90, share: 45 })),
      byBob(paymentDraft(false, 60)), // Bob paid Alice 60
      byAlice(paymentDraft(true, 10, ), 'EUR'), // Bob paid Alice €10, recorded by Alice
    ]
    const alice = balance(entries, A)
    const bob = balance(entries, B)
    expect(alice.get('USD')).toBe(6000 - 4500 - 6000)
    for (const [code, cents] of alice) expect(bob.get(code)).toBe(-cents)
  })
})

describe('each person links their own transaction', () => {
  // Bob paid Alice back $60: one entry; Alice's side is money in, Bob's money out.
  const payback = byBob(paymentDraft(false, 60))

  it('each side is the same money, the right way round', () => {
    expect(mySideAmount(payback, B)).toBe(-60)
    expect(mySideAmount(payback, A)).toBe(60)
    expect(fitsEntry(payback, A, { amount: '60.00', currencyCode: 'USD' })).toBe(true)
    expect(fitsEntry(payback, A, { amount: -60, currencyCode: 'USD' })).toBe(false)
    expect(fitsEntry(payback, B, { amount: -60, currencyCode: 'USD' })).toBe(true)
    expect(fitsEntry(payback, B, { amount: -60, currencyCode: 'EUR' })).toBe(false)
  })

  it('works the same for a payment in a group (any members): the payer’s money out, the receiver’s money in', () => {
    // Priya paid Alice €40 in a trip with Bob too.
    const tripPayment: EntryLike = { kind: 'payment', currencyCode: 'EUR', amount: 40, paidBy: 'priya', parts: [{ memberId: A, amount: 40 }] }
    expect(fitsEntry(tripPayment, A, { amount: 40, currencyCode: 'EUR' })).toBe(true)
    expect(fitsEntry(tripPayment, 'priya', { amount: -40, currencyCode: 'EUR' })).toBe(true)
    expect(mySideAmount(tripPayment, B)).toBeNull()
  })

  it('a cost the other person paid has no side for you', () => {
    const cost = byBob(entryForShare({ kind: 'split', transactionAmount: -50, share: 25 }))
    expect(mySideAmount(cost, A)).toBeNull()
    expect(mySideAmount(cost, B)).toBe(-50)
  })
})

describe('the real view: the user’s part of a shared transaction', () => {
  it('a split with two people counts only the user’s own portion', () => {
    const withBob = byAlice(entryForShare({ kind: 'split', transactionAmount: -90, share: 30, outside: 30 }))
    const withPriya = withMembers(entryForShare({ kind: 'split', transactionAmount: -90, share: 30, outside: 30 }), 'a2', 'p', 'USD')
    expect(
      directUserPart(-90, [
        { entry: withBob, me: A },
        { entry: withPriya, me: 'a2' },
      ]),
    ).toBe(-30)
  })

  it('a payback made is all spending, one received is nothing', () => {
    expect(directUserPart(-25, [{ entry: byAlice(paymentDraft(false, 25)), me: A }])).toBe(-25)
    expect(directUserPart(25, [{ entry: byAlice(paymentDraft(true, 25)), me: A }])).toBe(0)
  })

  it('paid wholly for them: nothing is the user’s', () => {
    expect(directUserPart(-40, [{ entry: byAlice(entryForShare({ kind: 'split', transactionAmount: -40, share: 40 })), me: A }])).toBe(0)
  })
})
