/**
 * Other Frugal users for the demo, to try connected people by logging in as
 * either side (see docs/linked-people.md). Usernames come from the emails
 * (the profiles trigger): demo, riley, morgan.
 *
 * - Riley Chen is connected to the demo user (each links the other; the
 *   demo user's request was accepted). Riley split groceries for the cabin
 *   (120, the demo user's part 60) and concert tickets (90, part 45): both
 *   sync. The demo user e-transferred Riley 60 and recorded it (a payment,
 *   in the demo user's books); Riley recorded receiving it (a payment, in
 *   Riley's books). Both balances: the demo user owes Riley 45.
 * - Morgan Lee asked to connect with the demo user and is waiting: the demo
 *   user's Notifications have one request.
 * - The demo user hasn't opened Notifications since before Riley accepted,
 *   so they also start with new updates: Riley accepted, and Riley's two
 *   splits.
 *
 * Rows are inserted in each user's own tenant context — each side only
 * writes its own rows, as the app does.
 */
import { randomUUID } from 'node:crypto'
import { format, startOfMonth, subMonths } from 'date-fns'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, connectionRequests, contacts, profiles, transactionShares, transactions } from '../db/schema.js'

export const DEFAULT_FRIEND_EMAIL = 'riley@finai.test'
export const DEFAULT_REQUESTER_EMAIL = 'morgan@finai.test'
export const FRIEND_NAME = 'Riley Chen'
export const REQUESTER_NAME = 'Morgan Lee'

function dayInMonth(reference: Date, monthsAgo: number, day: number): string {
  const base = startOfMonth(subMonths(reference, monthsAgo))
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  const capped = monthsAgo === 0 ? Math.min(day, reference.getDate(), lastDay) : Math.min(day, lastDay)
  return format(new Date(base.getFullYear(), base.getMonth(), capped), 'yyyy-MM-dd')
}

interface SeedFriendsInput {
  db: Db
  demoUserId: string
  demoName: string
  /** The demo user's account the e-transfer to Riley leaves from. */
  demoAccountId: string
  friendUserId: string
  requesterUserId: string
  reference?: Date
}

export async function seedDemoFriends(input: SeedFriendsInput): Promise<void> {
  await seedConnectedFriend(input)
  await seedPendingRequest(input)
}

/** Riley, connected with the demo user, with two synced splits and a payment recorded on each side. */
export async function seedConnectedFriend({ db, demoUserId, demoName, demoAccountId, friendUserId, reference = new Date() }: Omit<SeedFriendsInput, 'requesterUserId'>): Promise<void> {
  const balanceAsOf = format(subMonths(reference, 13), 'yyyy-MM-dd')
  const friendAccountId = randomUUID()
  const groceries = { id: randomUUID(), date: dayInMonth(reference, 1, 8), amount: -120, description: 'Groceries for the cabin' }
  const received = { id: randomUUID(), date: dayInMonth(reference, 1, 20), amount: 60, description: `E-transfer from ${demoName}` }
  const tickets = { id: randomUUID(), date: dayInMonth(reference, 0, 2), amount: -90, description: 'Concert tickets' }
  const sent = { id: randomUUID(), date: dayInMonth(reference, 1, 19), amount: -60, description: 'E-transfer to Riley' }

  const requestedAt = new Date(`${dayInMonth(reference, 1, 1)}T12:00:00Z`)
  // The demo user asked Riley to connect; Riley accepted.
  const demoPaymentShareId = await runInTenantContext(db, demoUserId, async (tx) => {
    await tx.insert(connectionRequests).values({ fromUserId: demoUserId, toUserId: friendUserId, createdAt: requestedAt })
    // Last opened Notifications when asking: Riley's answer and splits are new.
    await tx.update(profiles).set({ notificationsSeenAt: requestedAt }).where(eq(profiles.id, demoUserId))
    await tx.insert(transactions).values({ ...sent, userId: demoUserId, amount: sent.amount.toFixed(2), currencyCode: 'USD', accountId: demoAccountId, sourceType: 'manual' })
    const [riley] = await tx.insert(contacts).values({ userId: demoUserId, displayName: 'Riley', linkedUserId: friendUserId }).returning()
    // Paying Riley back: a payment. It syncs to Riley, who recorded the same money too (below).
    const [share] = await tx.insert(transactionShares).values({ userId: demoUserId, transactionId: sent.id, contactId: riley.id, amount: '60', kind: 'payment' }).returning({ id: transactionShares.id })
    return share.id
  })

  await runInTenantContext(db, friendUserId, async (tx) => {
    await tx.update(profiles).set({ displayName: FRIEND_NAME }).where(eq(profiles.id, friendUserId))
    await tx
      .update(connectionRequests)
      .set({ status: 'accepted', respondedAt: new Date(`${dayInMonth(reference, 1, 2)}T12:00:00Z`) })
      .where(and(eq(connectionRequests.toUserId, friendUserId), eq(connectionRequests.fromUserId, demoUserId), eq(connectionRequests.status, 'pending')))
    await tx.insert(accounts).values({ id: friendAccountId, userId: friendUserId, name: 'Riley Checking', type: 'checking', institution: 'Chase', currencyCode: 'USD', startingBalance: '1800.00', balanceAsOf })
    await tx.insert(transactions).values(
      [groceries, received, tickets].map((t) => ({ ...t, userId: friendUserId, amount: t.amount.toFixed(2), currencyCode: 'USD', accountId: friendAccountId, sourceType: 'manual' as const })),
    )
    const [demoContact] = await tx.insert(contacts).values({ userId: friendUserId, displayName: demoName, linkedUserId: demoUserId }).returning()
    await tx.insert(transactionShares).values([
      // Recorded on the day (when they show up in the demo user's Notifications).
      { userId: friendUserId, transactionId: groceries.id, contactId: demoContact.id, amount: '60', kind: 'split', createdAt: new Date(`${groceries.date}T18:00:00Z`) },
      { userId: friendUserId, transactionId: tickets.id, contactId: demoContact.id, amount: '45', kind: 'split', createdAt: new Date(`${tickets.date}T18:00:00Z`) },
      // The same $60 from Riley's side, linked to the demo user's record: confirmed by both, counted once.
      {
        userId: friendUserId,
        transactionId: received.id,
        contactId: demoContact.id,
        amount: '-60',
        kind: 'payment',
        counterpartShareId: demoPaymentShareId,
        createdAt: new Date(`${received.date}T18:00:00Z`),
      },
    ])
  })
}

/** Morgan asked to connect with the demo user, who hasn't answered: a request waiting in the demo user's Notifications. */
export async function seedPendingRequest({ db, demoUserId, demoName, requesterUserId }: Pick<SeedFriendsInput, 'db' | 'demoUserId' | 'demoName' | 'requesterUserId'>): Promise<void> {
  await runInTenantContext(db, requesterUserId, async (tx) => {
    await tx.update(profiles).set({ displayName: REQUESTER_NAME }).where(eq(profiles.id, requesterUserId))
    await tx.insert(contacts).values({ userId: requesterUserId, displayName: demoName, linkedUserId: demoUserId })
    await tx.insert(connectionRequests).values({ fromUserId: requesterUserId, toUserId: demoUserId })
  })
}
