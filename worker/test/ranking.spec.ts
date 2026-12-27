import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGES } from '../../src/data/boards.ts'
import { dateAt, isOpen, readDay, RUNGS } from '../../src/data/days.ts'
import { rng } from '../../src/engine/rng.ts'
import { conflictsOf } from '../../src/engine/shape.ts'
import { FASTEST, GRACE, joinRun, LONGEST, packRun, slipsIn, unpackRun, type Entry } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { MODES, parTime, scoreOf, type RunFacts } from '../../src/game/score.ts'
import { createRankingApi } from '../../src/net/ranking.ts'
import { makeServerBoards, textOf, type Campaign } from '../../tools/make-server-boards.ts'
import { openBoards, readBoard } from '../src/boards.ts'
import { mondayOf, nameOf, traceOf } from '../src/ranking.ts'
import {
  NAME, readAppearance, readName, readRunRequest, readTape, RUN_BODY, signsIn, strengthOf, tapeSign, TRACE,
  type PlayerCard, type Ranking, type RankRow, type RunAnswer, type RunRequest,
} from '../src/ranking-wire.ts'
import { digest } from '../src/session.ts'
import type { StageRecord } from '../src/wire.ts'
import { browser, type Browser } from './local.ts'
import { halfway, play, record, send, type Way } from './play.ts'
import { boardOf, codeOf, DATES, DAY, idOf, judgeFile, openAssets, openWorld, ORIGIN, skillAt, syncOf, type World } from './world.ts'

vi.setConfig({ testTimeout: 30_000 })
let world: World
beforeEach(async () => { world = await openWorld() })
afterEach(async () => {
  await world.close()
  expect(world.lines.filter(line => !line.includes('sign_in'))).toEqual([]) // nothing went wrong unseen
})

async function why(response: Response): Promise<[status: number, why: string | undefined]> {
  const { error } = await response.json() as { error?: { code: string; why?: string } }
  return [response.status, error?.why ?? error?.code]
}
async function ranking(at: Browser, query = 'span=all'): Promise<Ranking> {
  const response = await at.get(`/api/ranking?${query}`)
  if (!response.ok) throw new Error(`ranking: ${response.status} ${await response.text()}`)
  return response.json() as Promise<Ranking>
}
const mineIn = ({ rows }: Ranking): RankRow | undefined => rows.find(row => row.me)
const table = ({ rows }: Ranking) => rows.map(row => `${row.rank} ${row.name} ${row.score}`)
const appear = (at: Browser, shown: boolean, name: string | null = null) => at.post('/api/ranking/me', { shown, name })

/** The clock of the world stands at noon of this Monday. */
const MONDAY = '2027-01-04', TODAY = `d-${MONDAY}-4`

const signs = (digits: Uint8Array): string => Array.from(digits, digit => '.123456789ABCDEF'[digit]).join('')
describe('boards.json', () => {
  const campaign = JSON.parse(readFileSync(new URL('../../src/data/boards/campaign.json', import.meta.url), 'utf8')) as Campaign
  const again = 'worker/src/boards.json is older than the board files: node tools/make-server-boards.ts'

  it('fits the boards of the game, each with its solution', () => {
    for (const { id, givens, effort, tier, shape } of STAGES) {
      const board = boardOf(id)
      expect([board.shape.key, board.effort, board.tier, signs(board.givens)], again).toEqual([shape, effort, tier, givens])
      expect(board.solution.every((digit, cell) => digit > 0 && (!board.givens[cell] || board.givens[cell] === digit)), id).toBe(true)
      expect(conflictsOf(board.shape, board.solution).size, id).toBe(0)
    }
    expect(STAGES.map(({ id }) => boardOf(id).place)).toEqual(STAGES.map((_, i) => i + 1))
  })
  it('comes from the tool, always the same', () => {
    const text = textOf(makeServerBoards(campaign))
    expect(text === readFileSync(new URL('../src/boards.json', import.meta.url), 'utf8'), again).toBe(true)
    expect(JSON.parse(text)).toEqual(makeServerBoards(campaign))
  })
  it.each<[string, (campaign: Campaign) => void, RegExp]>([
    ['a board with two solutions', ({ levels }) => { levels[0]!.stages[0]!.givens = `${'.'.repeat(80)}1` }, /1-1 has more than one solution/],
    ['a board without a solution', ({ levels }) => { levels[0]!.stages[1]!.givens = `11${'.'.repeat(79)}` }, /1-2 has no solution/],
    ['a board of another shape', ({ levels }) => { levels[9]!.stages[0]!.givens = levels[0]!.stages[0]!.givens }, /10-1 is no board of its shape/],
    ['a board without effort', ({ levels }) => { levels[0]!.stages[0]!.effort = 0 }, /1-1 has no effort/],
    ['a stage that is missing', ({ levels }) => { levels[3]!.stages.pop() }, /not 1-1 to 12-12/],
  ])('is not written with %s', (_name, spoil, message) => {
    const copy = structuredClone(campaign)
    spoil(copy)
    expect(() => makeServerBoards(copy)).toThrow(message)
  })
  it('never gets into the browser', () => {
    const folder = new URL('../../src/', import.meta.url)
    for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(name => /\.(ts|vue)$/.test(name)))
      expect(readFileSync(new URL(name.replaceAll('\\', '/'), folder), 'utf8'), name).not.toMatch(/worker\/src\/(boards|ranking\.ts|skill\.ts)/)
    const importsOf = (file: string) => [...readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').matchAll(/^import .* from '(.*)'/gm)].map(([, from]) => from)
    expect(importsOf('ranking-wire.ts')).toEqual(['../../src/game/run.ts', '../../src/game/score.ts', '../../src/game/skill.ts', './wire.ts'])
    expect(importsOf('wire.ts')).toEqual(['../../src/data/days.ts', '../../src/game/skill.ts'])
  })
})

describe('the boards of the days', () => {
  it('are those of the browser, each with its solution', async () => {
    const storedOf = openBoards()
    for (const date of [DATES[0]!, MONDAY, DATES.at(-1)!]) for (const { rung, shape } of RUNGS) {
      const stage = `d-${date}-${rung}`, board = readBoard(stage, (await storedOf(openAssets(), stage))!)
      const theirs = readDay(JSON.parse(readFileSync(new URL(`../../daily/${date.slice(0, 4)}/${date}.json`, import.meta.url), 'utf8')), date).boards[rung - 1]!
      expect([board.shape.key, signs(board.givens), board.effort, board.tier, board.day], stage).toEqual([shape, theirs.givens, theirs.effort, theirs.tier, { date, rung }])
      expect(conflictsOf(board.shape, board.solution).size === 0 && board.solution.every((digit, cell) => digit && (!board.givens[cell] || board.givens[cell] === digit)), stage).toBe(true)
    }
  })
  it('have a place of their own each, apart from the campaign', () => {
    const places = ['2026-12-21', '2026-12-22', '2027-12-31'].flatMap(date => RUNGS.map(({ rung }) => readBoard(`d-${date}-${rung}`, judgeFile(MONDAY)[rung - 1]!).place))
    expect(places.slice(0, 13)).toEqual([...RUNGS.map(({ rung }) => 1000 + rung), 2001])
    expect(new Set(places).size).toBe(36)
  })
  it('are those of an earlier day when a day has no file, as in the browser', async () => {
    const storedOf = openBoards(), assets = openAssets(DATES.slice(0, 5))
    expect(await storedOf(assets, `d-${dateAt(12)}-7`)).toEqual(judgeFile(dateAt(2))[6])
    expect(assets.asked).toEqual([`/judge/${dateAt(12)}.json`, '/daily/index.json', `/judge/${dateAt(2)}.json`])
  })
  it('are fetched once, and the memory does not grow with every day', async () => {
    const storedOf = openBoards(), assets = openAssets()
    for (let i = 0; i < 3; i++) for (const { rung } of RUNGS) await storedOf(assets, `d-${MONDAY}-${rung}`)
    expect(assets.asked).toEqual([`/judge/${MONDAY}.json`])
    const all = { fetch: async (request: Request) => { assets.asked.push(new URL(request.url).pathname); return Response.json(judgeFile(MONDAY)) } }
    for (let day = 0; day < 60; day++) await storedOf(all, `d-${dateAt(day)}-1`)
    assets.asked.length = 0
    for (let day = 40; day < 60; day++) await storedOf(all, `d-${dateAt(day)}-1`)
    expect(assets.asked).toEqual([])
    await storedOf(all, `d-${dateAt(0)}-1`)
    expect(assets.asked).toHaveLength(1)
  })
  it('are not guessed when the files cannot be read: the run waits in the browser and is sent again', async () => {
    const ada = await world.join('Ada'), { sent } = play(TODAY), { ASSETS } = world.env
    for (const answer of [() => new Response(null, { status: 503 }), () => { throw new TypeError('no network') }, () => Response.json([]), () => Response.json('x')]) {
      world.env.ASSETS = { fetch: async request => (new URL(request.url).pathname.startsWith('/judge/') ? answer() : ASSETS.fetch(request)) }
      expect(await codeOf(await ada.post('/api/run', sent))).toEqual([500, 'server_error'])
    }
    expect(world.lines.splice(0)).toHaveLength(4)
    world.env.ASSETS = ASSETS
    expect((await send(ada, sent)).best).toBe(true)
  })
})

