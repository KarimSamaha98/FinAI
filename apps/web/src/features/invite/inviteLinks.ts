/** Invite links: the URL to share and the words that go with it. */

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
