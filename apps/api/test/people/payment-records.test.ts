import { describe, expect, it } from 'vitest'
import { effectiveOf, fitsRecord, isRecord, paymentShareAmount, transactionAmountFor } from '../../src/modules/people/payment-records.js'

const transaction = { date: '2026-12-01', currencyCode: 'USD', description: 'Venmo from Sam', amount: '40.00' }

describe('payments recorded in Shared', () => {
  it('signs a payment like a balance: they paid (−), you paid (+)', () => {
    expect(paymentShareAmount(true, 40)).toBe(-40)
    expect(paymentShareAmount(false, 12.345)).toBe(12.35)
    expect(paymentShareAmount(true, -5)).toBe(-5)
  })

  it('the user’s transaction for it goes the other way round', () => {
    expect(transactionAmountFor(-40)).toBe(40)
    expect(transactionAmountFor('25.50')).toBe(-25.5)
  })

  it('a record is a share with its own date', () => {
    expect(isRecord({ date: '2026-12-02' })).toBe(true)
    expect(isRecord({ date: null })).toBe(false)
  })

  it('a record counts on its own date, currency and note, even once linked', () => {
    const record = { amount: '-40', kind: 'payment' as const, date: '2026-12-03', currencyCode: 'USD', description: 'Cash at dinner' }
    expect(effectiveOf(record, null)).toEqual({ date: '2026-12-03', currencyCode: 'USD', description: 'Cash at dinner' })
    expect(effectiveOf(record, transaction)).toEqual({ date: '2026-12-03', currencyCode: 'USD', description: 'Cash at dinner' })
    // No note: the linked transaction's description.
    expect(effectiveOf({ ...record, description: '' }, transaction).description).toBe('Venmo from Sam')
  })

  it('a share made from a transaction counts with the transaction', () => {
    const share = { amount: '-40', kind: 'payment' as const, date: null, currencyCode: null, description: null }
    expect(effectiveOf(share, transaction)).toEqual({ date: '2026-12-01', currencyCode: 'USD', description: 'Venmo from Sam' })
    expect(() => effectiveOf(share, null)).toThrow()
  })

  it('only the same money, the right way round, fits a record', () => {
    const theyPaid = { amount: -40, currencyCode: 'USD' }
    expect(fitsRecord(theyPaid, { amount: '40.00', currencyCode: 'USD' })).toBe(true)
    expect(fitsRecord(theyPaid, { amount: '-40.00', currencyCode: 'USD' })).toBe(false)
    expect(fitsRecord(theyPaid, { amount: '40.00', currencyCode: 'EUR' })).toBe(false)
    expect(fitsRecord(theyPaid, { amount: '40.01', currencyCode: 'USD' })).toBe(false)
    expect(fitsRecord({ amount: '12.5', currencyCode: 'EUR' }, { amount: -12.5, currencyCode: 'EUR' })).toBe(true)
  })
})
