import { randomBytes } from 'node:crypto'
import type { InvitePreview, InvitePreviewItem, InviteStatus } from 'shared-types'

/**
 * Pure helpers for invite links (people who aren't on Frugal yet). The
 * database side is in supabase/migrations/*_contact_invites.sql.
 */

/** How long an invite link works (keep in step with the SQL functions in *_contact_invites.sql). */
export const INVITE_TTL_DAYS = 30

/** Whether a link made at `createdAt` has expired by `now`. */
export function isInviteExpired(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() > INVITE_TTL_DAYS * 24 * 60 * 60 * 1000
}

/** 24 random bytes, base64url: 32 characters, unguessable. */
export function newInviteToken(): string {
  return randomBytes(24).toString('base64url')
}

/** Whether a string could be a token at all (cheap check before touching the database). */
export function isInviteToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{24,64}$/.test(value)
}

/** contact_invite_preview()'s JSON. */
export interface RawInvitePreview {
  status: InviteStatus
  inviterName: string
  inviterUsername: string
  contactName: string | null
  items: { date: string; description: string; currencyCode: string; total: number | string; yourPart: number | string; kind?: 'split' | 'payment'; categoryName?: string | null; categoryIcon?: string | null }[]
  totalCount?: number
}

const round = (value: number) => Math.round(value * 100) / 100

/** The preview the invite page shows: items rounded, and their part summed per currency (largest first). */
export function toInvitePreview(raw: RawInvitePreview): InvitePreview {
  const items: InvitePreviewItem[] = (raw.status === 'open' ? raw.items : []).map((i) => ({
    date: i.date,
    description: i.description,
    currencyCode: i.currencyCode,
    total: round(Number(i.total)),
    yourPart: round(Number(i.yourPart)),
    kind: i.kind ?? 'split',
    categoryName: i.categoryName ?? null,
    categoryIcon: i.categoryIcon ?? null,
  }))
  const byCurrency = new Map<string, number>()
  for (const i of items) byCurrency.set(i.currencyCode, (byCurrency.get(i.currencyCode) ?? 0) + Math.round(i.yourPart * 100))
  const yourShare = [...byCurrency]
    .filter(([, cents]) => cents !== 0)
    .map(([currencyCode, cents]) => ({ currencyCode, amount: cents / 100 }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.currencyCode.localeCompare(b.currencyCode))
  return {
    status: raw.status,
    inviterName: raw.inviterName,
    inviterUsername: raw.inviterUsername,
    contactName: raw.contactName ?? '',
    items,
    totalCount: raw.status === 'open' ? Math.max(raw.totalCount ?? items.length, items.length) : 0,
    yourShare,
  }
}

export type InviteErrorCode = 'invite_not_found' | 'invite_own' | 'invite_used' | 'invite_expired' | 'invite_already_connected' | 'account_not_ready'

/** What to tell the person when redeem_contact_invite() refuses (null: not one of its errors). */
export function inviteErrorMessage(error: unknown): { code: InviteErrorCode; status: 404 | 409; message: string } | null {
  const message = typeof error === 'object' && error !== null ? String((error as { message?: unknown }).message ?? '') : ''
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  // A foreign key to auth.users failed: the signed-in account has no row in
  // this database. Only possible where auth lives in another database (a
  // branch preview copied before the account was made).
  if (code === '23503') {
    return { code: 'account_not_ready', status: 409, message: 'Your account isn’t set up on this server yet. Try again in a moment.' }
  }
  switch (message) {
    case 'invite_not_found':
      return { code: message, status: 404, message: 'This invite link doesn’t work anymore. Ask for a new one.' }
    case 'invite_expired':
      return { code: message, status: 404, message: 'This invite link has expired. Ask for a new one.' }
    case 'invite_own':
      return { code: message, status: 409, message: 'This is your own invite link. Send it to the person you split with.' }
    case 'invite_used':
      return { code: message, status: 409, message: 'Someone already joined with this invite link. Ask for a new one.' }
    case 'invite_already_connected':
      return { code: message, status: 409, message: 'You’re already connected with them on Frugal.' }
    default:
      return null
  }
}
