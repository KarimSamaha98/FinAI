import { describe, expect, it } from 'vitest'
import { countingTransactions, homeBalanceAt, isMultiCurrency, netWorthTotals, ownBalanceAt, type CountingTx } from '../../src/modules/accounts/balance.js'
import { FxUnavailableError } from '../../src/modules/exchange-rates/fx-unavailable.error.js'

const checking = { currencyCode: 'CAD', startingBalance: '1000.00', balanceAsOf: '2026-11-01' }
const cad = (date: string, amount: number): CountingTx => ({ date, amount, currencyCode: 'CAD', convertedValue: amount })

describe('account balance (nominal)', () => {
  it('is the starting balance plus every transaction dated after balance_as_of', () => {
    const rows = [cad('2026-10-31', -999), cad('2026-11-01', -50), cad('2026-11-02', -120.45), cad('2026-11-15', 2500), cad('2026-11-20', -0.1)]
    const counting = countingTransactions(checking, rows)
    expect(counting.map((t) => t.date)).toEqual(['2026-11-02', '2026-11-15', '2026-11-20'])
    expect(ownBalanceAt(checking, counting)).toBe(3379.45)
  })

  it('counts each transaction at its full nominal amount, however it is split, linked or matched', () => {
    // A 90.00 dinner split three ways, a 40.00 purchase linked to its 40.00
    // refund, and 500.00 out to savings matched as a transfer: the bank sees
    // three plain movements of money, and so does the balance. Modifiers
    // aren't an input to the balance at all, so nothing here can net out.
    const rows = [cad('2026-11-03', -90), cad('2026-11-04', -40), cad('2026-11-06', 40), cad('2026-11-10', -500)]
    expect(ownBalanceAt(checking, countingTransactions(checking, rows))).toBe(410)
  })

  it('adds up to the cent (no float drift over many rows)', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => cad('2026-11-02', i % 2 ? -0.1 : 0.2))
    expect(ownBalanceAt(checking, countingTransactions(checking, rows))).toBe(1050)
  })

  it('is 0 before balance_as_of and runs up to a cutoff after it', () => {
    const counting = countingTransactions(checking, [cad('2026-11-02', -100), cad('2026-11-10', -200)])
    expect(ownBalanceAt(checking, counting, '2026-10-15')).toBe(0)
    expect(ownBalanceAt(checking, counting, '2026-11-05')).toBe(900)
    expect(ownBalanceAt(checking, counting, '2026-11-30')).toBe(700)
  })

  it('a multi-currency account reads in home currency from stored converted values', () => {
    const counting = countingTransactions(checking, [cad('2026-11-02', -100), { date: '2026-11-03', amount: -10, currencyCode: 'USD', convertedValue: -14 }])
    expect(isMultiCurrency(checking, counting)).toBe(true)
    expect(homeBalanceAt(checking, counting, 1, 'CAD')).toBe(886)
  })

  it('a multi-currency row with no converted value fails loudly', () => {
    const counting = [{ date: '2026-11-03', amount: -10, currencyCode: 'USD', convertedValue: null }]
    expect(() => homeBalanceAt(checking, counting, 1, 'CAD')).toThrow(FxUnavailableError)
  })
})

describe('net worth', () => {
  it('is every account balance plus every balance with people', () => {
    expect(netWorthTotals([1000, -450.5, 2500.25], [30, -12.4])).toEqual({ accountsTotal: 3049.75, peopleTotal: 17.6, total: 3067.35 })
  })

  it('with no people, is just the accounts', () => {
    expect(netWorthTotals([100], [])).toEqual({ accountsTotal: 100, peopleTotal: 0, total: 100 })
  })
})
