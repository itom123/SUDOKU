import { vi } from 'vitest'
import { createApi, type Api } from '../../src/net/api.ts'
import { createSync, type Conflict, type Copy, type Page, type PageEvent, type SyncState, type SyncStore } from '../../src/net/sync.ts'
import { openStore } from '../../src/game/store.ts'
import type { Player, Settings, StageRecord, SyncRequest } from '../src/wire.ts'
import type { Browser } from './local.ts'
import { ORIGIN } from './world.ts'

/** The localStorage of one browser. */
export type Storage = Map<string, string>
interface Kept { player: Player | null; records: StageRecord[]; games: Copy[]; settings: Settings | null; notes: string | null }

/** The smallest store that sync can work with. All of it is one entry, and `changed` hears what the player does. */
function plainStore(storage: Storage, changed: () => void) {
  const kept: Kept = storage.has('plain') ? JSON.parse(storage.get('plain')!) as Kept : { player: null, records: [], games: [], settings: null, notes: null }
  const save = () => { storage.set('plain', JSON.stringify(kept)) }
  const without = <T extends { stage: string }>(list: T[], stage: string) => list.filter(one => one.stage !== stage)
  const merge = (record: StageRecord) => {
    const old = kept.records.find(one => one.stage === record.stage) ?? record
    kept.records = [...without(kept.records, record.stage), {
      stage: record.stage, first: Math.min(old.first, record.first), best: Math.min(old.best, record.best), clean: old.clean || record.clean, plays: Math.max(old.plays, record.plays),
    }]
  }
  const store: SyncStore = {
    player: () => kept.player,
    handOver(player, keep) { kept.player = player; if (!keep) Object.assign(kept, { records: [], games: [], settings: null, notes: null }); save() },
    records: () => kept.records,
    games: () => kept.games,
    settings: () => kept.settings,
    takeRecords(records) { records.forEach(merge); save() },
    takeGame(stage, copy) { kept.games = without(kept.games, stage); if (copy) kept.games.push(copy); save() },
    takeSettings(settings) { if (!kept.settings || settings.at >= kept.settings.at) kept.settings = settings; save() },
    notes: () => kept.notes,
    keepNotes(text) { kept.notes = text; save() },
  }
  const act = (work: () => void) => { work(); save(); changed() }
  return {
    store,
    kept,
    /** The packed game of a board in progress. */
    board: (stage: string) => kept.games.find(one => one.stage === stage)?.state ?? null,
    play: (stage: string, state: string, elapsed = 1000) => act(() => { kept.games = [...without(kept.games, stage), { stage, state, elapsed, at: Date.now() }] }),
    /** The clock goes on without a move. The store keeps it, as it does when the page is left. */
    tick: (stage: string, elapsed: number) => act(() => { kept.games = kept.games.map(one => (one.stage === stage ? { ...one, elapsed } : one)) }),
    clear: (stage: string) => act(() => { kept.games = without(kept.games, stage) }),
    finish: (stage: string, best = 5000, clean = false) => act(() => {
      merge({ stage, first: Date.now(), best, clean, plays: (kept.records.find(one => one.stage === stage)?.plays ?? 0) + 1 })
      kept.games = without(kept.games, stage)
    }),
    set: (value: object) => act(() => { kept.settings = { value, at: Date.now() } }),
  }
}

/** The store of the game itself, with the same acts. */
function gameStore(storage: Storage, changed: () => void): ReturnType<typeof plainStore> {
  const store = openStore(() => ({ getItem: key => storage.get(key) ?? null, setItem: (key, text) => { storage.set(key, text) }, removeItem: key => { storage.delete(key) } }))
  const act = (work: () => unknown) => { work(); changed() }, board = (stage: string) => store.games().find(one => one.stage === stage)?.state ?? null
  return {
    store,
    kept: { get player() { return store.player() }, get records() { return store.records() }, get games() { return store.games() }, get settings() { return store.settings() }, get notes() { return store.notes() } },
    board,
    play: (stage, state, elapsed = 1000) => act(() => store.saveGame({ stage, state, elapsed, at: Date.now() })),
    tick: (stage, elapsed) => act(() => { const state = board(stage); if (state) store.saveGame({ stage, state, elapsed, at: Date.now() }) }),
    clear: stage => act(() => store.clearGame(stage)),
    finish: (stage, best = 5000, clean = false) => act(() => store.finish({ stage, elapsed: best, clean }, Date.now())),
    set: value => act(() => store.changeSettings(value, Date.now())),
  }
}

