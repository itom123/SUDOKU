import { readdirSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse, type Route } from '../../src/ui/app/router.ts'
import { createApp, networkOf } from '../src/app.ts'
import { readBytes } from '../src/http.ts'
import { ADA } from './fake-library.ts'
import type { Browser } from './local.ts'
import { codeOf, openAssets, openWorld, ORIGIN, playerOf, type World } from './world.ts'

let world: World, ada: Browser
beforeEach(async () => { world = await openWorld(); ada = await world.signedIn(ADA) })
afterEach(() => world.close())

const WRITES: [path: string, body: object][] = [
  ['/api/login', { identifier: 'ada', password: ADA.password, turnstileToken: 'ok' }],
  ['/api/logout', {}],
  ['/api/sync', { since: 0, records: [{ stage: '1-1', first: 1, best: 1, clean: true, plays: 1 }], games: [] }],
  ['/api/erase', { confirm: true }],
]

describe.each(WRITES)('%s', (path, body) => {
  const untouched = async () => {
    expect(world.rows('SELECT count(*) AS n FROM sessions')).toEqual([{ n: 1 }])
    expect(world.rows('SELECT count(*) AS n FROM records')).toEqual([{ n: 0 }])
    expect(await playerOf(ada)).not.toBeNull()
  }
  it.each<[string, string | null]>([
    ['of another site', 'https://evil.example'], ['of a sister site', 'https://library.test'], ['that only looks like ours', `${ORIGIN}.evil.example`],
    ['without HTTPS', ORIGIN.replace('https', 'http')], ['with another port', `${ORIGIN}:8443`], ['in capitals', ORIGIN.toUpperCase()], ['null', 'null'], ['that is empty', ''], ['that is missing', null],
  ])('refuses an origin %s', async (_name, origin) => {
    expect(await codeOf(await ada.post(path, body, { Origin: origin }))).toEqual([403, 'forbidden'])
    await untouched()
  })
  it.each<[string, string | null]>([
    ['text/plain', 'text/plain'], ['a form', 'application/x-www-form-urlencoded'], ['multipart', 'multipart/form-data; boundary=x'],
    ['JSON inside plain text', 'text/plain; application/json'], ['something like JSON', 'application/json5'], ['nothing', null],
  ])('refuses the content type %s', async (_name, type) => {
    // Without a type of its own, a text body becomes text/plain, as in a browser.
    expect(await codeOf(await ada.post(path, body, { 'Content-Type': type }))).toEqual([415, 'wrong_type'])
    await untouched()
  })
  it('takes JSON with a charset', async () => {
    expect((await ada.post(path, body, { 'Content-Type': 'Application/JSON; charset=utf-8' })).status).toBe(200)
  })
  it('answers other methods with 405 and never with a permission for other sites', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const response = await ada.send(path, { method }, { 'Origin': 'https://evil.example', 'Access-Control-Request-Method': 'POST' })
      expect(await codeOf(response)).toEqual([405, 'wrong_method'])
      expect(response.headers.get('Allow')).toBe('POST')
      expect([...response.headers.keys()].filter(name => name.startsWith('access-control'))).toEqual([])
    }
    await untouched()
  })
})

/** A body that says how much of it was read. */
function chunks(count: number, size: number) {
  let sent = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) { if (sent++ < count) controller.enqueue(new Uint8Array(size).fill(32)); else controller.close() },
  })
  return { stream, sent: () => sent }
}

