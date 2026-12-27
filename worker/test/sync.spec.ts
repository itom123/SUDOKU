import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SentGame, StageRecord } from '../src/wire.ts'
import { ADA, GRACE } from './fake-library.ts'
import type { Browser } from './local.ts'
import { codeOf, openWorld, playerOf, syncOf, type World } from './world.ts'

let world: World, phone: Browser, desk: Browser
beforeEach(async () => { world = await openWorld(); phone = await world.signedIn(ADA); desk = await world.signedIn(ADA) })
afterEach(() => world.close())

const record = (more: Partial<StageRecord> = {}): StageRecord => ({ stage: '1-1', first: 1000, best: 500, clean: false, plays: 1, ...more })
const game = (more: Partial<SentGame> = {}): SentGame => ({ stage: '1-1', state: 'aFirst', elapsed: 60_000, at: 1000, base: 0, ...more })
const saved = ({ base: _, ...rest }: SentGame, rev: number) => ({ ...rest, rev })

describe('records', () => {
  it('come back to every device', async () => {
    expect(await syncOf(phone, { records: [record()] })).toEqual({ cursor: 1, records: [record()], games: [], conflicts: [] })
    expect(await syncOf(desk)).toEqual({ cursor: 1, records: [record()], games: [], conflicts: [] })
  })
  it('are merged: earliest finish, best time, clean once, most plays', async () => {
    await syncOf(phone, { records: [record({ first: 1000, best: 500, clean: false, plays: 3 })] })
    const { records } = await syncOf(desk, { records: [record({ first: 2000, best: 400, clean: true, plays: 2 })] })
    expect(records).toEqual([record({ first: 1000, best: 400, clean: true, plays: 3 })])
  })
  it.each<[string, Partial<StageRecord>]>([['earlier', { first: 999 }], ['faster', { best: 499 }], ['clean', { clean: true }], ['with more plays', { plays: 2 }], ['with fewer hints', { hints: 2 }], ['without a hint', { hints: 0 }]])('move the cursor when one is %s', async (_name, more) => {
    await syncOf(phone, { records: [record({ hints: 3 })] })
    expect(await syncOf(phone, { since: 1, records: [record({ hints: 3, ...more })] })).toEqual({ cursor: 2, records: [record({ hints: 3, ...more })], games: [], conflicts: [] })
  })
  it.each<[string, Partial<StageRecord>]>([['the same', {}], ['later', { first: 1001 }], ['slower', { best: 501 }], ['with fewer plays', { plays: 0 }], ['with more hints', { hints: 4 }], ['without a word about hints', { hints: undefined }]])('change nothing when one is %s', async (_name, more) => {
    await syncOf(phone, { records: [record({ hints: 3 })] })
    expect(await syncOf(phone, { since: 1, records: [record({ hints: 3, ...more })] })).toEqual({ cursor: 1, records: [], games: [], conflicts: [] })
  })
  it('know the hints as soon as one device does', async () => {
    await syncOf(phone, { records: [record()] })
    expect(await syncOf(desk, { since: 1, records: [record({ hints: 0 })] })).toMatchObject({ cursor: 2, records: [record({ hints: 0 })] })
    expect((await syncOf(phone, { records: [record({ first: 1 })] })).records).toEqual([record({ first: 1, hints: 0 })])
    expect(world.rows('SELECT hints FROM records')).toEqual([{ hints: 0 }])
  })
  it('give the same in any order and any number of times', async () => {
    const copies = [record({ first: 5, best: 90, hints: 4 }), record({ first: 3, best: 95, plays: 7 }), record({ first: 9, best: 80, clean: true, hints: 2 }), record({ first: 3, best: 99, plays: 2, hints: 3 })]
    const orders = [[0, 1, 2, 3], [3, 2, 1, 0], [2, 0, 3, 1, 1, 2, 0], [1, 1, 3, 0, 2]]
    for (const [index, order] of orders.entries()) {
      const stage = `2-${index + 1}`
      for (const at of order) await syncOf(at % 2 ? phone : desk, { records: [{ ...copies[at]!, stage }] })
    }
    const { records } = await syncOf(phone)
    expect(records.map(({ stage: _, ...rest }) => rest)).toEqual(orders.map(() => ({ first: 3, best: 80, clean: true, plays: 7, hints: 2 })))
  })
})

