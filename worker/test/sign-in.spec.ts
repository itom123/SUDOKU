import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNT_CODE, ADA, CLOSED, GRACE, send } from './fake-library.ts'
import { browser } from './local.ts'
import { codeOf, openWorld, ORIGIN, playerOf, type World } from './world.ts'

let world: World
beforeEach(async () => { world = await openWorld() })
afterEach(() => world.close())

const login = (more: object = {}, at = world.browser()) => at.post('/api/login', { identifier: 'ada', password: ADA.password, turnstileToken: 'ok', ...more })

describe('registration and password recovery', () => {
  const start = '/api/account/start', finish = '/api/account/finish'
  const register = { email: 'new@example.org', purpose: 'register' }
  const first = { ...register, turnstileToken: 'ok' }
  const last = { ...register, code: ACCOUNT_CODE, password: '  new password ', username: 'new' }

  it.each(['register', 'recover'])('%s needs a separate sign-in', async purpose => {
    const at = world.browser(), email = purpose === 'register' ? register.email : ADA.email
    const body = { email, purpose, code: ACCOUNT_CODE, password: last.password, ...(purpose === 'register' && { username: last.username }) }
    const begun = await at.post(start, { ...first, email, purpose, password: 'ignored', turnstile_token: 'ignored' })
    expect(begun.status).toBe(202)
    expect(await begun.json()).toEqual({ ok: true })
    const done = await at.post(finish, { ...body, role: 'ignored', turnstileToken: 'ignored' })
    expect(done.status).toBe(200)
    expect(await done.json()).toEqual({ ok: true })
    expect(world.library.calls.map(call => call.step)).toEqual(['csrf', 'account/start', 'csrf', 'account/finish'])
    expect(JSON.parse(world.library.calls[1]!.body)).toEqual({ email, purpose, turnstile_token: 'ok' })
    expect(JSON.parse(world.library.calls[3]!.body)).toEqual(body)
    expect(at.jar.size).toBe(0)
    expect(await playerOf(at)).toBeNull()
    expect(world.library.sessions.size).toBe(0)
    expect(world.rows('SELECT * FROM players')).toEqual([])
    expect((await login({ identifier: email, password: last.password }, at)).status).toBe(200)
  })

  it('refuses other origins, missing fields and malformed codes before any call', async () => {
    const at = world.browser()
    for (const [path, body] of [[start, first], [finish, last]] as const) {
      expect((await at.post(path, body, { Origin: 'https://elsewhere.test' })).status).toBe(403)
      expect((await at.get(path)).status).toBe(405)
    }
    for (const more of [{ email: 'no' }, { purpose: 'reset' }, { turnstileToken: '' }])
      expect(await codeOf(await at.post(start, { ...first, ...more }))).toEqual([400, 'bad_request'])
    for (const more of [{ code: '1234567' }, { code: '123456789' }, { code: 12345678 }, { code: '1234567a' }, { username: undefined }, { username: ' ' }, { password: [] }])
      expect(await codeOf(await at.post(finish, { ...last, ...more }))).toEqual([400, 'bad_request'])
    expect(world.library.calls).toEqual([])
  })

  it('returns only safe errors and keeps leading zeroes', async () => {
    const at = world.browser()
    expect(await codeOf(await at.post(start, { ...first, turnstileToken: 'wrong' }))).toEqual([400, 'check_failed'])
    await at.post(start, first)
    expect(await codeOf(await at.post(finish, { ...last, code: '01234567' }))).toEqual([400, 'invalid_code'])
    expect(JSON.parse(world.library.calls.at(-1)!.body).code).toBe('01234567')
    expect(await codeOf(await at.post(finish, { ...last, password: 'short' }))).toEqual([400, 'weak_password'])
    expect(await codeOf(await at.post(finish, { ...last, username: ADA.username }))).toEqual([409, 'username_taken'])
    world.library.instead['account/finish'] = (_, response) => send(response, 400, { error: { code: last.password, message: last } })
    const answer = await at.post(finish, last)
    expect(answer.status).toBe(503)
    expect(await answer.json()).toEqual({ error: { code: 'library_offline' } })
    for (const secret of [last.email, last.password, ACCOUNT_CODE]) expect(world.everything() + world.lines.join()).not.toContain(secret)
  })

  it('shares both limits with sign-in', async () => {
    await world.close()
    world = await openWorld({ signIns: 1, signInsByName: 1 })
    const at = world.browser()
    await at.post(start, first)
    expect(await codeOf(await at.post(finish, { ...last, email: ADA.email }))).toEqual([429, 'slow_down'])
    expect(await codeOf(await login({ identifier: last.email.toUpperCase() }, world.browser('198.51.100.2')))).toEqual([429, 'slow_down'])
    expect(world.library.calls).toHaveLength(2)
  })
})

