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
