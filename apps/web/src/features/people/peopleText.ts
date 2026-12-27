import type { ContactLink } from 'shared-types'
import { formatCurrency } from '../../lib/formatCurrency'

/** A linked person's connection, for their page: a short badge, and a line only when something isn't in sync. */
export function linkStatusText(link: ContactLink, name: string): { badge: string; note: string | null } {
  switch (link.status) {
    case 'connected':
      return { badge: 'Connected', note: null }
    case 'pending':
      return { badge: 'Request sent', note: `Waiting for ${name} to accept. Until then, only you see what you record here.` }
    case 'declined':
      return { badge: 'Declined', note: `${name} declined. Only you see what you record here.` }
    case 'disconnected':
      return { badge: 'Not connected', note: `${name} isn’t connected anymore. Only you see what you record here.` }
  }
}

/** A name to suggest from what was typed in the Frugal user search: not an email or a @username. */
export function nameHint(query: string): string {
  const q = query.trim()
  return q.includes('@') ? '' : q
}

/** A balance with a named person as a sentence: "Sam owes you $5.00", "you owe Sam $5.00", "you're settled up with Sam". */
export function balanceWith(name: string, amount: number, currencyCode: string): string {
  if (amount > 0) return `${name} owes you ${formatCurrency(amount, currencyCode)}`
  if (amount < 0) return `you owe ${name} ${formatCurrency(-amount, currencyCode)}`
  return `you’re settled up with ${name}`
}
