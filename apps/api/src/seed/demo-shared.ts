/**
 * Transactions to try the Shared… workflows on (right-click → Shared…): each
 * one is a reimbursement or a split that's either **already recorded** in
 * Shared without the demo user's transaction (Shared… suggests linking it)
 * or **not recorded yet** (Shared… offers the people or group to record it
 * with). All dated in the last two weeks, so they're in Transactions'
 * default range (this month) or one step back.
 *
 * A second group, "Ski cabin" (USD), with Riley (connected) and Taylor (just
 * a name): Riley rented the cabin ($600, three ways, recorded by Riley); the
 * demo user bought groceries ($90, three ways) and recorded Taylor's lift
 * tickets ($150, Taylor and the demo user) and paying Taylor back $75, both
 * without a transaction. Nets: the demo user −140 (165 − 305), Riley +370,
 * Taylor −230.
 *
 * | Transaction (account)                 | Shared… shows                                                     |
 * |---------------------------------------|-------------------------------------------------------------------|
 * | Whole Foods — cabin −90 (Visa)        | Split → Already recorded: Groceries, Ski cabin                    |
 * | Venmo — Taylor −75 (Checking)         | Pay back → Already recorded: you paid Taylor, Ski cabin           |
 * | Zelle — Riley, ski cabin −140 (Chk)   | Pay back → new: Ski cabin (you owe $140), or Riley (you owe $45)  |
 * | E-transfer to Riley −45 (Checking)    | Pay back → new: Riley (you owe $45)                               |
 * | E-transfer from Jordan +25 (Checking) | Already recorded: Jordan paid you (recorded by you, no transaction)|
 * | E-transfer from Jordan +15 (Checking) | New payback: Jordan (owes you $15 after the $25)                  |
 * | Cash from Riley +€40 (EUR wallet)     | Already recorded: Riley paid you, Lisbon trip (recorded by Riley) |
 * | Cash from Priya +€100 (EUR wallet)    | Already recorded: Priya paid you, Lisbon trip (recorded by you)   |
 * | Cash from Sam +€50 (EUR wallet)       | New payback: Lisbon trip (owes you €430), Sam suggested           |
 *
 * Needs the demo dataset (its accounts, categories and Jordan), Riley
 * connected (demo-friend.ts) and the Lisbon trip (demo-group.ts). Idempotent:
 * skipped when the demo user is in a group called "Ski cabin" already.
 */
import { randomUUID } from 'node:crypto'
import { format, subDays } from 'date-fns'
import { and, eq } from 'drizzle-orm'
import type { Db } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, categories, contacts, expenseGroupEntries, expenseGroupEntryParts, expenseGroupMembers, expenseGroups, transactions } from '../db/schema.js'
import { paymentDraft } from '../modules/people/direct-ledger.js'
import { ensureDirectLedger, insertDirectEntry, loadDirectLedgers } from '../modules/people/people-store.js'

export const SHARED_DEMO_GROUP = 'Ski cabin'

interface SeedSharedInput {
  db: Db
  demoUserId: string
  demoName: string
  friendUserId: string
  friendName: string
  reference?: Date
}

const day = (reference: Date, daysAgo: number) => format(subDays(reference, daysAgo), 'yyyy-MM-dd')

/** Whether the workflows set is there already (the Ski cabin group). */
export async function demoHasSharedWorkflows(db: Db, demoUserId: string): Promise<boolean> {
  return runInTenantContext(db, demoUserId, async (tx) => {
    const [row] = await tx
      .select({ id: expenseGroups.id })
      .from(expenseGroups)
      .innerJoin(expenseGroupMembers, eq(expenseGroupMembers.groupId, expenseGroups.id))
      .where(and(eq(expenseGroups.name, SHARED_DEMO_GROUP), eq(expenseGroupMembers.userId, demoUserId)))
      .limit(1)
    return !!row
  })
}