describe('a run', () => {
  it.each<[string, Way]>([
    ['1-1', {}], ['1-2', { mode: 'strict', noted: false }], ['3-6', { slips: 3 }], ['5-5', { mode: 'strict', hints: 2, slips: 1 }],
    ['10-4', { pace: 9000 }], ['11-12', { slips: 1, noted: false }], ['12-12', { mode: 'guided', pace: 20_000 }],
  ])('on %s with %j is worth what the browser has worked out', async (stage, way) => {
    const { sent, facts } = play(stage, way)
    expect(await send(await world.join('Ada'), sent)).toEqual({ score: scoreOf(facts), rank: { before: null, after: 1, of: 1 }, best: true })
  })
  it('tells how the rank has changed', async () => {
    const [ada, ben, cleo] = [await world.join('Ada'), await world.join('Ben'), await world.join('Cleo')]
    await send(ada, play('1-1').sent)
    await send(ben, play('9-1').sent)
    expect((await send(cleo, play('2-1').sent)).rank).toEqual({ before: null, after: 2, of: 3 })
    expect((await send(ada, play('12-1').sent)).rank).toEqual({ before: 3, after: 1, of: 3 })
    expect((await send(cleo, play('1-1').sent)).rank).toEqual({ before: 3, after: 3, of: 3 })
  })
  it('on a board that was finished before counts less, and only the better one stays', async () => {
    const ada = await world.join('Ada'), slow = play('4-4', { pace: 60_000, slips: 9 }), fast = play('4-4', { pace: 1000 }), slower = play('4-4', { pace: 50_000 })
    const first = await send(ada, slow.sent)
    const second = await send(ada, fast.sent)
    expect(second).toEqual({ score: scoreOf({ ...fast.facts, again: true }), rank: { before: 1, after: 1, of: 1 }, best: true })
    expect(second.score.again).toBe(0.7)
    expect(await send(ada, slower.sent)).toMatchObject({ score: { again: 0.7 }, best: false })
    expect(second.score.total).toBeGreaterThan(first.score.total)
    expect(mineIn(await ranking(ada))).toMatchObject({ score: second.score.total, boards: 1, slips: 0, clean: 1 })
  })
  it.each([1000, 0, -1000])('that is worth as much as the best so far does not take its place, when the clock says %i ms later', async later => {
    const ada = await world.join('Ada'), same = () => play('4-4', { pace: 1000 }).sent
    await send(ada, play('4-4', { pace: 60_000, slips: 9 }).sent)
    const time = world.clock.now += 1000
    expect((await send(ada, same())).best).toBe(true)
    world.clock.now += later // the next request may reach a server whose clock is slow
    expect((await send(ada, same())).best).toBe(false)
    const last = async () => Promise.all(['span=all', 'span=week'].map(async span => mineIn(await ranking(ada, span))!.last))
    expect(await last()).toEqual([time, time])
    await appear(ada, false); await appear(ada, true) // the sums are made from nothing
    expect(await last()).toEqual([time, time])
  })
  it('is as fast as the part of it that the player has filled himself: whoever only presses Hint is not the fastest of all', async () => {
    const { sent, run } = play('1-1'), ada = await world.join('Ada'), ben = await world.join('Ben'), helped = play('1-1', { hints: 20 })
    await send(ada, { ...sent, elapsed: 0, run: packRun({ ...run, mode: 'strict', hints: 0, log: run.log.map(entry => ({ ...entry, at: 0, hint: true })) }) }) // the head of it lies, the log tells
    expect(mineIn(await ranking(ada))).toMatchObject({ tempo: 0, clean: 0, modes: [0, 0, 1] })
    await send(ben, helped.sent)
    expect(mineIn(await ranking(ben))!.tempo).toBe(Math.round(100 * (1 - 20 / run.log.length) * parTime(helped.facts.effort) / helped.facts.elapsed) / 100)
  })
  it('that is sent again gets the same answer and changes nothing, whatever has happened since', async () => {
    const ada = await world.join('Ada'), ben = await world.join('Ben'), run = play('1-1').sent, daily = play(TODAY).sent, late = play('d-2027-01-01-2').sent
    const answers = [await send(ada, run), await send(ada, daily), await send(ada, late)]
    expect(answers.map(answer => [Boolean(answer.rank), answer.late])).toEqual([[true, undefined], [true, undefined], [false, true]])
    await send(ben, play('12-1').sent)
    await send(ben, play(TODAY, { pace: 1000 }).sent)
    await send(ada, play('1-1', { pace: 1000 }).sent)
    for (const days of [0, 1, 8]) { // the last one is in another week, and the day of the board is over
      world.clock.now += days * DAY
      const before = world.kept()
      expect([await send(ada, run), await send(ada, daily), await send(ada, late)]).toEqual(answers)
      expect(world.kept()).toBe(before)
    }
    await appear(ada, false)
    expect([await send(ada, run), await send(ada, daily), await send(ada, late)]).toEqual(answers)
  })
  it('is stored without its log', async () => {
    const { sent } = play(TODAY)
    await send(await world.join('Ada'), sent)
    expect(world.kept()).not.toContain(sent.run.split('.')[1]!.slice(0, 40))
  })
})

describe('a finish that is known already', () => {
  const total = async (at: Browser, run: ReturnType<typeof play>) => (await send(at, run.sent)).score.again
  it('is this very one when its record was faster than the run', async () => {
    const ada = await world.join('Ada'), run = play('1-1')
    await syncOf(ada, { records: [record('1-1', run.sent.elapsed)] })
    expect(await total(ada, run)).toBe(1)
  })
  it('makes no difference to who comes first, record or run', async () => {
    const random = rng('who comes first'), racing = await openWorld({ pause: () => sleep(random.int(3)) })
    try {
      const ada = await racing.join('Ada'), seen = new Set<string>()
      for (const { id } of STAGES.slice(0, 30)) {
        const run = play(id, { pace: 500 })
        // The run needs one trip more to the database, so the record gets a start that is late by chance.
        const synced = sleep(random.int(3) * 15).then(() => syncOf(ada, { records: [record(id, run.sent.elapsed)] })).then(() => 'record'), sent = send(ada, run.sent)
        seen.add(await Promise.race([synced, sent.then(() => 'run')]))
        expect((await sent).score.again, id).toBe(1)
        await synced
      }
      expect(seen.size).toBe(2) // both orders have happened
    } finally { await racing.close() }
  })
  it.each([[-1001, 0.7], [-1000, 1], [1000, 1], [1001, 0.7]])('is this one when the times are %i ms apart: x %d', async (apart, factor) => {
    const ada = await world.join('Ada'), run = play('1-1')
    await syncOf(ada, { records: [record('1-1', run.sent.elapsed + apart)] })
    expect(await total(ada, run)).toBe(factor)
  })
  it.each<[string, Partial<StageRecord>]>([['of a guest, with another time', { best: 99_000 }], ['one of several', { plays: 2 }]])('counts as finished before: %s', async (_name, more) => {
    const ada = await world.join('Ada'), run = play('1-1')
    await syncOf(ada, { records: [record('1-1', run.sent.elapsed, more)] })
    expect(await total(ada, run)).toBe(0.7)
  })
  it('on another board, or of another player, makes no difference', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    await syncOf(ada, { records: [record('1-2', 5), record('1-11', 5)] })
    await syncOf(ben, { records: [record('1-1', 5, { plays: 7 })] })
    await send(ben, play('1-1').sent)
    expect(await total(ada, play('1-1'))).toBe(1)
  })
})

