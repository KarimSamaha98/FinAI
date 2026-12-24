/** How many updates a page of Notifications lists (the first page may list more: every new one). */
export const NOTIFICATIONS_PAGE_SIZE = 20

/**
 * Which updates a page lists, from the candidates sorted newest first.
 *
 * - First page (`older` false): every new (unseen) update, then seen ones up
 *   to `pageSize` in all — always a contiguous newest-first run, so "Show
 *   more" (strictly older than the last one listed) never skips anything.
 * - Older pages: the first `pageSize`.
 *
 * `hasMore`: candidates are left past the page.
 */
export function pickUpdates<T extends { seen: boolean }>(sorted: T[], older: boolean, pageSize = NOTIFICATIONS_PAGE_SIZE): { listed: T[]; hasMore: boolean } {
  let count = pageSize
  if (!older) {
    let lastUnseen = -1
    sorted.forEach((u, i) => {
      if (!u.seen) lastUnseen = i
    })
    count = Math.max(pageSize, lastUnseen + 1)
  }
  return { listed: sorted.slice(0, count), hasMore: sorted.length > count }
}
