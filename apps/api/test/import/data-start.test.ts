import { describe, expect, it } from 'vitest'
import { detectDataStart, looksLikeTransaction, splitProfileRows } from 'shared-types'

describe('detectDataStart', () => {
  it('starts on line 1 for a header-less export (e.g. CIBC)', () => {
    const rows = [
      ['2026-10-02', 'TIM HORTONS #4123', '4.25', ''],
      ['2026-10-03', 'PAYROLL DEPOSIT', '', '2100.00'],
    ]
    expect(detectDataStart(rows)).toEqual({ skipRows: 0, hasHeader: false, firstTransactionLine: 0 })
  })

  it('finds column names on line 1', () => {
    const rows = [
      ['Date', 'Description', 'Amount', 'Balance'],
      ['10/02/2026', 'Tim Hortons', '-4.25', '1,203.11'],
      ['10/03/2026', 'Payroll', '2100.00', '3,303.11'],
    ]
    expect(detectDataStart(rows)).toEqual({ skipRows: 0, hasHeader: true, firstTransactionLine: 1 })
  })

  it('skips a preamble before the column names', () => {
    const rows = [
      ['Account Number', '1234-5678'],
      ['Statement Period', 'Oct 1, 2026 to Oct 31, 2026'],
      ['Account Type', 'Chequing'],
      ['Transaction Date', 'Description 1', 'Description 2', 'CAD$'],
      ['Oct 2, 2026', 'TIM HORTONS', '#4123', '-4.25'],
      ['Oct 3, 2026', 'PAYROLL', 'ACME', '2100.00'],
    ]
    expect(detectDataStart(rows)).toEqual({ skipRows: 3, hasHeader: true, firstTransactionLine: 4 })
  })

  it('does not mistake a lone summary line for the first transaction', () => {
    const rows = [
      ['Statement date', '2026-10-31', 'Closing balance', '3303.11'],
      ['Posted', 'Payee', 'Amount'],
      ['2026-10-02', 'Tim Hortons', '-4.25'],
      ['2026-10-03', 'Payroll', '2100.00'],
    ]
    expect(detectDataStart(rows)).toEqual({ skipRows: 1, hasHeader: true, firstTransactionLine: 2 })
  })

  it('skips a preamble with no column names', () => {
    const rows = [['Exported from MyBank'], ['2026-10-02', 'Tim Hortons', '-4.25'], ['2026-10-03', 'Payroll', '2100.00']]
    expect(detectDataStart(rows)).toEqual({ skipRows: 1, hasHeader: false, firstTransactionLine: 1 })
  })

  it('falls back to line 1 when nothing looks like a transaction', () => {
    expect(detectDataStart([['a', 'b'], ['c', 'd']])).toEqual({ skipRows: 0, hasHeader: false, firstTransactionLine: 0 })
  })
})

describe('looksLikeTransaction', () => {
  it('needs a date, an amount and three filled cells', () => {
    expect(looksLikeTransaction(['31 Jan 2026', 'Coffee', '($4.25)'])).toBe(true)
    expect(looksLikeTransaction(['2026-01-31', '4.25'])).toBe(false)
    expect(looksLikeTransaction(['Date', 'Description', 'Amount'])).toBe(false)
  })
})

describe('splitProfileRows', () => {
  const rows = [['preamble'], ['Date', 'Amount'], ['2026-10-02', '4.25']]
  it('skips the preamble, then takes the column names', () => {
    expect(splitProfileRows(rows, 1, true)).toEqual({ headerRow: ['Date', 'Amount'], dataRows: [['2026-10-02', '4.25']] })
  })
  it('keeps every line as data with no skip and no header', () => {
    expect(splitProfileRows(rows, 0, false)).toEqual({ headerRow: null, dataRows: rows })
  })
})
