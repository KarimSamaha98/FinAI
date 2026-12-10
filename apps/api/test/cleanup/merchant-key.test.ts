import { describe, expect, it } from 'vitest'
import { isGenericDescription, merchantKey } from 'shared-types'

describe('merchantKey', () => {
  it('ignores case and surrounding space', () => {
    expect(merchantKey('TIM HORTONS')).toBe('tim hortons')
    expect(merchantKey('  Tim Hortons ')).toBe('tim hortons')
    expect(merchantKey('DEPOSIT FREE INTERAC E-TRANSFER')).toBe(merchantKey('deposit free interac e-transfer'))
  })

  it('drops store and reference numbers', () => {
    expect(merchantKey('TIM HORTONS #4123')).toBe('tim hortons')
    expect(merchantKey('BULK BARN #8740 MISSISSAUGA, ON')).toBe('bulk barn')
    expect(merchantKey('T&T SUPERMARKET #6095 TORONTO, ON')).toBe('t&t supermarket')
  })

  it('drops a ", CITY" tail and a trailing province code', () => {
    expect(merchantKey('STRYKERZ KITCHEN & BAR, KITCHENER')).toBe('strykerz kitchen & bar')
    expect(merchantKey('UBER CANADA MISSISSAUGA, ON')).toBe('uber canada')
    expect(merchantKey('THE CO-OPERATORS CSI GUELPH ON')).toBe('the co operators csi guelph')
  })

  it('ignores apostrophes, accents and punctuation', () => {
    expect(merchantKey("Holly's Neighbourhood Coffee")).toBe('hollys neighbourhood coffee')
    expect(merchantKey('Café Crème')).toBe('cafe creme')
    expect(merchantKey('Fees/Dues Sanderson Management Inc.')).toBe('fees dues sanderson management inc')
  })

  it('keeps a long comma tail (not a place) and falls back when nothing is left', () => {
    expect(merchantKey('Payment, thank you for your business today')).toBe('payment thank you for your business today')
    expect(merchantKey('12345')).toBe('12345')
  })
})

describe('isGenericDescription', () => {
  it('spots descriptions that say how money moved, not who it went to', () => {
    expect(isGenericDescription(merchantKey('DEPOSIT FREE INTERAC E-TRANSFER'))).toBe(true)
    expect(isGenericDescription(merchantKey('Bonus Interest'))).toBe(true)
    expect(isGenericDescription(merchantKey('Mortgage Payment'))).toBe(true)
    expect(isGenericDescription(merchantKey('TIM HORTONS'))).toBe(false)
    expect(isGenericDescription(merchantKey('Costco Wholesale'))).toBe(false)
  })
})
