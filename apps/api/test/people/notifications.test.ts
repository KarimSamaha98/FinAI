import { describe, expect, it } from 'vitest'
import { pickUpdates } from '../../src/modules/people/notifications.js'

/** n updates newest first; the first `unseen` are new. */
const updates = (n: number, unseen = 0) => Array.from({ length: n }, (_, i) => ({ id: i, seen: i >= unseen }))
const ids = (list: { id: number }[]) => list.map((u) => u.id)

describe('pickUpdates', () => {
  it('first page: seen updates up to a page, and says there are more', () => {
    const { listed, hasMore } = pickUpdates(updates(25), false, 20)
    expect(ids(listed)).toEqual(ids(updates(20)))
    expect(hasMore).toBe(true)
  })

  it('first page: every new update, even past a page', () => {
    const { listed, hasMore } = pickUpdates(updates(30, 25), false, 20)
    expect(listed).toHaveLength(25)
    expect(hasMore).toBe(true)
  })

  it('first page: a contiguous run up to the oldest new update (a seen one newer than it stays)', () => {
    // A request the user accepted is always seen, and can be newer than new ones.
    const list = [{ id: 0, seen: false }, { id: 1, seen: true }, { id: 2, seen: false }, { id: 3, seen: true }]
    expect(ids(pickUpdates(list, false, 1).listed)).toEqual([0, 1, 2])
  })

  it('first page: nothing more when everything fits', () => {
    expect(pickUpdates(updates(5, 2), false, 20)).toEqual({ listed: updates(5, 2), hasMore: false })
  })

  it('older pages: one page, new or not', () => {
    const { listed, hasMore } = pickUpdates(updates(21, 21), true, 20)
    expect(listed).toHaveLength(20)
    expect(hasMore).toBe(true)
    expect(pickUpdates(updates(20), true, 20).hasMore).toBe(false)
  })
})