describe('a good sign-in', () => {
  it('answers with the player and opens our own session', async () => {
    const at = world.browser(), response = await login({}, at)
    expect(response.status).toBe(200)
    const { player } = await response.json() as { player: object }
    expect(player).toEqual({ id: expect.stringMatching(/^[\w-]{22}$/), username: 'ada', displayName: 'Ada Lovelace' })
    expect(await playerOf(at)).toEqual(player)
  })
  it('takes the e-mail address too, with spaces and capitals', async () => {
    expect((await login({ identifier: '  ADA@Example.org ' })).status).toBe(200)
  })
  it('asks the library exactly as agreed', async () => {
    const at = world.browser()
    await login({}, at)
    await at.settled()
    const [csrf, signIn, signOut] = world.library.calls
    expect(world.library.calls.map(call => `${call.method} ${call.step}`)).toEqual(['GET csrf', 'POST login', 'POST logout'])
    expect(csrf!.headers.cookie).toBeUndefined()
    expect(JSON.parse(signIn!.body)).toEqual({ identifier: 'ada', password: ADA.password, turnstile_token: 'ok' })
    expect(signIn!.headers['content-type']).toBe('application/json')
    expect(signIn!.headers.cookie).toBe(`babel_csrf=${signIn!.headers['x-csrf-token']}`)
    expect(signOut!.headers.cookie).toMatch(/^babel_csrf=[\w-]{32}; babel_session=[\w-]{43}$/)
  })
  it('says from where the player comes', async () => {
    // Cloudflare makes the library's CF-Connecting-IP of it, and the library needs that for its check.
    const at = world.browser('2001:db8::7')
    await login({}, at)
    await at.settled()
    expect(world.library.calls.map(call => call.headers['x-real-ip'])).toEqual(['2001:db8::7', '2001:db8::7', '2001:db8::7'])
  })
  it('leaves no session open at the library', async () => {
    const at = world.browser()
    await login({}, at)
    await at.settled()
    expect(world.library.sessions.size).toBe(0)
  })
  it('does not mind when the library keeps its session', async () => {
    world.library.instead.logout = (_, response) => { response.destroy() }
    const at = world.browser()
    expect((await login({}, at)).status).toBe(200)
    await expect(at.settled()).resolves.toBeDefined()
  })
  it('keeps the id, the username and the display name, and nothing else', async () => {
    await login()
    expect(world.rows('SELECT * FROM players')).toEqual([{
      id: expect.any(String), library_id: 'usr_ada', username: 'ada', display_name: 'Ada Lovelace', cursor: 0, settings: null, settings_at: 0, settings_rev: 0, offer_day: 0, offer_from: 0, offer_rung: 1, offer_was: 1,
    }])
    expect(world.everything()).not.toMatch(/example\.org|reader|active/)
  })
  it('finds the same player again, under a new name if he has one', async () => {
    const first = await playerOf(await world.signedIn(ADA))
    world.library.instead.login = (_, response) => send(response, 200, { ok: true, user: { id: 'usr_ada', username: 'countess', displayName: 'Countess of Lovelace' } })
    const { player } = await (await login()).json() as { player: object }
    expect(player).toEqual({ id: first!.id, username: 'countess', displayName: 'Countess of Lovelace' })
    expect(world.rows('SELECT count(*) AS n FROM players')).toEqual([{ n: 1 }])
  })
  it('takes a number as id, and the username when there is no display name', async () => {
    world.library.instead.login = (_, response) => send(response, 200, { ok: true, user: { id: 42, username: 'plain', displayName: null } })
    expect((await (await login()).json() as { player: object }).player).toMatchObject({ username: 'plain', displayName: 'plain' })
    expect(world.rows('SELECT library_id FROM players')).toEqual([{ library_id: '42' }])
  })
})

