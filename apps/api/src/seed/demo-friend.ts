/**
 * A second Frugal user for the demo: Riley, linked to the demo user (each
 * has the other as a person), so linked people can be tried by logging in as
 * either. See docs/linked-people.md.
 *
 * Riley's side: groceries for the cabin (120, the demo user's share 60),
 * concert tickets (90, share 45), and the demo user's 60 e-transfer received
 * (shared wholly with the demo user). The demo user's side: the same 60
 * e-transfer sent, shared wholly with Riley and paired with Riley's record
 * (counterpart_share_id), so it counts once. Balance: the demo user owes
 * Riley 60 + 45 − 60 = 45; Riley sees the demo user owing them 45.
 *
 * Rows are inserted directly in each user's own tenant context (each side
 * only writes its own rows, as the app does); the link-back function isn't
 * needed because both contacts are created here.
 */
import { randomUUID } from 'node:crypto'
import { format, startOfMonth, subMonths } from 'date-fns'
import { eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, contacts, profiles, transactionShares, transactions } from '../db/schema.js'

export const DEFAULT_FRIEND_EMAIL = 'riley@finai.test'
export const FRIEND_NAME = 'Riley Chen'

function dayInMonth(reference: Date, monthsAgo: number, day: number): string {
  const base = startOfMonth(subMonths(reference, monthsAgo))
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const capped = monthsAgo === 0 ? Math.min(day, reference.getDate(), lastDay) : Math.min(day, lastDay)
  return format(new Date(base.getFullYear(), base.getMonth(), capped), 'yyyy-MM-dd')
}

interface SeedFriendInput {
  db: Db
  friendUserId: string
  demoUserId: string
  demoName: string
  /** The demo user's account the e-transfer to Riley leaves from. */
  demoAccountId: string
  reference?: Date
}

export async function seedLinkedFriend({ db, friendUserId, demoUserId, demoName, demoAccountId, reference = new Date() }: SeedFriendInput): Promise<void> {
  const balanceAsOf = format(subMonths(reference, 13), 'yyyy-MM-dd')
  const friendAccountId = randomUUID()
  const groceries = { id: randomUUID(), date: dayInMonth(reference, 1, 8), amount: -120, description: 'Groceries for the cabin' }
  const received = { id: randomUUID(), date: dayInMonth(reference, 1, 20), amount: 60, description: `E-transfer from ${demoName}` }
  const tickets = { id: randomUUID(), date: dayInMonth(reference, 0, 2), amount: -90, description: 'Concert tickets' }
  const receivedShareId = randomUUID()

  await runInTenantContext(db, friendUserId, async (tx) => {
    await tx.update(profiles).set({ displayName: FRIEND_NAME }).where(eq(profiles.id, friendUserId))
    await tx.insert(accounts).values({ id: friendAccountId, userId: friendUserId, name: 'Riley Checking', type: 'checking', institution: 'Chase', currencyCode: 'USD', startingBalance: '1800.00', balanceAsOf })
    await tx.insert(transactions).values(
      [groceries, received, tickets].map((t) => ({ ...t, userId: friendUserId, amount: t.amount.toFixed(2), currencyCode: 'USD', accountId: friendAccountId, sourceType: 'manual' as const })),
    )
    const [demoContact] = await tx.insert(contacts).values({ userId: friendUserId, displayName: demoName, linkedUserId: demoUserId }).returning()
    await tx.insert(transactionShares).values([
      { userId: friendUserId, transactionId: groceries.id, contactId: demoContact.id, amount: '60' },
      { userId: friendUserId, transactionId: tickets.id, contactId: demoContact.id, amount: '45' },
      { id: receivedShareId, userId: friendUserId, transactionId: received.id, contactId: demoContact.id, amount: '-60' },
    ])
  })

  const sent = { id: randomUUID(), date: dayInMonth(reference, 1, 19), amount: -60, description: 'E-transfer to Riley' }
  await runInTenantContext(db, demoUserId, async (tx) => {
    await tx.insert(transactions).values({ ...sent, userId: demoUserId, amount: sent.amount.toFixed(2), currencyCode: 'USD', accountId: demoAccountId, sourceType: 'manual' })
    const [riley] = await tx.insert(contacts).values({ userId: demoUserId, displayName: 'Riley', linkedUserId: friendUserId }).returning()
    // The same payment Riley recorded as received: paired, so it counts once.
    await tx.insert(transactionShares).values({ userId: demoUserId, transactionId: sent.id, contactId: riley.id, amount: '60', counterpartShareId: receivedShareId })
  })
}