describe('bodies', () => {
  it.each([['/api/login', 16 * 1024], ['/api/sync', 256 * 1024], ['/api/erase', 1024]])('of more than allowed are refused at %s', async (path, most) => {
    expect(await codeOf(await ada.post(path, ' '.repeat(most + 1)))).toEqual([413, 'too_large'])
    expect(await codeOf(await ada.post(path, ' '.repeat(most)))).toEqual([400, 'bad_request']) // read, but no JSON
  })
  it('are cut off while they come in, whatever length they claim', async () => {
    for (const claim of [undefined, '10']) {
      const { stream, sent } = chunks(10_000, 16 * 1024)
      const headers = { 'Origin': ORIGIN, 'Content-Type': 'application/json', ...(claim && { 'Content-Length': claim }) }
      expect(await codeOf(await ada.send('/api/sync', { method: 'POST', body: stream, duplex: 'half' }, headers))).toEqual([413, 'too_large'])
      expect(sent()).toBeLessThan(25)
    }
  })
  it('that claim to be huge are not read at all', async () => {
    const { stream, sent } = chunks(10, 10)
    const message = new Response(stream, { headers: { 'Content-Length': '999999999' } })
    expect(await readBytes(message, 1000)).toBeNull()
    expect(sent()).toBeLessThan(2)
  })
  it.each<[string, BodyInit]>([
    ['nothing', ''], ['half an object', '{"since":0,'], ['two values', '{} {}'], ['NaN', 'NaN'],
    ['bytes that are no text', new Uint8Array([...new TextEncoder().encode('{"since":0,"records":[],"games":[],"x":"'), 0xff, 0xfe, 0x22, 0x7d])],
  ])('with %s are refused', async (_name, body) => {
    const headers = { 'Origin': ORIGIN, 'Content-Type': 'application/json' }
    expect(await codeOf(await ada.send('/api/sync', { method: 'POST', body }, headers))).toEqual([400, 'bad_request'])
  })
  it('that break off are refused', async () => {
    const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"since"')); controller.error(new Error('gone')) } })
    expect((await ada.send('/api/sync', { method: 'POST', body, duplex: 'half' }, { 'Origin': ORIGIN, 'Content-Type': 'application/json' })).status).toBe(400)
    expect(world.lines).toHaveLength(1) // the sign-in
  })
  it('nested without end do no harm', async () => {
    const deep = `{"since":0,"records":[],"games":[],"settings":{"at":1,"value":{"a":${'['.repeat(100_000)}${']'.repeat(100_000)}}}}`
    expect(await codeOf(await ada.post('/api/sync', deep))).toEqual([400, 'bad_request'])
    expect(await codeOf(await ada.post('/api/sync', '['.repeat(200_000)))).toEqual([400, 'bad_request'])
  })
})

