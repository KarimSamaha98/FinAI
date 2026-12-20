import type { ContactLink, LinkedPaymentItem, PersonSummary } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'

export type PersonStatusTone = 'owed' | 'owe' | 'settled'

/** One status per person: they owe the user, the user owes them, or settled up. */
export function personStatus(person: Pick<PersonSummary, 'net'>): { label: string; tone: PersonStatusTone } {
  if (person.net > 0) return { label: 'Owes you', tone: 'owed' }
  if (person.net < 0) return { label: 'You owe', tone: 'owe' }
  return { label: 'Settled up', tone: 'settled' }
}

/** A signed balance in words: "owes you $5.00", "you owe $5.00", "settled". */
export function balanceText(amount: number, currencyCode: string): string {
  if (amount > 0) return `owes you ${formatCurrency(amount, currencyCode)}`
  if (amount < 0) return `you owe ${formatCurrency(-amount, currencyCode)}`
  return 'settled'
}

/** "In USD: owes you $29.00 · In CAD: you owe $14.11" — only when more than the home currency is involved. */
export function balancesDetail(person: PersonSummary): string | null {
  const { balances, homeCurrencyCode } = person
  if (balances.length === 0 || (balances.length === 1 && balances[0].currencyCode === homeCurrencyCode)) return null
  return balances.map((b) => `In ${b.currencyCode}: ${balanceText(b.amount, b.currencyCode)}`).join(' · ')
}

/** A linked person's connection, for their page: a short badge and one sentence on what's in sync. */
export function linkStatusText(link: ContactLink, name: string): { badge: string; note: string } {
  switch (link.status) {
    case 'connected':
      return {
        badge: 'Connected',
        note: `Costs and paybacks either of you record show for both of you, so your balances agree. A payback is confirmed once you each have a transaction for it.`,
      }
    case 'pending':
      return { badge: 'Request sent', note: `Waiting for ${name} to accept. You can split costs with them meanwhile; they’ll be in sync once ${name} accepts.` }
    case 'declined':
      return { badge: 'Declined', note: `${name} declined your request. Nothing here is in sync.` }
    case 'disconnected':
      return { badge: 'Not connected', note: `${name} isn’t connected with you anymore. Nothing here is in sync.` }
  }
}

/** A name to suggest from what was typed in the Frugal user search: not an email or a @username. */
export function nameHint(query: string): string {
  const q = query.trim()
  return q.includes('@') ? '' : q
}

/** "Sam paid you back US$40.00" / "You paid Sam back US$40.00": which way the money went, from the user's side. */
export function paymentSentence(item: Pick<LinkedPaymentItem, 'transactionAmount' | 'currencyCode'>, name: string): string {
  const amount = formatCurrency(Math.abs(item.transactionAmount), item.currencyCode)
  // Their money out is them paying the user; their money in is the user paying them.
  return item.transactionAmount < 0 ? `${name} paid you ${amount}` : `You paid ${name} ${amount}`
}

/** A balance with a named person as a sentence: "Sam owes you $5.00", "you owe Sam $5.00", "you're settled up with Sam". */
export function balanceWith(name: string, amount: number, currencyCode: string): string {
  if (amount > 0) return `${name} owes you ${formatCurrency(amount, currencyCode)}`
  if (amount < 0) return `you owe ${name} ${formatCurrency(-amount, currencyCode)}`
  return `you’re settled up with ${name}`
}

/** "Alex paid you back" / "You paid Alex back": the same sentence for both people, from each one's side. */
export function paybackTitle(theyPaid: boolean, name: string): string {
  return theyPaid ? `${name} paid you back` : `You paid ${name} back`
}

/** Confirmed by both / Only you recorded it / Only Alex recorded it (connected people only). */
export function paybackStatus(connected: boolean, you: boolean, them: boolean, name: string): string | null {
  if (!connected) return null
  if (you && them) return 'Confirmed by both'
  return you ? 'Only you recorded it' : `Only ${name} recorded it`
}

/** The other side's row when they're not connected, or haven't recorded it. */
export function missingThem(connected: boolean): { meta: string; amount: null } {
  return connected ? { meta: 'Not recorded yet', amount: null } : { meta: 'Not on Frugal: only your record counts', amount: null }
}