describe('a run does not count', () => {
  const { sent, run } = play('1-1'), board = boardOf('1-1'), given = board.givens.findIndex(Boolean), last = run.log.at(-1)!
  const log = (entries: readonly Entry[], more: Partial<RunRequest> = {}): RunRequest => ({ ...sent, run: packRun({ ...run, log: entries }), ...more })
  const bytes = (list: number[]) => `${sent.run.split('.')[0]}.${Buffer.from(list).toString('base64url')}`
  it.each<[string, RunRequest, string]>([
    ['without its last digit', log(run.log.slice(0, -1)), 'unsolved'],
    ['with a wrong digit at the end', log([...run.log.slice(0, -1), { ...last, digit: last.digit % 9 + 1 }]), 'unsolved'],
    ['with an empty log', log([]), 'unsolved'],
    ['that writes over a given', log([{ at: 0, cell: given, digit: board.givens[given]! }, ...run.log]), 'givens'],
    ['that ends before its last digit', { ...sent, elapsed: sent.elapsed - 1 }, 'order'],
    ['in no time', { ...sent, elapsed: 0 }, 'order'],
    ['with a cell outside the board', log([{ at: 0, cell: 81, digit: 1 }, ...run.log]), 'log'],
    ['with a digit that the board has not', log([{ at: 0, cell: run.log[0]!.cell, digit: 10 }, ...run.log]), 'log'],
    ['faster than any hand', play('1-1', { pace: FASTEST - 1 }).sent, 'fast'],
    ['all at once', log(run.log.map(entry => ({ ...entry, at: 0 })), { elapsed: 1 }), 'fast'],
    ['longer than the longest', log(Array.from({ length: LONGEST + 1 }, () => run.log[0]!)), 'long'],
    ['much longer than the longest', log(Array.from({ length: LONGEST + 500 }, () => run.log[0]!)), 'log'],
    ['of the board next door', { ...sent, stage: '1-2' }, 'givens'],
    ['of a small board on a large one', { ...sent, stage: '12-1' }, 'givens'],
    ['as nonsense', { ...sent, run: 'nonsense' }, 'log'],
    ['with an id in capitals', { ...sent, run: sent.run.toUpperCase() }, 'log'],
    ['with a mode that nobody knows', { ...sent, run: bytes([3, 0, 0, 0, 1]) }, 'log'],
    ['with times beyond all numbers', { ...sent, run: bytes([1, 0, ...Array<number>(9).fill(255), 1, 5, 5]) }, 'log'],
    ['with SQL in it', { ...sent, run: `'); DROP TABLE runs; --` }, 'log'],
    ['cut off in the middle', { ...sent, run: sent.run.slice(0, 150) }, 'log'],
  ])('%s', async (_name, request, expected) => {
    const ada = await world.join('Ada'), before = world.kept()
    expect(await (await ada.post('/api/run', request)).json()).toEqual({ error: { code: 'not_counted', why: expect.any(String) } }) // and no word about where
    expect(await why(await ada.post('/api/run', request))).toEqual([422, expected])
    expect(world.kept()).toBe(before)
  })
  it('and the answer is the same whichever digit is wrong, in whichever cell', async () => {
    const ada = await world.join('Ada'), { solution, shape } = boardOf(TODAY), daily = play(TODAY), said = new Set<string>()
    for (const [i, entry] of daily.run.log.entries()) for (const digit of [0, 1 + solution[entry.cell]! % shape.n, 1 + (solution[entry.cell]! + 4) % shape.n]) {
      const response = await ada.post('/api/run', { ...daily.sent, run: packRun({ ...daily.run, log: daily.run.log.with(i, { ...entry, digit }) }) })
      said.add(JSON.stringify([response.status, ...response.headers, await response.text()]))
    }
    expect(said.size).toBe(1)
  })
  it.each<[string, object]>([
    ['a stage that is none', { stage: '13-1' }], ['a day that is none', { stage: 'd-2027-02-30-1' }], ['a rung that is none', { stage: `d-${MONDAY}-13` }], ['a day without a rung', { stage: `d-${MONDAY}` }], ['a zone that is none', { zone: 900 }], ['a stage with more behind it', { stage: `1-1' OR '1'='1` }], ['no stage', { stage: undefined }],
    ['a time below 0', { elapsed: -1 }], ['half a millisecond', { elapsed: 0.5 }], ['an endless time', { elapsed: 1e300 }], ['a time of a year', { elapsed: 365 * DAY }], ['a time as text', { elapsed: '5000' }], ['no time', { elapsed: null }],
    ['no run', { run: undefined }], ['an empty run', { run: '' }], ['a run as a list', { run: [1, 2] }], ['a player without a name', { player: '' }], ['a player as a number', { player: 5 }],
  ])('and is not even looked at with %s', async (_name, more) => {
    const ada = await world.join('Ada')
    expect(await codeOf(await ada.post('/api/run', { ...sent, ...more }))).toEqual([400, 'bad_request'])
    expect(world.rows('SELECT count(*) AS n FROM runs')).toEqual([{ n: 0 }])
  })
  it('when the body is too large, and one of the longest that count is not', async () => {
    const ada = await world.join('Ada')
    expect(await codeOf(await ada.post('/api/run', { ...sent, run: 'x'.repeat(RUN_BODY) }))).toEqual([413, 'too_large'])
    // 3,000 digits, half a minute apart: a day before one board.
    const cells = [...board.givens.keys()].filter(cell => !board.givens[cell]), endless: Entry[] = []
    while (endless.length < LONGEST - cells.length) endless.push({ at: endless.length * 30_000, cell: cells[endless.length % cells.length]!, digit: endless.length % 2 })
    cells.forEach(cell => endless.push({ at: endless.length * 30_000, cell, digit: board.solution[cell]! }))
    const longest = log(endless, { elapsed: LONGEST * 30_000 })
    expect(JSON.stringify(longest).length).toBeLessThan(RUN_BODY)
    expect((await send(ada, longest)).score.slips).toBeLessThan(1)
  })
  it('under the id of somebody else, who keeps his own', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], id = randomUUID()
    const answer = await send(ada, play('1-1', { id }).sent), before = world.kept()
    for (const stolen of [play('1-1', { id }).sent, play('12-12', { id }).sent]) expect(await why(await ben.post('/api/run', stolen))).toEqual([422, 'taken'])
    expect(world.kept()).toBe(before)
    expect(await send(ada, play('1-1', { id }).sent)).toEqual(answer)
    expect(mineIn(await ranking(ben))).toMatchObject({ score: 0, boards: 0 })
  })
  it('twice for more: the same log under a new id is a board that was finished before', async () => {
    const ada = await world.join('Ada'), first = await send(ada, sent)
    for (let i = 0; i < 5; i++) expect(await send(ada, { ...sent, run: packRun({ ...run, id: randomUUID() }) })).toMatchObject({ score: { again: 0.7 }, best: false })
    expect(mineIn(await ranking(ada))).toMatchObject({ score: first.score.total, boards: 1 })
  })
  it('for a player who has signed out, or when somebody else has signed in', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], before = world.kept()
    expect(await codeOf(await ben.post('/api/run', { ...sent, player: idOf('Ada') }))).toEqual([401, 'signed_out'])
    expect(await codeOf(await browser(world.app, world.env, { origin: ORIGIN }).post('/api/run', sent))).toEqual([401, 'signed_out'])
    world.clock.now += 31 * DAY
    expect(await codeOf(await ada.post('/api/run', sent))).toEqual([401, 'signed_out'])
    expect(world.kept()).toBe(before)
    expect((await send(await world.join('Ada'), { ...sent, player: idOf('Ada') })).best).toBe(true)
  })
  it('more than 300 times a day', async () => {
    const ada = await world.join('Ada')
    await send(ada, sent)
    const copy = world.db.raw.prepare(`INSERT INTO runs SELECT ? || id, player_id, stage, place, nth, at, elapsed, slips, clean, mode, tempo, effort, tier, size, empty, score, parts, mark, trace, best, rank_before, rank_after, rank_of FROM runs WHERE id = ?`)
    for (let i = 1; i < 300; i++) copy.run(`${i} `, run.id)
    expect(await codeOf(await ada.post('/api/run', play('1-2').sent))).toEqual([429, 'slow_down'])
    expect((await send(ada, sent)).best).toBe(true) // it is here already
    world.clock.now += DAY + 1
    expect((await send(ada, play('1-2').sent)).best).toBe(true)
  })
})

