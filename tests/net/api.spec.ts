import { describe, expect, it } from 'vitest'
import { createApi, KEEPALIVE, zoneHere } from '../../src/net/api.ts'
import { isZone } from '../../worker/src/wire.ts'
import type { SyncRequest } from '../../worker/src/wire.ts'

const player = { id: 'p1', username: 'ada', displayName: 'Ada' }
const empty: SyncRequest = { since: 0, records: [], games: [] }
/** An api whose server always answers this. */
function answering(status: number, body: string | object, seen: [string, RequestInit][] = []) {
  return createApi(async (url, init) => { seen.push([String(url), init!]); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) })
}

describe('a call', () => {
  it('gives the value of a good answer', async () => {
    expect(await answering(200, { player }).me()).toEqual({ ok: true, value: player })
    expect(await answering(200, { player: null }).me()).toEqual({ ok: true, value: null })
    expect(await answering(200, { player }).login({ identifier: 'a', password: 'b', turnstileToken: 'c' })).toEqual({ ok: true, value: player })
    expect(await answering(200, { ok: true }).logout()).toEqual({ ok: true, value: true })
    expect(await answering(200, { ok: true }).erase('p1')).toEqual({ ok: true, value: true })
    const answer = { cursor: 1, records: [], games: [], conflicts: [] }
    expect(await answering(200, answer).sync(empty)).toEqual({ ok: true, value: answer })
  })
  it.each([
    [401, 'invalid_credentials'], [400, 'check_failed'], [429, 'slow_down'], [503, 'library_offline'], [401, 'signed_out'],
  ])('passes on %i %s', async (status, code) => {
    expect(await answering(status, { error: { code } }).login({ identifier: 'a', password: 'b', turnstileToken: 'c' })).toEqual({ ok: false, code })
  })
  it.each<[string, number, string | object]>([
    ['an error page', 502, '<html>'], ['nothing', 200, ''], ['a page', 200, '<!doctype html>'], ['null', 200, 'null'], ['another object', 200, { hello: 1 }],
    ['a code that we do not know', 400, { error: { code: 'bad_request' } }], ['an error without a code', 500, { error: 'x' }], ['a good status with an error', 200, { error: { code: 'signed_out' } }],
    ['a good body with a bad status', 500, { ok: true, player, cursor: 1, records: [], games: [], conflicts: [] }],
    ['a player without id', 200, { player: {} }], ['a sync without lists', 200, { cursor: 1, records: [], games: {} }], ['a sync without cursor', 200, { records: [], games: [], conflicts: [] }],
  ])('calls it a server error when it gets %s', async (_name, status, body) => {
    const api = answering(status, body)
    for (const answer of [await api.me(), await api.login({ identifier: 'a', password: 'b', turnstileToken: 'c' }), await api.logout(), await api.sync(empty), await api.erase('p1')])
      expect(answer).toEqual({ ok: false, code: 'server_error' })
  })
  it('is offline when nothing comes back, and never throws', async () => {
    const broken = [
      () => { throw new TypeError('Failed to fetch') },
      () => Promise.reject(new TypeError('Load failed')),
      () => Promise.reject(new DOMException('late', 'TimeoutError')),
      async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"pl')); controller.error(new TypeError('network')) } })),
    ]
    for (const send of broken) for (const call of [createApi(send).me(), createApi(send).sync(empty), createApi(send).logout()]) expect(await call).toEqual({ ok: false, code: 'offline' })
  })
})

describe('the zone of the player', () => {
  const clock = (offset: number) => ({ getTimezoneOffset: () => offset }) as Date
  it('is how far his clocks are ahead of UTC', () => {
    expect([-540, 480, 0, -330, -840, 720].map(offset => zoneHere(clock(offset)))).toEqual([540, -480, 0, 330, 840, -720])
    expect(zoneHere()).toBe(-new Date().getTimezoneOffset() || 0)
  })
  it('is one that the server takes, whatever the clock of the device says', () => {
    // Long ago the clocks of a town went by the sun
    for (const offset of [44.5, -28.733, NaN, 99_999, -99_999, Infinity]) expect(isZone(zoneHere(clock(offset))), String(offset)).toBe(true)
    for (const time of [0, 1e15, -1e14, NaN]) expect(isZone(zoneHere(new Date(time)))).toBe(true)
    expect(Object.is(zoneHere(clock(0)), 0)).toBe(true)
  })
})

describe('what is sent', () => {
  it('is JSON to our own origin, and nothing in the address', async () => {
    const seen: [string, RequestInit][] = [], api = answering(200, { ok: true }, seen)
    await api.me()
    await api.login({ identifier: 'ada', password: 'secret', turnstileToken: 'ok' })
    await api.logout()
    await api.erase('p1')
    expect(seen.map(([url, init]) => [url, init.method ?? 'GET', init.body])).toEqual([
      ['/api/me', 'GET', undefined], ['/api/login', 'POST', '{"identifier":"ada","password":"secret","turnstileToken":"ok"}'], ['/api/logout', 'POST', '{}'], ['/api/erase', 'POST', '{"confirm":true,"player":"p1"}'],
    ])
    for (const [, init] of seen) expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', signal: expect.any(AbortSignal) })
  })
  it('outlives the page only when it is small enough for that', async () => {
    const seen: [string, RequestInit][] = [], api = answering(200, { cursor: 0, records: [], games: [], conflicts: [] }, seen)
    const sized = (bytes: number): SyncRequest => {
      const request = { ...empty, games: [{ stage: '1-1', state: '', elapsed: 0, at: 0, base: 0 }] }
      request.games[0]!.state = 'x'.repeat(bytes - JSON.stringify(request).length)
      return request
    }
    await api.sync(sized(KEEPALIVE), true)
    await api.sync(sized(KEEPALIVE + 1), true)
    await api.sync(sized(1000), false)
    await api.sync({ ...empty, settings: { value: { name: 'é'.repeat(KEEPALIVE / 2) }, at: 1 } }, true)
    expect(seen.map(([, init]) => init.keepalive)).toEqual([true, false, false, false])
  })
})