describe('games', () => {
  it('are stored when they are new, and grow from there', async () => {
    expect(await syncOf(phone, { games: [game()] })).toEqual({ cursor: 1, records: [], games: [saved(game(), 1)], conflicts: [] })
    const next = game({ state: 'aSecond', elapsed: 90_000, at: 2000, base: 1 })
    expect(await syncOf(phone, { since: 1, games: [next] })).toEqual({ cursor: 2, records: [], games: [saved(next, 2)], conflicts: [] })
    expect(await syncOf(desk)).toMatchObject({ cursor: 2, games: [saved(next, 2)] })
  })
  it('are refused when another device was faster, and the stored copy comes back', async () => {
    await syncOf(phone, { games: [game()] })
    await syncOf(desk, { since: 1, games: [game({ state: 'aDesk', base: 1 })] })
    const answer = await syncOf(phone, { since: 1, games: [game({ state: 'aPhone', base: 1 })] })
    expect(answer).toEqual({ cursor: 2, records: [], games: [], conflicts: [saved(game({ state: 'aDesk' }), 2)] })
    expect(await syncOf(desk)).toMatchObject({ cursor: 2, games: [saved(game({ state: 'aDesk' }), 2)] })
  })
  it('stay refused until one is chosen, whatever the cursor says', async () => {
    await syncOf(desk, { games: [game({ state: 'aDesk' })] })
    for (let round = 0; round < 3; round++) expect((await syncOf(phone, { since: 1, games: [game({ state: 'aPhone' })] })).conflicts).toHaveLength(1)
    // "This device": the same copy again, now grown from the stored one.
    expect(await syncOf(phone, { since: 1, games: [game({ state: 'aPhone', base: 1 })] })).toEqual({ cursor: 2, records: [], games: [saved(game({ state: 'aPhone' }), 2)], conflicts: [] })
  })
  it('that are equal are no conflict, and what is stored stays', async () => {
    await syncOf(desk, { games: [game()] })
    const same = game({ elapsed: 99_000, at: 5000 })
    expect(await syncOf(phone, { games: [same] })).toEqual({ cursor: 1, records: [], games: [saved(game(), 1)], conflicts: [] })
    expect(await syncOf(phone, { since: 1, games: [same] })).toEqual({ cursor: 1, records: [], games: [], conflicts: [] })
  })
  it('that arrive twice are stored once', async () => {
    const request = { games: [game()], records: [record()] }
    const first = await syncOf(phone, request), again = await syncOf(phone, request)
    expect(again).toEqual(first)
    expect(first.cursor).toBe(1)
  })
  it('that are sent again without a change move nothing', async () => {
    await syncOf(phone, { games: [game()] })
    expect(await syncOf(phone, { since: 1, games: [game({ base: 1 })] })).toEqual({ cursor: 1, records: [], games: [], conflicts: [] })
  })
  it('take the time on the clock without a move', async () => {
    await syncOf(phone, { games: [game()] })
    expect(await syncOf(phone, { since: 1, games: [game({ elapsed: 75_000, base: 1 })] })).toMatchObject({ cursor: 2, games: [{ elapsed: 75_000, rev: 2 }] })
  })
  it('that were finished or cleared are kept as null, and are a state like any other', async () => {
    await syncOf(phone, { games: [game()] })
    expect(await syncOf(phone, { since: 1, games: [game({ state: null, base: 1 })] })).toMatchObject({ cursor: 2, games: [{ stage: '1-1', state: null, rev: 2 }] })
    expect((await syncOf(desk, { since: 1, games: [game({ state: null, base: 1 })] })).conflicts).toEqual([])
    expect((await syncOf(desk, { since: 1, games: [game({ state: 'aDesk', base: 1 })] })).conflicts).toEqual([saved(game({ state: null }), 2)])
    await syncOf(phone, { since: 2, games: [game({ state: 'aAgain', base: 2 })] })
    expect((await syncOf(desk, { since: 2, games: [game({ state: null, base: 2 })] })).conflicts).toMatchObject([{ state: 'aAgain', rev: 3 }])
  })
  it('of one request are judged one by one', async () => {
    await syncOf(desk, { games: [game({ stage: '1-1', state: 'aDesk' }), game({ stage: '1-2', state: 'aSame' })] })
    const answer = await syncOf(phone, { games: [game({ stage: '1-1', state: 'aPhone' }), game({ stage: '1-2', state: 'aSame' }), game({ stage: '1-3', state: 'aNew' })] })
    expect(answer.conflicts).toEqual([saved(game({ stage: '1-1', state: 'aDesk' }), 1)])
    expect(answer.games).toEqual([saved(game({ stage: '1-2', state: 'aSame' }), 1), saved(game({ stage: '1-3', state: 'aNew' }), 2)])
  })
  it('with a rev from nowhere are refused', async () => {
    await syncOf(desk, { games: [game()] })
    expect((await syncOf(phone, { games: [game({ state: 'aPhone', base: 77 })] })).conflicts).toHaveLength(1)
    expect((await syncOf(phone, { games: [game({ stage: '1-2', base: 77 })] })).conflicts).toEqual([]) // none is stored
  })
  it('of 16 kB are stored whole', async () => {
    const state = `a${'x'.repeat(16 * 1024 - 1)}`
    await syncOf(phone, { games: [game({ state })] })
    expect((await syncOf(desk)).games[0]!.state).toBe(state)
  })
  it('and records of a full request are all stored', async () => {
    const stages = Array.from({ length: 200 }, (_, index) => `d-${new Date(Date.UTC(2027, 0, 1 + Math.floor(index / 12))).toISOString().slice(0, 10)}-${index % 12 + 1}`).sort()
    const sent = { records: stages.map(stage => record({ stage })), games: stages.slice(0, 64).map(stage => game({ stage, state: 'x'.repeat(3000) })) }
    expect(await syncOf(phone, sent)).toMatchObject({ cursor: 1 })
    const answer = await syncOf(desk)
    expect(answer.records).toEqual(sent.records)
    expect(answer.games).toEqual(sent.games.map(one => saved(one, 1)))
  })
})