describe('a board of a day', () => {
  const at = (time: string) => { world.clock.now = Date.parse(time) }, second = `d-${MONDAY}-5`
  it.each<[string, 'closed' | 'open' | 'late']>([
    // On Kiritimati, where every day begins first, it is the 4th from 10:00 UTC of the 3rd, and on ships near the date line until 12:00 UTC of the 5th. An hour more on both sides is for clocks that are wrong.
    ['2027-01-03T08:59:59.999Z', 'closed'], ['2027-01-03T09:00:00Z', 'open'], ['2027-01-04T12:00:00Z', 'open'], ['2027-01-05T12:59:59.999Z', 'open'], ['2027-01-05T13:00:00Z', 'late'], ['2031-01-04T12:00:00Z', 'late'],
  ])('at %s: %s', async (time, state) => {
    at(time)
    const ada = await world.join('Ada'), response = await ada.post('/api/run', play(TODAY).sent)
    if (state === 'closed') { expect(await why(response)).toEqual([422, 'closed']); expect(await codeOf(await ada.get(`/api/ranking?span=day&day=${MONDAY}`))).toEqual([400, 'bad_request']); return }
    expect(await response.json()).toMatchObject(state === 'late' ? { rank: null, best: false, late: true } : { rank: { before: null, after: 1, of: 1 }, best: true })
    // The ranking says until when: from then on nothing comes in.
    const { until, rows } = await ranking(ada, `span=day&day=${MONDAY}`)
    expect([isOpen(MONDAY, until! - 1), isOpen(MONDAY, until!)]).toEqual([true, false])
    expect(rows.map(row => row.boards)).toEqual([state === 'late' ? 0 : 1])
  })
  it('of a time without boards, or one that has not come, is closed, and no file is looked for', async () => {
    const ada = await world.join('Ada'), { sent } = play(TODAY)
    for (const day of ['2026-12-20', '2000-01-01', '2027-01-06', '2099-12-31']) expect(await why(await ada.post('/api/run', { ...sent, stage: `d-${day}-4` })), day).toEqual([422, 'closed'])
    expect(world.rows('SELECT count(*) AS n FROM runs')).toEqual([{ n: 0 }])
    expect((world.env.ASSETS as ReturnType<typeof openAssets>).asked).toEqual([])
  })
  it('counts in one ranking for all boards of the day, where only the first one that was finished stands', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], slow = play(TODAY, { pace: 20_000, slips: 2 }), quick = play(second, { pace: 1000 })
    expect(await send(ada, slow.sent)).toEqual({ score: scoreOf(slow.facts), rank: { before: null, after: 1, of: 1 }, best: true })
    expect((await send(ben, quick.sent)).rank).toEqual({ before: null, after: 1, of: 2 })
    // The same board once more, and another one, are kept and change nothing.
    expect(await send(ada, play(TODAY, { pace: 900 }).sent)).toMatchObject({ score: { again: 0.7 }, rank: { before: 2, after: 2, of: 2 }, best: false })
    expect(await send(ada, play(second, { pace: 900 }).sent)).toMatchObject({ score: { again: 1 }, rank: { before: 2, after: 2, of: 2 }, best: false })
    const day = await ranking(ada, `span=day&day=${MONDAY}`)
    expect(table(day)).toEqual([`1 Ben ${scoreOf(quick.facts).total}`, `2 Ada ${scoreOf(slow.facts).total}`])
    expect(day.rows.map(row => row.rung)).toEqual([5, 4])
    expect(mineIn(day)).toMatchObject({ boards: 1, clean: 0, slips: 2, modes: [0, 1, 0], tape: '' })
    expect(day.rows.map(row => row.trace!.filter(([, kind]) => kind).length)).toEqual([0, 2])
    expect(world.rows('SELECT span FROM standings ORDER BY player_id')).toEqual([{ span: `d-${MONDAY}` }, { span: `d-${MONDAY}` }])
    // It counts nowhere else, and is the day of the server when none is asked for.
    expect((await ranking(ada, 'span=day')).rows).toEqual(day.rows)
    for (const span of ['all', 'week']) expect((await ranking(ada, `span=${span}`)).rows).toEqual([expect.objectContaining({ me: true, score: 0, boards: 0 })])
    const before = mineIn(await ranking(ada, 'span=day&day=2027-01-03'))!
    expect(before).toMatchObject({ me: true, boards: 0, tape: '' })
    expect(before).not.toHaveProperty('rung')
  })
  it('is worth the same on every rung for whoever plays it equally well', async () => {
    const totals: number[] = []
    for (const { rung } of RUNGS) {
      const { facts } = play(`d-${MONDAY}-${rung}`), sent = { effort: facts.effort, size: facts.size, tier: facts.tier }
      totals.push(scoreOf({ ...facts, elapsed: parTime(facts.effort, sent) }).total)
    }
    expect(new Set(totals)).toEqual(new Set([1000]))
  })
  it('that comes in when its day is over is kept for the player, and stands in no ranking, whatever happens later', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], late = play('d-2026-12-23-6', { slips: 1 })
    expect(await send(ada, late.sent)).toEqual({ score: scoreOf(late.facts), rank: null, best: false, late: true })
    expect(await send(ada, play('d-2026-12-23-7').sent)).toMatchObject({ rank: null, late: true })
    expect(world.rows('SELECT stage, trace, best, rank_of FROM runs ORDER BY stage')).toEqual([6, 7].map(rung => ({ stage: `d-2026-12-23-${rung}`, trace: null, best: 0, rank_of: null })))
    await appear(ada, false); await appear(ada, true) // the rankings are made from the runs again
    for (const span of ['day&day=2026-12-23', 'day', 'week', 'all']) expect((await ranking(ben, `span=${span}`)).rows.map(row => row.name), span).toEqual(['Ben'])
    // Somebody who is not shown is told no rank either, but he is not late.
    await appear(ada, false)
    expect(await send(ada, play(TODAY).sent)).not.toHaveProperty('late')
  })
  it('of the first hours, whose id had no rung, stands in no ranking and spoils no answer, but its run still tells how strong the player is', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], gone = 'd-2027-01-03'
    await send(ada, play(`${gone}-8`).sent); await syncOf(ada, { records: [record(`${gone}-8`, 200_000)], games: [{ stage: `${gone}-7`, state: halfway(`${gone}-7`, 20).state, elapsed: 5000, at: world.clock.now, base: 0 }] })
    // As it lies in the database from then.
    world.db.raw.exec(`UPDATE runs SET stage = '${gone}', place = 14000, best = 0; UPDATE records SET stage = '${gone}'; UPDATE games SET stage = '${gone}'; DELETE FROM standings`)
    expect((await skillAt(ada))!.runs).toBe(1)
    expect((await ranking(ben, 'span=day&day=2027-01-03')).rows.map(row => row.name)).toEqual(['Ben'])
    await appear(ada, false); await appear(ada, true) // the rankings are made from the runs again
    expect(world.rows('SELECT * FROM standings')).toEqual([])
    // The day is open to her like any other, and there is no first board of it yet.
    expect(await send(ada, play(`${gone}-4`).sent)).toMatchObject({ score: { again: 1 }, rank: { before: null, after: 1, of: 1 }, best: true })
    const [row] = (await ranking(ben, 'span=day&day=2027-01-03')).rows
    expect(row).toMatchObject({ name: 'Ada', rung: 4, now: { stage: gone, share: null } })
    expect((await ada.get(`/api/player?id=${row!.id}`)).status).toBe(200)
  })
  it('of a day without a file is that of an earlier day, and has the ranking of its own day', async () => {
    world.env.ASSETS = openAssets(DATES.slice(0, 5))
    const board = judgeFile(DATES[14 % 5]!)[3]!, { sent } = play(`d-${DATES[14 % 5]}-4`), ada = await world.join('Ada')
    expect(DATES[14]).toBe(MONDAY)
    expect(await send(ada, { ...sent, stage: TODAY })).toMatchObject({ rank: { after: 1 }, best: true })
    expect(world.rows('SELECT effort, tier, size, empty FROM runs')).toEqual([{ effort: board[2], tier: board[3], size: 9, empty: board[0].split('.').length - 1 }])
    expect((await ranking(ada, 'span=day')).rows).toMatchObject([{ rung: 4, boards: 1 }])
  })
  it('shows a stroke for each slip that is counted, in every mode', async () => {
    const board = boardOf(TODAY), { run, sent } = play(TODAY), [first] = run.log
    const log = [{ ...first!, at: 3000, digit: board.solution[first!.cell]! % 9 + 1 }, ...run.log] // taken back after a second
    for (const [mode, slips] of [['strict', 0], ['classic', 0], ['guided', 1]] as const) {
      const at = await world.join(mode)
      await send(at, { ...sent, run: packRun({ ...run, id: randomUUID(), mode, log }) })
      const row = mineIn(await ranking(at, 'span=day'))!
      expect([row.slips, row.trace!.filter(([, kind]) => kind)], mode).toEqual([slips, slips ? [[3, 1]] : []])
    }
  })
  it('shows them on a board of 15 x 15 too, which has more digits than there is room for', async () => {
    const stage = `d-${MONDAY}-12`, { sent, facts } = play(stage, { slips: 4 }), ada = await world.join('Ada')
    expect(boardOf(stage).givens.filter(digit => !digit).length).toBeGreaterThan(TRACE)
    await send(ada, sent)
    const { slips, trace } = mineIn(await ranking(ada, 'span=day'))!
    expect([slips, trace!.filter(([, kind]) => kind).length, trace!.length]).toEqual([4, 4, TRACE])
    expect(trace!.at(-1)).toEqual([Math.floor(facts.elapsed / 1000), 0])
  })
  it('shows nobody where the digits went, and which they were', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], random = rng('order')
    // The same pace, but other cells, other digits and slips in other places.
    await send(ada, play(TODAY, { slips: 3 }).sent)
    await send(ben, play(TODAY, { slips: 3, order: cells => random.shuffle(cells) }).sent)
    const { rows } = await ranking(await world.join('Cleo'), 'span=day'), [one, two] = rows
    expect(one!.trace).toEqual(two!.trace)
    expect(one!.trace!.every(moment => moment.length === 2 && moment.every(Number.isInteger) && [0, 1].includes(moment[1]))).toBe(true)
    const { solution } = boardOf(TODAY), text = JSON.stringify(await ranking(ada, 'span=day'))
    for (let row = 0; row < 9; row++) expect(text).not.toContain(Array.from(solution.slice(row * 9, row * 9 + 9)).join(''))
    expect(Object.keys(one!).sort()).toEqual(['boards', 'clean', 'id', 'last', 'me', 'modes', 'name', 'now', 'rank', 'rung', 'score', 'slips', 'tape', 'tempo', 'trace'])
  })
})

describe('the course of a run', () => {
  const solution = [1, 2, 3, 4, 5]
  it('has each digit that stayed, and each slip once', () => {
    const log: Entry[] = [
      { at: 1000, cell: 0, digit: 1 }, { at: 2000, cell: 1, digit: 5 }, { at: 9000, cell: 1, digit: 0 }, { at: 9500, cell: 1, digit: 5 }, { at: 20_000, cell: 1, digit: 2 }, // the same slip twice
      { at: 21_000, cell: 2, digit: 4 }, { at: 21_000 + GRACE, cell: 2, digit: 3 }, // taken back at once
      { at: 30_000, cell: 0, digit: 0 }, { at: 31_999, cell: 0, digit: 1 }, { at: 40_000, cell: 3, digit: 4, hint: true }, { at: 41_000, cell: 4, digit: 5 },
    ]
    expect(traceOf({ log, mode: 'classic' }, solution)).toEqual([[2, 1], [20, 0], [23, 0], [31, 0], [40, 0], [41, 0]])
    // Where the game may have said at once that a digit is wrong, taking it back at once is a slip as well
    expect(traceOf({ log, mode: 'guided' }, solution)).toEqual([[2, 1], [20, 0], [21, 1], [23, 0], [31, 0], [40, 0], [41, 0]])
  })
  it('counts the slips as the score does, and never grows too long', () => {
    const random = rng('trace')
    for (let round = 0; round < 200; round++) {
      const size = 1 + random.int(200), right = Array.from({ length: size }, () => 1 + random.int(9)), log: Entry[] = []
      let at = 0
      for (let i = random.int(400); i > 0; i--) log.push({ at: at += random.int(5000), cell: random.int(size), digit: random.int(10), ...(random() < 0.1 && { hint: true }) })
      right.forEach((digit, cell) => log.push({ at: at += random.int(5000), cell, digit }))
      for (const mode of MODES) {
        const trace = traceOf({ log, mode }, right), slips = trace.filter(([, kind]) => kind).length, all = slipsIn(log, right, mode)
        expect(trace).toHaveLength(Math.min(TRACE, size + all))
        // On a large board the digits make room for them, up to half of it.
        expect(slips).toBe(Math.min(all, Math.max(TRACE / 2, TRACE - size)))
        expect(trace.map(([seconds]) => seconds)).toEqual(trace.map(([seconds]) => seconds).sort((a, b) => a - b))
        // Whatever is left out, the last digit is there: it says how long the run has taken.
        expect(trace.at(-1)![0]).toBe(Math.floor(at / 1000))
      }
    }
  })
})

