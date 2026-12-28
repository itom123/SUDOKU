/**
 * A library for tests. It answers the sign-in like the real one: CSRF cookie and header, Turnstile (the token "ok" is
 * accepted), a session cookie, sign-out. As a program: `node worker/test/fake-library.ts [port]`.
 */
import { randomBytes } from 'node:crypto'
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http'
import { text } from 'node:stream/consumers'
import { setTimeout as sleep } from 'node:timers/promises'
import { listen } from './local.ts'

export interface FakeUser { id: string; username: string; email: string; displayName: string; password: string; status: 'active' | 'suspended' }
export const ADA: FakeUser = { id: 'usr_ada', username: 'ada', email: 'ada@example.org', displayName: 'Ada Lovelace', password: 'analytical-engine-1843', status: 'active' }
export const GRACE: FakeUser = { id: 'usr_grace', username: 'grace', email: 'grace@example.org', displayName: 'Grace Hopper', password: 'nanoseconds-of-wire', status: 'active' }
export const CLOSED: FakeUser = { id: 'usr_closed', username: 'closed', email: 'closed@example.org', displayName: 'Closed Account', password: 'no-longer-valid', status: 'suspended' }

export const ACCOUNT_CODE = '12345678'
type Step = 'csrf' | 'login' | 'logout' | 'account/start' | 'account/finish'
type Answer = (request: IncomingMessage, response: ServerResponse) => void
export interface FakeLibrary {
  origin: string
  /** Everything that was asked, in order. */
  calls: { step: string; method: string; headers: IncomingHttpHeaders; body: string }[]
  /** The tokens of the sessions that are open. */
  sessions: Set<string>
  /** Other answers than the usual ones, to see what our server makes of them. */
  instead: { [step in Step]?: Answer }
  close(): Promise<void>
}

const token = (bytes: number): string => randomBytes(bytes).toString('base64url')
const cookiesOf = (request: IncomingMessage): Map<string, string> =>
  new Map((request.headers.cookie ?? '').split(';').map(pair => pair.trim().split(/=(.*)/s, 2) as [string, string]))
const cookie = (name: string, value: string, seconds: number, more = ''): string => `${name}=${value}; Path=/; SameSite=Lax${more}; Secure; Max-Age=${seconds}`

export function send(response: ServerResponse, status: number, body: unknown, setCookie: string[] = []): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...(setCookie.length && { 'Set-Cookie': setCookie }) })
  response.end(JSON.stringify(body))
}
const fail = (response: ServerResponse, status: number, code: string, message: string): void => send(response, status, { error: { code, message } })

/** `passwordTime`: how long the check of a password takes. An unknown name is refused without it, as at the real library. */
export async function startLibrary({ port = 0, users = [ADA, GRACE, CLOSED], passwordTime = 0 } = {}): Promise<FakeLibrary> {
  const calls: FakeLibrary['calls'] = [], sessions = new Set<string>(), instead: FakeLibrary['instead'] = {}

  const pending = new Set<string>()
  users = users.map(user => ({ ...user }))

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const step = (request.url ?? '').replace('/api/v2/auth/', '') as Step, method = request.method ?? '', cookies = cookiesOf(request)
    const body = await text(request)
    calls.push({ step, method, headers: request.headers, body })
    response.setHeader('Connection', 'close') // the port may belong to the next test in a moment
    const other = instead[step]
    if (other) return other(request, response)

    if (method === 'GET' && step === 'csrf') {
      const known = cookies.get('babel_csrf'), csrf = known && /^[\w-]{20,100}$/.test(known) ? known : token(24)
      return send(response, 200, { csrf_token: csrf }, csrf === known ? [] : [cookie('babel_csrf', csrf, 2_592_000)])
    }
    if (method !== 'GET' && (!cookies.get('babel_csrf') || cookies.get('babel_csrf') !== request.headers['x-csrf-token']))
      return fail(response, 403, 'forbidden', 'Your session token was missing or out of date. Refresh and try again.')
    if (method === 'POST' && (step === 'account/start' || step === 'account/finish')) {
      const { purpose, email, turnstile_token, code, username, password } = JSON.parse(body)
      const address = email.toLowerCase(), key = `${purpose}:${address}`
      const user = users.find(one => one.email === address)
      if (step === 'account/start') {
        if (turnstile_token !== 'ok') return fail(response, 400, 'check_failed', 'Check failed.')
        if (purpose === 'register' ? !user : user?.status === 'active') pending.add(key)
        return send(response, 202, { ok: true })
      }
      if (!pending.has(key) || code !== ACCOUNT_CODE) return fail(response, 400, 'invalid_code', 'Wrong code.')
      if (password.length < 12 || password.length > 128) return fail(response, 400, 'weak_password', 'Short password.')
      if (purpose === 'register' ? !!user : !user) return fail(response, 400, 'invalid_code', 'Wrong code.')
      if (user) user.password = password
      else {
        if (users.some(one => one.username === username)) return fail(response, 409, 'username_taken', 'Name in use.')
        users.push({ id: token(16), username, email: address, displayName: username, password, status: 'active' })
      }
      pending.delete(key)
      return send(response, 200, { ok: true })
    }
    if (method === 'POST' && step === 'login') {
      const { identifier = '', password = '', turnstile_token = '' } = JSON.parse(body) as { [field: string]: unknown }
      if (turnstile_token !== 'ok') return fail(response, 400, 'invalid_request', 'Please complete the Cloudflare verification and try again.')
      const name = String(identifier).trim().toLowerCase()
      const user = users.find(one => (one.username === name || one.email === name) && one.status === 'active')
      if (user) await sleep(passwordTime)
      if (!user || user.password !== String(password)) return fail(response, 401, 'invalid_credentials', "That username or password doesn't match.")
      const session = token(32), { password: _, ...known } = user
      sessions.add(session)
      return send(response, 200, { ok: true, role: 'reader', user: { ...known, role: 'reader' }, csrf_token: cookies.get('babel_csrf') }, [cookie('babel_session', session, 2_592_000, '; HttpOnly')])
    }
    if (method === 'POST' && step === 'logout') {
      sessions.delete(cookies.get('babel_session') ?? '')
      return send(response, 200, { ok: true }, [cookie('babel_session', '', 0, '; HttpOnly')])
    }
    fail(response, 404, 'not_found', 'There is nothing at this address.')
  }

  const server = createServer((request, response) => { answer(request, response).catch(() => response.destroy()) })
  return {
    origin: `http://127.0.0.1:${await listen(server, '127.0.0.1', port)}`, calls, sessions, instead,
    close: () => new Promise(done => { server.close(() => done()); server.closeAllConnections() }),
  }
}

if (import.meta.main) {
  const library = await startLibrary({ port: Number(process.argv[2] ?? 8789), passwordTime: 80 })
  console.log(`Fake library on ${library.origin}, Turnstile token "ok"`)
  for (const { username, password } of [ADA, GRACE]) console.log(`  ${username} / ${password}`)
}
