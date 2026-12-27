/**
 * One player with two devices, the computer on the desk and the phone, who takes turns with them on one board. Session, table,
 * store and server are the real ones; only the window, the network and the clock are made here. He never plays on both at the
 * same time, so there is never a reason to ask him which copy he wants to keep. GAMES=60 plays that many games instead of five.
 */
import { afterEach, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { stageOf } from '../../src/data/boards.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { solverFor } from '../../src/engine/solver.ts'
import type { Shelf } from '../../src/game/store.ts'
import { createApi } from '../../src/net/api.ts'
import { createSession } from '../../src/ui/app/session.ts'
import type { Brain } from '../../src/ui/play/brain.ts'
import { openTable, type Table } from '../../src/ui/play/table.ts'
import { think } from '../../src/ui/play/think.ts'
import { ADA } from '../../worker/test/fake-library.ts'
import type { Browser } from '../../worker/test/local.ts'
import { openWorld, ORIGIN, type World } from '../../worker/test/world.ts'

const STAGE = '1-1', { shape, grid: givens } = decode(stageOf(STAGE)!.givens)!, solution = solverFor(shape)(givens).solution!
const brain: Brain = { ask: async (ask, question) => think(ask, question) }
const later = (ms: number) => new Promise(done => { setTimeout(done, ms) })

/** `lag`: how long a request takes to the server, and the answer back. */
function openDevice(at: Browser, lag: () => number) {
  const all = new Map<string, string>(), shelf: Shelf = { getItem: key => all.get(key) ?? null, setItem: (key, value) => { all.set(key, value) }, removeItem: key => { all.delete(key) } }
  const view = new EventTarget(), paper = Object.assign(new EventTarget(), { visibilityState: 'visible', hidden: false })
  /** What happens on this device happens in its own window. */
  const here = (work: () => void) => { vi.stubGlobal('window', view); vi.stubGlobal('document', paper); work() }
  /** Comes to the document first and then up to the window. */
  const turn = (visibilityState: 'visible' | 'hidden') => here(() => {
    Object.assign(paper, { visibilityState, hidden: visibilityState === 'hidden' })
    for (const target of [paper, view]) target.dispatchEvent(new Event('visibilitychange'))
  })
  let busy = 0, begun = false, table: Table | null = null, scope: EffectScope | null = null
  const { session, start, loadGame, saveGame, finishGame, clearGame, onReplaced, chooseCopy } = createSession({
    shelf: () => shelf,
    api: createApi(async (url, init = {}) => {
      await later(lag())
      busy++
      const answer = await at.send(String(url), { method: init.method ?? 'GET', ...(init.body && { body: init.body }) }, { ...(init.method === 'POST' && { Origin: ORIGIN }), ...(init.headers as { [name: string]: string }) })
      busy--
      await later(lag())
      return answer
    }),
  })
  return {
    session, chooseCopy,
    get busy() { return busy },
    get table() { return table! },
    /** The player comes to this device. A window that was in sight all the time only hears his hand: `sign`. */
    async come(sign: string): Promise<void> {
      if (!begun) { begun = true; here(() => { void start() }); await pass(1000) }
      else if (paper.hidden) turn('visible')
      else here(() => { view.dispatchEvent(new Event(sign)) })
      if (table) return
      scope = effectScope()
      here(() => {
        const next = table = scope!.run(() => openTable({ stage: STAGE, shape, givens, effort: 60 }, {
          brain, settings: () => session.settings, remember: () => {}, heard: () => {}, notice: () => {}, now: Date.now, covered: () => session.conflicts.length > 0,
          slot: { load: () => loadGame(STAGE), save: (state, elapsed) => saveGame(STAGE, state, elapsed), finish: result => finishGame(STAGE, result), clear: () => clearGame(STAGE), onReplaced: then => onReplaced(then) },
        }))!
        paper.addEventListener('visibilitychange', () => { if (table === next) next.seen(!paper.hidden) }) // the board hears it before the window does, as in GameTable.vue
      })
      await table!.ready
    },
    /** Out of sight. `closed`: he has gone back to the front page before. */
    leave(closed: boolean): void { if (closed) { scope?.stop(); table = null } turn('hidden') },
    end(): void { scope?.stop() },
  }
}

let world: World, devices: ReturnType<typeof openDevice>[] = []
afterEach(async () => { vi.useRealTimers(); vi.unstubAllGlobals(); await world.close() })
/** Goes from one timer to the next, and gives the server the time that it needs in between. */
async function pass(time: number): Promise<void> {
  let over = false
  setTimeout(() => { over = true }, time)
  while (!over) {
    await vi.advanceTimersToNextTimerAsync()
    for (let quiet = 0; quiet < 2; quiet = devices.some(device => device.busy > 0) ? 0 : quiet + 1) await new Promise(done => { setImmediate(done) })
  }
}

const GAMES = Array.from({ length: Number(process.env.GAMES ?? 5) }, (_, index) => index)
it.each(GAMES.flatMap(game => [[game, 'is put out of sight each time'], [game, 'stays in sight on the desk']] as const))('game %i: nobody is asked when the board %s', async (game, how) => {
  const random = rng(`turns-${game}`), lag = rng(`lag-${game}`), pick = <T>(list: readonly T[]): T => list[random.int(list.length)]!
  world = await openWorld({ now: () => Date.now() })
  const browsers = [await world.signedIn(ADA), await world.signedIn(ADA)]
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: Date.UTC(2027, 0, 4, 12) })
  devices = browsers.map(at => openDevice(at, () => 20 + lag.int(180)))
  const asked: string[] = []
  for (let turn = 0, done = false; !done; turn++) {
    const device = devices[turn % 2]!, inSight = turn % 2 === 0 && how.startsWith('stays')
    await device.come(pick(['pointermove', 'pointerdown', 'focus']))
    await pass(pick([800, 2000, 6000, 15_000]))
    for (let moves = 1 + random.int(5); moves > 0 && !done; moves--) {
      const { table } = device, { digits } = table.game.value, cell = pick(Array.from(digits.keys()).filter(cell => !digits[cell]))
      table.resume() // after a longer absence the board stays covered until the player goes on
      table.touch([cell], 'one', false)
      table.sign(solution[cell]!)
      await pass(pick([600, 2500, 7000, 20_000]))
      for (const conflict of [...device.session.conflicts]) { asked.push(`turn ${turn}`); await device.chooseCopy(conflict, 'here') }
      done = device.session.records.size > 0
    }
    // It takes a moment to put one device down and to take the other up. Nobody tells the desk that the player has turned away.
    if (!inSight) device.leave(random() < 0.3)
    await pass(pick([1200, 4000, 9000, 25_000, 90_000]) + (inSight ? 1500 : 0))
  }
  devices.forEach(device => device.end())
  expect(asked).toEqual([])
})
