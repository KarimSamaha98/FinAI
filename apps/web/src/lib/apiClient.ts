import { supabase } from './supabaseClient'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

/** An API error carrying the HTTP status and the server's error `code` (e.g. FX_UNAVAILABLE). */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined

  constructor(status: number, code: string | undefined, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** Shown (and matched by isFxUnavailable) when a read needs an exchange rate that can't be resolved. */
const FX_UNAVAILABLE_MESSAGE = 'We couldn’t fetch exchange rates right now.'
const NETWORK_MESSAGE = 'Can’t reach Frugal AI. Check your connection and try again.'

/** The server's own message, when it's a short sentence meant for people (e.g. a validation rule). */
function serverMessage(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { message?: unknown }
    const message = Array.isArray(parsed.message) ? parsed.message.join(' ') : parsed.message
    if (typeof message === 'string' && message.length > 0 && message.length <= 200 && !/^[A-Z_]+$/.test(message)) return message
  } catch {
    // Not JSON: fall through to the generic wording.
  }
  return undefined
}

/**
 * Turns a failed response into an ApiError whose message is safe to show a
 * person: no status codes, paths or JSON. The technical detail goes to the
 * console for debugging.
 */
function toApiError(status: number, path: string, body: string): ApiError {
  let code: string | undefined
  try {
    code = (JSON.parse(body) as { code?: string }).code
  } catch {
    code = undefined
  }
  console.error(`API ${status} ${path}: ${body}`)
  // A 401 means the session is gone (expired, or the user row no longer
  // exists, e.g. after `seed:demo:reset`). Drop the stale session so the app
  // returns to the login screen and gets a fresh token.
  if (status === 401) void supabase.auth.signOut()

  let message: string
  if (code === 'FX_UNAVAILABLE') message = FX_UNAVAILABLE_MESSAGE
  else if (status === 401) message = 'Your session has expired. Log in again to continue.'
  else if (status === 403) message = 'You don’t have access to that.'
  else if (status === 404) message = 'That item no longer exists. Refresh the page and try again.'
  else if (status === 413) message = 'That file is too large. The limit is 5 MB.'
  else if (status === 415) message = 'That file type isn’t supported. Upload a CSV or Excel file.'
  else if (status === 429) message = 'Too many requests. Wait a moment and try again.'
  else if (status >= 500) message = 'Something went wrong on our side. Try again in a moment.'
  else message = serverMessage(body) ?? 'That didn’t work. Check the details and try again.'
  return new ApiError(status, code, message)
}

/** True when a failed load was caused by an unresolvable exchange rate (so the UI can offer a retry). */
export function isFxUnavailable(error: string | null | undefined): boolean {
  return typeof error === 'string' && (error === FX_UNAVAILABLE_MESSAGE || error.includes('FX_UNAVAILABLE'))
}

/** fetch, with a network failure (offline, server down) turned into a readable error. */
async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (err) {
    console.error(err)
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE)
  }
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = {
    // Only label requests that carry a JSON body: Fastify rejects a body-less
    // request (e.g. a DELETE, which browsers send with Content-Length: 0)
    // that claims to be application/json.
    ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(await authHeader()),
    ...(init?.headers ?? {}),
  }
  const response = await send(`${API_BASE_URL}${path}`, { ...init, headers })
  if (!response.ok) {
    throw toApiError(response.status, path, await response.text())
  }
  // Endpoints returning void (e.g. DELETE) answer 200 with an empty body.
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const apiClient = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: async <T>(path: string, file: File): Promise<T> => {
    const formData = new FormData()
    formData.append('file', file)
    const response = await send(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: await authHeader(),
      body: formData,
    })
    if (!response.ok) throw toApiError(response.status, path, await response.text())
    return response.json() as Promise<T>
  },
}
