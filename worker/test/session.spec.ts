import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cookieOf } from '../src/http.ts'
import { cookieFor } from '../src/session.ts'
import { ADA, GRACE } from './fake-library.ts'
import { codeOf, DAY, openWorld, playerOf, syncOf, type World } from './world.ts'

const NAME = '__Host-ag_sudoku'
let world: World
beforeEach(async () => { world = await openWorld() })
afterEach(() => world.close())

const signIn = { identifier: 'ada', password: ADA.password, turnstileToken: 'ok' }
/** A browser that has nothing but this cookie. */
const holding = (token: string) => { const at = world.browser(); at.jar.set(NAME, token); return at }
const sessions = () => world.rows('SELECT * FROM sessions')

describe('the cookie', () => {
  it('has all its locks', async () => {
    const response = await world.browser().post('/api/login', signIn)
    expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(/^__Host-ag_sudoku=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure$/)])
  })
  it('goes without Secure and __Host- on the local server only', () => {
    expect(cookieFor(true).keep('t', 5000, 0)).toBe('ag_sudoku=t; Path=/; Max-Age=5; HttpOnly; SameSite=Lax')
    expect(cookieFor(false).drop).toBe('__Host-ag_sudoku=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure')
  })
  it('is not in the database, only its hash is', async () => {
    const at = await world.signedIn(ADA), token = at.jar.get(NAME)!
    expect(world.everything()).not.toContain(token)
    expect(sessions()[0]!.token_hash).toBe(createHash('sha256').update(token).digest('base64url'))
  })
  it('is another one at every sign-in', async () => {
    const tokens = await Promise.all(Array.from({ length: 20 }, async () => (await world.signedIn(ADA)).jar.get(NAME)))
    expect(new Set(tokens).size).toBe(20)
  })
  it('is found among others', async () => {
    const at = await world.signedIn(ADA), token = at.jar.get(NAME)!
    expect(await (await world.browser().send('/api/me', {}, { Cookie: `x=1; ${NAME}x=2;  ${NAME}=${token} ; y=${NAME}=3` })).json()).toMatchObject({ player: { username: 'ada' } })
  })
  it('cannot be planted by another site of our domain', () => {
    const seen = (cookies: string) => cookieOf({ headers: new Map([['Cookie', cookies]]) } as unknown as Request, NAME)
    // Only we can set a `__Host-` name. But Chromium lets a sister site set one with a wide space before it, and Cloudflare reads headers as UTF-8.
    for (const sign of ['\u2000', '\u3000', '\u00a0', '\ufeff', '\t', '\v', '\f'])
      for (const planted of [`${sign}${NAME}=planted`, `${NAME}${sign}=planted`]) {
        expect(seen(`${planted}; ${NAME}=ours`), JSON.stringify(planted)).toBe('ours')
        expect(seen(planted), JSON.stringify(planted)).toBeNull()
      }
    // WebKit takes a cookie without a name whose value is all of this. It arrives like ours, and nobody can tell which is which.
    for (const both of [`${NAME}=planted; ${NAME}=ours`, `${NAME}=ours; ${NAME}=planted`]) expect(seen(both)).toBeNull()
    expect(seen(`${NAME}=ours`)).toBe('ours')
  })
})

describe('GET /api/me', () => {
  it('knows nobody without a session, and then sets no cookie', async () => {
    const response = await world.browser().get('/api/me')
    expect(await response.json()).toEqual({ player: null })
    expect(response.headers.getSetCookie()).toEqual([])
  })
  it.each([['made up', 'A'.repeat(43)], ['too short', 'abc'], ['empty', ''], ['with SQL', "' OR 1=1 --"], ['the hash of a real one', '<hash>'], ['endless', 'A'.repeat(5000)]])('knows nobody by a cookie that is %s, and leaves it alone', async (_name, token) => {
    await world.signedIn(ADA)
    const response = await holding(token === '<hash>' ? String(sessions()[0]!.token_hash) : token).get('/api/me')
    expect(await response.json()).toEqual({ player: null })
    // The player may have signed in before this answer arrives. To take the cookie away then would sign him out again.
    expect(response.headers.getSetCookie()).toEqual([])
  })
})

