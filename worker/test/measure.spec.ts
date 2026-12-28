/** What `node tools/daily.ts measure` asks the database, from which the times at par are corrected (docs/DAILY.md, "Calibration"). */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dateAt } from '../../src/data/days.ts'
import { rng } from '../../src/engine/rng.ts'
import { calibrate, readSums, sumsUpTo, type Sum } from '../../tools/daily.ts'
import { factsOf } from '../src/boards.ts'
import { play, record, send } from './play.ts'
import { boardOf, DAY, idOf, openWorld, syncOf, type World } from './world.ts'

let world: World
beforeEach(async () => { world = await openWorld() })
afterEach(async () => { await world.close(); expect(world.lines).toEqual([]) })

/** The clock of the world stands at noon of Monday 4 January. */
const YESTERDAY = '2027-01-03', MIDNIGHT = Date.UTC(2027, 0, 4)
const sums = (day = YESTERDAY): Sum[] => readSums({ day, groups: world.rows(sumsUpTo(day)) }).groups
/** The time at par as the formula gives it, without the factor that is to be found. */
const plain = (effort: number): number => Math.round(360 * (effort / 65) ** 0.6) * 1000
/** Puts runs into the database by hand: so many of one group, each with this share of the time at par. */
function put(name: string, many: number, more: { effort?: number; tier?: number; size?: number; ratio?: (i: number) => number; slips?: number; at?: number; nth?: number; hints?: number; again?: number } = {}): void {
  const { effort = 100, tier = 4, size = 9, ratio = () => 1, slips = 0, at = MIDNIGHT - 1, nth = 1, hints = 1, again = 1 } = more
  const insert = world.db.raw.prepare(`INSERT INTO runs VALUES (?, ?, '4-1', 37, ?, ?, ?, ?, 0, 1, 1, ?, ?, ?, 50, 1, ?, '', NULL, 0, NULL, NULL, NULL)`)
  world.db.raw.prepare(`INSERT INTO players (id, library_id, username, display_name) VALUES (?1, ?1, ?1, ?1) ON CONFLICT DO NOTHING`).run(name)
  for (let i = 0; i < many; i++) insert.run(`${name} ${effort} ${tier} ${size} ${nth} ${at} ${i}`, name, nth, at, Math.round(ratio(i) * plain(effort)), slips, effort, tier, size, JSON.stringify({ hints, again }))
}

