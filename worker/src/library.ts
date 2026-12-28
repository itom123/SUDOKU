import { parse, readBytes } from './http.ts'
import type { AccountRequest, LoginRequest } from './wire.ts'

/** All we keep of an account. */
export interface LibraryUser { id: string; username: string; displayName: string }
export type SignIn =
  | { user: LibraryUser }
  /** `step` and `status` are for the log: which call failed, and how. Status 0 stands for no answer. */
  | { refused: 'invalid_credentials' | 'check_failed' | 'library_offline'; step: string; status: number }

interface Answer { status: number; body: unknown }

const field = (value: unknown, name: string): unknown => (typeof value === 'object' && value !== null ? (value as { [key: string]: unknown })[name] : undefined)
const clip = (text: string): string => [...text].slice(0, 100).join('')

function readUser(body: unknown): LibraryUser | null {
  const user = field(body, 'user'), rawId = field(user, 'id'), username = field(user, 'username'), displayName = field(user, 'displayName')
  const id = typeof rawId === 'string' || Number.isSafeInteger(rawId) ? String(rawId) : ''
  if (field(body, 'ok') !== true || !id || id.length > 200 || typeof username !== 'string' || !username) return null
  return { id, username: clip(username), displayName: clip(typeof displayName === 'string' && displayName.trim() ? displayName : username) }
}

type Later = (task: Promise<unknown>) => void

/** Each request gets its own CSRF cookie. Close any session the library opens, even if the answer is no use. */
async function post(origin: string, visitor: string, patience: number, later: Later, path: string, payload: object) {
  const cookies = new Map<string, string>()

  /** One call with the cookies so far; null when no answer came in time. A redirect is not followed: it would carry the password elsewhere. */
  async function call(method: string, path: string, body?: object): Promise<Answer | null> {
    try {
      const response = await fetch(`${origin}/api/v2/auth/${path}`, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(patience),
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'AG-Sudoku',
          ...(visitor && { 'X-Real-IP': visitor }),
          ...(cookies.size && { 'Cookie': Array.from(cookies, pair => pair.join('=')).join('; ') }),
          ...(body && { 'Content-Type': 'application/json', 'X-CSRF-Token': cookies.get('babel_csrf') ?? '' }),
        },
        ...(body && { body: JSON.stringify(body) }),
      })
      for (const line of response.headers.getSetCookie()) {
        const [, name, value] = /^\s*([^=;\s]+)=([^;]*)/.exec(line) ?? []
        if (name) cookies.set(name, value!.trim())
      }
      const bytes = await readBytes(response, 64 * 1024)
      return { status: response.status, body: bytes && parse(bytes) }
    } catch { return null }
  }
  const start = await call('GET', 'csrf')
  if (start?.status !== 200 || !cookies.get('babel_csrf')) return { step: 'csrf', answer: start }
  const known = cookies.size
  const answer = await call('POST', path, payload)
  if (cookies.size > known) later(call('POST', 'logout', {}))
  return { step: path, answer }
}

/**
 * Asks the shared identity provider whether name and password are right. The provider then has a session of its own for us; `later` gets the
 * call that closes it. Nothing that passes through here is kept or logged, except the user that comes back.
 *
 * `visitor` is the address of the player. Said in X-Real-IP, the identity service hands it to its check as CF-Connecting-IP. The
 * identity service needs it for its check, so nothing may depend on what Cloudflare would put there by itself.
 */
export async function askLibrary(origin: string, { identifier, password, turnstileToken }: LoginRequest, visitor: string, patience: number, later: Later): Promise<SignIn> {
  const { step, answer } = await post(origin, visitor, patience, later, 'login', { identifier, password, turnstile_token: turnstileToken })
  const offline: SignIn = { refused: 'library_offline', step, status: answer?.status ?? 0 }
  if (step === 'csrf') return offline
  const user = answer?.status === 200 ? readUser(answer.body) : null
  if (user) return { user }
  const code = field(field(answer?.body, 'error'), 'code')
  if (answer?.status === 401 && code === 'invalid_credentials') return { refused: 'invalid_credentials', step: 'login', status: 401 }
  if (answer?.status === 400 && typeof code === 'string') return { refused: 'check_failed', step: 'login', status: 400 }
  return offline
}

export async function askAccount(origin: string, wanted: AccountRequest, visitor: string, patience: number, later: Later) {
  const start = 'turnstileToken' in wanted
  const payload = start ? { email: wanted.email, purpose: wanted.purpose, turnstile_token: wanted.turnstileToken } : wanted
  const { step, answer } = await post(origin, visitor, patience, later, start ? 'account/start' : 'account/finish', payload)
  if (answer?.status === 429) return 'slow_down'
  if (step === 'csrf' || !answer) return 'library_offline'
  if (answer.status === (start ? 202 : 200) && field(answer.body, 'ok') === true) return 'ok'
  if (answer.status < 400 || answer.status >= 500) return 'library_offline'
  const code = field(field(answer.body, 'error'), 'code')
  if (code === 'slow_down' || code === 'bad_request' || code === 'check_failed') return code
  if (start && code === 'invalid_request') return 'check_failed'
  if (!start && (code === 'invalid_code' || code === 'weak_password' || code === 'username_taken')) return code
  return 'library_offline'
}
