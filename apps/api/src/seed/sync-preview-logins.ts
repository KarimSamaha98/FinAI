/**
 * Copies logins that are missing from a branch preview's database.
 *
 *   pnpm sync:preview-logins -- --database preview_t7 [--watch]
 *
 * Supabase auth always writes new accounts to the main database. A preview
 * database is a copy of main taken when the preview was built, so anyone who
 * signs up afterwards has a session but no row in the preview: their first
 * write fails on a foreign key to auth.users (the invite page then says
 * "Your account isn't set up on this server yet"). This copies the missing
 * auth.users rows across; the preview's own signup triggers then create
 * their profile and username, exactly as on main.
 *
 * --watch keeps copying new accounts every few seconds, so signing up from an
 * invite on a preview works end to end while it runs.
 *
 * Local only: it needs the local Supabase superuser (inserting into
 * auth.users), PREVIEW_ADMIN_DATABASE_URL, default
 * postgresql://postgres:postgres@127.0.0.1:54322/postgres.
 */
import postgres from 'postgres'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const ADMIN_URL = process.env.PREVIEW_ADMIN_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

async function main() {
  const database = arg('database')
  if (!database || !/^[a-z0-9_]+$/.test(database)) throw new Error('Pass the preview database: --database preview_t7')
  if (database === 'postgres') throw new Error('That is the main database; logins are already there.')
  const mainUrl = new URL(ADMIN_URL)
  if (!['localhost', '127.0.0.1', '::1'].includes(mainUrl.hostname)) throw new Error(`Refusing a non-local database (${mainUrl.hostname}).`)
  const previewUrl = new URL(ADMIN_URL)
  previewUrl.pathname = `/${database}`

  const main = postgres(mainUrl.toString(), { max: 1, onnotice: () => {} })
  const preview = postgres(previewUrl.toString(), { max: 1, onnotice: () => {} })
  // Generated columns (e.g. confirmed_at) can't be inserted.
  const columns = (
    await main<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'auth' and table_name = 'users' and is_generated = 'NEVER'
      order by ordinal_position`
  ).map((c) => c.column_name)
  const list = columns.map((c) => `"${c}"`).join(', ')

  async function syncOnce(): Promise<string[]> {
    const have = new Set((await preview<{ id: string }[]>`select id from auth.users`).map((r) => r.id))
    const rows = await main<{ id: string; email: string | null; row: unknown }[]>`select id, email, row_to_json(u) as row from auth.users u order by created_at`
    const copied: string[] = []
    for (const r of rows.filter((row) => !have.has(row.id))) {
      await preview.unsafe(`insert into auth.users (${list}) select ${list} from json_populate_record(null::auth.users, $1::text::json) on conflict (id) do nothing`, [typeof r.row === 'string' ? r.row : JSON.stringify(r.row)])
      copied.push(r.email ?? r.id)
    }
    return copied
  }

  const watch = process.argv.includes('--watch')
  const first = await syncOnce()
  console.log(first.length ? `Copied ${first.length} login(s) into ${database}: ${first.join(', ')}` : `${database} already has every login.`)
  if (!watch) {
    await Promise.all([main.end(), preview.end()])
    return
  }
  console.log(`Watching for new sign-ups (Ctrl+C to stop)…`)
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const copied = await syncOnce()
    if (copied.length) console.log(`${new Date().toLocaleTimeString()} copied: ${copied.join(', ')}`)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
