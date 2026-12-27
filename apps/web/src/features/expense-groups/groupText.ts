import type { ExpenseGroupDetail, ExpenseGroupEntry, ExpenseGroupSummary, Money } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import type { PaymentSide } from '../shared/accountsStatus'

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


/** A member's side of an entry: whether it's in their accounts (yours: which transaction), or they're not on Frugal. */
export function entrySide(group: Pick<ExpenseGroupDetail, 'members'>, entry: ExpenseGroupEntry, memberId: string | null): PaymentSide {
  const member = group.members.find((m) => m.id === memberId)
  if (member?.isYou) return { name: 'You', you: true, status: entry.yourTransactionId ? 'in' : 'not-yet', transaction: entry.yourTransaction }
  return { name: member?.displayName ?? 'Someone', you: false, status: !member?.onFrugal ? 'off-frugal' : memberId && entry.inAccountsOf.includes(memberId) ? 'in' : 'not-yet' }
}

/**
 * Who the AccountsCue is about, on the entry's card and in its popup: both
 * sides of a payment; for a cost, only you, when you paid it (it's the only
 * side you can do anything about). Undefined: no cue.
 */
export function entrySides(group: Pick<ExpenseGroupDetail, 'members'>, entry: ExpenseGroupEntry): PaymentSide[] | undefined {
  if (entry.kind === 'payment') return [entrySide(group, entry, entry.paidBy), entrySide(group, entry, entry.parts[0]?.memberId ?? null)]
  const payer = entrySide(group, entry, entry.paidBy)
  return payer.you ? [payer] : undefined
}
