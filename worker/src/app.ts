import { parse } from '../../src/ui/app/pages.ts'
import type { Assets, Context, Env } from './env.ts'
import { cookieOf, guard, json, readJson, refuse } from './http.ts'
import { askAccount, askLibrary } from './library.ts'
import { rankingRoutes } from './ranking.ts'
import { closeSession, cookieFor, digest, erase, findSession, hashOf, openSession } from './session.ts'
import { tellSkill } from './skill.ts'
import { sync } from './sync.ts'
import { isZone, LIMITS, readAccount, readLogin, readSync, type AccountStep, type MeAnswer } from './wire.ts'

export interface AppOptions {
  /** Only for http://localhost: plain HTTP, and a cookie that browsers take there. */
  local?: boolean
  /** The time for everything that is stored. */
  now?: () => number
  /** How long one call to the shared identity service may take. */
  patience?: number
  /** A wrong password is answered on a beat of this length. The identity service is faster when it does not know the name at all, and this hides it. */
  beat?: number
  log?: (line: string) => void
}

const SMALL = 1024, LOGIN = 16 * 1024
/** This computer, as seen from `wrangler dev`. */
const HERE = /^(?:localhost|127\.0\.0\.1|\[::1\])$/

/**
 * Every address that is no file gets index.html, and one that is no page of the game gets it with 404. Cloudflare could see to that by itself
 * ("single-page-application"). But then a script that is gone, or not there yet, would be index.html as well, with the headers
 * of a script: browsers would keep it for a year, and the game would be broken there. Files have a dot in their last part.
 * For the same reason no rule may keep /assets/* away from here: Cloudflare sends those headers with its own 404, too.
 */
async function pageOrFile(request: Request, assets: Assets): Promise<Response> {
  const { pathname } = new URL(request.url), gone = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  if (isSecret(pathname)) return gone()
  if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, 'wrong_method', { 'Allow': 'GET, HEAD' })
  const file = await assets.fetch(request)
  if (file.status !== 404) return file
  if (/\.[^/]*$/.test(pathname)) return gone()
  const first = new URL('/', request.url)
  if (parse(pathname).page !== 'missing') return assets.fetch(new Request(first, request))
  // Asked without the headers of the browser: to "has it changed?" the answer would be 304 without a body, and with 404 that is an empty page.
  const page = await assets.fetch(new Request(first, { method: request.method }))
  return page.ok ? new Response(page.body, { status: 404, headers: page.headers }) : page
}
/**
 * The solutions of the days lie in /judge/ among the files of the game (boards.ts), and nobody may have them, or hear whether there
 * is one. The same address can be written in many ways, with signs in their code or with two strokes, so no address with this word
 * as one of its parts is answered. No page has it.
 */
const isSecret = (pathname: string): boolean => /(?:^|[\\/])judge(?:[\\/]|$)/i.test(pathname.replace(/%[0-9a-f]{2}/gi, code => String.fromCharCode(Number.parseInt(code.slice(1), 16))))

/**
 * The same address over HTTPS. The zone answers plain http too, and what is typed on such a page, or sent from it, can be read
 * on the way. So nothing is shown there. Another port than the usual one speaks no HTTPS.
 */
function secured(address: string): Response {
  const url = new URL(address)
  url.protocol = 'https:'
  url.port = ''
  return new Response(null, { status: 301, headers: { 'Location': url.href } })
}

/** The network that an address belongs to. One household has a whole /64 of IPv6 addresses, so these count as one. */
export function networkOf(address: string): string {
  if (!address.includes(':')) return address
  const [head = '', tail] = address.toLowerCase().split('::')
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  return groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')
}

