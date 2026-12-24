import type { ExpenseGroupDetail, ExpenseGroupEntry, ExpenseGroupSummary, Money } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'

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

/** A payment as a sentence from the user's side: "Priya paid you", "You paid Sam". */
export function paymentTitle(entry: ExpenseGroupEntry, members: GroupMembers): string {
  return `${memberName(members, entry.paidBy)} paid ${memberName(members, entry.parts[0]?.memberId ?? null, false)}`
}

/** A group's join link: /join/<token> on this site. */
export function groupJoinUrl(token: string): string {
  return `${window.location.origin}/join/${token}`
}

/** The words sent with a group's link. */
export function groupInviteMessage(groupName: string): string {
  return `I’m keeping track of what we spend for ${groupName} on Frugal. Join to add what you paid and see who owes what:`
}

/** "With Riley, Sam" / "Just you so far". */
export function groupMembersLine(group: Pick<ExpenseGroupSummary, 'otherNames'>): string {
  return group.otherNames.length ? `With ${group.otherNames.join(', ')}` : 'Just you so far'
}