describe('GET /api/ranking', () => {
  /** Puts a player into a ranking with these sums. */
  const place = (name: string, score: number, slips = 0, elapsed = 0, reached = 0, span = 'all') =>
    world.db.raw.prepare(`INSERT INTO standings VALUES (?, ?, ?, ?, ?, ?, 1, 0, 1, '[0,1,0]', '001a', NULL, NULL)`).run(idOf(name), span, score, slips, elapsed, reached)

  it('puts equal scores in order by slips, then by time, then by who was first', async () => {
    const wanted: [name: string, ...sums: number[]][] = [['A', 900, 9, 9, 9], ['B', 800, 0, 9, 9], ['C', 800, 1, 5, 9], ['D', 800, 1, 6, 3], ['E', 800, 1, 6, 4], ['F', 799, 0, 0, 0]]
    for (const [name] of wanted) await world.join(name)
    for (const [name, ...sums] of wanted.toReversed()) place(name, ...(sums as [number, number, number, number]))
    expect((await ranking(await world.join('C'))).rows.map(row => [row.rank, row.name, row.me])).toEqual([[1, 'A', false], [2, 'B', false], [3, 'C', true], [4, 'D', false], [5, 'E', false], [6, 'F', false]])
  })
  it('gives everybody the rank that the list gives him, also below the first hundred', async () => {
    const random = rng('ties'), names = Array.from({ length: 130 }, (_, i) => `P${i}`), sums = new Map(names.map(name => [name, [random.int(3), random.int(3), random.int(2), random.int(2)] as const]))
    const devices = new Map<string, Browser>()
    for (const name of names) { devices.set(name, await world.join(name)); place(name, ...sums.get(name)!) }
    const order = names.toSorted((a, b) => { const [x, y] = [sums.get(a)!, sums.get(b)!]; return y[0] - x[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3] || (a < b ? -1 : 1) })
    for (const name of [...order.slice(0, 3), ...order.slice(95, 130)]) {
      const { rows, of } = await ranking(devices.get(name)!), rank = order.indexOf(name) + 1
      expect(of).toBe(130)
      expect(rows).toHaveLength(rank > 100 ? 101 : 100)
      expect(rows.slice(0, 100).map(row => [row.rank, row.name])).toEqual(order.slice(0, 100).map((other, i) => [i + 1, other]))
      expect(rows.filter(row => row.me).map(row => [row.rank, row.name])).toEqual([[rank, name]])
    }
  })
  it('has my own row alone when nobody has played', async () => {
    const row = { id: idOf('Ada'), name: 'Ada', me: true, rank: 1, score: 0, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape: '0'.repeat(144), now: null, last: 0 }
    expect(await ranking(await world.join('Ada'))).toEqual({ span: 'all', of: 1, rows: [row], until: null, mine: { shown: true, name: null } })
  })
  it('puts me last as long as I have no run', async () => {
    await send(await world.join('Ada'), play('1-1').sent)
    const { of, rows } = await ranking(await world.join('Ben'))
    expect([of, rows.map(row => [row.rank, row.name, row.boards])]).toEqual([2, [[1, 'Ada', 1], [2, 'Ben', 0]]])
    expect((await ranking(await world.join('Ada'))).of).toBe(1)
  })
  it('begins a new week on Monday, 00:00 UTC', async () => {
    const ada = await world.join('Ada'), first = play('1-1'), second = play('1-2')
    world.clock.now = Date.parse('2027-01-10T23:59:59.999Z')
    await send(ada, first.sent)
    expect(await ranking(ada, 'span=week')).toMatchObject({ of: 1, until: Date.parse('2027-01-11T00:00:00Z'), rows: [{ boards: 1, score: scoreOf(first.facts).total }] })
    world.clock.now++
    expect(await ranking(ada, 'span=week')).toMatchObject({ of: 1, until: Date.parse('2027-01-18T00:00:00Z'), rows: [{ boards: 0, score: 0 }] })
    await send(ada, second.sent)
    expect(mineIn(await ranking(ada, 'span=week'))).toMatchObject({ boards: 1, score: scoreOf(second.facts).total })
    expect(mineIn(await ranking(ada))).toMatchObject({ boards: 2, score: scoreOf(first.facts).total + scoreOf(second.facts).total })
    expect(world.rows('SELECT span FROM standings ORDER BY span')).toEqual([{ span: 'all' }, { span: 'w-2027-01-11' }]) // the week before is gone
  })
  it.each(['span=month', 'span=', 'span=ALL', 'span=day&day=', 'span=day&day=2027-02-30', 'span=day&day=2027-1-4', 'span=day&day=2026-12-20', 'span=day&day=2027-01-06', 'span=day&day=9999-12-31', 'span=day&day=-1', `span=day&day=2027-01-04' OR 1=1 --`])('refuses %s', async query => {
    expect(await codeOf(await (await world.join('Ada')).get(`/api/ranking?${query}`))).toEqual([400, 'bad_request'])
  })
  it('shows the tape: a sign for each board, by mode and by strength', async () => {
    const ada = await world.join('Ada')
    const [strict, classic, guided] = [play('1-1', { mode: 'strict', noted: false, pace: 500 }), play('1-3', { pace: 60_000, slips: 4 }), play('12-12', { mode: 'guided', pace: 5000 })]
    for (const { sent } of [strict, classic, guided]) await send(ada, sent)
    const row = mineIn(await ranking(ada))!, tape = readTape(row.tape)
    const strength = ({ facts }: ReturnType<typeof play>) => strengthOf(scoreOf(facts).total, facts.effort)
    expect(tape).toHaveLength(144)
    expect([tape[0], tape[2], tape[143]]).toEqual([{ mode: 'strict', strength: strength(strict) }, { mode: 'classic', strength: strength(classic) }, { mode: 'guided', strength: strength(guided) }])
    expect(tape.filter(Boolean)).toHaveLength(3)
    expect(row).toMatchObject({ boards: 3, clean: 2, slips: 1.3, modes: [1, 1, 1], last: world.clock.now })
    const mean = [strict, classic, guided].reduce((sum, { facts }) => sum + parTime(facts.effort) / facts.elapsed, 0) / 3
    expect(row.tempo).toBe(Math.round(mean * 100) / 100)
  })
})

describe('all rankings together', () => {
  it('are always what the runs come to, whatever happens in between', async () => {
    const random = rng('reference'), names = ['Ada', 'Ben', 'Cleo', 'Dan'], stages = ['1-1', '1-2', '2-12', '5-6', '9-9', '10-1']
    const devices = new Map<string, Browser>(), hidden = new Set<string>(), before = new Map<string, Set<string>>(names.map(name => [name, new Set()]))
    let runs = 0, late = 0, counted: { name: string; stage: string; at: number; facts: RunFacts; sent: RunRequest; answer?: RunAnswer }[] = []
    for (const name of names) devices.set(name, await world.join(name))
    /** The same rules once more, written down in the plainest way. */
    function expected(span: 'all' | 'week' | 'day', today: string) {
      const since = span === 'week' ? mondayOf(world.clock.now) : 0
      return names.filter(name => !hidden.has(name)).map(name => {
        const best = new Map<string, { at: number; facts: RunFacts; total: number }>()
        for (const { stage, at, facts } of counted.filter(run => run.name === name && run.at >= since && (span === 'day' ? run.stage.startsWith(`d-${today}-`) && isOpen(today, run.at) : !run.stage.startsWith('d')))) {
          // Of a day only the first of its boards.
          const total = scoreOf(facts).total, board = span === 'day' ? 'day' : stage, old = best.get(board)
          if (!old || (span !== 'day' && total > old.total)) best.set(board, { at, facts, total })
        }
        const all = [...best.values()], sum = (of: (run: typeof all[number]) => number) => all.reduce((all, run) => all + of(run), 0)
        return { name, score: sum(run => run.total), boards: all.length, slips: sum(run => run.facts.slips), elapsed: sum(run => run.facts.elapsed), last: Math.max(0, ...all.map(run => run.at)),
          clean: sum(run => Number(!run.facts.slips && !run.facts.hints)), modes: MODES.map(mode => sum(run => Number(run.facts.mode === mode))) }
      }).filter(row => row.boards).sort((a, b) => b.score - a.score || a.slips - b.slips || a.elapsed - b.elapsed || a.last - b.last)
        .map(({ elapsed: _, slips, ...row }, i) => ({ ...row, rank: i + 1, slips: Math.round(slips / row.boards * 10) / 10 }))
    }
    for (let round = 0; round < 400; round++) {
      world.clock.now += random() < 0.1 ? -random.int(2000) : random.int(DAY / 6) // now and then a server whose clock is slow
      const name = names[random.int(4)]!, at = devices.get(name)!, today = new Date(world.clock.now).toISOString().slice(0, 10), luck = random()
      if (luck < 0.1) { const shown = hidden.delete(name); if (!shown) hidden.add(name); expect((await appear(at, shown)).status).toBe(200) }
      else if (luck < 0.11) { // everything of his is deleted, and he signs in again
        expect((await at.post('/api/erase', { confirm: true })).status).toBe(200)
        counted = counted.filter(run => run.name !== name); hidden.delete(name); before.get(name)!.clear(); devices.set(name, await world.join(name))
      } else if (luck < 0.18 && counted.length) { // a run that has counted comes again, from the same player or from another one
        const old = counted[random.int(counted.length)]!
        const { skill: _, ...answer } = await (await at.post('/api/run', old.sent)).json() as RunAnswer
        expect(answer).toEqual(old.name === name ? old.answer : { error: { code: 'not_counted', why: 'taken' } })
      } else if (luck < 0.23) { // a finish without a run
        const stage = stages[random.int(stages.length)]!
        before.get(name)!.add(stage); await syncOf(at, { records: [record(stage, 5)] })
      } else {
        const kind = random(), rung = 1 + random.int(12), stage = kind < 0.25 ? `d-${today}-${rung}` : kind < 0.3 ? `d-${dateAt(random.int(12))}-${rung}` : stages[random.int(stages.length)]!, isLate = kind >= 0.25 && kind < 0.3
        const { sent, facts } = play(stage, { pace: 600 + random.int(20_000), slips: random.int(4), hints: random.int(3) && random.int(3), noted: random() < 0.5, mode: MODES[random.int(3)]! })
        const run: typeof counted[number] = { name, stage, at: world.clock.now, sent, facts: { ...facts, again: before.get(name)!.has(stage) || counted.some(run => run.name === name && run.stage === stage) } }
        counted.push(run); runs++; late += Number(isLate)
        const answer = run.answer = await send(at, sent)
        // How well a board of a day fitted is a matter of its own: skill.spec.ts.
        if (kind < 0.3) run.facts.fit = answer.score.fit
        expect(answer.score).toEqual(scoreOf(run.facts))
        expect([answer.rank?.after, answer.late]).toEqual(isLate ? [undefined, true] : [expected(kind < 0.25 ? 'day' : 'all', today).find(row => row.name === name)?.rank, undefined])
      }
      if (round % 4) continue
      const viewer = names[random.int(4)]!
      for (const span of ['all', 'week', 'day'] as const) {
        const { rows, of } = await ranking(devices.get(viewer)!, `span=${span}&day=${today}`), wanted = expected(span, today), present = rows.filter(row => row.boards)
        expect(present.map(({ name, score, boards, last, clean, modes, rank, slips }) => ({ name, score, boards, last, clean, modes, rank, slips })), `${span} in round ${round}`).toEqual(wanted)
        expect(of).toBe(wanted.length + Number(!hidden.has(viewer) && !wanted.some(row => row.name === viewer)))
      }
    }
    expect(runs).toBeGreaterThan(250)
    expect(late).toBeGreaterThan(5)
  })
})