describe('a refused sign-in', () => {
  it('says the same for a wrong password, an unknown name and a closed account', async () => {
    const answers = await Promise.all([{ password: 'wrong' }, { identifier: 'nobody' }, { identifier: CLOSED.username, password: CLOSED.password }].map(more => login(more)))
    const seen = await Promise.all(answers.map(async answer => [answer.status, [...answer.headers], await answer.text()]))
    expect(seen[0]).toEqual([401, expect.any(Array), '{"error":{"code":"invalid_credentials"}}'])
    expect(seen[1]).toEqual(seen[0])
    expect(seen[2]).toEqual(seen[0])
    expect(world.rows('SELECT count(*) AS n FROM players')).toEqual([{ n: 0 }])
  })
  it('takes as long for an unknown name as for a wrong password', async () => {
    await world.close()
    world = await openWorld({ beat: 400 })
    // The shared identity service checks a password in about 0.1 s and refuses an unknown name at once.
    world.library.instead.login = (request, response) => {
      const wait = request.headers['x-slow'] ? 0 : world.library.calls.at(-1)!.body.includes('"ada"') ? 120 : 0
      setTimeout(() => send(response, 401, { error: { code: 'invalid_credentials' } }), wait)
    }
    const time = async (identifier: string) => { const from = performance.now(); await login({ identifier, password: 'wrong' }); return performance.now() - from }
    const known = [await time('ada'), await time('ada')], unknown = [await time('nobody'), await time('nobody')]
    for (const took of [...known, ...unknown]) { expect(took).toBeGreaterThan(385); expect(took).toBeLessThan(480) }
  })
  it('passes on that the check failed', async () => {
    expect(await codeOf(await login({ turnstileToken: 'forged' }))).toEqual([400, 'check_failed'])
  })
  it('sets no cookie', async () => {
    const at = world.browser()
    await login({ password: 'wrong' }, at)
    await login({ turnstileToken: 'forged' }, at)
    expect(at.jar.size).toBe(0)
  })
})