describe('settings', () => {
  const settings = (theme: string, at: number) => ({ value: { theme, language: 'ko' }, at })
  it('are taken when they are newer', async () => {
    expect((await syncOf(phone, { settings: settings('dark', 10) })).settings).toEqual(settings('dark', 10))
    expect(await syncOf(desk, { since: 1, settings: settings('light', 20) })).toEqual({ cursor: 2, records: [], games: [], conflicts: [], settings: settings('light', 20) })
    expect((await syncOf(phone, { since: 1 })).settings).toEqual(settings('light', 20))
  })
  it('come back when the stored ones are newer', async () => {
    await syncOf(desk, { settings: settings('dark', 20) })
    expect(await syncOf(phone, { settings: settings('light', 10) })).toMatchObject({ cursor: 1, settings: settings('dark', 20) })
  })
  it('are not sent again to who has them', async () => {
    await syncOf(phone, { settings: settings('dark', 10) })
    expect(await syncOf(phone, { since: 1 })).toEqual({ cursor: 1, records: [], games: [], conflicts: [] })
    expect(await syncOf(phone, { since: 1, settings: settings('dark', 30) })).toMatchObject({ cursor: 1 }) // nothing new in them
  })
})

describe('the cursor', () => {
  it('moves by one with every request that changes something, and brings only what is new', async () => {
    await syncOf(phone, { records: [record({ stage: '1-1' }), record({ stage: '1-2' })], games: [game({ stage: '1-3' })], settings: { value: {}, at: 1 } })
    await syncOf(phone, { records: [record({ stage: '1-4' })] })
    await syncOf(phone)
    await syncOf(phone, { games: [game({ stage: '1-5' })] })
    const seen = async (since: number) => { const { cursor, records, games } = await syncOf(desk, { since }); return [cursor, ...records.map(one => one.stage), ...games.map(one => one.stage)] }
    expect(await seen(0)).toEqual([3, '1-1', '1-2', '1-4', '1-3', '1-5'])
    expect(await seen(1)).toEqual([3, '1-4', '1-5'])
    expect(await seen(2)).toEqual([3, '1-5'])
    expect(await seen(3)).toEqual([3])
    expect(await seen(99)).toEqual([3])
  })
})