describe('addresses', () => {
  it('answers what it does not know with 404', async () => {
    for (const path of ['/api', '/api/', '/api/players', '/api/me/', '/api/login/..%2fme', '/api/__proto__', '/api/constructor']) expect(await codeOf(await ada.get(path)), path).toEqual([404, 'not_found'])
  })
  it('leaves everything else to the files, and gives the first page where there is none', async () => {
    const files = new Set(['/', '/assets/app.js'])
    world.env.ASSETS = { fetch: async request => { const { pathname } = new URL(request.url); return files.has(pathname) ? new Response(`file ${pathname}`) : new Response(null, { status: 404, headers: { 'Cache-Control': 'immutable' } }) } }
    for (const path of ['/', '/play/1-1', '/apis', '/a.b/c']) expect(await (await ada.get(path)).text(), path).toBe('file /')
    expect(await (await ada.get('/assets/app.js')).text()).toBe('file /assets/app.js')
    const gone = await ada.get('/assets/old.js')
    expect([gone.status, gone.headers.get('Cache-Control')]).toEqual([404, 'no-store'])
    for (const path of ['/', '/play/1-1', '/assets/app.js']) expect(await codeOf(await ada.post(path, { a: 1 })), path).toEqual([405, 'wrong_method'])
  })
  describe('of pages', () => {
    /** Addresses of every page that the router knows. A new page does not compile here until it has one. */
    const PAGES: Record<Exclude<Route['page'], 'missing'>, readonly string[]> = {
      home: ['/'], level: ['/level/3', '/level/12', '/level/3/'], play: ['/play/1-1', '/play/12-12', '/play/d-2026-12-27-5', '/play/d-2020-01-01-1', '/play/d-2099-12-31-12'],
      daily: ['/daily', '/daily/2026-12', '/daily/2026-12-27'], months: ['/daily/months', '/daily/months/2026-12'], lessons: ['/lessons'], lesson: ['/lessons/x-wing'], history: ['/history'], ranking: ['/ranking', '/ranking?x=1'],
      record: ['/record'], certificate: ['/certificate'], about: ['/about'], open: ['/open'],
    }
    const NONE = ['/nonsense', '/level/99', '/level/0', '/level', '/play/13-1', '/play', '/daily/2026-13', '/daily/2026-02-30', '/play/d-2026-12-27', '/play/d-2026-12-27-13', '/about/us', '/lessons/x-wing/more', '/assets/']
    beforeEach(() => {
      world.env.ASSETS = { fetch: async request => {
        if (new URL(request.url).pathname !== '/') return new Response(null, { status: 404 })
        if (request.headers.has('If-None-Match')) return new Response(null, { status: 304 })
        return new Response(request.method === 'HEAD' ? null : 'the page', { headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': `default-src 'self'` } })
      } }
    })
    it('answers 200 for every page of the router', async () => {
      const files = readdirSync(new URL('../../src/ui/pages/', import.meta.url)).flatMap(name => /^(.+)Page\.vue$/.exec(name)?.[1]!.toLowerCase() ?? [])
      expect(Object.keys(PAGES).concat('missing').sort()).toEqual(files.sort())
      for (const [page, paths] of Object.entries(PAGES)) for (const path of paths) {
        expect(parse(new URL(path, ORIGIN).pathname).page, path).toBe(page)
        const response = await ada.get(path)
        expect([response.status, await response.text()], path).toEqual([200, 'the page'])
      }
    })
    it('answers 404 with the same page for what the router does not know', async () => {
      for (const path of NONE) {
        expect(parse(path).page, path).toBe('missing')
        const response = await ada.get(path), head = await ada.send(path, { method: 'HEAD' })
        expect([response.status, await response.text(), response.headers.get('Content-Type'), response.headers.get('Content-Security-Policy')], path).toEqual([404, 'the page', 'text/html', `default-src 'self'`])
        expect([head.status, await head.text()], path).toEqual([404, ''])
      }
    })
    it('gives the whole page with 404 also to a browser that has it already', async () => {
      const again = (path: string) => ada.send(path, {}, { 'If-None-Match': '"x"' })
      expect((await again('/about')).status).toBe(304)
      const response = await again('/nonsense')
      expect([response.status, await response.text()]).toEqual([404, 'the page'])
    })
  })
  it('gives nobody the solutions of a day, however he asks, and does not say whether there are any', async () => {
    const files = openAssets()
    // Every address that Cloudflare could take for the file, or this computer.
    world.env.ASSETS = { fetch: request => files.fetch(new Request(new URL(decodeURIComponent(new URL(request.url).pathname).replace(/^[\\/]+/, '/').toLowerCase(), ORIGIN))) }
    const day = '2027-01-04.json', ways = [`/judge/${day}`, `/judge/${day}?x=1`, `//judge/${day}`, `/%6Audge/${day}`, `/%6a%75%64%67%65/${day}`, `/judge%2F${day}`, `/judge%5c${day}`, `/JUDGE/${day}`, `/./judge/${day}`, `/x/../judge/${day}`, `/assets/..%2fjudge/${day}`, '/judge/2027-01-05.json', '/judge/2099-01-01.json', '/judge/', '/judge']
    for (const path of ways) for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
      const response = await ada.send(path, { method }, { Range: 'bytes=0-9', 'If-None-Match': '"x"', Origin: ORIGIN })
      expect([response.status, response.headers.get('Cache-Control'), await response.text()], `${method} ${path}`).toEqual([404, 'no-store', ''])
    }
    expect(files.asked).toEqual([])
    // Only a part with exactly this name is meant.
    for (const path of ['/judges', '/play/judge-1', `/daily/${day}`]) expect((await ada.get(path)).status, path).toBe(200)
  })
  describe('without HTTPS', () => {
    const plain = (path: string, init: RequestInit & { duplex?: 'half' } = {}, app = world.app) => app(new Request(path.startsWith('/') ? `http://sudoku.test${path}` : path, init), world.env, { waitUntil: () => {} })
    it('send every page on to HTTPS, and show nothing', async () => {
      world.env.ASSETS = { fetch: async () => { throw new Error('asked for a file') } }
      for (const path of ['/', '/play/1-1', '/daily/2027-01?from=%2Fa%20b&x=1', '/index.html', '//evil.example/', '/apis'])
        for (const method of ['GET', 'HEAD', 'POST']) {
          const response = await plain(path, { method, ...(method === 'POST' && { body: 'password=secret' }) })
          expect([response.status, response.headers.get('Location'), await response.text()], `${method} ${path}`).toEqual([301, `https://sudoku.test${path}`, ''])
        }
      expect((await plain('http://sudoku.test:8080/play/1-1')).headers.get('Location')).toBe('https://sudoku.test/play/1-1')
    })
    it('refuse every call, whatever it is, and read nothing of it', async () => {
      for (const path of ['/api', '/api/me', '/api/none', '/api/ranking']) expect(await codeOf(await plain(path)), path).toEqual([403, 'forbidden'])
      const { DB } = world.env, headers = { 'Origin': 'http://sudoku.test', 'Content-Type': 'application/json', 'Cookie': `__Host-ag_sudoku=${ada.jar.get('__Host-ag_sudoku')}` }
      world.env.DB = { prepare: () => { throw new Error('asked') }, batch: () => { throw new Error('asked') } }
      for (const [path] of WRITES) {
        const { stream, sent } = chunks(10, 1024), asked = world.library.calls.length
        expect(await codeOf(await plain(path, { method: 'POST', body: stream, duplex: 'half', headers })), path).toEqual([403, 'forbidden'])
        expect([sent() < 2, world.library.calls.length], path).toEqual([true, asked])
      }
      world.env.DB = DB
      expect(await playerOf(ada)).not.toBeNull()
    })
    it('are answered on this computer, where nobody listens', async () => {
      world.env.ASSETS = { fetch: async () => new Response('the page') }
      for (const host of ['localhost:8787', '127.0.0.1:8787', '[::1]:8787']) expect(await (await plain(`http://${host}/play/1-1`)).text(), host).toBe('the page')
      for (const host of ['localhost.evil.example', '127.0.0.1.evil.example', 'notlocalhost']) expect((await plain(`http://${host}/`)).status, host).toBe(301)
      expect((await plain('/', {}, createApp({ local: true }))).status).toBe(200)
    })
  })
  it('marks every answer as private JSON', async () => {
    for (const response of [await ada.get('/api/me'), await ada.get('/api/none'), await ada.post('/api/sync', { since: 0, records: [], games: [] }), await ada.post('/api/logout', {})]) {
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
      expect(response.headers.get('Content-Type')).toMatch(/^application\/json/)
    }
  })
  it('knows the network of an address', () => {
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7')
    expect(networkOf('2001:0DB8:0000:0042:1:2:3:4')).toBe('2001:db8:0:42')
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0')
    expect(networkOf('::1')).toBe('0:0:0:0')
    expect(networkOf('1::')).toBe('1:0:0:0')
    expect(networkOf('')).toBe('')
  })
})

describe('trouble inside', () => {
  it('is answered without details and logged without values', async () => {
    world.env.DB = { ...world.env.DB, prepare: () => { throw new TypeError(`secret ${ada.jar.get('__Host-ag_sudoku')}`) } }
    const response = await ada.get('/api/me')
    expect(await codeOf(response)).toEqual([500, 'server_error'])
    expect(world.lines.slice(1)).toEqual(['{"event":"failed","path":"/api/me","error":"TypeError"}'])
  })
  it('of the database is named in the log', async () => {
    world.db.raw.exec('DROP TABLE sessions')
    expect((await ada.get('/api/me')).status).toBe(500)
    expect(world.lines.slice(1)).toEqual(['{"event":"failed","path":"/api/me","error":"D1_ERROR: no such table: sessions"}'])
  })
})