describe('a library that is not itself', () => {
  beforeEach(async () => { await world.close(); world = await openWorld({ patience: 400 }) })
  const offline = async () => expect(await codeOf(await login())).toEqual([503, 'library_offline'])

  it('is off', async () => {
    await world.library.close()
    await offline()
    expect(world.lines).toEqual(['{"event":"sign_in","result":"library_offline","step":"csrf","status":0}'])
  })
  it.each(['csrf', 'login'] as const)('does not answer the %s call', async step => {
    world.library.instead[step] = () => {}
    const from = performance.now()
    await offline()
    expect(performance.now() - from).toBeLessThan(1500)
    expect(world.lines).toEqual([`{"event":"sign_in","result":"library_offline","step":"${step}","status":0}`])
  })
  it.each(['csrf', 'login'] as const)('stops in the middle of the %s answer', async step => {
    world.library.instead[step] = (_, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': `${step === 'csrf' ? 'babel_csrf' : 'babel_session'}=half; Path=/` })
      response.write('{"ok":')
    }
    await offline()
  })
  it('closes a session even when the rest of the answer was no use', async () => {
    world.library.instead.login = (_, response) => send(response, 200, { ok: true }, ['babel_session=orphan; Path=/; HttpOnly'])
    const at = world.browser()
    expect((await login({}, at)).status).toBe(503)
    await at.settled()
    expect(world.library.calls.at(-1)).toMatchObject({ step: 'logout', headers: { cookie: expect.stringContaining('babel_session=orphan') } })
  })
  it('gives no CSRF cookie', async () => {
    world.library.instead.csrf = (_, response) => send(response, 200, { csrf_token: 'x' })
    await offline()
    expect(world.library.calls).toHaveLength(1)
  })
  const user = { id: 'usr_x', username: 'x', displayName: 'X' }
  const nonsense: [string, number, string][] = [
    ['a page', 200, '<!doctype html><title>Down for a rest</title>'],
    ['nothing', 200, ''],
    ['null', 200, 'null'],
    ['a list', 200, '[]'],
    ['no user', 200, '{"ok":true}'],
    ['a user without ok', 200, JSON.stringify({ user })],
    ['a user without id', 200, JSON.stringify({ ok: true, user: { ...user, id: '' } })],
    ['a user whose id is an object', 200, JSON.stringify({ ok: true, user: { ...user, id: {} } })],
    ['a user with an endless id', 200, JSON.stringify({ ok: true, user: { ...user, id: 'x'.repeat(201) } })],
    ['a user without a name', 200, JSON.stringify({ ok: true, user: { ...user, username: 7 } })],
    ['too much', 200, JSON.stringify({ ok: true, user, more: 'x'.repeat(70_000) })],
    ['a 401 of somebody else', 401, '<h1>401</h1>'],
    ['a 401 with another code', 401, '{"error":{"code":"unauthenticated"}}'],
    ['a 400 of somebody else', 400, '<h1>400 Bad Request</h1>'],
    ['forbidden', 403, '{"error":{"code":"forbidden"}}'],
    ['slow down', 429, '{"error":{"code":"rate_limited"}}'],
    ['an error', 500, '{"error":{"code":"internal"}}'],
    ['an error of the tunnel', 530, 'error code: 1033'],
  ]
  it.each(nonsense)('answers the sign-in with %s', async (_name, status, body) => {
    world.library.instead.login = (_, response) => { response.writeHead(status); response.end(body) }
    await offline()
    expect(world.rows('SELECT count(*) AS n FROM players')).toEqual([{ n: 0 }])
  })
  it('does not follow a redirect with the password', async () => {
    world.library.instead.login = (_, response) => { response.writeHead(307, { Location: `${world.library.origin}/api/v2/auth/elsewhere` }); response.end() }
    await offline()
    expect(world.library.calls.map(call => call.step)).toEqual(['csrf', 'login'])
  })
  it('cuts names that are too long', async () => {
    world.library.instead.login = (_, response) => send(response, 200, { ok: true, user: { id: 'usr_long', username: 'u'.repeat(500), displayName: '\u{1F600}'.repeat(500) } })
    const { player } = await (await login()).json() as { player: { username: string; displayName: string } }
    expect(player.username).toBe('u'.repeat(100))
    expect(player.displayName).toBe('\u{1F600}'.repeat(100))
  })
})

it('writes one line for every sign-in, and nobody can be told from it', async () => {
  await world.close()
  world = await openWorld({ signIns: 5 })
  const at = world.browser()
  for (const more of [{}, { password: 'wrong' }, { identifier: 'nobody' }, { turnstileToken: 'forged' }, {}, {}]) await login(more, at)
  expect(world.lines).toEqual([
    '{"event":"sign_in","result":"ok"}',
    '{"event":"sign_in","result":"invalid_credentials","step":"login","status":401}',
    '{"event":"sign_in","result":"invalid_credentials","step":"login","status":401}',
    '{"event":"sign_in","result":"check_failed","step":"login","status":400}',
    '{"event":"sign_in","result":"ok"}',
    '{"event":"sign_in","result":"slow_down"}',
  ])
})