describe('a board of the first hours, whose id had no rung', () => {
  const GONE = 'd-2026-12-27'
  it('is left out when a browser with the pages of then sends it, and all that came along is kept', async () => {
    expect(await syncOf(phone, { records: [record({ stage: GONE }), record()], games: [game({ stage: GONE }), game({ stage: '1-2' })] })).toEqual({ cursor: 1, records: [record()], games: [saved(game({ stage: '1-2' }), 1)], conflicts: [] })
    expect(world.rows('SELECT stage FROM records UNION ALL SELECT stage FROM games')).toEqual([{ stage: '1-1' }, { stage: '1-2' }])
  })
  it('stays in the database, and nobody is told of it', async () => {
    await syncOf(phone, { records: [record()], games: [game({ stage: '1-2' })] })
    world.db.raw.exec(`INSERT INTO records SELECT player_id, '${GONE}', first, best, clean, plays, hints, 2 FROM records; INSERT INTO games SELECT player_id, '${GONE}', state, elapsed, at, 2 FROM games; UPDATE players SET cursor = 2`)
    expect(await syncOf(desk)).toEqual({ cursor: 2, records: [record()], games: [saved(game({ stage: '1-2' }), 1)], conflicts: [] })
    expect(await syncOf(desk, { since: 1 })).toEqual({ cursor: 2, records: [], games: [], conflicts: [] })
  })
})