/** `cut`: nothing gets through. `deaf`: the server hears us, but its answers are lost. `held`: its answers wait for `release`. */
type Line = 'good' | 'cut' | 'deaf' | 'held'

/** A browser with the game in it. It is opened again with the same `storage`, as after a reload. */
export function openDevice(at: Browser, storage: Storage = new Map(), stores: 'plain' | 'game' = 'plain') {
  const asked: { time: number; leaving: boolean; request: SyncRequest }[] = [], states: SyncState[] = [], waiting: (() => void)[] = []
  let line: Line = 'good', conflicts: Conflict[] = [], tell: Parameters<Page>[0] = () => {}, busy = 0
  const send: typeof fetch = async (url, init = {}) => {
    const now = line
    if (String(url) === '/api/sync') asked.push({ time: Date.now(), leaving: init.keepalive === true, request: JSON.parse(String(init.body)) as SyncRequest })
    if (now === 'cut') throw new TypeError('Failed to fetch')
    // A browser adds the origin of a write by itself.
    const answer = await at.send(String(url), { method: init.method ?? 'GET', ...(init.body && { body: init.body }) }, { ...(init.method === 'POST' && { Origin: ORIGIN }), ...(init.headers as { [name: string]: string }) })
    if (now === 'deaf') throw new TypeError('Failed to fetch')
    if (now === 'held') { busy--; await new Promise<void>(go => { waiting.push(go) }); busy++ }
    return answer
  }
  const api = createApi(send)
  const counted = Object.fromEntries(Object.entries(api).map(([name, call]) => [name, (...request: unknown[]) => {
    busy++
    return (call as (...request: unknown[]) => Promise<unknown>)(...request).finally(() => { busy-- })
  }])) as unknown as Api
  const shelf = (stores === 'game' ? gameStore : plainStore)(storage, () => sync.changed())
  const sync = createSync({
    store: shelf.store, api: counted, onState: state => { states.push(state) }, onConflicts: list => { conflicts = list },
    page: then => { tell = then; return () => { tell = () => {} } },
  })
  return {
    ...shelf, sync, asked, states, storage, at,
    /** Requests that are under way, without those that are held. */
    get busy() { return busy },
    get conflicts() { return conflicts },
    get state() { return states.at(-1) },
    get line() { return line },
    set line(next: Line) { line = next },
    /** Lets the answers go that were held back, in this order. */
    release(order: number[] = waiting.map((_, index) => index)) { const all = waiting.splice(0); order.forEach(index => all[index]!()) },
    page: (event: PageEvent) => { tell(event) },
  }
}
export type Device = ReturnType<typeof openDevice>

/** Time for tests: the clock is false, requests and the database are real. */
export function clockwork(devices: Device[]) {
  /** Lets all that needs no clock come to its end. */
  async function settled(): Promise<void> {
    for (let quiet = 0; quiet < 4; quiet = devices.some(device => device.busy > 0) ? 0 : quiet + 1) await new Promise(done => setImmediate(done))
  }
  /** Half a second at a time, so that an answer comes about when it would. */
  async function pass(time: number): Promise<void> {
    do { const step = Math.min(time, 500); await vi.advanceTimersByTimeAsync(step); await settled(); time -= step } while (time > 0)
  }
  const start = (now: number) => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now }) }
  return { settled, pass, start }
}
