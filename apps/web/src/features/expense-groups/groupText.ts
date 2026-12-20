import type { ExpenseGroupDetail, ExpenseGroupEntry, Money } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'
import type { PersonStatusTone } from '../people/peopleText'

/** Several amounts in different currencies: "€120.00 + US$15.00". */
export function moneyText(list: Money[]): string {
  if (list.length === 0) return ''
  return list.map((m) => formatCurrency(Math.abs(m.amount), m.currencyCode)).join(' + ')
}

/** The user's (or a member's) standing in a group, from their net in the home currency. */
export function groupStatus(net: number, you = true): { label: string; tone: PersonStatusTone } {
  if (Math.round(net * 100) > 0) return { label: you ? 'You’re owed' : 'Is owed', tone: 'owed' }
  if (Math.round(net * 100) < 0) return { label: you ? 'You owe' : 'Owes', tone: 'owe' }
  return { label: 'Settled up', tone: 'settled' }
}

/** A member's net in words, per currency: "gets back €40.00", "owes €12.50", "settled up". */
export function memberNetText(net: Money[]): string {
  if (net.length === 0) return 'Settled up'
  return net.map((m) => `${m.amount > 0 ? 'gets back' : 'owes'} ${formatCurrency(Math.abs(m.amount), m.currencyCode)}`).join(' · ')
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
 * What an entry means for the user, signed (+: the group owes them more):
 * "You lent €60.00" / "You borrowed €30.00" / "not involved".
 */
export function entryForYou(entry: ExpenseGroupEntry, members: GroupMembers): { text: string; tone: PersonStatusTone | 'none' } {
  const me = members.find((m) => m.isYou)?.id
  if (!me) return { text: '', tone: 'none' }
  const paid = entry.paidBy === me ? entry.amount : 0
  const mine = entry.parts.filter((p) => p.memberId === me).reduce((s, p) => s + p.amount, 0)
  const effect = Math.round((paid - mine) * 100) / 100
  if (entry.kind === 'payment') {
    // A payment only squares things up: neither good nor bad news.
    if (effect > 0) return { text: `You paid ${formatCurrency(effect, entry.currencyCode)}`, tone: 'settled' }
    if (effect < 0) return { text: `You received ${formatCurrency(-effect, entry.currencyCode)}`, tone: 'settled' }
    return { text: 'Not involved', tone: 'none' }
  }
  if (effect > 0) return { text: `You lent ${formatCurrency(effect, entry.currencyCode)}`, tone: 'owed' }
  if (effect < 0) return { text: `You borrowed ${formatCurrency(-effect, entry.currencyCode)}`, tone: 'owe' }
  return paid || mine ? { text: 'Your own part', tone: 'settled' } : { text: 'Not involved', tone: 'none' }
}

/** A group's join link: /join/<token> on this site. */
export function groupJoinUrl(token: string): string {
  return `${window.location.origin}/join/${token}`
}

/** The words sent with a group's link. */
export function groupInviteMessage(groupName: string): string {
  return `I’m keeping track of what we spend for ${groupName} on Frugal. Join to add your expenses and see who owes what:`
}
