/**
 * Copies logins that are missing from a branch preview's database (see
 * src/dev/preview-logins.ts for why they go missing).
 *
 *   pnpm sync:preview-logins -- --database preview_t7 [--watch]
 *
 * The preview API does this by itself for each user it sees when
 * PREVIEW_ADMIN_DATABASE_URL is set; this script is for doing it up front,
 * or for a preview API started without it. --watch keeps copying new
 * accounts every few seconds.
 *
 * Local only. Uses PREVIEW_ADMIN_DATABASE_URL, default
 * postgresql://postgres:postgres@127.0.0.1:54322/postgres.
 */
import { PreviewLogins, previewTarget } from '../dev/preview-logins.js'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const adminUrl = process.env.PREVIEW_ADMIN_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
  const database = arg('database')
  if (!database) throw new Error('Pass the preview database: --database preview_t7')
  const target = new URL(adminUrl)
  target.pathname = `/${database}`
  const preview = previewTarget(target.toString(), adminUrl)
  if (!preview) throw new Error('That isn’t a preview database on the local server (it must be a plain name other than the main database).')
  const logins = new PreviewLogins(preview)

  const first = await logins.copyMissing()
  console.log(first.length ? `Copied ${first.length} login(s) into ${database}: ${first.join(', ')}` : `${database} already has every login.`)
  if (!process.argv.includes('--watch')) return logins.end()
  console.log('Watching for new sign-ups (Ctrl+C to stop)…')
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 3000))
    const copied = await logins.copyMissing()
    if (copied.length) console.log(`${new Date().toLocaleTimeString()} copied: ${copied.join(', ')}`)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
