import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { rng } from '../../src/engine/rng.ts'
import type { SentGame, StageRecord, SyncAnswer } from '../src/wire.ts'
import { ADA, GRACE } from './fake-library.ts'
import type { Browser } from './local.ts'
import { openWorld, playerOf, syncOf, type World } from './world.ts'

const random = rng('race')
let world: World
// Every call to the database takes a different time to get there and back, so requests overtake each other.
beforeEach(async () => { world = await openWorld({ pause: () => sleep(random.int(4)) }) })
afterEach(() => world.close())

const record = (more: Partial<StageRecord> = {}): StageRecord => ({ stage: '1-1', first: 1000, best: 500, clean: false, plays: 1, ...more })
const game = (more: Partial<SentGame> = {}): SentGame => ({ stage: '1-1', state: 'aFirst', elapsed: 60_000, at: 1000, base: 0, ...more })
const STAGES = Array.from({ length: 144 }, (_, index) => `${Math.floor(index / 12) + 1}-${index % 12 + 1}`)

describe('requests at the same time', () => {
  it('all get their own cursor value and lose nothing', async () => {
    const devices = await Promise.all(Array.from({ length: 6 }, () => world.signedIn(ADA)))
    const answers = await Promise.all(STAGES.map((stage, index) => syncOf(devices[index % 6]!, index % 2 ? { records: [record({ stage })] } : { games: [game({ stage })] })))
    expect(answers.map(answer => answer.cursor).sort((a, b) => a - b)).toEqual(STAGES.map((_, index) => index + 1))
    const revs = world.rows('SELECT rev FROM records UNION ALL SELECT rev FROM games ORDER BY rev').map(row => row.rev)
    expect(revs).toEqual(STAGES.map((_, index) => index + 1))
    const all = await syncOf(devices[0]!)
    expect([...all.records, ...all.games].map(one => one.stage).sort()).toEqual([...STAGES].sort())
  })
  it('merge into one record as if they had come one by one', async () => {
    const devices = await Promise.all(Array.from({ length: 5 }, () => world.signedIn(ADA)))
    const copies = Array.from({ length: 40 }, () => record({ first: 1 + random.int(1000), best: 1 + random.int(1000), clean: random() < 0.05, plays: random.int(50) }))
    await Promise.all(copies.map((copy, index) => syncOf(devices[index % 5]!, { records: [copy] })))
    expect((await syncOf(devices[0]!)).records).toEqual([record({
      first: Math.min(...copies.map(copy => copy.first)), best: Math.min(...copies.map(copy => copy.best)),
      clean: copies.some(copy => copy.clean), plays: Math.max(...copies.map(copy => copy.plays)),
    })])
  })
  it('for one game let exactly one win, and show it to all others', async () => {
    const devices = await Promise.all(Array.from({ length: 5 }, () => world.signedIn(ADA)))
    for (let round = 0; round < 10; round++) {
      const stage = STAGES[round]!
      const answers = await Promise.all(devices.map((at, index) => syncOf(at, { games: [game({ stage, state: `aDevice${index}` })] })))
      const winners = answers.filter(answer => !answer.conflicts.length)
      expect(winners).toHaveLength(1)
      const winner = winners[0]!.games.find(one => one.stage === stage)!
      for (const answer of answers) if (answer !== winners[0]) expect(answer.conflicts).toEqual([winner])
    }
  })
  it('never hide a change from a device that reads along', async () => {
    // Every device sends, and keeps what comes back. It asks only for what is newer than the cursor it has seen.
    const devices = await Promise.all(Array.from({ length: 6 }, async () => ({ at: await world.signedIn(ADA), cursor: 0, records: new Map<string, StageRecord>(), games: new Map<string, SyncAnswer['games'][number]>() })))
    type Device = typeof devices[number]
    const turn = async (device: Device, quiet = false) => {
      const stage = STAGES[random.int(20)]!, known = device.games.get(stage)
      const answer = await syncOf(device.at, {
        since: device.cursor,
        ...(!quiet && random() < 0.6 && { records: [record({ stage, first: random.int(1000), best: random.int(1000), plays: random.int(20) })] }),
        ...(!quiet && random() < 0.6 && { games: [game({ stage, state: `a${random.int(1e9)}`, base: known?.rev ?? 0 })] }),
      })
      for (const one of answer.records) device.records.set(one.stage, one)
      for (const one of [...answer.games, ...answer.conflicts]) device.games.set(one.stage, one)
      device.cursor = answer.cursor
    }
    await Promise.all(devices.map(async device => { for (let round = 0; round < 40; round++) { await turn(device); if (random() < 0.3) await sleep(random.int(6)) } }))
    await Promise.all(devices.map(device => turn(device, true)))
    const all = await syncOf(devices[0]!.at)
    const sorted = <T extends { stage: string }>(list: Iterable<T>) => [...list].sort((a, b) => a.stage.localeCompare(b.stage))
    expect(all.records.length + all.games.length).toBeGreaterThan(30)
    for (const device of devices) {
      expect(device.cursor).toBe(all.cursor)
      expect(sorted(device.records.values())).toEqual(sorted(all.records))
      expect(sorted(device.games.values())).toEqual(sorted(all.games))
    }
  })
})

describe('accounts at the same time', () => {
  it('ten first sign-ins make one player', async () => {
    const players = await Promise.all(Array.from({ length: 10 }, async () => playerOf(await world.signedIn(ADA))))
    expect(new Set(players.map(player => player!.id)).size).toBe(1)
    expect(world.rows('SELECT (SELECT count(*) FROM players) AS players, (SELECT count(*) FROM sessions) AS sessions')).toEqual([{ players: 1, sessions: 10 }])
  })
  it('an erased player leaves nothing, whatever is still on its way', async () => {
    const grace = await world.signedIn(GRACE)
    for (let round = 0; round < 8; round++) {
      const devices: Browser[] = await Promise.all(Array.from({ length: 4 }, () => world.signedIn(ADA)))
      const send = (at: Browser, index: number) => at.post('/api/sync', { since: 0, records: [record({ stage: STAGES[index]! })], games: [game({ stage: STAGES[index]! })] }).then(response => response.status)
      const [erased, ...sent] = await Promise.all([devices[0]!.post('/api/erase', { confirm: true }).then(response => response.status), ...STAGES.slice(0, 24).map((_, index) => send(devices[index % 4]!, index))])
      expect(erased).toBe(200)
      expect(sent.every(status => status === 200 || status === 401)).toBe(true)
      expect(world.rows('SELECT username, (SELECT count(*) FROM sessions) + (SELECT count(*) FROM records) + (SELECT count(*) FROM games) AS n FROM players')).toEqual([{ username: 'grace', n: 1 }])
    }
    expect(await playerOf(grace)).not.toBeNull()
    expect(world.lines.filter(line => !line.includes('sign_in'))).toEqual([])
  })
})
