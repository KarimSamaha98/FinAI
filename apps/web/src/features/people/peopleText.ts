import type { ContactLink, PersonSummary } from 'shared-types'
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
        note: `Costs either of you split with the other show for both of you, marked In sync. Reimbursements are each person’s own: mark the ones you send or receive yourself.`,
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