describe('other players', () => {
  it('are out of sight and out of reach', async () => {
    const grace = await world.signedIn(GRACE), mine = { records: [record()], games: [game()], settings: { value: { theme: 'dark' }, at: 5 } }
    await syncOf(phone, mine)
    expect(await syncOf(grace)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
    // The same stage, with a base that would fit the other player's copy.
    const hers = { records: [record({ first: 1, best: 1, clean: true, plays: 99 })], games: [game({ state: 'aGrace', base: 1 })], settings: { value: { theme: 'light' }, at: 9 } }
    expect(await syncOf(grace, hers)).toMatchObject({ cursor: 1, conflicts: [], games: [{ state: 'aGrace', rev: 1 }] })
    expect(await syncOf(phone)).toEqual({ cursor: 1, records: mine.records, games: [saved(mine.games[0]!, 1)], conflicts: [], settings: mine.settings })
  })
  it('cannot be named in a request', async () => {
    const grace = await world.signedIn(GRACE), [ada] = world.rows(`SELECT id FROM players WHERE username = 'ada'`)
    await grace.post('/api/sync', { since: 0, records: [{ ...record(), player_id: ada!.id, playerId: ada!.id }], games: [], player: ada!.id, player_id: ada!.id })
    expect(await syncOf(phone)).toMatchObject({ cursor: 0, records: [] })
  })
})

describe('a request that names its player', () => {
  it('is taken when the session is his', async () => {
    const { id } = (await playerOf(phone))!
    expect(await syncOf(phone, { player: id, records: [record()] })).toMatchObject({ cursor: 1 })
  })
  it('is refused when somebody else has signed in meanwhile, and does not sign that one out', async () => {
    const { id } = (await playerOf(phone))!, grace = await world.signedIn(GRACE)
    const response = await grace.post('/api/sync', { since: 0, player: id, records: [record()], games: [game()], settings: { value: {}, at: 1 } })
    expect(await codeOf(response)).toEqual([401, 'signed_out'])
    expect(await codeOf(await grace.post('/api/erase', { confirm: true, player: id }))).toEqual([401, 'signed_out'])
    expect(await syncOf(grace)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
    expect(await syncOf(phone)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
  })
})

describe('attacks', () => {
  const SQL = [`');DROP/**/TABLE/**/records;--`, `'||(SELECT/**/token_hash/**/FROM/**/sessions)||'`, `"},{"stage":"1-2"`, `$.state`, `\\u0000`, `?1`]
  it.each(SQL)('state %s is only text', async state => {
    expect((await syncOf(phone, { games: [game({ state })] })).games).toEqual([saved(game({ state }), 1)])
    expect((await syncOf(desk)).games[0]!.state).toBe(state)
    expect(world.rows('SELECT count(*) AS n FROM sessions')).toEqual([{ n: 2 }])
  })
  it('settings are only text', async () => {
    const value = { "'; DROP TABLE players; --": "' OR '1'='1", '__proto__x': [null, '\0', '\u2028', '\ud800'], nested: { a: [1, 2.5, true] } }
    expect((await syncOf(phone, { settings: { value, at: 1 } })).settings).toEqual({ value: JSON.parse(JSON.stringify(value)), at: 1 })
    expect((await syncOf(desk)).settings!.value).toMatchObject({ nested: { a: [1, 2.5, true] } })
  })
  it.each(["1-1' OR '1'='1", '1-1;--', '%', '*', '1-1\0', '../1-1', 'd-2027-02-30', 'D-2027-01-01'])('stage %j is refused, with all that came along', async stage => {
    for (const body of [{ records: [record(), record({ stage })], games: [] }, { records: [record()], games: [game({ stage })] }])
      expect(await codeOf(await phone.post('/api/sync', { since: 0, ...body }))).toEqual([400, 'bad_request'])
    expect(await syncOf(phone)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
  })
  it('nobody without a session reaches the database', async () => {
    let asked = 0
    const { DB } = world.env
    world.env.DB = { prepare: sql => { asked++; return DB.prepare(sql) }, batch: list => { asked++; return DB.batch(list) } }
    const junk = world.browser()
    expect(await codeOf(await junk.post('/api/sync', { since: 0, records: [], games: [] }))).toEqual([401, 'signed_out'])
    for (const token of ['', 'abc', 'A'.repeat(5000), "' OR 1=1 --"]) {
      junk.jar.set('__Host-ag_sudoku', token)
      expect(await codeOf(await junk.post('/api/sync', { since: 0, records: [], games: [] }))).toEqual([401, 'signed_out'])
    }
    expect(await codeOf(await phone.post('/api/sync', { since: 0, records: [record({ stage: 'x' })], games: [] }))).toEqual([400, 'bad_request'])
    expect(asked).toBe(0)
  })
  it('a made-up session writes nothing', async () => {
    const at = world.browser()
    at.jar.set('__Host-ag_sudoku', 'A'.repeat(43))
    const response = await at.post('/api/sync', { since: 0, records: [record()], games: [game()], settings: { value: {}, at: 1 } })
    expect(await codeOf(response)).toEqual([401, 'signed_out'])
    expect(world.rows('SELECT (SELECT count(*) FROM records) + (SELECT count(*) FROM games) AS n')).toEqual([{ n: 0 }])
  })
})

describe('one request', () => {
  it('is one batch and nothing else, as long as it tells no skill', async () => {
    const calls: string[] = [], { DB } = world.env
    world.env.DB = { batch: list => { calls.push(`batch of ${list.length}`); return DB.batch(list) }, prepare: sql => DB.prepare(sql) }
    await syncOf(phone, { records: [record()], games: [game()], settings: { value: {}, at: 1 } })
    expect(calls.splice(0)).toEqual(['batch of 9', 'batch of 4', 'batch of 2']) // the first one of a day reads the skill as well, and writes down what he is offered on it
    await syncOf(phone, { since: 1, records: [record({ stage: '1-2', first: world.clock.now })], games: [game({ state: 'aNext', base: 1 })], settings: { value: {}, at: 2 } })
    await syncOf(phone, { since: 2 })
    expect(calls).toEqual(['batch of 9', 'batch of 5'])
  })
  it('that fails half-way leaves nothing behind', async () => {
    world.db.raw.exec(`CREATE TRIGGER trouble BEFORE INSERT ON games BEGIN SELECT RAISE(ABORT, 'trouble'); END`)
    expect(await codeOf(await phone.post('/api/sync', { since: 0, records: [record()], games: [game()] }))).toEqual([500, 'server_error'])
    world.db.raw.exec('DROP TRIGGER trouble')
    expect(await syncOf(phone)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
  })
})
