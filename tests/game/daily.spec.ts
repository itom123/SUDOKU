import { describe, expect, it, vi } from 'vitest'
import { STAGES, stageOf } from '../../src/data/boards.ts'
import { FIRST_DAY, RUNGS, dateAt, type DayFile, type Reader } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { dayId } from '../../src/game/campaign.ts'
import { archiveOf, factsOf, fitFactor, fitOn, NOTHING_TOLD, noteOf, offerFor, openDays, STILL, withoutOpen, type Progress, type Told } from '../../src/game/daily.ts'
import { newGame, write } from '../../src/game/game.ts'
import { dateHere, dayAfter, type StageRecord } from '../../src/game/records.ts'
import { follow, joinRun, newRun } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { parTime } from '../../src/game/score.ts'
import { USUAL, emptySkill, fitRung, skillOf, type Evidence } from '../../src/game/skill.ts'
import type { Copy } from '../../src/game/store.ts'

/** Noon where the player is, so many days after the first one. */
const noon = (day: number, minutes = 0): number => { const [y, m, d] = dateAt(day).split('-').map(Number); return new Date(y!, m! - 1, d!, 12, minutes).getTime() }
const record = (stage: string, day: number, more: Partial<StageRecord> = {}): StageRecord => ({ stage, first: noon(day), best: parTime(factsOf(stage)?.effort ?? 100), clean: true, plays: 1, hints: 0, ...more })
const copy = (stage: string, day: number, state = 'A'): Copy => ({ stage, state, elapsed: 1000, at: noon(day) })
const progress = (records: StageRecord[] = [], games: Copy[] = []): Progress => ({ records: new Map(records.map(one => [one.stage, one])), games: new Map(games.map(one => [one.stage, one])) })
/** Board 4-1, half of it filled, and not touched since this day. */
function leftOn(day: number): Copy {
  const { shape, grid } = decode(stageOf('4-1')!.givens)!, solution = solverFor(shape)(grid).solution!
  let game = newGame({ stage: '4-1', shape, givens: grid, solution }), run = newRun('classic')
  for (const cell of [...grid.keys()].filter(cell => !grid[cell]).slice(0, 30)) { const after = write(game, [cell], solution[cell]!); run = follow(run, game, after); game = after }
  return copy('4-1', day, joinRun(pack(game), run))
}
/** The boards that a level offers, as somebody finishes them in good time: one a day, from the first day on. */
const climb = (days: number, more: Partial<StageRecord> = {}): StageRecord[] => Array.from({ length: days }, (_, day) => record(dayId(dateAt(day), Math.min(12, 1 + Math.floor(day / 2))), day, more))

describe('what is known of a board', () => {
  it('is what its file says, for the campaign', () => {
    for (const { id, effort, tier, shape, givens } of STAGES) expect(factsOf(id), id).toEqual({ effort, tier, size: Number(shape), empty: [...givens].filter(sign => sign === '.').length })
  })
  it('is what its rung says, for a board of a day', () => {
    RUNGS.forEach(({ rung, shape, givens: [least, most] }, i) => {
      const { empty, ...facts } = factsOf(dayId('2027-01-05', rung))!, cells = Number(shape) ** 2
      expect(facts).toEqual(USUAL[i])
      expect(empty).toBeGreaterThanOrEqual(cells - most)
      expect(empty).toBeLessThanOrEqual(cells - least)
    })
  })
  it('is nothing, for anything else', () => { for (const id of ['own', '13-1', 'd-2026-12-27', 'd-2026-12-27-13', '']) expect(factsOf(id), id).toBeNull() })
})