describe('a session', () => {
  it('ends 30 days after the last visit', async () => {
    const at = await world.signedIn(ADA), token = at.jar.get(NAME)!
    world.clock.now += 30 * DAY - 1
    expect(await playerOf(holding(token))).not.toBeNull()
    world.clock.now += 30 * DAY
    expect(await playerOf(holding(token))).toBeNull()
    expect(await codeOf(await holding(token).post('/api/sync', { since: 0, records: [], games: [] }))).toEqual([401, 'signed_out'])
    expect(await codeOf(await holding(token).post('/api/erase', { confirm: true }))).toEqual([401, 'signed_out'])
  })
  it('goes on with every visit, but ends 180 days after the sign-in', async () => {
    const at = await world.signedIn(ADA)
    let days = 0
    while (await playerOf(at)) { world.clock.now += DAY; days++ }
    expect(days).toBe(180)
  })
  it.each(['GET /api/me', 'POST /api/sync'])('is made longer once a day at most by %s', async route => {
    const at = await world.signedIn(ADA), opened = world.clock.now
    const visit = async () => (route === 'GET /api/me' ? at.get('/api/me') : at.post('/api/sync', { since: 0, records: [], games: [] })).then(response => response.headers.getSetCookie())
    expect(await visit()).toEqual([])
    world.clock.now += DAY - 1
    expect(await visit()).toEqual([])
    world.clock.now += 1
    expect(await visit()).toEqual([expect.stringMatching(new RegExp(`^${NAME}=${at.jar.get(NAME)}; Path=/; Max-Age=2592000; HttpOnly`))])
    expect(await visit()).toEqual([])
    expect(sessions()).toEqual([expect.objectContaining({ opened_at: opened, renewed_at: opened + DAY, expires_at: opened + 31 * DAY })])
    // Near the end the cookie gets no more than what is left of the 180 days.
    let last: string[] = []
    for (const day of [28, 48, 68, 88, 108, 128, 148, 168]) { world.clock.now = opened + day * DAY; last = await visit() }
    expect(last).toEqual([expect.stringContaining(`Max-Age=${12 * 86_400};`)])
  })
  it('is over after the sign-out, also for a copy of the cookie', async () => {
    const at = await world.signedIn(ADA), copy = holding(at.jar.get(NAME)!)
    expect(await playerOf(copy)).not.toBeNull()
    const response = await at.post('/api/logout', {})
    expect(await response.json()).toEqual({ ok: true })
    expect(at.jar.size).toBe(0)
    expect(await playerOf(copy)).toBeNull()
    expect(sessions()).toEqual([])
  })
  it('can be closed twice, or without being there', async () => {
    const at = await world.signedIn(ADA), copy = holding(at.jar.get(NAME)!)
    for (const one of [at, copy, world.browser(), holding('junk')]) expect((await one.post('/api/logout', {})).status).toBe(200)
  })
  it('leaves the sessions on other devices alone when it is closed', async () => {
    const phone = await world.signedIn(ADA), desk = await world.signedIn(ADA)
    await phone.post('/api/logout', {})
    expect(await playerOf(desk)).toMatchObject({ username: 'ada' })
  })
  it('makes place for the next one in the same browser', async () => {
    const at = await world.signedIn(ADA), before = holding(at.jar.get(NAME)!)
    await at.post('/api/login', { identifier: 'grace', password: GRACE.password, turnstileToken: 'ok' })
    expect(await playerOf(at)).toMatchObject({ username: 'grace' })
    expect(await playerOf(before)).toBeNull()
    expect(sessions()).toHaveLength(1)
  })
  it('stays when a sign-in over it is refused', async () => {
    const at = await world.signedIn(ADA)
    await at.post('/api/login', { ...signIn, password: 'wrong' })
    expect(await playerOf(at)).toMatchObject({ username: 'ada' })
  })
  it('that is over is swept away at a later sign-in, at most 100 at a time', async () => {
    const { id } = (await playerOf(await world.signedIn(ADA)))!
    const insert = world.db.raw.prepare('INSERT INTO sessions VALUES (?, ?, 0, 0, ?)')
    for (let index = 0; index < 150; index++) insert.run(`old ${index}`, id, world.clock.now - index)
    insert.run('still good', id, world.clock.now + 1)
    await world.signedIn(GRACE)
    expect(sessions()).toHaveLength(1 + 50 + 1 + 1)
    await world.signedIn(GRACE)
    expect(sessions().map(row => row.token_hash)).toContain('still good')
    expect(sessions()).toHaveLength(1 + 1 + 2)
  })
})

describe('POST /api/erase', () => {
  const record = { stage: '1-1', first: 1, best: 1, clean: true, plays: 1 }, game = { stage: '1-2', state: 'aXYZ', elapsed: 5, at: 9, base: 0 }

  it('deletes the player with everything, and nobody else', async () => {
    const phone = await world.signedIn(ADA), desk = await world.signedIn(ADA), grace = await world.signedIn(GRACE)
    for (const at of [desk, grace]) await syncOf(at, { records: [record], games: [game], settings: { value: { theme: 'dark' }, at: 1 } })
    const response = await phone.post('/api/erase', { confirm: true })
    expect(await response.json()).toEqual({ ok: true })
    expect(phone.jar.size).toBe(0)
    expect(await playerOf(desk)).toBeNull()
    for (const table of ['players', 'sessions', 'records', 'games']) expect(world.rows(`SELECT count(*) AS n FROM ${table}`), table).toEqual([{ n: 1 }])
    expect(world.everything()).not.toMatch(/ada/i)
    expect(await syncOf(grace)).toMatchObject({ records: [record], games: [{ stage: '1-2' }], settings: { value: { theme: 'dark' } } })
  })
  it('gives a player who comes back an empty account with a new id', async () => {
    const before = await world.signedIn(ADA), old = await playerOf(before)
    await syncOf(before, { records: [record] })
    await before.post('/api/erase', { confirm: true })
    const after = await world.signedIn(ADA)
    expect((await playerOf(after))!.id).not.toBe(old!.id)
    expect(await syncOf(after)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
  })
  it.each([{}, { confirm: false }, { confirm: 'true' }, { confirm: 1 }, null, [true]])('does nothing for %j', async body => {
    const at = await world.signedIn(ADA)
    expect(await codeOf(await at.post('/api/erase', body))).toEqual([400, 'bad_request'])
    expect(await playerOf(at)).not.toBeNull()
  })
  it('needs a session', async () => {
    expect(await codeOf(await world.browser().post('/api/erase', { confirm: true }))).toEqual([401, 'signed_out'])
  })
})