describe('the sums of the runs', () => {
  it('are what the runs of the players come to that they have sent', async () => {
    const random = rng('sums'), wanted = new Map<string, { ratios: number[]; slips: number[] }>()
    world.clock.now = MIDNIGHT - 5 * DAY
    for (let i = 0; i < 90; i++) {
      const at = await world.join(`Player ${i}`), stage = i % 2 ? `d-${dateAt(4 + i % 5)}-3` : `${5 + i % 4}-7`, slips = random.int(3), { sent } = play(stage, { pace: 2000 + random.int(9000), slips }), { effort, tier, shape: { n } } = boardOf(stage)
      await send(at, sent)
      const group = `${n}-${tier}`, of = wanted.get(group) ?? { ratios: [], slips: [] }
      of.ratios.push(sent.elapsed / plain(effort)); of.slips.push(slips / boardOf(stage).givens.filter(digit => !digit).length)
      wanted.set(group, of)
      world.clock.now += DAY / 20
    }
    const middle = (list: number[]): number => { const all = list.toSorted((a, b) => a - b), half = all.length / 2; return (all[Math.ceil(half) - 1]! + all[Math.floor(half)]!) / 2 }
    const all = [...wanted].filter(([, { ratios }]) => ratios.length >= 30).map(([group, { ratios, slips }]) => ({ group, runs: ratios.length, median: middle(ratios), slips: slips.reduce((sum, one) => sum + one, 0) / slips.length }))
    expect(all).toHaveLength(1) // boards of tier 3; of the others there are too few
    expect(sums()).toEqual(all.map(({ group, runs, median, slips }) => ({ size: Number(group.split('-')[0]), tier: Number(group.split('-')[1]), runs, median: expect.closeTo(median, 3), slips: expect.closeTo(slips, 3) })))
  })
  it('take the same par as the score, without its factor', () => {
    for (const [i, effort] of [45, 53.6, 65, 119.9, 340, 1762, 8000].entries()) { put('Ada', 30, { effort, tier: 1 + i }); expect(sums().at(-1), String(effort)).toEqual({ size: 9, tier: 1 + i, runs: 30, median: 1, slips: 0 }) }
  })
  it('have the middle run, whatever the slowest one did', () => {
    put('Ada', 31, { ratio: i => (i < 15 ? 0.5 : i === 15 ? 1.3 : 90) })
    put('Ada', 30, { size: 12, tier: 8, ratio: i => (i < 14 ? 0.5 : i === 14 ? 1 : i === 15 ? 2 : 90) })
    expect(sums()).toEqual([{ size: 9, tier: 4, runs: 31, median: 1.3, slips: 0 }, { size: 12, tier: 8, runs: 30, median: 1.5, slips: 0 }])
  })
  it('count the slips for each cell to fill', () => {
    put('Ada', 30, { slips: 1 }); put('Ben', 30, { slips: 4 })
    expect(sums()).toEqual([{ size: 9, tier: 4, runs: 60, median: 1, slips: 0.05 }])
  })
  it.each<[string, Parameters<typeof put>[2]]>([
    ['with hints', { hints: 0.9 }], ['on a board that was finished before', { nth: 2 }], ['on a board that a guest had finished before', { again: 0.7 }],
    ['of today, which is not over', { at: MIDNIGHT }], ['of the time before', { at: MIDNIGHT - 16 * DAY - 1 }],
  ])('leave out runs %s', (_name, more) => {
    put('Ada', 30, { ratio: () => 2 }); put('Ben', 30, { ratio: () => 5, ...more })
    expect(sums()).toEqual([{ size: 9, tier: 4, runs: 30, median: 2, slips: 0 }])
  })
  it('go back sixteen days to the first moment', () => {
    put('Ada', 30, { at: MIDNIGHT - 16 * DAY })
    expect(sums()).toHaveLength(1)
  })
  it('leave out who does not want to be seen, or was taken out', async () => {
    for (const [name, shown] of [['Ada', 1], ['Ben', 0], ['Cleo', -1], ['Dan', null]] as const) { put(name, 30, { ratio: () => (shown === 1 ? 1 : shown === null ? 1 : 9) }); if (shown !== null) world.db.raw.prepare('INSERT INTO faces VALUES (?, ?, ?)').run(name, shown, 'Somebody') }
    expect(sums()).toEqual([{ size: 9, tier: 4, runs: 60, median: 1, slips: 0 }])
  })
  it('say nothing of a group under thirty runs, and nobody can be seen in them', () => {
    put('Ada', 29); put('Ben', 30, { tier: 5 })
    const rows = world.rows(sumsUpTo(YESTERDAY))
    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0]!)).toEqual(['size', 'tier', 'runs', 'median', 'slips'])
    expect(JSON.stringify(rows)).not.toMatch(/Ada|Ben/)
  })
  it('only read', () => {
    expect(sumsUpTo(YESTERDAY)).toMatch(/^WITH /)
    expect(sumsUpTo(YESTERDAY)).not.toMatch(/;|\b(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|ATTACH|PRAGMA|VACUUM)\b/i)
  })
  it('move the factors by the same names under which the score looks them up', () => {
    put('Ada', 30, { ratio: () => 2 }); put('Ben', 40, { size: 15, tier: 8, ratio: () => 0.6 })
    expect(calibrate({ day: null, factors: {} }, { day: YESTERDAY, groups: sums() })).toEqual({ day: YESTERDAY, factors: { '9-4': 1.25, '15-8': 0.75 } })
    const { size, tier } = factsOf('d-2027-01-04-12')!
    expect(`${size}-${tier}`).toBe('15-8')
  })
  it('hold a finish once, with or without its record', async () => {
    const at = await world.join('Ada'), { sent } = play('1-1')
    await syncOf(at, { records: [record('1-1', sent.elapsed)] })
    await send(at, sent); await send(at, sent)
    expect(world.rows(`SELECT count(*) AS n FROM runs WHERE player_id = '${idOf('Ada')}' AND nth = 1 AND parts ->> 'again' = 1`)).toEqual([{ n: 1 }])
  })
})