describe('the board that a day offers', () => {
  const day = '2027-01-05', id = (rung: number) => dayId(day, rung), fit = (rung: number, moved = 0) => () => ({ rung, moved, start: false })
  const all = { chosen: 7, fixed: 9 }, games = [copy(id(3), 14), copy(id(4), 15), copy(dayId('2027-01-04', 11), 15)], records = [record(id(6), 13), record(id(2), 12), record(dayId('2027-01-04', 1), 1)]
  it('is the one under way that was touched last, else the first finished one, else the one he wants for this day, else that of the settings, else the one that fits', () => {
    expect(offerFor(day, progress(records, games), all, fit(5))).toEqual({ rung: 4, why: 'started', moved: 0 })
    expect(offerFor(day, progress(records), all, fit(5))).toEqual({ rung: 2, why: 'finished', moved: 0 })
    expect(offerFor(day, progress(), all, fit(5))).toEqual({ rung: 7, why: 'chosen', moved: 0 })
    expect(offerFor(day, progress(), { fixed: 9 }, fit(5))).toEqual({ rung: 9, why: 'fixed', moved: 0 })
    expect(offerFor(day, progress(), { fixed: 0 }, fit(5))).toEqual({ rung: 5, why: 'fits', moved: 0 })
  })
  it('says by how much the one that fits has moved, and when nobody knows anything of him yet', () => {
    expect([-2, 0, 1].map(moved => offerFor(day, progress(), { fixed: 0 }, fit(5, moved)).moved)).toEqual([-2, 0, 1])
    expect(offerFor(day, progress(), { fixed: 0 }, () => fitOn(day, progress()))).toEqual({ rung: 1, why: 'start', moved: 0 })
  })
  it('takes no wish that is no rung', () => {
    for (const wrong of [0, 13, 2.5, NaN, -1]) expect(offerFor(day, progress(), { chosen: wrong, fixed: wrong }, fit(5)).rung).toBe(5)
  })
  it('asks how strong he is only when nothing else decides', () => {
    const asked = vi.fn(fit(5))
    offerFor(day, progress([], games), { fixed: 0 }, asked); offerFor(day, progress(records), { fixed: 0 }, asked); offerFor(day, progress(), all, asked)
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('the rung that fits', () => {
  it('follows what he finishes, and says each time how far it has gone since the last day', () => {
    const hard = climb(24).map((one, day) => (day < 14 ? one : { ...one, clean: false, hints: 5 }))
    for (const list of [climb(24), hard]) {
      const fits = list.map((_, day) => fitOn(dateAt(day), progress(list.slice(0, day)))), rungs = fits.map(({ rung }) => rung)
      expect(fits.map(({ start }) => start)).toEqual(list.map((_, day) => !day))
      expect(fits.map(({ moved }) => moved)).toEqual(rungs.map((rung, day) => rung - (rungs[day - 1] ?? 1)))
      expect(rungs[0]).toBe(1)
      expect(Math.max(...rungs)).toBeGreaterThanOrEqual(5)
      expect(rungs.at(-1)! < Math.max(...rungs)).toBe(list === hard)
    }
  })
  it('is the same at each look of a day, once the first one is written down', () => {
    for (let day = 1; day < 14; day++) { const list = progress(climb(day)), first = fitOn(dateAt(day), list); expect(fitOn(dateAt(day), list, NOTHING_TOLD, noteOf(first, dateAt(day), list)), `day ${day}`).toEqual(first) }
  })
  it('stays the same all day long, whatever is finished or left on this day, also on the very first one', () => {
    for (const day of [0, 1, 4, 9]) {
      const before = climb(day), early = fitOn(dateAt(day), progress(before))
      const today = ['7-1', '7-2', dayId(dateAt(day), 12), '1-3'].map((stage, i) => record(stage, day, { first: noon(day, i), best: 60_000 })), bad = today.map(one => ({ ...one, clean: false, hints: 9, best: 9e6 }))
      for (const more of [today, bad]) expect(fitOn(dateAt(day), progress([...before, ...more], [copy('6-1', day)])), `day ${day}`).toEqual(early)
      // The next day all of it counts
      expect(fitOn(dateAt(day + 1), progress([...before, ...bad]))).not.toEqual(fitOn(dateAt(day + 1), progress([...before, ...today])))
    }
  })
  it('is the same on two devices that hold the same boards, whichever came first', () => {
    const list = climb(12, { clean: false, hints: 1 }).map((one, i) => (i % 3 ? { ...one, clean: true, hints: 0 } : one)), next = rng('devices')
    for (let i = 0; i < 6; i++) expect(fitOn(dateAt(12), progress(next.shuffle([...list])))).toEqual(fitOn(dateAt(12), progress(list)))
  })
  it('knows a careless player from one who needs hints', () => {
    const of = (more: Partial<StageRecord>) => fitOn(dateAt(14), progress(climb(14, { clean: false, ...more }))).rung
    expect(of({ hints: 0 })).toBeGreaterThan(of({ hints: 12 }))
  })
  it('does not follow a clock that has been wrong: what lies in the days to come waits for them', () => {
    const today = dateAt(6), late = record('9-9', 400, { best: 1 })
    expect(fitOn(today, progress([...climb(6), late]))).toEqual(fitOn(today, progress(climb(6))))
    for (const strange of [Number.MAX_SAFE_INTEGER, 0]) expect(fitOn(today, progress([...climb(6), record('9-9', 1, { first: strange })])).rung).toBeGreaterThanOrEqual(1)
  })
  it('does not take a board for left as long as he may still sit before it, by the same rule as the server', async () => {
    const all = progress(climb(3), [leftOn(3), copy('6-1', 2)]), at = noon(3), stages = (now: number) => [...withoutOpen(all, now).games.keys()]
    expect([at, at + STILL - 1, at + STILL].map(stages)).toEqual([['6-1'], ['6-1'], ['4-1', '6-1']])
    expect(withoutOpen(all, at).records).toBe(all.records)
    expect(STILL).toBe((await import('../../worker/src/skill.ts')).STILL)
  })
  it('hears of the boards that were left, from the next day on, but not of one that he had finished before', () => {
    const left = leftOn(9), chance = (day: number, ...more: [StageRecord[], Copy[]]) => fitOn(dateAt(day), progress(...more)).chance
    expect(chance(9, climb(9), [left])).toBe(chance(9, climb(9), []))
    expect(chance(10, climb(9), [left])).toBeLessThan(chance(10, climb(9), []))
    const again = [...climb(9), record('4-1', 2)]
    expect(chance(10, again, [left])).toBe(chance(10, again, []))
  })
})

describe('the factor of a board of a day', () => {
  const quick = (count: number, day: number) => Array.from({ length: count }, (_, i) => record(`1-${i + 1}`, day, { first: noon(day, i) }))
  const factors = (day: number, list: StageRecord[], of = day) => { const today = dateAt(day), all = progress(list); return [1, 2, 3, 4, 5].map(rung => fitFactor(dayId(dateAt(of), rung), today, all, NOTHING_TOLD, fitOn(today, all))) }
  it('is 1 for the first two rungs on his first day, when good boards have lifted him at once and he is still shown the first', () => {
    expect(factors(0, quick(6, 0)).map(factor => Math.sign(factor! - 1))).toEqual([0, 0, 1, 1, 1])
  })
  it('goes by the offer of today for a board of today, and by both for one of yesterday', () => {
    const list = quick(6, 0), { rung, moved } = fitOn(dateAt(1), progress(list))
    expect(rung - moved).toBe(1)
    expect(rung).toBeGreaterThan(1)
    expect(factors(1, list).map(factor => Math.sign(factor! - 1))).toEqual([1, 2, 3, 4, 5].map(board => Math.sign(board - rung)))
    expect(factors(1, list, 0).map(factor => Math.sign(factor! - 1))).toEqual([1, 2, 3, 4, 5].map(board => (board <= rung ? 0 : 1)))
  })
  it('begins with five boards, and what a guest has played again and again is one board for the server', () => {
    const today = dateAt(1), day = Date.parse(dateAt(0)) / 86_400_000, all = progress(quick(3, 0).map((one, i) => (i ? one : { ...one, plays: 4 })))
    const of = (runs: number) => { const told: Told = { skill: { ...emptySkill(), runs, day, days: 1, rung: 2 }, day: today, has: () => true }; return fitFactor(dayId(today, 9), today, all, told, fitOn(today, all, told)) }
    expect([3, 4, 5].map(of)).toEqual([1, 1, 1.25])
  })
})

describe('what the server says of a player', () => {
  const evidence = (one: StageRecord): Evidence => ({ ...factsOf(one.stage)!, stage: one.stage, run: `run of ${one.stage}`, at: one.first, day: dateHere(one.first), left: false, tempo: 1, hints: one.hints!, slips: 0, mode: 'classic', again: false })
  /** The server has these boards, and has worked the skill out from their runs, on this day. */
  const toldOf = (list: StageRecord[], day = 0): Told => ({ skill: skillOf(list.map(evidence)), day: dateAt(day), has: stage => list.some(one => one.stage === stage) })
  const boards = climb(10, { clean: false, hints: 0 }).map((one, i) => (i === 7 ? { ...one, hints: 2 } : one))

  it('leads to the same rung as what lies on the device, on every day, with the boards of the day itself or without', () => {
    for (let day = 0; day <= 10; day++) {
      const before = boards.slice(0, day), today = Array.from({ length: 3 }, (_, i) => record(`${i + 1}-1`, day, { first: noon(day, i) })), here = fitOn(dateAt(day), progress(before))
      expect(fitOn(dateAt(day), progress(before), toldOf(before)), `day ${day}`).toEqual(here)
      // The runs of today have gone to the server at once. The offer stays the one of the morning.
      const { rung, moved, start } = fitOn(dateAt(day), progress([...before, ...today]), toldOf([...before, ...today]))
      expect({ rung, moved, start }, `day ${day}`).toEqual({ rung: here.rung, moved: here.moved, start: here.start })
    }
  })
  describe('holds the offer of its day', () => {
    const number = (day: number): number => Date.parse(dateAt(day)) / 86_400_000, before = boards.slice(0, 9), plain = skillOf(before.map(evidence))
    /** On this day the server has offered rung 8, after rung 7 on his last day, as asOffered in worker/src/skill.ts writes it. */
    const offered = (day: number): Told => ({ ...toldOf(before, day), skill: { ...plain, day: number(day), days: plain.days + 1, rung: 8, was: 7 } })
    const seen = (day: number, list: StageRecord[], ...more: [Told, ReturnType<typeof noteOf>?]) => { const { rung, moved } = fitOn(dateAt(day), progress(list), ...more); return [rung, rung - moved] }

    it('and that one stays, also on the next days, as long as he only looks at the game', () => {
      for (const day of [9, 10, 11, 15]) expect(seen(day, before, offered(9)), `day ${day}`).toEqual([8, 7])
    })
    it('and when he has played, the next day goes on from there by one step', () => {
      const played = [...before, record('8-1', 9, { clean: false, hints: 0 })], [rung, was] = seen(10, played, offered(9))
      expect(was).toBe(8)
      expect(Math.abs(rung! - 8)).toBeLessThanOrEqual(2)
    })
    it('and it counts for more than what the browser had written down earlier, or on the same day before it came', () => {
      const own = (day: number) => ({ day: number(day), rung: 5, was: 4, left: [] })
      for (const day of [8, 9]) expect(seen(9, before, offered(9), own(day)), `written on day ${day}`).toEqual([8, 7])
      expect(seen(10, before, offered(9), own(9))).toEqual([8, 7])
      // Without a network the browser goes on by itself
      expect(seen(10, before, offered(9), own(10))).toEqual([5, 4])
    })
  })
  it('is completed by the boards that it has not got yet, and each board counts once', () => {
    const day = dateAt(10), whole = fitOn(day, progress(boards))
    for (const sent of [3, 7, 9, 10]) expect(fitOn(day, progress(boards), toldOf(boards.slice(0, sent))), `${sent} are there`).toEqual(whole)
    // Without the notes of what is there every board would count again
    expect(fitOn(day, progress(boards), { ...toldOf(boards), has: () => false })).not.toEqual(whole)
  })
  it('is completed by a board that was left since then, so that the offer of the morning is the one of the whole day', () => {
    const left = leftOn(9), day = dateAt(10), first = boards.slice(0, 9), chance = (told: Told, ...games: Copy[]) => fitOn(day, progress(first, games), told).chance
    expect(chance(toldOf(first, 9), left)).toBe(fitOn(day, progress(first, [left])).chance)
    expect(chance(toldOf(first, 9), left)).toBeLessThan(chance(toldOf(first, 9)))
    // From the next day on the server has counted it itself
    expect(chance(toldOf(first, 10), left)).toBe(chance(toldOf(first, 10)))
  })
  it('counts for more than a record: the server has seen how the board was played', () => {
    const day = dateAt(10), hard = toldOf(boards.map(one => ({ ...one, hints: 12 })))
    expect(fitOn(day, progress(boards), hard).rung).toBe(fitRung(hard.skill!, { today: day }).rung)
    expect(fitOn(day, progress(boards), hard).rung).toBeLessThan(fitOn(day, progress(boards)).rung)
  })
})

describe('the archive', () => {
  it('goes from the first day to today, and says which were played and which of the others is the last', () => {
    const played = [record(dayId('2026-12-27', 3), 6), record(dayId('2026-12-27', 4), 6), record(dayId('2026-12-26', 9), 30), record('1-1', 3)]
    expect(archiveOf(progress(played).records, '2026-12-27')).toEqual({ first: '2026-12-21', last: '2026-12-27', days: 7, played: new Set(['2026-12-27', '2026-12-26']), unplayed: '2026-12-25' })
    expect(archiveOf(new Map(), '2027-12-21')).toMatchObject({ days: 366, unplayed: '2027-12-21' })
  })
  it('has nothing left when all were played', () => {
    const all = Array.from({ length: 40 }, (_, day) => record(dayId(dateAt(day), 1 + day % 12), day))
    expect(archiveOf(progress(all).records, dateAt(39))).toMatchObject({ days: 40, unplayed: null })
    expect(archiveOf(progress(all).records, dateAt(40)).unplayed).toBe(dateAt(40))
  })
  it('is never empty: a clock that stands before the first day is wrong', () => {
    for (const today of ['1970-01-01', '2026-12-20', FIRST_DAY, 'NaN-NaN-NaN', '']) expect(archiveOf(new Map(), today), today).toMatchObject({ first: FIRST_DAY, last: FIRST_DAY, days: 1, unplayed: FIRST_DAY })
  })
})

describe('the boards', () => {
  const file = (date: string): DayFile => ({ date, made: 1, boards: RUNGS.map(({ rung, shape, tier, effort: [effort] }) => ({ rung, shape, tier, effort, givens: STAGES.find(stage => stage.shape === shape && stage.level >= Math.min(rung, 9))!.givens, symmetry: 'turn', rating: 1, techniques: {} })) })
  /** A server with the files of these days. */
  const server = (...dates: string[]) => vi.fn<Reader>(async name => (name === 'index' ? { first: dates[0], last: dates.at(-1), gaps: [] } : dates.includes(name) ? file(name) : null))
  it('come by their id', async () => {
    const boardOf = openDays(server(FIRST_DAY, dateAt(1)))
    for (const { rung, shape } of RUNGS) expect(await boardOf(dayId(FIRST_DAY, rung))).toMatchObject({ rung, shape })
    for (const none of ['1-1', 'own', 'd-2026-12-27', dayId('2026-12-20', 5)]) expect(await boardOf(none), none).toBeNull()
  })
  it('are read once for a day, and again when that has failed', async () => {
    const read = server(FIRST_DAY), boardOf = openDays(read)
    read.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(boardOf(dayId(FIRST_DAY, 2))).rejects.toThrow('Failed to fetch')
    const both = await Promise.all([boardOf(dayId(FIRST_DAY, 2)), boardOf(dayId(FIRST_DAY, 3))])
    expect([both.map(board => board!.rung), (await boardOf(dayId(FIRST_DAY, 12)))!.rung]).toEqual([[2, 3], 12])
    expect(read.mock.calls).toEqual([[FIRST_DAY], [FIRST_DAY]])
  })
  it('of a day without a file are those of an earlier day', async () => {
    const boardOf = openDays(server(FIRST_DAY, dateAt(1), dateAt(2)))
    expect(await boardOf(dayId(dateAt(4), 6))).toEqual(await boardOf(dayId(dateAt(1), 6)))
  })
})

it('asks no clock, no store and no language', async () => {
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(new URL('../../src/game/daily.ts', import.meta.url), 'utf8')).not.toMatch(/Date\.now|new Date\(|Math\.random|Intl|toLocale|localStorage|performance\./)
  expect(dayAfter(FIRST_DAY)).toBe(dateAt(1))
})