export async function seedSharedWorkflows({ db, demoUserId, demoName, friendUserId, friendName, reference = new Date() }: SeedSharedInput): Promise<void> {
  const cabin = await runInTenantContext(db, demoUserId, async (tx) => {
    const accountRows = await tx.select({ id: accounts.id, name: accounts.name, currencyCode: accounts.currencyCode }).from(accounts)
    const account = (name: string) => {
      const row = accountRows.find((a) => a.name === name)
      if (!row) throw new Error(`The demo user has no "${name}" account: seed the demo dataset first.`)
      return row
    }
    const checking = account('Everyday Checking')
    const visa = account('Visa Platinum')
    const eurWallet = account('EUR Cash Wallet')
    const categoryRows = await tx.select({ id: categories.id, name: categories.name }).from(categories)
    const category = (name: string) => categoryRows.find((c) => c.name === name)?.id ?? null

    const add = async (on: typeof checking, daysAgo: number, amount: number, description: string, categoryName: string) => {
      const id = randomUUID()
      await tx.insert(transactions).values({
        id,
        userId: demoUserId,
        date: day(reference, daysAgo),
        amount: amount.toFixed(2),
        currencyCode: on.currencyCode,
        description,
        categoryId: category(categoryName),
        accountId: on.id,
        sourceType: 'manual',
      })
      return id
    }

    // Ski cabin: recorded without the demo user's transactions (linked later through Shared…).
    await add(visa, 9, -90, 'Whole Foods — cabin', 'Groceries')
    await add(checking, 3, -75, 'Venmo — Taylor', 'Reimbursement')
    await add(checking, 0, -140, 'Zelle — Riley, ski cabin', 'Reimbursement')
    // With people.
    await add(checking, 1, -45, 'E-transfer to Riley', 'Reimbursement')
    await add(checking, 5, 25, 'E-transfer from Jordan', 'Reimbursement')
    await add(checking, 1, 15, 'E-transfer from Jordan', 'Reimbursement')
    // Lisbon trip (EUR): Riley's and Priya's cash paybacks are recorded there already; Sam's isn't.
    await add(eurWallet, 2, 40, 'Cash from Riley', 'Reimbursement')
    await add(eurWallet, 4, 100, 'Cash from Priya', 'Reimbursement')
    await add(eurWallet, 1, 50, 'Cash from Sam', 'Reimbursement')

    // Jordan paid back $25 of the $40 from the dinner, recorded in Shared with no transaction.
    let [jordan] = await tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.displayName, 'Jordan'))
    if (!jordan) [jordan] = await tx.insert(contacts).values({ userId: demoUserId, displayName: 'Jordan' }).returning({ id: contacts.id })
    await ensureDirectLedger(tx, jordan.id)
    const [direct] = await loadDirectLedgers(tx, demoUserId, jordan.id)
    await insertDirectEntry(tx, demoUserId, direct, paymentDraft(true, 25), { date: day(reference, 6), description: 'E-transfer', currencyCode: 'USD' })

    // The Ski cabin group and the demo user's entries in it.
    const [group] = await tx.insert(expenseGroups).values({ name: SHARED_DEMO_GROUP, currencyCode: 'USD', createdBy: demoUserId }).returning()
    const [demo] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: demoName, userId: demoUserId, addedBy: demoUserId }).returning()
    const [riley] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: friendName, userId: friendUserId, addedBy: demoUserId }).returning()
    const [taylor] = await tx.insert(expenseGroupMembers).values({ groupId: group.id, displayName: 'Taylor', addedBy: demoUserId }).returning()
    const entry = async (kind: 'cost' | 'payment', daysAgo: number, description: string, amount: number, paidBy: string, parts: [string, number][]) => {
      const [row] = await tx
        .insert(expenseGroupEntries)
        .values({ groupId: group.id, kind, date: day(reference, daysAgo), description, currencyCode: 'USD', amount: amount.toFixed(2), paidBy, recordedBy: demoUserId })
        .returning()
      await tx.insert(expenseGroupEntryParts).values(parts.map(([memberId, a]) => ({ entryId: row.id, memberId, amount: a.toFixed(2) })))
    }
    await entry('cost', 9, 'Groceries', 90, demo.id, [demo.id, riley.id, taylor.id].map((m) => [m, 30]))
    await entry('cost', 8, 'Lift tickets', 150, taylor.id, [
      [demo.id, 75],
      [taylor.id, 75],
    ])
    await entry('payment', 3, 'Venmo', 75, demo.id, [[taylor.id, 75]])
    return { groupId: group.id, everyone: [demo.id, riley.id, taylor.id], riley: riley.id }
  })

  // Riley's cabin rental, recorded by Riley (each user writes their own entries).
  const recordedAt = new Date(`${day(reference, 10)}T19:00:00Z`)
  await runInTenantContext(db, friendUserId, async (tx) => {
    const [rental] = await tx
      .insert(expenseGroupEntries)
      .values({ groupId: cabin.groupId, kind: 'cost', date: day(reference, 10), description: 'Cabin rental', currencyCode: 'USD', amount: '600.00', paidBy: cabin.riley, recordedBy: friendUserId, createdAt: recordedAt, updatedAt: recordedAt })
      .returning()
    await tx.insert(expenseGroupEntryParts).values(cabin.everyone.map((memberId) => ({ entryId: rental.id, memberId, amount: '200.00' })))
  })
}