describe('at the same time', () => {
  const random = rng('ranking race')
  let racing: typeof world
  beforeEach(async () => { racing = await openWorld({ pause: () => sleep(random.int(4)) }) })
  afterEach(() => racing.close())
  const sums = (name: string) => racing.rows(`SELECT span, score, slips, elapsed, boards FROM standings WHERE player_id = '${idOf(name)}' AND span NOT LIKE 'd-%' ORDER BY span`)
  /** The sums that the stored runs come to. */
  const wanted = (name: string) => {
    const runs = racing.rows(`SELECT place, score, slips, elapsed FROM runs WHERE player_id = '${idOf(name)}' AND place < 1000 ORDER BY at, rowid`) as { [column: string]: number }[], best = new Map<number, typeof runs[number]>()
    for (const run of runs) if (run.score! > (best.get(run.place!)?.score ?? -1)) best.set(run.place!, run)
    const sum = (column: string) => [...best.values()].reduce((all, run) => all + run[column]!, 0)
    return { score: sum('score'), boards: best.size, slips: sum('slips'), elapsed: sum('elapsed') }
  }

  it('runs from many devices all count, and each board once at its full worth', async () => {
    const devices = await Promise.all(Array.from({ length: 6 }, (_, i) => racing.join(i % 2 ? 'Ada' : 'Ben')))
    const played = Array.from({ length: 96 }, (_, i) => ({ who: i % 6, ...play(`1-${1 + i % 8}`, { pace: 500 + random.int(9000), slips: random.int(4) }) }))
    const answers = await Promise.all(played.map(({ who, sent }) => send(devices[who]!, sent)))
    for (const name of ['Ada', 'Ben']) {
      expect(sums(name)).toEqual([{ span: 'all', ...wanted(name) }, { span: 'w-2027-01-04', ...wanted(name) }])
      for (const { place, n } of racing.rows(`SELECT place, count(*) AS n FROM runs WHERE player_id = '${idOf(name)}' GROUP BY place`) as { place: number; n: number }[])
        expect(racing.rows(`SELECT nth, parts ->> 'again' AS again FROM runs WHERE player_id = '${idOf(name)}' AND place = ${place} ORDER BY nth`)).toEqual(Array.from({ length: n }, (_, i) => ({ nth: i + 1, again: i ? 0.7 : 1 })))
    }
    played.forEach(({ facts }, i) => expect(answers[i]!.score).toEqual(scoreOf({ ...facts, again: answers[i]!.score.again < 1 })))
    expect(racing.rows('SELECT count(*) AS n FROM runs')).toEqual([{ n: 96 }])
  })
  it('one run that arrives ten times counts once and gets one answer', async () => {
    const devices = await Promise.all(Array.from({ length: 5 }, () => racing.join('Ada'))), other = await racing.join('Ben'), { sent } = play('3-3')
    const answers = await Promise.all([...Array.from({ length: 10 }, (_, i) => send(devices[i % 5]!, sent)), ...['1-1', '1-2', '9-1'].map(stage => send(other, play(stage).sent))])
    for (const answer of answers.slice(0, 10)) expect(answer).toEqual(answers[0])
    expect(answers[0]!.score.again).toBe(1)
    expect(racing.rows(`SELECT count(*) AS n FROM runs WHERE player_id = '${idOf('Ada')}'`)).toEqual([{ n: 1 }])
  })
  it('whoever leaves is gone, and whoever comes back has everything', async () => {
    const devices = await Promise.all(Array.from({ length: 4 }, () => racing.join('Ada'))), other = await racing.join('Ben')
    for (let round = 0; round < 6; round++) {
      const level = 1 + round, leave = round % 2 === 0
      await Promise.all([appear(devices[0]!, !leave), ...Array.from({ length: 8 }, (_, i) => send(devices[i % 4]!, play(i === 7 ? TODAY : `${level}-${i + 1}`, { pace: 700 }).sent))])
      expect(sums('Ada')).toEqual(leave ? [] : [{ span: 'all', ...wanted('Ada') }, { span: 'w-2027-01-04', ...wanted('Ada') }])
      for (const span of ['all', 'week', 'day']) expect((await ranking(other, `span=${span}`)).rows.map(row => row.name)).toEqual(leave ? ['Ben'] : ['Ada', 'Ben'])
    }
  })
  it('nothing is left of a player who is erased, whatever is still on its way', async () => {
    await send(await racing.join('Ben'), play('1-1').sent)
    for (let round = 0; round < 6; round++) {
      const devices = await Promise.all(Array.from({ length: 3 }, () => racing.join('Ada')))
      const [erased, ...sent] = await Promise.all([devices[0]!.post('/api/erase', { confirm: true }), ...Array.from({ length: 12 }, (_, i) => devices[i % 3]!.post('/api/run', play(i % 4 ? `1-${i + 1}` : TODAY).sent)), appear(devices[1]!, true, 'Ada L.')])
      expect(erased!.status).toBe(200)
      expect(sent.every(response => response.status === 200 || response.status === 401), sent.map(response => response.status).join()).toBe(true)
      expect(racing.rows('SELECT (SELECT count(*) FROM runs) AS runs, (SELECT count(*) FROM standings) AS standings, (SELECT count(*) FROM faces) AS faces')).toEqual([{ runs: 1, standings: 2, faces: 0 }])
    }
    expect(racing.lines).toEqual([])
  })
})

describe('GET /api/player', () => {
  const card = async (at: Browser, id: string) => (await at.get(`/api/player?id=${encodeURIComponent(id)}`)).json() as Promise<PlayerCard>
  it('has the row of the ranking and the twelve best runs, one for each board', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], played = STAGES.slice(0, 14).map(({ id }, i) => play(id, { pace: 1000 + 900 * i, slips: i % 3, mode: MODES[i % 3]! }))
    for (const { sent } of played) { await send(ada, sent); world.clock.now += 1000 }
    await send(ada, play('1-1', { pace: 90_000 }).sent)
    await send(ada, play(TODAY).sent)
    const { best, ...row } = await card(ben, idOf('Ada'))
    expect(row).toEqual((await ranking(ben)).rows[0])
    const all = played.map(({ sent: { stage, elapsed }, facts }, i) => ({ stage, score: scoreOf(facts), elapsed, slips: facts.slips, mode: facts.mode, at: world.clock.now - 14_000 + 1000 * i }))
    expect(best).toEqual(all.toSorted((a, b) => b.score.total - a.score.total || a.at - b.at).slice(0, 12))
    expect((await card(ada, idOf('Ada'))).me).toBe(true)
  })
  it('is there for myself before the first run, and for nobody else', async () => {
    const ada = await world.join('Ada')
    await world.join('Ben')
    expect(await card(ada, idOf('Ada'))).toMatchObject({ me: true, rank: 1, boards: 0, best: [] })
    expect(await codeOf(await ada.get(`/api/player?id=${idOf('Ben')}`))).toEqual([404, 'not_found'])
  })
  it('is there for a player who has only played the board of a day, as long as he is shown', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    await send(ada, play(TODAY).sent); await send(ben, play('1-1').sent)
    expect(await card(ben, (await ranking(ben, 'span=day')).rows[0]!.id)).toEqual({ id: idOf('Ada'), name: 'Ada', me: false, rank: 2, score: 0, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape: '0'.repeat(144), now: null, last: 0, best: [] })
    expect((await ranking(ben)).rows.map(row => row.name)).toEqual(['Ben']) // she is not in the ranking of all time
    await appear(ada, false)
    expect(await codeOf(await ben.get(`/api/player?id=${idOf('Ada')}`))).toEqual([404, 'not_found'])
  })
  it.each(['', 'id=', 'id=nobody', `id=${'x'.repeat(5000)}`, `id=' OR 1=1 --`, 'id=library-Ada', 'id=user.Ada', 'id=%00', 'id=%25'])('knows nobody by %j', async query => {
    await send(await world.join('Ada'), play('1-1').sent)
    expect(await codeOf(await (await world.join('Ben')).get(`/api/player?${query}`))).toEqual([404, 'not_found'])
  })
})

