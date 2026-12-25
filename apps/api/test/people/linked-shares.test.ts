import { describe, expect, it } from 'vitest'
import { linkStatus, shareKindFor } from '../../src/modules/people/linked-shares.js'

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
