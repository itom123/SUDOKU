import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIRST_DAY, RUNGS, beginOf, dateAt } from '../../src/data/days.ts'
import { STAGES } from '../../src/data/boards.ts'
import { dayFile, dayIn, keepDays } from '../../src/sw/days.ts'

const HOUR = 3_600_000
/** The file of a day. `effort` tells one version of it from another. */
const file = (date: string, effort = 100) => JSON.stringify({ date, made: 1, boards: RUNGS.map(({ rung, shape, tier }) => ({ rung, shape, tier, effort, givens: STAGES.find(stage => stage.shape === shape)!.givens })) })
/** The caches of a browser, with the rule that a body can be read only once. */
class Caches {
  readonly stores = new Map<string, Map<string, Response>>()
  /** What the device does not take any more. */
  full = false
  async open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, Response>()
    this.stores.set(name, store)
    return {
      match: async (path: string) => store.get(path)?.clone(),
      put: async (path: string, answer: Response) => { if (this.full) throw new DOMException('full', 'QuotaExceededError'); store.set(path, new Response(await answer.text(), answer)) },
    }
  }
  get paths(): string[] { return [...this.stores.values()].flatMap(store => [...store.keys()]) }
}
let caches: Caches
/** The server. `now` is its clock; without `files` nothing gets through. */
const server = { now: 0, files: new Map<string, { status: number; body: string }>() as Map<string, { status: number; body: string }> | null, asked: [] as [string, RequestInit?][] }
beforeEach(() => {
  caches = new Caches()
  Object.assign(server, { now: beginOf(FIRST_DAY) + 24 * HOUR, files: new Map(), asked: [] })
  vi.stubGlobal('caches', caches)
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    server.asked.push([path, init])
    if (!server.files) throw new TypeError('Failed to fetch')
    const { status, body } = server.files.get(path) ?? { status: 404, body: '' }
    return new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Date': new Date(server.now).toUTCString() } })
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
const put = (date: string, effort?: number, status = 200): void => { server.files!.set(`/daily/${date}.json`, { status, body: file(date, effort) }) }
const effortOf = async (date: string): Promise<number> => (await (await dayFile(date)).json()).boards[0].effort

describe('the file of a day', () => {
  it('is loaded once when its day has begun, and then there without a network', async () => {
    put(FIRST_DAY)
    expect(await effortOf(FIRST_DAY)).toBe(100)
    put(FIRST_DAY, 200)
    server.files = null
    expect(await effortOf(FIRST_DAY)).toBe(100)
    expect(server.asked).toEqual([[`/daily/${FIRST_DAY}.json`, { cache: 'no-cache' }]])
  })
  it('that was kept before its day began is asked for again after that, and stays useful when no answer comes', async () => {
    const date = dateAt(5)
    server.now = beginOf(date) - 1000
    put(date)
    expect(await effortOf(date)).toBe(100)
    put(date, 200) // another board was chosen in the last second
    server.now = beginOf(date)
    const line = server.files
    server.files = null
    expect(await effortOf(date)).toBe(100)
    server.files = line
    expect(await effortOf(date)).toBe(200)
    put(date, 300)
    expect(await effortOf(date)).toBe(200)
    expect(server.asked).toHaveLength(3)
  })
  it('does not go by the clock of the device', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2035, 0, 1) })
    const date = dateAt(5)
    put(date)
    server.now = beginOf(date) - HOUR
    await dayFile(date)
    put(date, 200)
    expect(await effortOf(date)).toBe(200)
  })
  it('does not keep anybody waiting on a weak line who has it already', async () => {
    const date = dateAt(5)
    server.now = beginOf(date) - HOUR
    put(date)
    await dayFile(date)
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new DOMException('late', 'TimeoutError')))
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => (signal!.aborted ? Promise.reject(signal!.reason) : new Promise(() => {})))
    expect(await effortOf(date)).toBe(100)
    expect(timeout.mock.calls[0]![0]).toBeLessThanOrEqual(5_000)
    timeout.mockRestore()
  })
  it('that does not exist says so, and is not kept', async () => {
    expect((await dayFile(dateAt(9))).status).toBe(404)
    expect(caches.paths).toEqual([])
    server.files = null
    await expect(dayFile(dateAt(9))).rejects.toThrow('Failed to fetch')
  })
  it('is kept only when it is this file: a network may answer with a page of its own', async () => {
    for (const [body, status] of [['<!doctype html>', 200], ['{}', 200], [file(dateAt(1)), 200], [file(FIRST_DAY).slice(0, -9), 200], ['{"error":1}', 500]] as const) {
      server.files!.set(`/daily/${FIRST_DAY}.json`, { status, body })
      await expect(dayFile(FIRST_DAY), body.slice(0, 30)).rejects.toThrow()
    }
    expect(caches.paths).toEqual([])
    put(FIRST_DAY)
    expect(await effortOf(FIRST_DAY)).toBe(100)
  })
  it('is given out also when the device is full, or keeps nothing at all', async () => {
    put(FIRST_DAY)
    caches.full = true
    expect(await effortOf(FIRST_DAY)).toBe(100)
    vi.stubGlobal('caches', { open: () => Promise.reject(new DOMException('no', 'SecurityError')) })
    expect(await effortOf(FIRST_DAY)).toBe(100)
  })
})

describe('what is kept ahead', () => {
  it('is today and the next two days, where the player is, and nothing else', async () => {
    for (let day = 0; day < 9; day++) put(dateAt(day))
    server.files!.set('/daily/index.json', { status: 200, body: '{}' })
    // Late in the evening it is still the same day here, whatever it is in UTC
    await keepDays(new Date(2026, 11, 23, 23, 59))
    expect(caches.paths.sort()).toEqual(['2026-12-23', '2026-12-24', '2026-12-25'].map(date => `/daily/${date}.json`))
    await keepDays(new Date(2026, 11, 30, 0, 1))
    expect(server.asked.map(([path]) => path).slice(3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'].map(date => `/daily/${date}.json`))
  })
  it('is tried quietly: without a network, before the first day and after the last one nothing happens', async () => {
    await keepDays(new Date(1970, 0, 1))
    expect(server.asked).toEqual([])
    await keepDays(new Date(2040, 0, 1))
    server.files = null
    await keepDays(new Date(2026, 11, 23))
    expect(caches.paths).toEqual([])
  })
})

it('knows the files of the days, and leaves the index and the solutions alone', () => {
  expect(dayIn('/daily/2026-12-27.json')).toBe('2026-12-27')
  for (const path of ['/daily/index.json', '/judge/2026-12-27.json', '/daily', '/daily/2026-12', '/daily/2026-12-27', '/x/daily/2026-12-27.json', '/daily/2026-12-27.json/x']) expect(dayIn(path), path).toBeUndefined()
})
