/**
 * An invite the person started joining from but hasn't redeemed yet: kept
 * across the sign-up → confirm email → log in round trip, so wherever they
 * end up signed in, the app takes them back to /invite/<token> to finish.
 */
const KEY = 'frugal.pendingInvite'

export function pendingInviteToken(): string | null {
  try {
    return window.localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function rememberPendingInvite(token: string): void {
  try {
    window.localStorage.setItem(KEY, token)
  } catch {
    // Private mode: the invite page still redeems it straight after sign-up.
  }
}

export function forgetPendingInvite(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Nothing to forget.
  }
}

/** The link to share: /invite/<token> on this site. */
export function inviteUrl(token: string): string {
  return `${window.location.origin}/invite/${token}`
}

/**
 * The words that go with a shared invite link: what was split (when there's
 * one cost to point at) and why to open it.
 */
export function inviteMessage(cost?: { description: string; part: string }): string {
  return cost
    ? `I split “${cost.description}” with you on Frugal (your part is ${cost.part}). Open the link to see it and keep track of who owes what:`
    : 'I’m keeping track of the costs we share on Frugal. Open the link to see them and keep track of who owes what:'
}
