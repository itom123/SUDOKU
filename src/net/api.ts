/**
 * The calls to our server. They never throw: an answer is what was asked for, or a short code that says why not.
 * The words for the codes belong to the interface.
 */
import type { LoginRequest, Player, SyncAnswer, SyncRequest } from '../../worker/src/wire.ts'

export type { LoginRequest, Player, SavedGame, SentGame, Settings, StageRecord, SyncAnswer, SyncRequest } from '../../worker/src/wire.ts'

/**
 * `offline`: no answer came, for whatever reason. `server_error`: an answer came that is no use.
 * At the sign-in: `invalid_credentials`, `check_failed` (Turnstile; its token is good for one try), `slow_down`, `library_offline`.
 * Everywhere else: `signed_out`.
 */
export type Refusal = 'offline' | 'server_error' | 'invalid_credentials' | 'check_failed' | 'slow_down' | 'library_offline' | 'signed_out'
export type Answer<T, E = Refusal> = { ok: true; value: T } | { ok: false; code: E }

export type Purpose = 'register' | 'recover'
type AccountError = 'invalid_code' | 'weak_password' | 'username_taken' | 'bad_request'
type Details = { email: string; purpose: Purpose }
interface AccountApi {
  startAccount(request: Details & { turnstileToken: string }): Promise<Answer<true, Refusal | AccountError>>
  finishAccount(request: Details & { code: string; password: string; username?: string }): Promise<Answer<true, Refusal | AccountError>>
}

export interface Api {
  me(): Promise<Answer<Player | null>>
  login(request: LoginRequest): Promise<Answer<Player>>
  logout(): Promise<Answer<true>>
  /** With `leaving` the request outlives the page, if it is small enough for that. */
  sync(request: SyncRequest, leaving?: boolean): Promise<Answer<SyncAnswer>>
  /** Deletes this player on the server; when somebody else has signed in meanwhile, nobody is deleted. */
  erase(player: string): Promise<Answer<true>>
}

/**
 * How many minutes the clocks of the player are ahead of UTC. The server needs it to tell his days apart. It is told no time, only
 * this, so a clock that is wrong changes nothing there. A strange clock may give parts of a minute, or more than there is on Earth.
 */
export const zoneHere = (now = new Date()): number => Math.min(840, Math.max(-720, Math.round(-now.getTimezoneOffset()))) || 0

/** Browsers let requests of up to 64 kB in all outlive a page. */
export const KEEPALIVE = 60_000
const KNOWN: readonly string[] = ['invalid_credentials', 'check_failed', 'slow_down', 'library_offline', 'signed_out'] satisfies Refusal[]

const ACCOUNT: readonly AccountError[] = ['invalid_code', 'weak_password', 'username_taken', 'bad_request']

type Body = { [field: string]: unknown } | null
const isPlayer = (value: unknown): value is Player => typeof value === 'object' && value !== null && typeof (value as Player).id === 'string'
const isAnswer = (body: Body): boolean => Number.isSafeInteger(body?.cursor) && [body?.records, body?.games, body?.conflicts].every(Array.isArray)

export function createApi(send: typeof fetch = (...request) => fetch(...request)): Api & AccountApi {
  /** `read` gives the value of a good answer, or undefined when it is not what was agreed. */
  async function call<T, E extends string = never>(path: string, seconds: number, read: (body: Body) => T | undefined, body?: object, leaving = false, extra: readonly E[] = []): Promise<Answer<T, Refusal | E>> {
    const text = body && JSON.stringify(body)
    let response: Response, answer: Body
    try {
      response = await send(`/api/${path}`, {
        credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(seconds * 1000),
        ...(text !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text, keepalive: leaving && new Blob([text]).size <= KEEPALIVE }),
      })
      answer = await response.json().catch((error: unknown) => { if (error instanceof SyntaxError) return null; throw error })
    } catch { return { ok: false, code: 'offline' } }
    const value = response.ok ? read(answer) : undefined
    if (value !== undefined) return { ok: true, value }
    const code = (answer?.error as { code?: unknown } | undefined)?.code
    if (!response.ok && extra.includes(code as E)) return { ok: false, code: code as E }
    return { ok: false, code: !response.ok && KNOWN.includes(code as string) ? code as Refusal : 'server_error' }
  }
  const done = (body: Body) => (body?.ok === true ? true : undefined)
  return {
    me: () => call('me', 15, body => (isPlayer(body?.player) || body?.player === null ? body.player : undefined)),
    // The library gets ten seconds for each of two calls, and a refusal waits for its beat.
    login: request => call('login', 30, body => (isPlayer(body?.player) ? body.player : undefined), request),
    startAccount: request => call('account/start', 30, done, request, false, ACCOUNT),
    finishAccount: request => call('account/finish', 30, done, request, false, ACCOUNT),
    logout: () => call('logout', 15, done, {}),
    sync: (request, leaving) => call('sync', 20, body => (isAnswer(body) ? body as unknown as SyncAnswer : undefined), request, leaving),
    erase: player => call('erase', 15, done, { confirm: true, player }),
  }
}
export const api = createApi()
