import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { rng } from '../../src/engine/rng.ts'
import type { StageRecord } from '../../src/net/api.ts'
import { clockwork, openDevice, type Device } from '../../worker/test/device.ts'
import { ADA } from '../../worker/test/fake-library.ts'
import { openWorld, syncOf, type World } from '../../worker/test/world.ts'

/*
 * Three devices of one player, with lines that fail in every way, pages that are left and opened again, and answers that
 * get lost. A packed board is here the list of all its moves, so it can be seen whether a copy has grown out of another.
 * Whatever happens: no move is ever dropped without the player having chosen so, and in the end all are the same.
 */
const devices: Device[] = [], { settled, pass, start } = clockwork(devices)
let world: World
beforeEach(async () => { devices.length = 0; world = await openWorld({ now: () => Date.now() }) })
afterEach(async () => { vi.useRealTimers(); await world.close() })

const STAGES = ['1-1', '1-2', '3-7', '12-12', 'd-2027-01-04-5']
const grownFrom = (copy: string, older: string) => copy === older || copy.startsWith(`${older}.`)
const sorted = <T extends { stage: string }>(list: Iterable<T>) => [...list].sort((a, b) => a.stage.localeCompare(b.stage))

const RUNS = (['plain', 'game'] as const).flatMap(stores => Array.from({ length: 25 }, (_, index) => [stores, index] as const))
it.each(RUNS)('all devices agree in the end, and nothing is lost on the way (%s store, %i)', async (stores, seed) => {
  const random = rng(`devices-${seed}`), pick = <T>(list: readonly T[]): T => list[random.int(list.length)]!
  const storages = [new Map<string, string>(), new Map<string, string>(), new Map<string, string>()]
  const lost: string[] = [], finished: StageRecord[] = []
  /** Copies that the player has given up himself: finished, cleared, or not chosen. */
  const given: string[] = [], isGiven = (state: string) => given.some(one => grownFrom(one, state))
  let moves = 0

  // Everything that the server stores or overwrites is written down.
  world.db.raw.exec(`CREATE TABLE history (old TEXT, new TEXT);
    CREATE TRIGGER stored AFTER INSERT ON games BEGIN INSERT INTO history VALUES (NULL, new.state); END;
    CREATE TRIGGER changed AFTER UPDATE ON games BEGIN INSERT INTO history VALUES (old.state, new.state); END`)
  const reached = (state: string) => world.rows('SELECT new FROM history WHERE new IS NOT NULL').some(row => grownFrom(String(row.new), state))
  const browsers = await Promise.all(storages.map(() => world.signedIn(ADA)))
  start(Date.UTC(2027, 0, 4, 12))

  async function open(index: number): Promise<void> {
    const device = openDevice(browsers[index]!, storages[index]!, stores), take = device.store.takeGame
    devices[index] = device
    device.store.takeGame = (stage, copy) => {
      const here = device.kept.games.find(game => game.stage === stage)
      // Moves that the server has seen were given up there, by an act of the player. The others must not go without his word.
      if (here && copy && !reached(here.state) && !isGiven(here.state)) lost.push(`${here.state} for ${copy.state} on device ${index}`)
      take(stage, copy)
    }
    await device.sync.start()
  }
  function choose(device: Device): void {
    for (const { stage, here, other } of [...device.conflicts]) {
      const which = pick(['here', 'other'] as const)
      given.push(which === 'here' ? other.state : here.state)
      device.sync.choose(stage, which)
    }
  }
  function act(device: Device, index: number): unknown {
    const stage = pick(STAGES), copy = device.board(stage), what = random()
    if (what < 0.42) return device.play(stage, `${copy ?? `a${moves++}`}.${moves++}`, 1000 * moves)
    // A board that is finished or cleared while a choice is open settles the question: the later act counts.
    if (what < 0.5 && copy) given.push(copy, ...device.conflicts.filter(conflict => conflict.stage === stage).map(conflict => conflict.other.state))
    if (what < 0.47 && copy) {
      device.finish(stage, 1000 + random.int(9000), random() < 0.3)
      return finished.push(device.kept.records.find(record => record.stage === stage)!)
    }
    if (what < 0.5) return device.clear(stage)
    if (what < 0.55) return device.tick(stage, 1000 * moves++)
    if (what < 0.6) return device.set({ theme: pick(['dark', 'light']), move: moves++ })
    if (what < 0.75) return void (device.line = pick(['good', 'good', 'cut', 'deaf']))
    if (what < 0.85) return device.page(pick(['hidden', 'visible', 'online']))
    if (what < 0.9) { device.sync.stop(); return open(index) }
    if (what < 0.95) return choose(device)
  }

  for (let index = 0; index < 3; index++) await open(index)
  for (let turn = 0; turn < 160; turn++) {
    const index = random.int(3)
    await act(devices[index]!, index)
    await pass(pick([0, 0, 100, 700, 2500, 12_000]))
  }
  for (let round = 0; round < 12; round++) for (const device of devices) {
    device.line = 'good'
    device.page('online')
    await settled()
    choose(device)
    await pass(3000)
  }

  const all = await syncOf(browsers[0]!), games = sorted(all.games.filter(game => game.state !== null)).map(({ stage, state }) => ({ stage, state }))
  for (const device of devices) {
    expect(device.state).toBe('saved')
    expect(device.conflicts).toEqual([])
    expect(sorted(device.kept.games).map(({ stage, state }) => ({ stage, state }))).toEqual(games)
    expect(sorted(device.kept.records)).toEqual(sorted(all.records))
    expect(device.kept.settings?.value).toEqual(all.settings?.value)
  }
  for (const record of finished) {
    const kept = all.records.find(one => one.stage === record.stage)!
    expect(kept.first).toBeLessThanOrEqual(record.first)
    expect(kept.best).toBeLessThanOrEqual(record.best)
    expect(kept.plays).toBeGreaterThanOrEqual(record.plays)
    expect(Number(kept.clean)).toBeGreaterThanOrEqual(Number(record.clean))
  }
  expect(lost).toEqual([])
  const overwritten = world.rows('SELECT old, new FROM history WHERE old IS NOT NULL AND new IS NOT NULL') as { old: string; new: string }[]
  expect(overwritten.filter(row => !grownFrom(row.new, row.old) && !isGiven(row.old))).toEqual([])
  expect(world.lines.filter(line => !line.includes('sign_in'))).toEqual([])
  expect(finished.length + overwritten.length).toBeGreaterThan(10)
  devices.forEach(device => device.sync.stop())
})