describe('who plays now', () => {
  const now = async (at: Browser) => (await ranking(at)).rows.find(row => row.name === 'Ada')!.now
  let ada: Browser, ben: Browser
  beforeEach(async () => { [ada, ben] = [await world.join('Ada'), await world.join('Ben')]; await send(ada, play('1-1').sent) })
  const save = (stage: string, state: string | null, at = world.clock.now, base = 0) => syncOf(ada, { games: [{ stage, state, elapsed: 5000, at, base }] })

  it('is seen with the board and how full it is, for three minutes', async () => {
    const { state, share } = halfway('3-6', 20)
    await save('3-6', state)
    expect(await now(ben)).toEqual({ stage: '3-6', share })
    world.clock.now += 179_999
    expect(await now(ben)).toEqual({ stage: '3-6', share })
    world.clock.now++
    expect(await now(ben)).toBeNull()
  })
  it.each(['1-1', '10-3', '11-3', '12-3', TODAY])('and says of %s only how much is written, not whether it is right', async stage => {
    const { state, share } = halfway(stage, 17, 9)
    await save(stage, state)
    // How many cells of a board of a day are empty the server only knows by its rung.
    expect(await now(ben)).toEqual({ stage, share: stage === TODAY ? expect.closeTo(share, 1) : share })
  })
  it('is the board that was saved last, and none after it was finished', async () => {
    await save('3-6', halfway('3-6', 20).state)
    await save('4-1', halfway('4-1', 3).state)
    expect((await now(ben))!.stage).toBe('4-1')
    await save('4-1', null, world.clock.now, 2)
    expect(await now(ben)).toBeNull()
  })
  it('is seen without a share when there is no log, or a very long one', async () => {
    const { game, run } = halfway('3-6', 20)
    await save('3-6', pack(game))
    expect(await now(ben)).toEqual({ stage: '3-6', share: null })
    await save('4-1', joinRun('1abcdefg', { ...run, log: Array.from({ length: 900 }, (_, i) => ({ at: i, cell: 1, digit: 1 })) }))
    expect(await now(ben)).toEqual({ stage: '4-1', share: null })
    await save('5-1', 'nonsense~1nonsense')
    expect(await now(ben)).toEqual({ stage: '5-1', share: null })
  })
  it('takes no longer to say when a hundred play long games at once: the first ones are read, the others are only named', async () => {
    const { raw } = world.db, { run } = halfway('12-3', 20), long = joinRun('1abcdefg', { ...run, log: Array.from({ length: 290 }, (_, i) => ({ at: i * 1000, cell: run.log[i % 20]!.cell, digit: 1 })) })
    for (let i = 0; i < 100; i++) {
      raw.prepare(`INSERT INTO players (id, library_id, username, display_name) VALUES (?1, ?1, 'x', ?1)`).run(`p${i}`)
      raw.prepare(`INSERT INTO standings VALUES (?, 'all', ?, 0, 0, 0, 1, 0, 1, '[0,1,0]', '001a', NULL, NULL)`).run(`p${i}`, 1e6 - i)
      raw.prepare(`INSERT INTO games VALUES (?, '12-3', ?, 0, ?, 1)`).run(`p${i}`, long, world.clock.now)
    }
    const { rows } = await ranking(ben), read = rows.filter(row => row.now?.share !== null && row.now).length, most = Math.floor(30_000 / (long.length - 9))
    expect(long.length).toBeLessThan(2009)
    expect(read).toBe(most)
    expect(rows.slice(0, 100).map(row => row.now?.share !== null)).toEqual(Array.from({ length: 100 }, (_, i) => i < most))
    expect(rows.slice(0, 100).every(row => row.now?.stage === '12-3')).toBe(true)
  })
  it.each([
    'x', '~', '1abc~', `1abc~~${'A'.repeat(9)}`, `1abc~1${'0'.repeat(32)}.`, `1abc~1${'f'.repeat(32)}.${'_'.repeat(1900)}`, `"},{"stage":"9-9","share":1}~\\"`, `1abc~1${'0'.repeat(32)}.${Buffer.from([0, 0, ...Array<number>(300).fill(255)]).toString('base64url')}`,
  ])('and a saved game that is none, %j, spoils no answer', async state => {
    for (const [i, stage] of ['3-6', 'd-2026-12-21-1', 'd-2027-01-30-12'].entries()) {
      await save(stage, state, world.clock.now + i)
      expect(await now(ben)).toEqual({ stage, share: null })
      expect((await ben.get(`/api/player?id=${idOf('Ada')}`)).status).toBe(200)
    }
  })
  it('cannot be faked by a clock that is wrong by hours', async () => {
    const { state } = halfway('3-6', 20)
    for (const [i, off] of [-3_600_000, 3_600_000].entries()) { await save('3-6', `${state}${'A'.repeat(4 * i)}`, world.clock.now + off, i); expect(await now(ben)).toBeNull() }
  })
})

describe('leaving the ranking', () => {
  it('takes the player out of every answer at once, and coming back brings all of it', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    for (const at of [ada, ben]) for (const stage of ['1-1', TODAY]) await send(at, play(stage).sent)
    const all = async (at: Browser) => Promise.all(['span=all', 'span=week', 'span=day'].map(span => ranking(at, span))), before = await all(ben)
    const answer = await appear(ada, false)
    expect(await answer.json()).toEqual({ shown: false, name: null })
    for (const at of [ada, ben]) for (const { rows, of } of await all(at)) { expect(rows.map(row => row.name)).toEqual(['Ben']); expect(of).toBe(1) }
    for (const at of [ada, ben]) expect(await codeOf(await at.get(`/api/player?id=${idOf('Ada')}`))).toEqual([404, 'not_found'])
    expect((await ranking(ada)).mine).toEqual({ shown: false, name: null })
    expect((await ranking(ben)).mine).toEqual({ shown: true, name: null })
    // The runs in between are kept, without a word about ranks.
    expect((await send(ada, play('1-2').sent)).rank).toBeNull()
    expect((await send(ada, play('d-2027-01-04-9').sent)).rank).toBeNull()
    expect((await send(ada, play('d-2027-01-03-4').sent)).rank).toBeNull()
    expect((await ranking(ben)).of).toBe(1)
    await appear(ada, true)
    const after = await all(ben)
    expect(after[2]).toEqual(before[2])
    expect(after.map(({ rows }) => rows.find(row => row.name === 'Ada')!.boards)).toEqual([2, 2, 1])
    expect((await ranking(ben, 'span=day&day=2027-01-03')).rows.map(row => row.name)).toEqual(['Ada', 'Ben'])
  })
  it('changes nobody else, when in another tab of this browser somebody else has signed in', async () => {
    const at = await world.join('Ada'), api = createRankingApi((url, init) => at.send(String(url), init as RequestInit, { ...(init!.headers as { [name: string]: string }), Origin: ORIGIN }))
    at.jar.set('__Host-ag_sudoku', (await world.join('Ben')).jar.get('__Host-ag_sudoku')!)
    expect(await api.show({ shown: false, name: 'Ada L.', player: idOf('Ada') })).toEqual({ ok: false, code: 'signed_out' })
    expect(world.rows('SELECT * FROM faces')).toEqual([])
    expect(await api.show({ shown: false, name: 'Ben B.', player: idOf('Ben') })).toEqual({ ok: true, value: true })
    expect(world.rows('SELECT player_id, name FROM faces')).toEqual([{ player_id: idOf('Ben'), name: 'Ben B.' }])
  })
  it('by the owner is for good: neither the switch nor a new run brings the player back', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    for (const at of [ada, ben]) for (const stage of ['1-1', TODAY]) await send(at, play(stage).sent)
    // The two statements of worker/README.md
    world.rows(`INSERT INTO faces (player_id, shown, name) SELECT id, -1, NULL FROM players WHERE id = '${idOf('Ada')}' ON CONFLICT (player_id) DO UPDATE SET shown = -1`)
    world.rows('DELETE FROM standings WHERE player_id IN (SELECT player_id FROM faces WHERE shown = -1)')
    expect(await (await appear(ada, true, 'Someone else')).json()).toEqual({ shown: false, name: 'Someone else' })
    expect((await send(ada, play('1-2').sent)).rank).toBeNull()
    for (const span of ['all', 'week', 'day']) expect((await ranking(ben, `span=${span}`)).rows.map(row => row.name), span).toEqual(['Ben'])
    expect(await codeOf(await ben.get(`/api/player?id=${idOf('Ada')}`))).toEqual([404, 'not_found'])
  })
  it('is possible before the first run', async () => {
    const ada = await world.join('Ada')
    await appear(ada, false)
    expect(await ranking(ada)).toMatchObject({ of: 0, rows: [], mine: { shown: false } })
    await send(ada, play('1-1').sent)
    expect((await ranking(ada)).rows).toEqual([])
  })
  it('ends with the account: everything goes, and nobody else loses anything', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    for (const at of [ada, ben]) { await appear(at, true, 'Name'); for (const stage of ['1-1', TODAY]) await send(at, play(stage).sent) }
    expect((await ada.post('/api/erase', { confirm: true })).status).toBe(200)
    for (const [name, n] of [['runs', 2], ['standings', 3], ['faces', 1]] as const) expect(world.rows(`SELECT count(*) AS n FROM ${name}`), name).toEqual([{ n }])
    expect(world.kept()).not.toContain(idOf('Ada'))
    expect((await ranking(ben)).of).toBe(1)
  })
})

