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
 * writes its own rows, as the app does. Riley and the demo user share one
 * ledger (a two-member expense group, made when Riley first records in it);
 * the payback is one entry recorded by the demo user, with both people's
 * transactions linked.
 */
import { randomUUID } from 'node:crypto'
import { format, startOfMonth, subMonths } from 'date-fns'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, connectionRequests, contacts, expenseGroupLinks, profiles, transactions } from '../db/schema.js'
import { entryForShare, paymentDraft } from '../modules/people/direct-ledger.js'
import { ensureDirectLedger, insertDirectEntry, loadDirectLedgers } from '../modules/people/people-store.js'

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
  const rileyContactId = await runInTenantContext(db, demoUserId, async (tx) => {
    await tx.insert(connectionRequests).values({ fromUserId: demoUserId, toUserId: friendUserId, createdAt: requestedAt })
    // Last opened Notifications when asking: Riley's answer and splits are new.
    await tx.update(profiles).set({ notificationsSeenAt: requestedAt }).where(eq(profiles.id, demoUserId))
    await tx.insert(transactions).values({ ...sent, userId: demoUserId, amount: sent.amount.toFixed(2), currencyCode: 'USD', accountId: demoAccountId, sourceType: 'manual' })
    const [riley] = await tx.insert(contacts).values({ userId: demoUserId, displayName: 'Riley', linkedUserId: friendUserId }).returning()
    return riley.id
  })

  // Riley accepts (links the demo user back: one shared ledger) and splits two costs with the demo user.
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
    await ensureDirectLedger(tx, demoContact.id)
    const [direct] = await loadDirectLedgers(tx, friendUserId, demoContact.id)
    // Recorded on the day (when they show up in the demo user's Notifications).
    for (const [t, part] of [[groceries, 60], [tickets, 45]] as const) {
      await insertDirectEntry(tx, friendUserId, direct, entryForShare({ kind: 'split', transactionAmount: t.amount, share: part }), {
        date: t.date,
        description: t.description,
        currencyCode: 'USD',
        transactionId: t.id,
        createdAt: new Date(`${t.date}T18:00:00Z`),
      })
    }
  })

  // The demo user records paying Riley back, with their e-transfer linked…
  const paymentId = await runInTenantContext(db, demoUserId, async (tx) => {
    const [direct] = await loadDirectLedgers(tx, demoUserId, rileyContactId)
    return insertDirectEntry(tx, demoUserId, direct, paymentDraft(false, 60), { date: sent.date, description: sent.description, currencyCode: 'USD', transactionId: sent.id })
  })
  // …and Riley links the $60 they received to it: confirmed by both, counted once.
  await runInTenantContext(db, friendUserId, async (tx) => {
    await tx.insert(expenseGroupLinks).values({ userId: friendUserId, entryId: paymentId, transactionId: received.id })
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
