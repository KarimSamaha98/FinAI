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
 * The summary, on **every** record in Shared, the same labels for a person
 * and a group. A payment counts both sides; a cost only whoever paid it
 * (only the payer can put a transaction behind it).
 * - everyone who can link has: "In both accounts" ("In everyone’s
 *   accounts" with three or more); a cost: "In your accounts" / "In Priya’s
 *   accounts";
 * - only one has: "Only in your accounts" / "Only in Sam’s accounts";
 * - no one has (or no one on it can, everyone just a name): "Not in
 *   anyone’s accounts yet".
 * Someone not on Frugal can't link, so they never hold it back (with them,
 * your transaction alone makes a payment "In both accounts"). The tone is
 * the state at a glance: `sync`, `partial`, `none`.
 */
export type AccountsTone = 'sync' | 'partial' | 'none'

export function accountsSummary(sides: AccountsSide[]): { label: string; tone: AccountsTone } {
  const able = sides.filter((s) => s.status !== 'off-frugal')
  const linked = able.filter((s) => s.status === 'in')
  const whose = (s: AccountsSide) => (s.you ? 'your' : `${s.name}’s`)
  if (linked.length === 0) return { label: 'Not in anyone’s accounts yet', tone: 'none' }
  if (linked.length === able.length) {
    const label = sides.length === 1 ? `In ${whose(sides[0])} accounts` : sides.length === 2 ? 'In both accounts' : 'In everyone’s accounts'
    return { label, tone: 'sync' }
  }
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

/** Whether the user can still put their own transaction behind it: they're on it, and theirs isn't linked yet. */
export function canLink(sides: AccountsSide[]): boolean {
  return sides.some((s) => s.you && s.status === 'not-yet')
}
