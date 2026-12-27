/**
 * A group for the demo (see docs/expense-groups.md): "Lisbon trip", in EUR,
 * with the demo user, Riley (connected, so Riley sees it too) and two people
 * not on Frugal yet (Sam and Priya, who could join with the group's link).
 *
 * - The demo user paid the apartment (€860, four ways) and recorded Sam's
 *   airport taxi (€60, Sam and the demo user).
 * - Riley recorded the fado dinner they paid (€180, four ways) and, two
 *   days ago, paying the demo user back €40 in cash, in Riley's own tenant
 *   context: each user writes their own entries. Both are dated when they
 *   happened, after the demo user last opened Notifications, so they're
 *   new updates there ("Riley Chen added Fado dinner to Lisbon trip",
 *   "Riley Chen paid you back €40.00 in Lisbon trip").
 * - The demo user recorded Priya paying them back €100 in cash.
 *
 * Nets (paid − parts): the demo user +430 (860 − 215 − 30 − 45 − 100 − 40),
 * Riley −40 (180 + 40 − 215 − 45), Sam −230, Priya −160.
 */
import { format, subDays } from 'date-fns'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { expenseGroupEntries, expenseGroupEntryParts, expenseGroupMembers, expenseGroups } from '../db/schema.js'

interface SeedGroupInput {
  db: Db
  demoUserId: string
  demoName: string
  /** Riley: must already be connected with the demo user (a Frugal member can only be added by someone connected with them). */
  friendUserId: string
  friendName: string
  reference?: Date
}

const day = (reference: Date, daysAgo: number) => format(subDays(reference, daysAgo), 'yyyy-MM-dd')

/** Whether the demo user is in the Lisbon trip already (seeding is idempotent). People's ledgers are expense groups too, so match the group by name. */
export async function demoHasGroup(db: Db, demoUserId: string): Promise<boolean> {
  return runInTenantContext(db, demoUserId, async (tx) => {
    const [row] = await tx
      .select({ id: expenseGroupMembers.id })
      .from(expenseGroupMembers)
      .innerJoin(expenseGroups, eq(expenseGroups.id, expenseGroupMembers.groupId))
      .where(and(eq(expenseGroupMembers.userId, demoUserId), eq(expenseGroups.name, 'Lisbon trip')))
      .limit(1)
    return !!row
  })
}

export async function seedDemoGroup({ db, demoUserId, demoName, friendUserId, friendName, reference = new Date() }: SeedGroupInput): Promise<void> {
  const ids = await runInTenantContext(db, demoUserId, async (tx) => {
    const [group] = await tx.insert(expenseGroups).values({ name: 'Lisbon trip', currencyCode: 'EUR', createdBy: demoUserId }).returning()
    const [demo] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: demoName, userId: demoUserId, addedBy: demoUserId }).returning()
    const [riley] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: friendName, userId: friendUserId, addedBy: demoUserId }).returning()
    const [sam] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: 'Sam', addedBy: demoUserId }).returning()
    const [priya] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: 'Priya', addedBy: demoUserId }).returning()
    const everyone = [demo.id, riley.id, sam.id, priya.id]

    const entry = async (kind: 'cost' | 'payment', daysAgo: number, description: string, amount: number, paidBy: string, parts: [string, number][]) => {
      const [row] = await tx
        .insert(expenseGroupEntries)
        .values({ groupId: group.id, kind, date: day(reference, daysAgo), description, currencyCode: 'EUR', amount: amount.toFixed(2), paidBy, recordedBy: demoUserId })
        .returning()
      await tx.insert(expenseGroupEntryParts).values(parts.map(([memberId, a]) => ({ entryId: row.id, memberId, amount: a.toFixed(2) })))
    }
    await entry('cost', 12, 'Apartment', 860, demo.id, everyone.map((m) => [m, 215]))
    await entry('cost', 12, 'Airport taxi', 60, sam.id, [
      [sam.id, 30],
      [demo.id, 30],
    ])
    await entry('payment', 4, 'Cash', 100, priya.id, [[demo.id, 100]])
    return { groupId: group.id, demo: demo.id, riley: riley.id, everyone }
  })

  // Riley's own entries, recorded by Riley on the day (Notifications dates them by when they were recorded).
  const recordedAt = (daysAgo: number) => new Date(`${day(reference, daysAgo)}T19:00:00Z`)
  await runInTenantContext(db, friendUserId, async (tx) => {
    const [dinner] = await tx
      .insert(expenseGroupEntries)
      .values({ groupId: ids.groupId, kind: 'cost', date: day(reference, 10), description: 'Fado dinner', currencyCode: 'EUR', amount: '180.00', paidBy: ids.riley, recordedBy: friendUserId, createdAt: recordedAt(10), updatedAt: recordedAt(10) })
      .returning()
    await tx.insert(expenseGroupEntryParts).values(ids.everyone.map((memberId) => ({ entryId: dinner.id, memberId, amount: '45.00' })))
    const [payback] = await tx
      .insert(expenseGroupEntries)
      .values({ groupId: ids.groupId, kind: 'payment', date: day(reference, 2), description: 'Cash', currencyCode: 'EUR', amount: '40.00', paidBy: ids.riley, recordedBy: friendUserId, createdAt: recordedAt(2), updatedAt: recordedAt(2) })
      .returning()
    await tx.insert(expenseGroupEntryParts).values({ entryId: payback.id, memberId: ids.demo, amount: '40.00' })
  })
}