describe('what is sent', () => {
  it.each<[string, unknown]>([
    ['nothing', {}], ['null', null], ['a list', []], ['a text', '"ada"'], ['no password', { identifier: 'ada', turnstileToken: 'ok' }],
    ['no token', { identifier: 'ada', password: 'x' }], ['an empty name', { identifier: '  ', password: 'x', turnstileToken: 'ok' }],
    ['a list as password', { identifier: 'ada', password: ['x'], turnstileToken: 'ok' }], ['an object as name', { identifier: { $ne: null }, password: 'x', turnstileToken: 'ok' }],
    ['a number as token', { identifier: 'ada', password: 'x', turnstileToken: 1 }], ['a long name', { identifier: 'a'.repeat(255), password: 'x', turnstileToken: 'ok' }],
    ['a long password', { identifier: 'ada', password: 'x'.repeat(1025), turnstileToken: 'ok' }], ['a long token', { identifier: 'ada', password: 'x', turnstileToken: 'x'.repeat(2049) }],
  ])('refuses %s without asking the library', async (_name, body) => {
    expect(await codeOf(await world.browser().post('/api/login', body))).toEqual([400, 'bad_request'])
    expect(world.library.calls).toEqual([])
  })
  it('relays the three fields and drops all others', async () => {
    await login({ role: 'admin', user_agent: 'x', turnstile_token: 'other' })
    expect(Object.keys(JSON.parse(world.library.calls[1]!.body))).toEqual(['identifier', 'password', 'turnstile_token'])
  })
})

describe('too many tries', () => {
  const tries = async (count: number, make: (index: number) => Promise<Response>) => {
    const out: number[] = []
    for (let index = 0; index < count; index++) out.push((await make(index)).status)
    return out
  }
  beforeEach(async () => { await world.close(); world = await openWorld({ signIns: 3, signInsByName: 5 }) })
  afterEach(() => { vi.useRealTimers() })

  it('are forgotten when the next minute begins', async () => {
    const at = world.browser(), wrong = () => login({ password: 'wrong' }, at)
    expect(await tries(4, wrong)).toEqual([401, 401, 401, 429])
    world.clock.now += 59_999
    expect((await wrong()).status).toBe(429)
    world.clock.now++
    expect((await wrong()).status).toBe(401)
  })
  it('count together when a minute of the real clock ends between them', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    await world.close()
    world = await openWorld({ signIns: 3 }) // after the change of the clock, because a limiter keeps the one that it was made with
    const at = world.browser(), full = Date.UTC(2027, 0, 4, 12, 1)
    // One try each second. The third is the first of a new minute.
    const wrong = (index: number) => { vi.setSystemTime(full + (index - 2) * 1000); return login({ identifier: `name${index}` }, at) }
    expect(await tries(5, wrong)).toEqual([401, 401, 401, 429, 429])
  })
  it('are counted for each address', async () => {
    const at = world.browser('198.51.100.1')
    expect(await tries(5, index => login({ identifier: `name${index}` }, at))).toEqual([401, 401, 401, 429, 429])
    expect((await login({}, world.browser('198.51.100.2'))).status).toBe(200)
  })
  it('are counted for each name, however it is written', async () => {
    const names = ['ada', 'ADA', ' ada ', 'Ada', '\tada', 'ada', 'aDa']
    expect(await tries(7, index => login({ identifier: names[index], password: 'wrong' }, world.browser(`198.51.100.${index}`)))).toEqual([401, 401, 401, 401, 401, 429, 429])
    expect((await login({ identifier: 'grace', password: GRACE.password }, world.browser('198.51.100.99'))).status).toBe(200)
  })
  it('are not escaped with signs that only the library cuts off', async () => {
    // Python's strip() takes these off and JavaScript's trim() does not. So each spelling would be a name of its own here, and the same account there.
    for (const identifier of ['ada\x1c', '\x1d\x1eada', 'ada\x85', 'ada\x1f\x1f', 'a\0da'])
      expect(await codeOf(await login({ identifier })), JSON.stringify(identifier)).toEqual([400, 'bad_request'])
    expect(world.library.calls).toEqual([])
  })
  it('of a stranger do not lock the owner of a name out', async () => {
    const stranger = world.browser('198.51.100.1')
    expect(await tries(20, () => login({ turnstileToken: 'forged' }, stranger))).toEqual([400, 400, 400, ...Array<number>(17).fill(429)])
    expect((await login({}, world.browser('198.51.100.2'))).status).toBe(200)
  })
  it('do not reach the library, and say when to come back', async () => {
    const at = world.browser()
    await tries(3, () => login({ password: 'wrong' }, at))
    const asked = world.library.calls.length, answer = await login({}, at)
    expect(answer.headers.get('Retry-After')).toBe('60')
    expect(await codeOf(answer)).toEqual([429, 'slow_down'])
    expect(world.library.calls).toHaveLength(asked)
  })
  it('from one IPv6 network count together', async () => {
    const homes = ['2001:db8:1:2::1', '2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:0db8:0001:0002::3', '2001:DB8:1:2::4']
    expect(await tries(4, index => login({ identifier: `name${index}` }, world.browser(homes[index]!)))).toEqual([401, 401, 401, 429])
    expect((await login({}, world.browser('2001:db8:1:3::1'))).status).toBe(200)
  })
  it('are counted without the name in readable form', async () => {
    const keys: string[] = []
    world.env.SIGN_IN = world.env.SIGN_IN_NAME = { limit: async ({ key }) => { keys.push(key); return { success: true } } }
    await login({ identifier: 'ada@example.org' })
    expect(keys).toEqual(['203.0.113.7', expect.stringMatching(/^[\w-]{43}$/)])
  })
})

