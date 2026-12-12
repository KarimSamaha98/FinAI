import postgres, { type Sql } from 'postgres'

/**
 * Branch previews only: keeping a preview database's logins in step with
 * main's.
 *
 * Supabase auth always writes accounts to the main database. A preview
 * database is a copy of main taken when the preview was built, so an account
 * made afterwards has a valid session but no row in the preview. Its first
 * request then fails (no profile → 401 → signed out; no auth.users row →
 * foreign-key errors). Copying the auth.users row across is enough: the
 * preview's own signup triggers create the profile and username, exactly as
 * on main.
 *
 * Enabled only by PREVIEW_ADMIN_DATABASE_URL (the local superuser on the main
 * database, e.g. postgresql://postgres:postgres@127.0.0.1:54322/postgres)
 * while DATABASE_URL points at a *different* database on the same local
 * server. Unset (main, production), everything here is a no-op.
 */
export interface PreviewTarget {
  mainUrl: string
  previewUrl: string
  database: string
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1']

/** Where to copy logins from and to, or null when this isn't a local preview. */
export function previewTarget(databaseUrl: string | undefined, adminUrl: string | undefined): PreviewTarget | null {
  if (!databaseUrl || !adminUrl) return null
  let data: URL
  let admin: URL
  try {
    data = new URL(databaseUrl)
    admin = new URL(adminUrl)
  } catch {
    return null
  }
  if (!LOCAL_HOSTS.includes(admin.hostname) || !LOCAL_HOSTS.includes(data.hostname) || admin.port !== data.port) return null
  const database = data.pathname.replace(/^\//, '')
  if (!/^[a-z0-9_]+$/.test(database) || database === admin.pathname.replace(/^\//, '')) return null
  const preview = new URL(adminUrl)
  preview.pathname = `/${database}`
  return { mainUrl: admin.toString(), previewUrl: preview.toString(), database }
}

/** Copies auth.users rows from main into a preview database. */
export class PreviewLogins {
  private main: Sql | null = null
  private preview: Sql | null = null
  private columns: string | null = null
  /** Users known to be in the preview already (per process). */
  private readonly present = new Set<string>()

  constructor(readonly target: PreviewTarget) {}

  private async clients(): Promise<{ main: Sql; preview: Sql; columns: string }> {
    this.main ??= postgres(this.target.mainUrl, { max: 1, onnotice: () => {} })
    this.preview ??= postgres(this.target.previewUrl, { max: 1, onnotice: () => {} })
    if (!this.columns) {
      // Generated columns (e.g. confirmed_at) can't be inserted.
      const rows = await this.main<{ column_name: string }[]>`
        select column_name from information_schema.columns
        where table_schema = 'auth' and table_name = 'users' and is_generated = 'NEVER'
        order by ordinal_position`
      this.columns = rows.map((c) => `"${c.column_name}"`).join(', ')
    }
    return { main: this.main, preview: this.preview, columns: this.columns }
  }

  private async copy(preview: Sql, columns: string, row: unknown): Promise<void> {
    const json = typeof row === 'string' ? row : JSON.stringify(row)
    await preview.unsafe(`insert into auth.users (${columns}) select ${columns} from json_populate_record(null::auth.users, $1::text::json) on conflict (id) do nothing`, [json])
  }

  /** Makes sure this user's login is in the preview (copies it if it's only on main). True if it was copied. */
  async ensure(userId: string): Promise<boolean> {
    if (this.present.has(userId)) return false
    const { main, preview, columns } = await this.clients()
    const [have] = await preview<{ id: string }[]>`select id from auth.users where id = ${userId}`
    if (have) {
      this.present.add(userId)
      return false
    }
    const [source] = await main<{ row: unknown }[]>`select row_to_json(u) as row from auth.users u where id = ${userId}`
    if (!source) return false
    await this.copy(preview, columns, source.row)
    this.present.add(userId)
    return true
  }

  /** Copies every login the preview is missing; returns their emails. */
  async copyMissing(): Promise<string[]> {
    const { main, preview, columns } = await this.clients()
    const have = new Set((await preview<{ id: string }[]>`select id from auth.users`).map((r) => r.id))
    const rows = await main<{ id: string; email: string | null; row: unknown }[]>`select id, email, row_to_json(u) as row from auth.users u order by created_at`
    const copied: string[] = []
    for (const r of rows.filter((row) => !have.has(row.id))) {
      await this.copy(preview, columns, r.row)
      copied.push(r.email ?? r.id)
    }
    return copied
  }

  async end(): Promise<void> {
    await Promise.all([this.main?.end(), this.preview?.end()])
  }
}
