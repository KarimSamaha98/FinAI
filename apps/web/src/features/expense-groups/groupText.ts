import type { ExpenseGroupDetail, ExpenseGroupEntry, ExpenseGroupSummary, Money } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import type { BalanceTone } from '../../lib/balance'

/** Several amounts in different currencies: "€120.00 + US$15.00". */
export function moneyText(list: Money[]): string {
  if (list.length === 0) return ''
  return list.map((m) => formatCurrency(Math.abs(m.amount), m.currencyCode)).join(' + ')
}

export type GroupMembers = ExpenseGroupDetail['members']

/** A member's name from the user's side: "You" for the user. */
export function memberName(members: GroupMembers, memberId: string | null, capital = true): string {
  const member = members.find((m) => m.id === memberId)
  if (!member) return 'Someone'
  return member.isYou ? (capital ? 'You' : 'you') : member.displayName
}

/** An entry's subline: "Paid by Sam · for everyone", "You paid Sam back". */
export function entrySubline(entry: ExpenseGroupEntry, members: GroupMembers): string {
  const payer = memberName(members, entry.paidBy)
  if (entry.kind === 'payment') {
    const to = memberName(members, entry.parts[0]?.memberId ?? null, false)
    return `${payer} paid ${to}`
  }
  const forWhom =
    entry.parts.length === members.length ? 'for everyone' : `for ${entry.parts.map((p) => memberName(members, p.memberId, false)).join(', ')}`
  return `Paid by ${payer === 'You' ? 'you' : payer} · ${forWhom}`
}

/**
 * What an entry means for the user: a pill's words and tone, and the amount
 * (+: the group owes them more). "You lent" €645, "You borrowed" €45,
 * "You received" €50. Null when they're not on it.
 */
export function entryForYou(entry: ExpenseGroupEntry, members: GroupMembers): { label: string; tone: BalanceTone; amount: number | null } | null {
  const me = members.find((m) => m.isYou)?.id
  if (!me) return null
  const paid = entry.paidBy === me ? entry.amount : 0
  const mine = entry.parts.filter((p) => p.memberId === me).reduce((s, p) => s + p.amount, 0)
  const effect = Math.round((paid - mine) * 100) / 100
  if (entry.kind === 'payment') {
    // A payment only squares things up: neither good nor bad news.
    if (effect > 0) return { label: 'You paid', tone: 'settled', amount: effect }
    if (effect < 0) return { label: 'You received', tone: 'settled', amount: -effect }
    return null
  }
  if (effect > 0) return { label: 'You lent', tone: 'owed', amount: effect }
  if (effect < 0) return { label: 'You borrowed', tone: 'owe', amount: -effect }
  return paid || mine ? { label: 'Your own part', tone: 'settled', amount: null } : null
}

/** A group's join link: /join/<token> on this site. */
export function groupJoinUrl(token: string): string {
  return `${window.location.origin}/join/${token}`
}

/** The words sent with a group's link. */
export function groupInviteMessage(groupName: string): string {
  return `I’m keeping track of what we spend for ${groupName} on Frugal. Join to add your expenses and see who owes what:`
}

/** "With Riley, Sam" / "Just you so far". */
export function groupMembersLine(group: Pick<ExpenseGroupSummary, 'otherNames'>): string {
  return group.otherNames.length ? `With ${group.otherNames.join(', ')}` : 'Just you so far'
}

