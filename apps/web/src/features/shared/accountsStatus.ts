import { formatShortDate } from '../../lib/formatDate'
import type { RecordLine } from './RecordView'

/**
 * Whether each side of something shared has their own transaction on it:
 * the one cue for people and groups alike (a payment's popup, a person's
 * cards, a group's payment rows).
 *
 * - in: they linked their transaction ("in their accounts");
 * - not-yet: they could, and haven't;
 * - off-frugal: they aren't on Frugal (just a name), so they never will: they
 *   don't count against "in both accounts".
 */
export type AccountsSide = { name: string; you: boolean; status: 'in' | 'not-yet' | 'off-frugal' }

/** The user's own transaction on it, to show (never anyone else's: theirs stay private). */
export interface YourTransaction {
  description: string
  accountName: string | null
  date: string
}

/** One side's line: your transaction (what and where), or whether they have theirs. */
export function sideMeta(side: AccountsSide, yourTransaction?: YourTransaction | null): string {
  if (side.you) {
    return yourTransaction
      ? [yourTransaction.description || 'Untitled', yourTransaction.accountName, formatShortDate(yourTransaction.date)].filter(Boolean).join(' · ')
      : 'Not in your accounts yet'
  }
  if (side.status === 'off-frugal') return 'Not on Frugal'
  return side.status === 'in' ? 'In their accounts' : 'Not in their accounts yet'
}

/**
 * The summary: "In both accounts", "Only in your accounts", "Only in Sam’s
 * accounts", "Not in anyone’s accounts yet" — or, with someone not on
 * Frugal, just the side that can link ("In your accounts" / "Not in your
 * accounts yet"). The tone is the state at a glance: `sync` once everyone
 * who can has linked theirs, `partial` when some have, `none` when no one has.
 */
export type AccountsTone = 'sync' | 'partial' | 'none'

export function accountsSummary(sides: AccountsSide[]): { label: string; tone: AccountsTone } | null {
  const able = sides.filter((s) => s.status !== 'off-frugal')
  const whose = (s: AccountsSide) => (s.you ? 'your' : `${s.name}’s`)
  const linked = able.filter((s) => s.status === 'in')
  if (able.length === 0) return null
  if (able.length === 1) {
    const [s] = able
    return s.status === 'in' ? { label: `In ${whose(s)} accounts`, tone: 'sync' } : { label: `Not in ${whose(s)} accounts yet`, tone: 'none' }
  }
  if (linked.length === able.length) return { label: able.length === 2 ? 'In both accounts' : 'In everyone’s accounts', tone: 'sync' }
  if (linked.length === 0) return { label: 'Not in anyone’s accounts yet', tone: 'none' }
  if (linked.length === 1) return { label: `Only in ${whose(linked[0])} accounts`, tone: 'partial' }
  return { label: `In ${linked.length} of ${able.length} accounts`, tone: 'partial' }
}

export interface PaymentSide extends AccountsSide {
  /** The user's own linked transaction (their side only). */
  transaction?: YourTransaction | null
  /** Open that person's page from their name. */
  onOpen?: () => void
}

/** A side as a popup line: "You" / their name, and their status (yours: which transaction). */
export function sideLine(key: string, side: PaymentSide, amount: number): RecordLine {
  return {
    key,
    name: side.you ? 'You' : side.name,
    meta: sideMeta(side, side.transaction),
    amount,
    missing: side.status !== 'in',
    onOpen: side.onOpen,
  }
}