describe('names', () => {
  const FAMILY = '👨‍👩‍👧‍👦', KISS = '👩🏽‍❤️‍💋‍👨🏿'
  it.each<[string, string, string | null]>([
    ['one with spaces round it', '  Ada   Lovelace ', 'Ada Lovelace'], ['one over several lines', 'Ada\r\nLovelace\t!\u2028x', 'Ada Lovelace ! x'],
    ['control signs', '\0A\u0007d\u001b[31ma\u0085\u009f', 'Ad[31ma'], ['marks that turn the text round', '\u202Eada\u202C\u2066\u2069\u200E\u200F\u061C', 'ada'],
    ['letters that go from right to left', 'سلام שלום', 'سلام שלום'], ['HTML', '<b onclick="x()">Ada</b>', '<b onclick="x()">Ada</b>'], ['SQL', `'); DROP TABLE runs; --`, `'); DROP TABLE runs; --`],
    ['24 letters', 'x'.repeat(24), 'x'.repeat(24)], ['25 letters', 'x'.repeat(25), null], ['24 emoji', '😀'.repeat(24), '😀'.repeat(24)], ['25 emoji', '😀'.repeat(25), null],
    ['24 emoji of many parts', (FAMILY + KISS).repeat(12), (FAMILY + KISS).repeat(12)], ['24 flags', '🇰🇷'.repeat(24), '🇰🇷'.repeat(24)],
    ['accents that stand alone', 'e\u0301', 'é'], ['Korean in parts', '플레이어'.normalize('NFD'), '플레이어'], ['Chinese', '数独玩家', '数独玩家'],
    ['joiners that join nothing', '\u200D\u200DAda\u200C \u200DL\u200D', 'Ada L'],
    ['a tower of accents', `a${'\u0301'.repeat(60)}b`, `á${'\u0301'.repeat(4)}b`], ['a chain of emoji that counts as one', `a${Array(40).fill('👩').join('\u200D')}`, 'a'],
    ['nothing', '', null], ['only spaces', ' \u3000\u00A0 ', null], ['signs that nobody sees', '\u200B\u200C\u200D\u2060\uFEFF\u00AD\u3164\u2800\uFFA0', null], ['accents without a letter', '\u0301\uFE0F', null],
    ['signs that nobody sees between letters', 'A\u034Fd\u2065a\uFFF0\u{E0002}\u{1D159}', 'Ada'], ['letters that meet when a sign between them goes', '\u1100\u0600\u1161', '가'], ['signs that choose a form', '葛\u{E0100}城 ❤\uFE0F', '葛\u{E0100}城 ❤\uFE0F'],
    ['half a sign', '\uD83D', null], ['half a sign among others', 'a\uD83Db', 'ab'], ['private signs', '\uE000A\u{F0000}', 'A'],
  ])('%s', async (_name, sent, stored) => {
    expect(readName(sent)).toBe(stored)
    const ada = await world.join('Ada'), response = await appear(ada, true, sent)
    if (stored === null) { expect(await codeOf(response)).toEqual([400, 'bad_request']); expect(world.rows('SELECT * FROM faces')).toEqual([]); return }
    expect(response.headers.get('Content-Type')).toMatch(/^application\/json/)
    expect(await response.json()).toEqual({ shown: true, name: stored })
    await send(ada, play('1-1').sent)
    expect((await ranking(await world.join('Ben'))).rows[0]!.name).toBe(stored)
    expect(readName(stored)).toBe(stored) // it stays as it is when it is sent back
    expect((await (await appear(ada, true, null)).json())).toEqual({ shown: true, name: null })
    expect((await ranking(ada)).rows[0]!.name).toBe('Ada')
  })
  it.each([{}, { shown: true }, { shown: 'yes', name: null }, { shown: 1, name: null }, { shown: true, name: 5 }, { shown: true, name: ['a'] }, { name: 'Ada' }, null, [], { shown: true, name: null, player: 7 }])('refuses %j', async body => {
    expect(readAppearance(body)).toBeNull()
    expect(await codeOf(await (await world.join('Ada')).post('/api/ranking/me', body))).toEqual([400, 'bad_request'])
  })
  it('are never the user name or an address, not even when the library gives them as the display name', () => {
    const shown = (display: string, username = 'ada.l') => nameOf({ username, display, chosen: null })
    expect(['Ada Lovelace', 'ada.l', ' ADA.L ', 'ada\u200B.l', 'ada@example.org', 'Ada <ada@example.org>', '\u202E', '@ada', 'Ada @ home'].map(name => shown(name))).toEqual(['Ada Lovelace', '', '', '', '', '', '', '@ada', 'Ada @ home'])
    // In wide signs, at a host without a dot, and as the library's name of 100 signs ends in the middle of an address
    expect(['ＡＤＡ．ｌ', 'ada＠example．org', 'ada﹫example.org', 'ada@intranet', `${'ada'.repeat(20)}@${'x'.repeat(39)}`].map(name => shown(name))).toEqual(['', '', '', '', ''])
    expect(nameOf({ username: 'ada.l', display: 'ada.l', chosen: 'ada.l' })).toBe('ada.l') // his own choice
    expect(signsIn(shown('Wolfeschlegelsteinhausenbergerdorff'))).toHaveLength(NAME)
    expect(shown(`${FAMILY.repeat(30)}`)).toBe(FAMILY.repeat(24))
  })
})

describe('what nobody else gets to see', () => {
  it('user name, account at the library, session, solution', async () => {
    const ada = await world.join('Ada'), ben = await world.join('Ben')
    const answers = [await send(ada, play('1-1').sent), await send(ada, play(TODAY).sent), await ranking(ben), await ranking(ben, 'span=week'), await ranking(ben, 'span=day'), await (await ben.get(`/api/player?id=${idOf('Ada')}`)).json()]
    const text = JSON.stringify(answers)
    for (const secret of ['user.', 'library', ada.jar.get('__Host-ag_sudoku')!, await digest(ada.jar.get('__Host-ag_sudoku')!)]) expect(text).not.toContain(secret)
    for (const stage of ['1-1', TODAY]) expect(text).not.toContain(Array.from(boardOf(stage)!.solution.slice(0, 9)).join(''))
  })
  it.each(['/api/ranking', '/api/ranking?span=day', '/api/player?id=id-of-Ada'])('%s without a session', async path => {
    await send(await world.join('Ada'), play('1-1').sent)
    let asked = 0
    const { DB } = world.env
    world.env.DB = { prepare: sql => { asked++; return DB.prepare(sql) }, batch: list => { asked++; return DB.batch(list) } }
    const nobody = browser(world.app, world.env, { origin: ORIGIN })
    for (const token of [null, '', 'abc', `' OR 1=1 --`]) { if (token !== null) nobody.jar.set('__Host-ag_sudoku', token); expect(await codeOf(await nobody.get(path))).toEqual([401, 'signed_out']) }
    expect(asked).toBe(0)
    nobody.jar.set('__Host-ag_sudoku', 'A'.repeat(43))
    expect(await codeOf(await nobody.get(path))).toEqual([401, 'signed_out'])
    expect(asked).toBe(1) // looked for the session, and for nothing else
  })
})

describe.each<[string, object]>([['/api/run', play('1-1').sent], ['/api/ranking/me', { shown: false, name: 'Ada' }]])('%s', (path, body) => {
  it('is only for our own pages', async () => {
    const ada = await world.join('Ada'), before = world.kept()
    for (const origin of ['https://evil.example', 'https://library.test', `${ORIGIN}.evil.example`, 'null', null]) expect(await codeOf(await ada.post(path, body, { Origin: origin })), String(origin)).toEqual([403, 'forbidden'])
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', null]) expect(await codeOf(await ada.post(path, body, { 'Content-Type': type }))).toEqual([415, 'wrong_type'])
    for (const method of ['GET', 'PUT', 'DELETE']) expect(await codeOf(await ada.send(path, { method }))).toEqual([405, 'wrong_method'])
    expect(await codeOf(await ada.post(path, ' '.repeat(40_000)))).toEqual([413, 'too_large'])
    expect(await codeOf(await ada.post(path, '{"shown":'))).toEqual([400, 'bad_request'])
    expect(await codeOf(await ada.post(path, { ...body, player: idOf('Ben') }))).toEqual([401, 'signed_out'])
    expect(await codeOf(await browser(world.app, world.env, { origin: ORIGIN }).post(path, body))).toEqual([401, 'signed_out'])
    expect(world.kept()).toBe(before)
  })
})

describe('every answer', () => {
  it('is private, and makes the session last longer once a day', async () => {
    const ada = await world.join('Ada')
    const visits = [() => ada.get('/api/ranking'), () => ada.get(`/api/player?id=${idOf('Ada')}`), () => ada.post('/api/run', play('1-1').sent), () => appear(ada, true)]
    for (const visit of visits) {
      world.clock.now += DAY
      const response = await visit()
      expect([response.status, response.headers.get('Cache-Control'), response.headers.get('X-Content-Type-Options')]).toEqual([200, 'no-store', 'nosniff'])
      expect(response.headers.getSetCookie()).toEqual([expect.stringMatching(/^__Host-ag_sudoku=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly/)])
      expect((await visit()).headers.getSetCookie()).toEqual([])
    }
  })
  it('finds what it needs along an index', async () => {
    const statements = new Set<string>(), { DB } = world.env
    world.env.DB = { prepare: sql => { statements.add(sql); return DB.prepare(sql) }, batch: list => DB.batch(list) }
    const ada = await world.join('Ada')
    for (const stage of ['1-1', TODAY]) await send(ada, play(stage).sent)
    for (const span of ['all', 'week', 'day']) await ranking(ada, `span=${span}`)
    await ada.get(`/api/player?id=${idOf('Ada')}`)
    await appear(ada, true); await appear(ada, false)
    for (const sql of statements) {
      const plan = (world.db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map(row => row.detail)
      // What a part of the statement has found may be gone through: the line of that part says how it was found.
      const parts = plan.flatMap(line => /^(?:CO-ROUTINE|MATERIALIZE) (\w+)$/.exec(line)?.[1] ?? [])
      expect(plan.filter(line => /^SCAN (?!CONSTANT|\(|\d)/.test(line) && !parts.includes(line.slice(5))), sql).toEqual([])
      if (sql.includes('LIMIT ?1')) expect(plan.filter(line => line.includes('B-TREE')), sql).toEqual([]) // the first hundred come in order
      // Of the runs of a player only those that can count, and for his skill the last ones: else a run costs more with every run before it, and one bad player could use up what the database gives for a day.
      const some = /runs_best|runs_by_time \(player_id=\? AND at>\?\)|runs_of_player \(player_id=\? AND place=\?\)|autoindex_runs_1 \(id=\?\)/, last = /ORDER BY at DESC LIMIT \d+$/.test(sql) ? /runs_by_time \(player_id=\?\)/ : some
      for (const line of plan) if (/^SEARCH (runs|r) /.test(line)) expect(line, sql).toMatch(last)
    }
    expect(statements.size).toBeGreaterThan(12)
  })
})

describe('what both sides share', () => {
  it('the signs of the tape', () => {
    const all = MODES.flatMap(mode => Array.from({ length: 9 }, (_, i) => ({ mode, strength: i + 1 })))
    expect(all.map(({ mode, strength }) => tapeSign(mode, strength)).join('')).toBe('123456789abcdefghijklmnopqr')
    expect(readTape(all.map(({ mode, strength }) => tapeSign(mode, strength)).join(''))).toEqual(all)
    expect(readTape('0?z')).toEqual([null, null, null])
  })
  it('the strength of a run, from 1 to 9', () => {
    const facts: RunFacts = { effort: 400, elapsed: 0, slips: 0, hints: 0, mode: 'strict', bare: true, again: false }, strength = (more: Partial<RunFacts>) => strengthOf(scoreOf({ ...facts, ...more }).total, 400)
    expect([strength({}), strength({ mode: 'classic', bare: false, elapsed: parTime(400) }), strength({ mode: 'guided', slips: 50, hints: 50, elapsed: 1e9, again: true })]).toEqual([9, 5, 1])
  })
  it('the check of a run, which keeps only the known fields', () => {
    const { sent } = play('1-1')
    expect(readRunRequest({ ...sent, player: 'x', player_id: 'y', score: 1e9 })).toEqual({ ...sent, player: 'x' })
    expect(readRunRequest(sent)).toEqual(sent)
    for (const value of [null, undefined, [], 'x', 5, {}]) expect(readRunRequest(value)).toBeNull()
    expect(unpackRun(sent.run)!.log).toHaveLength(boardOf('1-1')!.givens.filter(digit => !digit).length)
  })
})
