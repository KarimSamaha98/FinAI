import { describe, expect, it } from 'vitest'
import { INVITE_TTL_DAYS, inviteErrorMessage, isInviteExpired, isInviteToken, newInviteToken, toInvitePreview, type RawInvitePreview } from '../../src/modules/people/invites.js'

const raw = (over: Partial<RawInvitePreview> = {}): RawInvitePreview => ({
  status: 'open',
  inviterName: 'Alice',
  inviterUsername: 'alice',
  contactName: 'Sam',
  items: [
    { date: '2026-11-30', description: 'Dinner', currencyCode: 'CAD', total: '84.00', yourPart: '42.00', categoryName: 'Dining', categoryIcon: 'utensils' },
    { date: '2026-11-20', description: 'Cab', currencyCode: 'CAD', total: 30, yourPart: '15.005' },
    { date: '2026-11-10', description: 'Museum', currencyCode: 'EUR', total: '20', yourPart: '10' },
  ],
  ...over,
})

describe('invite tokens', () => {
  it('are 32 url-safe characters and different every time', () => {
    const a = newInviteToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(isInviteToken(a)).toBe(true)
    expect(newInviteToken()).not.toBe(a)
  })

  it('rejects anything that could not be one', () => {
    expect(isInviteToken('short')).toBe(false)
    expect(isInviteToken("x' or 1=1 --aaaaaaaaaaaaaaaaaaa")).toBe(false)
    expect(isInviteToken('a'.repeat(65))).toBe(false)
  })
})

describe('toInvitePreview', () => {
  it('rounds amounts and sums their part per currency, largest first', () => {
    const preview = toInvitePreview(raw())
    expect(preview.items.map((i) => i.yourPart)).toEqual([42, 15.01, 10])
    expect(preview.items[1].total).toBe(30)
    expect(preview.totalCount).toBe(3)
    expect(preview.items[0]).toMatchObject({ categoryName: 'Dining', categoryIcon: 'utensils' })
    expect(preview.items[1]).toMatchObject({ categoryName: null, categoryIcon: null, kind: 'split' })
    expect(preview.yourShare).toEqual([
      { currencyCode: 'CAD', amount: 57.01 },
      { currencyCode: 'EUR', amount: 10 },
    ])
  })

  it('shows nothing that was shared once the link is used, revoked or expired', () => {
    for (const status of ['used', 'revoked', 'expired'] as const) {
      const preview = toInvitePreview(raw({ status }))
      expect(preview.items).toEqual([])
      expect(preview.yourShare).toEqual([])
      expect(preview.totalCount).toBe(0)
      expect(preview.inviterName).toBe('Alice')
    }
  })

  it('leaves out a currency whose parts cancel out', () => {
    const preview = toInvitePreview(
      raw({
        items: [
          { date: '2026-11-30', description: 'A', currencyCode: 'USD', total: 10, yourPart: 5 },
          { date: '2026-11-29', description: 'B', currencyCode: 'USD', total: 10, yourPart: -5 },
        ],
      }),
    )
    expect(preview.yourShare).toEqual([])
  })

  it('reports the full count when there are more costs than it lists', () => {
    expect(toInvitePreview(raw({ totalCount: 140 })).totalCount).toBe(140)
  })

  it('counts reimbursements in their share (the full balance)', () => {
    const preview = toInvitePreview(
      raw({
        items: [
          { date: '2026-11-30', description: 'Dinner', currencyCode: 'USD', total: 80, yourPart: 40, kind: 'split' },
          { date: '2026-12-02', description: 'E-transfer from Sam', currencyCode: 'USD', total: 40, yourPart: -40, kind: 'payment' },
        ],
      }),
    )
    expect(preview.items.map((i) => i.kind)).toEqual(['split', 'payment'])
    expect(preview.yourShare).toEqual([])
  })

  it('copes with a deleted person', () => {
    expect(toInvitePreview(raw({ contactName: null })).contactName).toBe('')
  })
})

describe('inviteErrorMessage', () => {
  it('maps the redeem function’s errors to sentences', () => {
    expect(inviteErrorMessage({ message: 'invite_used' })).toMatchObject({ code: 'invite_used', status: 409 })
    expect(inviteErrorMessage({ message: 'invite_not_found' })).toMatchObject({ status: 404 })
    expect(inviteErrorMessage({ message: 'invite_own' })?.message).toMatch(/your own invite/)
    expect(inviteErrorMessage({ message: 'invite_already_connected' })?.message).toMatch(/already connected/)
  })

  it('explains an account missing from this database (a branch preview) instead of failing with a 500', () => {
    expect(inviteErrorMessage({ code: '23503', message: 'insert or update on table "contacts" violates foreign key constraint "contacts_linked_user_id_fkey"' })).toMatchObject({
      code: 'account_not_ready',
      status: 409,
    })
  })

  it('says an expired link has expired', () => {
    expect(inviteErrorMessage({ message: 'invite_expired' })).toMatchObject({ code: 'invite_expired', status: 404 })
  })

  it('ignores anything else', () => {
    expect(inviteErrorMessage(new Error('boom'))).toBeNull()
    expect(inviteErrorMessage(null)).toBeNull()
  })
})

describe('isInviteExpired', () => {
  const day = 24 * 60 * 60 * 1000
  const made = new Date('2026-12-01T12:00:00Z')

  it('works for 30 days, then expires', () => {
    expect(INVITE_TTL_DAYS).toBe(30)
    expect(isInviteExpired(made, new Date(made.getTime() + 29 * day))).toBe(false)
    expect(isInviteExpired(made, new Date(made.getTime() + 30 * day))).toBe(false)
    expect(isInviteExpired(made, new Date(made.getTime() + 30 * day + 1))).toBe(true)
  })
})