describe('secrets', () => {
  const PASSWORD = `pässwörd-${randomBytes(12).toString('hex')}`
  it('never reach a log, a table or an answer', async () => {
    const print = (['log', 'info', 'warn', 'error', 'debug'] as const).map(name => vi.spyOn(console, name).mockImplementation(() => {}))
    const answers: string[] = [], at = browser(world.app, world.env, { origin: ORIGIN })
    const attempt = async (more: object = {}) => {
      const response = await login({ password: PASSWORD, ...more }, at)
      answers.push(JSON.stringify([...response.headers]), await response.text())
    }
    await attempt()
    const good = (_: unknown, response: Parameters<typeof send>[0]) =>
      send(response, 200, { ok: true, role: 'reader', user: { ...ADA, password: undefined } }, ['babel_session=library-cookie-value; Path=/'])
    world.library.instead.login = good
    await attempt()
    // The answers of a broken library may even repeat what was sent.
    world.library.instead.login = (_, response) => { response.writeHead(500); response.end(world.library.calls.at(-1)!.body) }
    await attempt()
    world.library.instead.login = (_, response) => { response.writeHead(200); response.end(`${world.library.calls.at(-1)!.body}}`) }
    await attempt()
    // A database that fails while the password is still in memory.
    world.library.instead.login = good
    const { batch } = world.env.DB
    world.env.DB = { ...world.env.DB, batch: () => { throw new Error(`cannot store ${PASSWORD}`) } }
    await attempt()
    world.env.DB = { ...world.env.DB, batch }
    // JSON that is broken: the parser would quote it.
    answers.push(await (await at.post('/api/login', `{"identifier":"ada","password":"${PASSWORD}",`)).text())
    await at.settled()
    await world.library.close()
    await attempt()

    const said = [...world.lines, ...print.flatMap(spy => spy.mock.calls.flat().map(String)), ...answers].join('\n')
    print.forEach(spy => spy.mockRestore())
    expect(world.lines.length).toBeGreaterThan(2)
    const secrets = [PASSWORD, JSON.stringify(PASSWORD).slice(1, -1), encodeURIComponent(PASSWORD), Buffer.from(PASSWORD).toString('base64'), 'library-cookie-value', 'ada@example.org', ...at.jar.values()]
    for (const text of secrets) {
      expect(world.everything()).not.toContain(text)
      if (![...at.jar.values()].includes(text)) expect(said).not.toContain(text)
      expect(world.lines.join('\n')).not.toContain(text)
    }
    for (const call of world.library.calls) for (const value of [call.headers.cookie, call.headers['x-csrf-token']])
      if (value) expect(world.lines.join('\n')).not.toContain(value)
  })
})
