/**
 * Who owes whom, everywhere it shows (People, Groups, Home, invites): one
 * rule, so a balance reads the same on every screen. See components/Balance.
 */
export type BalanceTone = 'owed' | 'owe' | 'settled'

/** Whose balance it is, which decides the words. */
export type BalanceSubject =
  /** The user's own balance (in a group, overall): "You’re owed" / "You owe". */
  | 'you'
  /** Another person, from the user's side: "Owes you" / "You owe". */
  | 'person'
  /** A member of a group, towards the group: "Gets back" / "Owes". */
  | 'member'

/** The tone of a signed balance (+: owed to the user / the member), to the cent. */
export function balanceTone(net: number): BalanceTone {
  const cents = Math.round(net * 100)
  return cents > 0 ? 'owed' : cents < 0 ? 'owe' : 'settled'
}

const LABELS: Record<BalanceSubject, Record<BalanceTone, string>> = {
  you: { owed: 'You’re owed', owe: 'You owe', settled: 'Settled up' },
  person: { owed: 'Owes you', owe: 'You owe', settled: 'Settled up' },
  member: { owed: 'Gets back', owe: 'Owes', settled: 'Settled up' },
}

export function balanceLabel(tone: BalanceTone, subject: BalanceSubject): string {
  return LABELS[subject][tone]
}

/** A signed balance's status: its tone and the words for it. */
export function balanceStatus(net: number, subject: BalanceSubject): { tone: BalanceTone; label: string } {
  const tone = balanceTone(net)
  return { tone, label: balanceLabel(tone, subject) }
}

