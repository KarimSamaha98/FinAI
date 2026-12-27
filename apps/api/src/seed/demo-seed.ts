/**
 * Demo-user seeder (run via `pnpm seed:demo`, or `pnpm seed:demo:reset` to
 * wipe + recreate; `scripts/dev-setup.sh` runs it as the last bring-up step).
 *
 * Creates the auth user through the Supabase admin API (version-agnostic —
 * raw SQL into auth.users is brittle across GoTrue versions and the
 * on_auth_user_created trigger handles the profile), then inserts the
 * deterministic dataset from demo-data.ts inside runInTenantContext using
 * the app_service role — RLS stays genuinely enforced, same as the app.
 *
 * Idempotent by default: if the demo user already exists it no-ops (a
 * re-run of dev-setup never clobbers manual test edits). --reset deletes
 * the user — every tenant table cascades from auth.users — and reseeds.
 * Refuses non-local backends unless ALLOW_NON_LOCAL_SEED=true.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CARD_COLOR_PALETTE } from 'shared-types'
import { eq } from 'drizzle-orm'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createDb } from '../db/client.js'
import { runInTenantContext } from '../db/tenant-context.js'
import { accounts, categories, contacts, importProfiles, monthSplits, profiles, transactionGroupMembers, transactionGroups, transactions } from '../db/schema.js'
import { shareKindFor } from '../modules/people/linked-shares.js'
import { entryForShare } from '../modules/people/direct-ledger.js'
import { ensureDirectLedger, insertDirectEntry, loadDirectLedgers } from '../modules/people/people-store.js'
import { validateEnv } from '../config/env.js'
import { ExchangeRatesService } from '../modules/exchange-rates/exchange-rates.service.js'
import { FrankfurterProvider } from '../modules/exchange-rates/frankfurter.provider.js'
import { TransactionsService } from '../modules/transactions/transactions.service.js'
import { buildDemoDataset, REQUIRED_PRESET_CATEGORIES, type DemoTransaction } from './demo-data.js'
import { DEFAULT_FRIEND_EMAIL, DEFAULT_REQUESTER_EMAIL, FRIEND_NAME, REQUESTER_NAME, seedDemoFriends } from './demo-friend.js'
import { seedDemoGroup } from './demo-group.js'
import { seedSharedWorkflows } from './demo-shared.js'

const RESET = process.argv.includes('--reset')
const DEFAULT_EMAIL = 'demo@finai.test'
const DEFAULT_PASSWORD = 'demo-password-123'

/** Minimal .env loader (no dotenv dependency): fills only unset vars from apps/api/.env. */
function loadDotEnvFile(path: string): void {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex <= 0) continue
    const key = trimmed.slice(0, eqIndex).trim()
    let value = trimmed.slice(eqIndex + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

async function findUserByEmail(client: SupabaseClient, email: string): Promise<string | null> {
  const target = email.toLowerCase()
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw new Error(`Failed to list users: ${error.message}`)
    const found = data.users.find((u) => u.email?.toLowerCase() === target)
    if (found) return found.id
    if (data.users.length < 200) return null
  }
  return null
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function toInsert(t: DemoTransaction, userId: string, categoryIdByName: Map<string, string>) {
  return {
    id: t.id,
    userId,
    date: t.date,
    amount: t.amount.toFixed(2),
    currencyCode: t.currencyCode,
    description: t.description,
    categoryId: t.category ? (categoryIdByName.get(t.category) ?? null) : null,
    accountId: t.accountId,
    sourceType: 'manual' as const,
  }
}

async function main(): Promise<void> {
  loadDotEnvFile(fileURLToPath(new URL('../../.env', import.meta.url)))

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.DATABASE_URL) {
    throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / DATABASE_URL — copy apps/api/.env.example to apps/api/.env and fill it (see README).')
  }
  const env = validateEnv(process.env)

  const hostname = new URL(env.SUPABASE_URL).hostname
  const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname) || hostname.endsWith('.localhost')
  if (!isLocal && process.env.ALLOW_NON_LOCAL_SEED !== 'true') {
    throw new Error(`Refusing to seed non-local backend (${hostname}). Set ALLOW_NON_LOCAL_SEED=true to override.`)
  }

  const demoEmail = process.env.DEMO_USER_EMAIL ?? DEFAULT_EMAIL
  const demoPassword = process.env.DEMO_USER_PASSWORD ?? DEFAULT_PASSWORD

  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const existingId = await findUserByEmail(supabase, demoEmail)
  if (existingId && !RESET) {
    console.log(`Demo user ${demoEmail} already exists — nothing to do. (re-seed with: pnpm seed:demo:reset)`)
    return
  }
  if (existingId) {
    console.log('Deleting existing demo user (all demo data cascades)…')
    const { error } = await supabase.auth.admin.deleteUser(existingId)
    if (error) throw new Error(`Failed to delete demo user: ${error.message}`)
  }

  // The demo user's Frugal friends (see demo-friend.ts) are recreated with them.
  const friendEmail = process.env.DEMO_FRIEND_EMAIL ?? DEFAULT_FRIEND_EMAIL
  const requesterEmail = process.env.DEMO_REQUESTER_EMAIL ?? DEFAULT_REQUESTER_EMAIL
  for (const email of [friendEmail, requesterEmail]) {
    const existing = await findUserByEmail(supabase, email)
    if (!existing) continue
    const { error } = await supabase.auth.admin.deleteUser(existing)
    if (error) throw new Error(`Failed to delete ${email}: ${error.message}`)
  }

  console.log(`Creating demo user ${demoEmail}…`)
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email: demoEmail,
    password: demoPassword,
    email_confirm: true,
  })
  if (createError) throw new Error(`Failed to create demo user: ${createError.message}`)
  const userId = created.user!.id

  const createFriend = async (email: string): Promise<string> => {
    console.log(`Creating ${email} (another Frugal user)…`)
    const { data, error } = await supabase.auth.admin.createUser({ email, password: demoPassword, email_confirm: true })
    if (error) throw new Error(`Failed to create ${email}: ${error.message}`)
    return data.user!.id
  }
  const friendUserId = await createFriend(friendEmail)
  const requesterUserId = await createFriend(requesterEmail)

  const dataset = buildDemoDataset()
  console.log(`Inserting demo dataset (${dataset.accounts.length} accounts, ${dataset.transactions.length} transactions)…`)

  const { client, db } = createDb(env.DATABASE_URL)
  try {
    await runInTenantContext(db, userId, async (tx) => {
      await tx.update(profiles).set({ displayName: dataset.displayName }).where(eq(profiles.id, userId))

      // Categories are per-user now — the signup trigger seeds the defaults
      // for the freshly created demo user, so resolve them from their own rows.
      const presetRows = await tx.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.userId, userId))
      const categoryIdByName = new Map(presetRows.map((c) => [c.name, c.id]))
      const missing = REQUIRED_PRESET_CATEGORIES.filter((name) => !categoryIdByName.has(name))
      if (missing.length > 0) {
        throw new Error(`Default categories missing for the demo user: ${missing.join(', ')} — apply migrations (\`pnpm exec supabase migration up\`) so the signup trigger seeds them, then re-run the seeder.`)
      }
      const customRows = await tx.insert(categories).values(dataset.customCategories.map(({ name, icon }) => ({ userId, name, icon }))).returning({ id: categories.id, name: categories.name })
      for (const row of customRows) categoryIdByName.set(row.name, row.id)

      // Start the demo user's arrangement alphabetical with "Other" last (as the migration does for existing users).
      const arranged = [...categoryIdByName.keys()].sort((a, b) => Number(a === 'Other') - Number(b === 'Other') || a.localeCompare(b))
      for (const [index, name] of arranged.entries()) {
        await tx.update(categories).set({ sortOrder: index + 1 }).where(eq(categories.id, categoryIdByName.get(name)!))
      }

      await tx.insert(accounts).values(
        dataset.accounts.map((a, index) => ({
          id: a.id,
          userId,
          name: a.name,
          type: a.type,
          institution: a.institution,
          currencyCode: a.currencyCode,
          startingBalance: a.startingBalance.toFixed(2),
          balanceAsOf: a.balanceAsOf,
          // Same round-robin the API uses for new accounts, so every demo card gets its own colour.
          cardColor: CARD_COLOR_PALETTE[index % CARD_COLOR_PALETTE.length],
        })),
      )

      for (const batch of chunk(dataset.transactions, 100)) {
        await tx.insert(transactions).values(batch.map((t) => toInsert(t, userId, categoryIdByName)))
      }

      await tx.insert(transactionGroups).values(dataset.groups.map((g) => ({ id: g.id, userId, label: g.label, kind: g.kind })))
      const members = dataset.groups.flatMap((g) => g.transactionIds.map((transactionId) => ({ groupId: g.id, transactionId })))
      if (members.length > 0) await tx.insert(transactionGroupMembers).values(members)

      const contactRows = dataset.contacts.length
        ? await tx.insert(contacts).values(dataset.contacts.map((displayName) => ({ userId, displayName }))).returning()
        : []
      const contactIdByName = new Map(contactRows.map((c) => [c.displayName, c.id]))
      if (dataset.shares.length > 0) {
        // Each share is an entry in the ledger with that person, linked to the transaction, as the
        // API writes it: money in is them paying the user back; money out a split (one entry per
        // person, the rest of the transaction the user's).
        const byId = new Map(dataset.transactions.map((t) => [t.id, t]))
        for (const share of dataset.shares) {
          const t = byId.get(share.transactionId)!
          const contactId = contactIdByName.get(share.contactName)!
          await ensureDirectLedger(tx, contactId)
          const [direct] = await loadDirectLedgers(tx, userId, contactId)
          const others = dataset.shares.filter((o) => o.transactionId === share.transactionId && o !== share).reduce((sum, o) => sum + Math.abs(o.amount), 0)
          const draft = entryForShare({ kind: shareKindFor(t.amount), transactionAmount: t.amount, share: Math.abs(share.amount), outside: others })
          await insertDirectEntry(tx, userId, direct, draft, { date: t.date, description: t.description, currencyCode: t.currencyCode, transactionId: t.id })
        }
      }

      if (dataset.monthSplits.length > 0) {
        await tx.insert(monthSplits).values(dataset.monthSplits.map((s) => ({ transactionId: s.transactionId, startMonth: s.startMonth, numMonths: s.numMonths })))
      }

      if (dataset.importProfile) {
        const { id, accountId, name, hasHeader, delimiter, dateFormat, columnMapping } = dataset.importProfile
        await tx.insert(importProfiles).values({ id, userId, accountId, name, hasHeader, delimiter, dateFormat, columnMapping })
      }
    })

    const demoChecking = dataset.accounts.find((a) => a.name === 'Everyday Checking') ?? dataset.accounts[0]
    await seedDemoFriends({ db, demoUserId: userId, demoName: dataset.displayName, demoAccountId: demoChecking.id, friendUserId, requesterUserId })
    // A group (a trip) with Riley and two people not on Frugal yet.
    await seedDemoGroup({ db, demoUserId: userId, demoName: dataset.displayName, friendUserId, friendName: FRIEND_NAME })
    // Transactions to try Shared… on: reimbursements and splits, recorded in Shared already or not yet (and the Ski cabin group).
    await seedSharedWorkflows({ db, demoUserId: userId, demoName: dataset.displayName, friendUserId, friendName: FRIEND_NAME })

    // Materialize each transaction's home-currency value from the automatic
    // rates (fetches from the provider; needs network).
    const exchangeRates = new ExchangeRatesService(new FrankfurterProvider())
    const transactionsService = new TransactionsService(db, exchangeRates)
    await transactionsService.recomputeForUser(friendUserId)
    const materialized = await transactionsService.recomputeForUser(userId)
    console.log(`Materialized home-currency values for ${materialized} transactions.`)
  } finally {
    await client.end()
  }

  console.log('\nDemo dataset seeded:')
  console.log(`  login:     ${demoEmail}`)
  console.log(`  password:  ${demoPassword}`)
  console.log(`  accounts:  ${dataset.accounts.length} — ${dataset.accounts.map((a) => `${a.name} (${a.type}, ${a.currencyCode})`).join('; ')}`)
  console.log(`  tx count:  ${dataset.transactions.length}`)
  console.log(`  friends:   ${friendEmail} / ${demoPassword} — ${FRIEND_NAME}, connected (demo owes Riley 45)`)
  console.log(`             ${requesterEmail} / ${demoPassword} — ${REQUESTER_NAME}, waiting in the demo user's Notifications`)
  console.log(`  groups:    Lisbon trip (EUR) with ${FRIEND_NAME}, Sam and Priya (not on Frugal); Ski cabin (USD) with ${FRIEND_NAME} and Taylor`)
  console.log('  Shared…:   recent reimbursements and splits to link or record (see apps/api/src/seed/demo-shared.ts)')
  console.log(`  links:     ${dataset.groups.length}, shared with people: ${new Set(dataset.shares.map((s) => s.transactionId)).size}, month splits: ${dataset.monthSplits.length}`)
  console.log('  note:      foreign balances convert to home automatically via Frankfurter; per-transaction rates can be overridden in the form.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
