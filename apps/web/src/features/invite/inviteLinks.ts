import { formatCurrency } from '../../lib/formatCurrency'

/** Invite links: the URL to share and the message that goes with it. */

/** The link to share: /invite/<token> on this site. */
export function inviteUrl(token: string): string {
  return `${window.location.origin}/invite/${token}`
}

export interface InviteMessageInput {
  /** What the user calls them (the greeting uses the first name). */
  name: string
  /** A cost just split with them: named in the message with their part. */
  cost?: { description: string; total: number; part: number; currencyCode: string }
  /** The balance with them in the user's home currency (+ they owe the user), when there's no single cost to point at. */
  balance?: { amount: number; currencyCode: string }
}

/**
 * The words sent with an invite link (the link goes last). Personal and
 * concrete: who it's for, what was split or what's owed, and why to open it.
 *
 *   Hi Sam, I split Dinner at Lucia (US$90.00) with you on Frugal. Your part
 *   is US$30.00. Open the link to see it and keep track together:
 */
export function inviteMessage({ name, cost, balance }: InviteMessageInput): string {
  const first = name.trim().split(/\s+/)[0] || name
  const hi = `Hi ${first},`
  if (cost) {
    const what = cost.description.trim() || 'a cost'
    return `${hi} I split ${what} (${formatCurrency(Math.abs(cost.total), cost.currencyCode)}) with you on Frugal. Your part is ${formatCurrency(Math.abs(cost.part), cost.currencyCode)}. Open the link to see it and keep track together:`
  }
  if (balance && Math.round(balance.amount * 100) !== 0) {
    const amount = formatCurrency(Math.abs(balance.amount), balance.currencyCode)
    const owed = balance.amount > 0 ? `You owe me ${amount} so far.` : `I owe you ${amount} so far.`
    return `${hi} I’m keeping track of what we share on Frugal. ${owed} Open the link to see the details and keep track together:`
  }
  return `${hi} I’m keeping track of what we share on Frugal. Open the link to see it and keep track together:`
}