export function createApp({ local = false, now = Date.now, patience = 10_000, beat = 1_500, log = console.log }: AppOptions = {}) {
  const cookie = cookieFor(local)
  type Call = { request: Request; env: Env; context: Context; origin: string }
  const session = (request: Request) => hashOf(cookieOf(request, cookie.name))
  // A dead cookie stays, here and in GET /api/me: by the time the answer arrives, the player may have signed in and have a new one.
  const signedOut = () => refuse(401, 'signed_out')

  async function me({ request, env }: Call): Promise<Response> {
    const token = cookieOf(request, cookie.name), hash = await hashOf(token), time = now()
    const found = hash && await findSession(env.DB, hash, time), zone = Number(new URL(request.url).searchParams.get('zone'))
    if (!found) return json({ player: null } satisfies MeAnswer)
    const skill = await tellSkill(env.DB, found.player.id, isZone(zone) ? zone : 0, time)
    return json({ player: found.player, skill } satisfies MeAnswer, 200, found.until ? { 'Set-Cookie': cookie.keep(token!, found.until, time) } : {})
  }

  async function allowed(env: Env, visitor: string, identifier: string): Promise<boolean> {
    const name = identifier.trim().toLowerCase()
    return (await env.SIGN_IN.limit({ key: networkOf(visitor) })).success && (await env.SIGN_IN_NAME.limit({ key: await digest(name) })).success
  }
  const slowDown = () => refuse(429, 'slow_down', { 'Retry-After': '60' })

  async function account({ request, env, context, origin }: Call, step: AccountStep): Promise<Response> {
    guard(request, origin)
    const wanted = readAccount(step, await readJson(request, LOGIN))
    if (!wanted) return refuse(400, 'bad_request')
    const visitor = request.headers.get('CF-Connecting-IP') ?? ''
    if (!await allowed(env, visitor, wanted.email)) return slowDown()
    const result = await askAccount(env.LIBRARY_ORIGIN, wanted, visitor, patience, task => context.waitUntil(task))
    if (result === 'ok') return json({ ok: true }, step === 'start' ? 202 : 200)
    if (result === 'slow_down') return slowDown()
    if (result === 'library_offline') return refuse(503, result)
    return refuse(result === 'username_taken' ? 409 : 400, result)
  }

  async function login({ request, env, context, origin }: Call): Promise<Response> {
    const started = Date.now()
    /** One line for every sign-in, without a name or an address: enough to see trouble, or somebody who tries passwords. */
    const note = (result: string, more?: object) => log(JSON.stringify({ event: 'sign_in', result, ...more }))
    guard(request, origin)
    const wanted = readLogin(await readJson(request, LOGIN))
    if (!wanted) return refuse(400, 'bad_request')
    const visitor = request.headers.get('CF-Connecting-IP') ?? ''
    if (!await allowed(env, visitor, wanted.identifier)) { note('slow_down'); return slowDown() }

    const answer = await askLibrary(env.LIBRARY_ORIGIN, wanted, visitor, patience, task => context.waitUntil(task))
    if ('user' in answer) {
      const time = now(), { player, token, until } = await openSession(env.DB, answer.user, await session(request), time)
      note('ok')
      return json({ player }, 200, { 'Set-Cookie': cookie.keep(token, until, time) })
    }
    const { refused, step, status } = answer
    note(refused, { step, status })
    if (refused === 'library_offline') return refuse(503, refused)
    if (refused === 'check_failed') return refuse(400, refused)
    await new Promise(done => setTimeout(done, beat - (Date.now() - started) % beat))
    return refuse(401, refused)
  }

  async function logout({ request, env, origin }: Call): Promise<Response> {
    guard(request, origin)
    const hash = await session(request)
    if (hash) await closeSession(env.DB, hash)
    return json({ ok: true }, 200, { 'Set-Cookie': cookie.drop })
  }

  async function synchronise({ request, env, origin }: Call): Promise<Response> {
    guard(request, origin)
    const token = cookieOf(request, cookie.name), hash = await hashOf(token), time = now()
    if (!hash) return signedOut()
    const wanted = readSync(await readJson(request, LIMITS.body), time)
    if (!wanted) return refuse(400, 'bad_request')
    const done = await sync(env.DB, hash, time, wanted)
    if (!done) return signedOut()
    return json(done.answer, 200, done.until ? { 'Set-Cookie': cookie.keep(token!, done.until, time) } : {})
  }

  async function eraseAll({ request, env, origin }: Call): Promise<Response> {
    guard(request, origin)
    const hash = await session(request)
    if (!hash) return signedOut()
    const body = await readJson(request, SMALL) as { confirm?: unknown; player?: unknown } | null
    if (body?.confirm !== true) return refuse(400, 'bad_request')
    const found = await findSession(env.DB, hash, now())
    if (!found || (body.player !== undefined && body.player !== found.player.id)) return signedOut()
    await erase(env.DB, found.player.id)
    return json({ ok: true }, 200, { 'Set-Cookie': cookie.drop })
  }

  const routes = new Map<string, [method: string, answer: (call: Call) => Promise<Response>]>([
    ['/api/me', ['GET', me]],
    ['/api/login', ['POST', login]],
    ['/api/account/start', ['POST', call => account(call, 'start')]],
    ['/api/account/finish', ['POST', call => account(call, 'finish')]],
    ['/api/logout', ['POST', logout]],
    ['/api/sync', ['POST', synchronise]],
    ['/api/erase', ['POST', eraseAll]],
    ...rankingRoutes({ cookie, now }),
  ])

  return async function answer(request: Request, env: Env, context: Context): Promise<Response> {
    const { origin, pathname, protocol, hostname } = new URL(request.url), forApi = pathname === '/api' || pathname.startsWith('/api/')
    try {
      if (protocol !== 'https:' && !local && !HERE.test(hostname)) return forApi ? refuse(403, 'forbidden') : secured(request.url)
      if (!forApi) return await pageOrFile(request, env.ASSETS)
      const route = routes.get(pathname)
      if (!route) return refuse(404, 'not_found')
      if (request.method !== route[0]) return refuse(405, 'wrong_method', { 'Allow': route[0] })
      return await route[1]({ request, env, context, origin })
    } catch (error) {
      if (error instanceof Response) return error
      // Of an error only its kind is safe to write down. D1_ERROR speaks of our own SQL, never of the values.
      const { name, message } = error instanceof Error ? error : { name: typeof error, message: '' }
      log(JSON.stringify({ event: 'failed', path: pathname, error: message.startsWith('D1_ERROR') ? message.slice(0, 200) : name }))
      return refuse(500, 'server_error')
    }
  }
}
