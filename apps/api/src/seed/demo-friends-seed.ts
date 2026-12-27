/**
 * Tops up the demo user's Frugal friends (see demo-friend.ts) in a database
 * that already has the demo user: `pnpm seed:demo:friends`, or for a branch
 * preview's database `pnpm seed:demo:friends -- --database preview_t6`.
 *
 * Idempotent: Riley's connection is added only if the demo user has no
 * person linked to Riley, and Morgan's waiting request only if Morgan has
 * no person linked to the demo user (so after accepting or declining it,
 * run with --reset-requests to get a fresh pending request, and the demo
 * user's updates from Riley marked new again).
 *
 * Also adds the transactions to try Shared… on (demo-shared.ts: recorded and
 * unrecorded reimbursements and splits, and the Ski cabin group) when the
 * demo user isn't in a Ski cabin group yet.
 *
 * Logins are shared: riley@ / morgan@ are created through the Supabase admin
 * API (the main database's auth) if missing. A preview database is a copy of
 * the main one, so a user created after the copy isn't in it: rebuild the
 * preview's DB, then run this again.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { and, eq } from 'drizzle-orm'
import { subDays } from 'date-fns'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createDb } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, connectionRequests, contacts, profiles } from '../db/schema.js'
import { ExchangeRatesService } from '../modules/exchange-rates/exchange-rates.service.js'
import { FrankfurterProvider } from '../modules/exchange-rates/frankfurter.provider.js'
import { TransactionsService } from '../modules/transactions/transactions.service.js'
import { DEFAULT_FRIEND_EMAIL, DEFAULT_REQUESTER_EMAIL, FRIEND_NAME, seedConnectedFriend, seedPendingRequest } from './demo-friend.js'
import { demoHasGroup, seedDemoGroup } from './demo-group.js'
import { demoHasSharedWorkflows, seedSharedWorkflows } from './demo-shared.js'

const DEFAULT_EMAIL = 'demo@finai.test'
const DEFAULT_PASSWORD = 'demo-password-123'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

function loadDotEnvFile(path: string): void {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2')
  }
}

async function userId(client: SupabaseClient, email: string, create: boolean, password: string): Promise<string | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw new Error(`Failed to list users: ${error.message}`)
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())
    if (found) return found.id
    if (data.users.length < 200) break
  }
  if (!create) return null
  const { data, error } = await client.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw new Error(`Failed to create ${email}: ${error.message}`)
  console.log(`Created ${email}.`)
  return data.user!.id
}

async function main(): Promise<void> {
  loadDotEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)))
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env
  let databaseUrl = process.env.DATABASE_URL
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !databaseUrl) throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / DATABASE_URL (apps/api/.env).')
  const hostname = new URL(SUPABASE_URL).hostname
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname) && process.env.ALLOW_NON_LOCAL_SEED !== 'true') {
    throw new Error(`Refusing to seed non-local backend (${hostname}). Set ALLOW_NON_LOCAL_SEED=true to override.`)
  }
  const database = arg('database')
  if (database) {
    if (!/^[a-z0-9_]+$/.test(database)) throw new Error('--database takes a plain database name, e.g. preview_t6')
    const url = new URL(databaseUrl)
    url.pathname = `/${database}`
    databaseUrl = url.toString()
  }

  const password = process.env.DEMO_USER_PASSWORD ?? DEFAULT_PASSWORD
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  const demoUserId = await userId(supabase, process.env.DEMO_USER_EMAIL ?? DEFAULT_EMAIL, false, password)
  if (!demoUserId) throw new Error('No demo user: run `pnpm seed:demo` first.')
  const friendUserId = (await userId(supabase, process.env.DEMO_FRIEND_EMAIL ?? DEFAULT_FRIEND_EMAIL, true, password))!
  const requesterUserId = (await userId(supabase, process.env.DEMO_REQUESTER_EMAIL ?? DEFAULT_REQUESTER_EMAIL, true, password))!

  const { client, db } = createDb(databaseUrl)
  try {
    const demo = await runInTenantContext(db, demoUserId, async (tx) => {
      const [profile] = await tx.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.id, demoUserId))
      const [checking] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.name, 'Everyday Checking'))
      const [linkedToRiley] = await tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.linkedUserId, friendUserId))
      return { name: profile?.displayName ?? 'Demo User', accountId: checking?.id, hasRiley: !!linkedToRiley }
    })
    if (!demo.accountId) throw new Error('The demo user has no "Everyday Checking" account here: is this the right database?')

    if (process.argv.includes('--reset-requests')) {
      // Morgan withdraws whatever is open or answered, and forgets the demo user: the next step asks again.
      await runInTenantContext(db, requesterUserId, async (tx) => {
        await tx.update(connectionRequests).set({ status: 'cancelled' }).where(and(eq(connectionRequests.fromUserId, requesterUserId), eq(connectionRequests.status, 'pending')))
        await tx.delete(contacts).where(eq(contacts.linkedUserId, demoUserId))
      })
      // And the demo user's updates (Riley's answer and splits) are new again.
      await runInTenantContext(db, demoUserId, async (tx) => {
        await tx.update(profiles).set({ notificationsSeenAt: subDays(new Date(), 60) }).where(eq(profiles.id, demoUserId))
      })
    }

    const morganHasDemo = await runInTenantContext(db, requesterUserId, async (tx) => {
      const [row] = await tx.select({ id: contacts.id }).from(contacts).where(eq(contacts.linkedUserId, demoUserId))
      return !!row
    })

    const added: string[] = []
    if (!demo.hasRiley) {
      await seedConnectedFriend({ db, demoUserId, demoName: demo.name, demoAccountId: demo.accountId, friendUserId })
      added.push('Riley, connected (the demo user owes Riley 45)')
    }
    if (!(await demoHasGroup(db, demoUserId))) {
      await seedDemoGroup({ db, demoUserId, demoName: demo.name, friendUserId, friendName: FRIEND_NAME })
      added.push('the Lisbon trip group (with Riley, Sam and Priya)')
    }
    if (!(await demoHasSharedWorkflows(db, demoUserId))) {
      await seedSharedWorkflows({ db, demoUserId, demoName: demo.name, friendUserId, friendName: FRIEND_NAME })
      added.push('transactions to try Shared… on, and the Ski cabin group (with Riley and Taylor)')
    }
    if (!morganHasDemo) {
      await seedPendingRequest({ db, demoUserId, demoName: demo.name, requesterUserId })
      added.push('Morgan’s request, waiting in the demo user’s Notifications')
    }
    if (added.length) {
      // Home-currency values for the new transactions (fetches rates; needs network). Every row, not just
      // missing foreign ones: seeded rows are inserted raw, so home-currency ones have no value yet either.
      const transactions = new TransactionsService(db, new ExchangeRatesService(new FrankfurterProvider()))
      for (const id of [demoUserId, friendUserId]) await transactions.recomputeForUser(id)
    }
    console.log(added.length ? `Added: ${added.join('; ')}.` : 'Nothing to add: Riley is connected and Morgan has asked already (use --reset-requests for a fresh request).')
  } catch (error) {
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23503') {
      throw new Error('A login is missing from this database (it was copied before the user was created). Rebuild the preview DB, then run this again.')
    }
    throw error
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
