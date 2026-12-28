/** The boards of the days: the rungs, the calendar, the files, their maker and its check, the calibration. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { crc32, inflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STAGES, stageOf } from '../../src/data/boards.ts'
import calibration from '../../src/data/calibration.json'
import { FIRST_DAY, RUNGS, beginOf, boardsOf, dateAt, dayNumber, hasBegun, indexOf, isOpen, pathOf, readDay, readIndex, sourceOf, type DayBoard, type DayFile, type DayIndex, type Reader } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { SHAPES } from '../../src/engine/shape.ts'
import {
  FAMILIES, RECIPE, assemble, bestOf, blobOf, calibrate, clarityOf, dayFaults, familiesOn, faultsOf, figuresOn, isSign, look, misfits, pictureOf, readCommitted, readMarks, readStock, readSums, statusOf, textOf,
  type Calibration, type Chunk, type Found, type World,
} from '../../tools/daily.ts'
import { measure } from '../../tools/generate-worker.ts'
import { readPlan } from '../../tools/verify-boards.ts'

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => { vi.unstubAllGlobals() })

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i)
const stock = readStock(), path = pathOf(FIRST_DAY), text = stock.get(path)!, day = JSON.parse(text) as DayFile
/** The first three weeks. The check proves the days that come after them. */
const weeks = upTo(21).map(n => JSON.parse(stock.get(pathOf(dateAt(n)))!) as DayFile)
/** So large a part of their places two figures share, as they stand, turned or mirrored. Written once more, because the maker and the check have it from one place. */
function alike(a: DayBoard, b: DayBoard): number {
  const n = Math.sqrt(a.givens.length), cellsOf = ({ givens }: DayBoard) => upTo(givens.length).filter(cell => givens[cell] !== '.').map(cell => [Math.floor(cell / n), cell % n] as const), there = new Set(cellsOf(b).map(([row, col]) => row * n + col)), own = cellsOf(a)
  const ways = [0, 1].flatMap(swap => [0, 1].flatMap(down => [0, 1].map(right => own.filter(at => there.has((down ? n - 1 - at[swap]! : at[swap]!) * n + (right ? n - 1 - at[1 - swap]! : at[1 - swap]!))).length)))
  return a.shape === b.shape ? Math.max(...ways) / Math.min(own.length, there.size) : 0
}
/** What the server has: the files of the stock, and their index. */
const disk: Reader = async name => { const file = stock.get(pathOf(name)); return name === 'index' ? indexOf([...stock.keys()].map(one => one.slice(-15, -5))) : file === undefined ? null : JSON.parse(file) as unknown }

describe('the rungs', () => {
  it('stand in the middle half of their levels, the first one where its level begins, and rise from one to the next', () => {
    const { levels } = readPlan(readFileSync(`${ROOT}docs/LEVEL-PLAN.md`, 'utf8'))
    expect(RUNGS).toHaveLength(levels.length)
    RUNGS.forEach(({ rung, shape, tier, givens, effort: [low, high] }, i) => {
      const { level, n, tiers, givens: allowed, effort: [first, last] } = levels[i]!, part = (share: number) => first * (last / first) ** share
      expect([rung, SHAPES[shape].n]).toEqual([level, n])
      // Stages 6 and 7 are the middle of a level.
      expect([tiers[5], tiers[6]]).toEqual([[tier, tier], [tier, tier]])
      expect(givens[0]).toBeGreaterThanOrEqual(Math.min(...allowed))
      expect(givens[1]).toBeLessThanOrEqual(Math.max(...allowed))
      expect(low, `rung ${rung}`).toBeGreaterThanOrEqual(part(i ? 0.25 : 0))
      expect(high, `rung ${rung}`).toBeLessThanOrEqual(part(i ? 0.75 : 0.4))
      expect(low, `rung ${rung}`).toBeGreaterThan(RUNGS[i - 1]?.effort[1] ?? 0)
    })
  })
})

describe('the calendar', () => {
  it('counts the days that exist from the first one on', () => {
    expect([FIRST_DAY, '2027-01-01', '2028-02-29', '2026-12-20'].map(dayNumber)).toEqual([0, 11, 435, -1])
    for (const wrong of ['2027-02-29', '2027-13-01', '2027-1-1', '', 'today', '2027-01-01T00']) expect(dayNumber(wrong), wrong).toBeNaN()
    for (const number of [0, 11, 435, 5000]) expect(dayNumber(dateAt(number))).toBe(number)
  })
  it('lets a day begin when it does so for the first people on Earth', () => {
    const begin = beginOf('2027-01-01'), there = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Kiritimati', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
    expect(there.format(begin)).toBe('2027-01-01, 00:00:00')
    expect([begin - 1, begin].map(now => hasBegun('2027-01-01', now))).toEqual([false, true])
  })
  it('counts a day for its ranking until it is over for the last people on Earth, with an hour on either side', () => {
    const hour = 3_600_000, end = beginOf('2027-01-02') + 26 * hour, there = new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+12', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
    expect(there.format(end)).toBe('2027-01-02, 00:00:00')
    expect([beginOf('2027-01-01') - hour - 1, beginOf('2027-01-01') - hour, end + hour - 1, end + hour].map(now => isOpen('2027-01-01', now))).toEqual([false, true, true, false])
  })
})

describe('the file of a day', () => {
  it('gives twelve boards, one for each rung', async () => {
    for (const one of stock.keys()) expect((await boardsOf(one.slice(-15, -5), disk))!.map(({ rung }) => rung)).toEqual(RUNGS.map(({ rung }) => rung))
    expect(await boardsOf(FIRST_DAY, disk)).toEqual(day.boards)
    expect(day.boards.map(({ shape }) => shape)).toEqual(RUNGS.map(({ shape }) => shape))
  })
  it('is refused when it holds anything else', () => {
    const { boards } = day, changed = (i: number, change: object): object => ({ ...day, boards: boards.with(i, { ...boards[i]!, ...change } as DayBoard) })
    expect(readDay(day, FIRST_DAY).boards).toHaveLength(12)
    const wrong = {
      'another day': { ...day, date: '2026-12-22' }, 'eleven boards': { ...day, boards: boards.slice(0, 11) }, 'another order': { ...day, boards: boards.toReversed() },
      'a board cut off': changed(3, { givens: boards[3]!.givens.slice(1) }), 'another size': changed(3, { shape: '10' }), 'a digit too large': changed(3, { givens: `A${boards[3]!.givens.slice(1)}` }),
      'no effort': changed(11, { effort: undefined }), 'nothing': null, 'a page': '<!doctype html>', 'a list': [],
    }
    for (const [what, file] of Object.entries(wrong)) expect(() => readDay(file, FIRST_DAY), what).toThrow('does not hold the boards of this day')
  })
  it('is asked of the server, and another day steps in only when the server has none', async () => {
    const asked: string[] = [], own = `/daily/${FIRST_DAY}.json`, index: DayIndex = { first: FIRST_DAY, last: FIRST_DAY, gaps: [] }, none = () => new Response(null, { status: 404 })
    /** A server with some files, and what it says to everything else. */
    const serve = (files: Record<string, unknown>, others: () => Response = none) => vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return url in files ? Response.json(files[url]) : others() })
    serve({ [own]: day, '/daily/index.json': index })
    expect(await boardsOf(FIRST_DAY)).toEqual(day.boards)
    expect(asked.splice(0)).toEqual([own])
    expect(await boardsOf('2030-01-01')).toEqual(day.boards)
    expect(asked.splice(0)).toEqual(['/daily/2030-01-01.json', '/daily/index.json', own])
    // Whatever else the server or the network says about the file: it is no reason for boards of another day.
    const failures = [() => new Response(null, { status: 503 }), () => new Response('<!doctype html><title>Sign in</title>'), () => Response.json(day), () => { throw new TypeError('no network') }]
    for (const failure of failures) { serve({ [own]: day, '/daily/index.json': index }, failure); await expect(boardsOf('2030-01-01')).rejects.toThrow() }
    // The index knows the day, but its file has not arrived everywhere.
    serve({ [own]: day, '/daily/index.json': { ...index, last: '2030-01-01' } })
    await expect(boardsOf('2030-01-01')).rejects.toThrow('is not there yet')
    serve({ [own]: day })
    await expect(boardsOf('2030-01-01')).rejects.toThrow('index')
  })
  it('is not looked for before the first day, nor for a day that does not exist', async () => {
    const reader = vi.fn(disk)
    for (const date of ['2026-12-20', '2027-02-30', 'x']) expect(await boardsOf(date, reader)).toBeNull()
    expect(reader).not.toHaveBeenCalled()
  })
})

describe('a day without a file', () => {
  const source = (n: number, files: number[]) => dayNumber(sourceOf(dateAt(n), indexOf(files.map(dateAt))))
  it('has the boards of an earlier one: the days in stock are gone through again', () => {
    const files = upTo(21)
    for (const n of upTo(200)) expect(source(n, files)).toBe(n % 21)
    // Two gaps: after each the days begin again from the first one, and a gap is never the answer.
    const holes = [...upTo(5), 8, 9, 10, 13], index = indexOf(holes.map(dateAt))
    expect(index).toEqual({ first: FIRST_DAY, last: dateAt(13), gaps: [5, 6, 7, 11, 12].map(dateAt) })
    expect(upTo(20).map(n => source(n, holes))).toEqual([0, 1, 2, 3, 4, 0, 1, 2, 8, 9, 10, 0, 1, 13, 0, 1, 2, 3, 4, 0])
  })
  it('keeps them, whatever comes later', () => {
    const random = rng('gaps')
    for (const round of upTo(12)) {
      // Days are made ahead, and now and then nothing runs for a while. No day gets a file after it has begun.
      const files = [0], seen: string[] = []
      for (const today of upTo(60)) {
        if (random() < 0.15) for (let n = Math.max(today + 1, files.at(-1)! + 1); n <= today + 4; n++) files.push(n)
        const index = indexOf(files.map(dateAt))
        seen.push(sourceOf(dateAt(today), index))
        expect(files).toContain(dayNumber(seen[today]!))
        expect(seen.map((_, n) => sourceOf(dateAt(n), index)), `round ${round}, day ${today}`).toEqual(seen)
      }
    }
  })
  it('needs an index that can be trusted', () => {
    const index = { first: FIRST_DAY, last: dateAt(9), gaps: [dateAt(4)] }
    expect(readIndex(index)).toEqual(index)
    for (const wrong of [null, '', {}, { ...index, last: undefined }, { ...index, last: '2026-12-20' }, { ...index, first: 'x' }, { ...index, gaps: undefined }, { ...index, gaps: [FIRST_DAY] }, { ...index, gaps: [dateAt(9)] }, { ...index, gaps: ['x'] }]) expect(() => readIndex(wrong), JSON.stringify(wrong)).toThrow('index')
  })
})

describe('the figures', () => {
  it('come from twelve families every day, and no rung meets one again within three days', () => {
    for (const n of upTo(500)) {
      const plan = familiesOn(n)
      expect(new Set(plan).size).toBe(12)
      for (const before of [1, 2, 3]) if (n >= before) expect(familiesOn(n - before).filter((name, i) => name === plan[i])).toEqual([])
    }
  })
  it('are half turns for six boards a day, and the other symmetries share the rest', () => {
    for (const n of upTo(500)) {
      const figures = figuresOn(n), count = (kind: string) => figures.filter(({ symmetry }) => symmetry === kind).length
      expect(count('turn')).toBe(6)
      for (const kind of ['left-right', 'up-down', 'quarter']) expect(count(kind)).toBeGreaterThan(0)
      expect(figures.slice(9).some(({ symmetry }) => symmetry === 'quarter')).toBe(false)
    }
  })
  it('have the symmetry of their family', () => {
    const random = rng('fields')
    for (const [name, { kind, draw }] of Object.entries(FAMILIES)) for (let i = 0; i < 40; i++) {
      const field = draw(random), x = 2 * random() - 1, y = 2 * random() - 1, moved = { half: [[-x, -y]], side: [[-x, y]], both: [[-x, y], [x, -y]], quarter: [[-x, y], [-y, x]] }[kind]
      for (const [a, b] of moved) expect(field(a!, b!), name).toBeCloseTo(field(x, y), 9)
    }
  })
  it('never read as a sign', () => {
    const figure = (...rows: string[]) => rows.map(row => row.replaceAll('#', '1')).join(''), mirrored = (rows: string[]) => rows.map(row => [...row].reverse().join(''))
    // A hooked cross on its point, and an upright one, in both directions.
    const hooked = [['####....#', '.#.....##', '..#...#.#', '...#.#..#', '....#....', '#..#.#...', '#.#...#..', '##.....#.', '#....####'], ['#...#####', '#...#....', '#...#....', '#...#....', '#########', '....#...#', '....#...#', '....#...#', '#####...#']]
    for (const rows of hooked) expect([isSign(figure(...rows)), isSign(figure(...mirrored(rows)))]).toEqual([true, true])
    // A star is the same after a quarter turn too, but it has a mirror. Stripes are the same after half a turn only.
    const star = ['#...#...#', '.#..#..#.', '..#...#..', '...#.#...', '##..#..##', '...#.#...', '..#...#..', '.#..#..#.', '#...#...#'], stripes = upTo(9).map(row => upTo(9).map(col => ((row + col) % 4 ? '.' : '#')).join(''))
    expect([isSign(figure(...star)), isSign(figure(...stripes))]).toEqual([false, false])
    const cross = ['.........', '....#....', '....#....', '....#....', '.###.###.', '....#....', '....#....', '....#....', '.........']
    expect([isSign(figure(...cross)), isSign(figure(...cross.with(4, '..##.##..'))), isSign(figure(...cross.with(4, '...#.#...'))), isSign(figure(...cross.with(3, '...###...')))]).toEqual([true, true, false, false])
    // On a board of an even size its arms are two cells wide.
    expect(isSign(figure(...upTo(10).map(row => (row === 4 || row === 5 ? '..##..##..' : row > 1 && row < 8 ? '....##....' : '..........'))))).toBe(true)
  })
  it('have no two snakes side by side, which would read as a double S', () => {
    const random = rng('snakes'), points = upTo(200).map(() => [2 * random() - 1, 2 * random() - 1] as const)
    for (let i = 0; i < 60; i++) {
      const field = FAMILIES.snake!.draw(random), again = (dx: number, dy: number) => points.every(([x, y]) => Math.abs(field(x + dx, y + dy) - field(x, y)) < 0.2), steps = upTo(50).map(n => 0.8 + n / 100)
      // They lie one above the other, like waves.
      expect([steps.some(step => again(0, step)), steps.some(step => again(step, 0))]).toEqual([true, false])
    }
  })
  it('are clear when the givens lie where the field is high', () => {
    const groups = upTo(9).map(cell => ({ cells: [cell], height: cell })), clear = (rows: string) => clarityOf(groups, [...rows].map(Number))
    expect([clear('000000111'), clear('111000000'), clear('000001011')]).toEqual([1, 0, 17 / 18])
  })
})

/** A board as the maker hands it on. */
const found = (board: DayBoard, score = 1, kin = `${board.rung} ${score}`): Found => ({ board, kin, score })
describe('the maker', () => {
  it('makes the same boards from the same day, and the stock comes out again', () => {
    const before: string[] = []
    // Of the first rung, because its boards are found at once.
    for (const { date, made, boards } of [...stock.values()].slice(0, 3).map(one => JSON.parse(one) as DayFile)) {
      const chunk = look(date, 1, 0), done = RUNGS.map((_, i) => new Map<number, Chunk>(i ? [] : [[0, chunk]]))
      expect(look(date, 1, 0)).toEqual(chunk)
      // When this fails, days come out in another way than before: then RECIPE has to go up.
      if (made === RECIPE) expect(assemble({ date, kept: RUNGS.map(() => null) }, done, new Map(), [], before)[0], date).toEqual(boards[0])
      before.push(...boards.map(({ givens }) => givens))
    }
  })
  it('makes boards that fit their rung, best figure first', () => {
    const { hits, best } = look('2027-03-13', 2, 0)
    expect(hits).toBeGreaterThanOrEqual(best.length)
    expect(best.length).toBeGreaterThan(1)
    for (const { board } of best) expect(misfits(RUNGS[1]!, board)).toEqual([])
    expect(best.map(({ score }) => score)).toEqual(best.map(({ score }) => score).toSorted((a, b) => b - a))
    // Each of them has another figure: when the first cannot be taken, the next one is not the same again.
    best.forEach(({ board }, i) => best.slice(0, i).forEach(other => expect(alike(board, other.board)).toBeLessThanOrEqual(0.85)))
  })
  it('says what keeps a board from its rung', () => {
    const at = (rung: number, more: Partial<DayBoard> = {}) => misfits(RUNGS[rung - 1]!, { ...day.boards[rung - 1]!, ...more }), needs = (rung: number, more: DayBoard['techniques']) => at(rung, { techniques: { ...day.boards[rung - 1]!.techniques, ...more } })
    expect(RUNGS.flatMap(({ rung }) => at(rung))).toEqual([])
    expect(at(3, { tier: 2, techniques: { pointing: 1 } })).toEqual(['is of tier 2, not 3'])
    expect([at(3, { effort: 86.9 }), at(3, { effort: 95.1 }), at(3, { effort: NaN })].flat()).toEqual(['86.9', '95.1', 'NaN'].map(effort => `has an effort of ${effort}, not 87 to 95`))
    expect([24, 31].flatMap(count => at(3, { givens: '1'.repeat(count) + '.'.repeat(81 - count) }))).toEqual(['has 24 givens, not 25 to 30', 'has 31 givens, not 25 to 30'])
    // One step of the hardest tier is enough up to rung 4. A rectangle is allowed on 9 x 9 only.
    expect([at(4, { techniques: { 'x-wing': 1 } }), at(5, { techniques: { 'xy-wing': 1 } }), at(5, { techniques: { 'xy-wing': 1, swordfish: 1 } })]).toEqual([[], ['needs its hardest tier only once'], []])
    expect([needs(8, { bug: 1 }), needs(10, { bug: 1 })]).toEqual([[], ['counts on one solution']])
    expect(needs(9, { 'forcing-chain': 1 })).toEqual(['needs a forcing chain'])
    // With its rectangles it does without one. Whoever does not count on one solution is stuck with 39 cells empty.
    const givens = '4..3.9..2..5...7...2..5..6.6..9.5..1..4...6...8..6..5.7..2.6..51.8...4.6.6..1..7.', techniques = { 'unique-rectangle-2': 1, aic: 1, 'grouped-aic': 2 }
    expect(misfits(RUNGS[8]!, { givens, rating: 7.5, tier: 9, effort: 721.4, symmetry: 'left-right', techniques })).toEqual(['needs a forcing chain, or counts on one solution'])
  })
  it('chooses by the chunks from the first one on, whichever was ready first', () => {
    const [a, b, c, d] = [0.8, 0.9, 0.95, 0.99].map(score => found(day.boards[0]!, score)), all: [number, Chunk][] = [[0, { hits: 5, best: [a!] }], [1, { hits: 7, best: [c!, b!] }], [2, { hits: 30, best: [d!] }]]
    const best = (list: [number, Chunk][], isFree = (_: Found) => true) => bestOf(1, new Map(list), isFree)
    expect([best(all), best(all.toReversed()), best(all.slice(0, 2))]).toEqual([c, c, c])
    // A gap, and too few boards
    expect([best([]), best(all.slice(1)), best([all[0]!, all[2]!]), best(all.slice(0, 1))]).toEqual([null, null, null, null])
    // The best one cannot be taken, and then none of these
    expect([best(all, one => one !== c), best(all, one => one === d), best(all, () => false)]).toEqual([b, d, null])
  })
  it('passes over a copy, a refused board and a figure that is there already', () => {
    const { boards } = day, none = { date: FIRST_DAY, kept: RUNGS.map(() => null) }, spare = { ...boards[4]!, effort: 1 }, twin = { ...boards[3]!, rung: 5 }
    const done = (first: DayBoard) => boards.map((board, i) => new Map<number, Chunk>([[0, { hits: 20, best: i === 4 ? [found(first, 2, 'first'), found(spare)] : [found(board)] }]]))
    expect(assemble(none, done(boards[4]!), new Map(), [], [])).toEqual(boards)
    const others = boards.with(4, spare)
    expect(assemble(none, done(boards[4]!), new Map([['first', '7-3']]), [], [])).toEqual(others)
    expect(assemble(none, done(boards[4]!), new Map(), [{ date: '2026-12-22', rung: 5, givens: boards[4]!.givens }], [])[4]).toBeNull()
    expect(assemble(none, done(twin), new Map(), [], [])).toEqual(others)
    // A figure of the days around counts as well, on its side too. That of the seventh rung shares hardly a place with itself then.
    const { givens } = boards[6]!, turned = upTo(81).map(cell => givens[(8 - cell % 9) * 9 + Math.floor(cell / 9)]!).join('')
    const other = { ...boards[6]!, givens: '1'.repeat(27).padEnd(81, '.') }, both = done(boards[4]!).with(6, new Map([[0, { hits: 20, best: [found(boards[6]!, 2), found(other)] }]]))
    expect([[], [turned]].map(near => assemble(none, both, new Map(), [], near)[6])).toEqual([boards[6], other])
    // And whoever puts a board aside for its figure does not get the same figure with other digits.
    expect(assemble(none, both, new Map(), [{ date: FIRST_DAY, rung: 7, givens: turned }], [])[6]).toEqual(other)
    // The boards that stay count too
    expect(assemble({ date: FIRST_DAY, kept: boards.map((board, i) => (i === 4 ? null : board)) }, done(twin), new Map(), [], [])).toEqual(others)
  })
})

describe('the check', () => {
  const marks = readMarks(), before = beginOf(FIRST_DAY) - 1, world: World = { now: before, committed: null, marks, refused: [] }
  const faults = (boards: readonly DayBoard[], more: Partial<World> = {}) => faultsOf(new Map([[path, textOf({ ...day, boards: [...boards] })]]), { ...world, ...more }).faults.join('; ')
  const { boards } = day, change = (rung: number, more: object) => boards.with(rung - 1, { ...boards[rung - 1]!, ...more } as DayBoard)

  it('finds nothing in the first day, and the whole stock fits its rungs', () => {
    expect(faults(boards)).toBe('')
    expect([...stock.keys()]).toEqual(upTo(stock.size).map(n => pathOf(dateAt(n))).filter(one => stock.has(one)))
    for (const one of stock.values()) {
      const { date, made, boards } = JSON.parse(one) as DayFile
      if (made === RECIPE) expect([...boards.flatMap((board, i) => misfits(RUNGS[i]!, board)), ...dayFaults(boards)], date).toEqual([])
    }
  })
  it('gives somebody who has just learned the rules a first rung that asks for little more than a look at each box', () => {
    for (const { date, boards: [first] } of weeks) expect((first!.techniques['hidden-single-line'] ?? 0) + (first!.techniques['naked-single'] ?? 0), date).toBeLessThanOrEqual(4)
  })
  it('finds a figure that comes back, turned or mirrored too: within a day, and within a fortnight', () => {
    weeks.forEach(({ date, boards }, n) => boards.forEach((board, i) => {
      for (const other of boards.slice(0, i)) expect(alike(board, other), date).toBeLessThanOrEqual(0.7)
      for (const other of weeks.slice(Math.max(0, n - 14), n).flatMap(({ boards }) => boards)) expect(alike(board, other), date).toBeLessThanOrEqual(0.85)
    }))
    // The figure of rung 3 once more, on its side: with the digits of another board it would be a board like any other.
    const { givens } = boards[2]!, turned = { ...boards[2]!, givens: upTo(81).map(cell => givens[(8 - cell % 9) * 9 + Math.floor(cell / 9)]!).join('') }
    expect(dayFaults(boards.with(4, { ...turned, rung: 5, effort: boards[4]!.effort }))).toContain('rung 5 looks like rung 3')
    const later = (n: number) => faultsOf(new Map([[path, text], [pathOf(dateAt(n)), textOf({ ...day, date: dateAt(n), boards: boards.with(4, { ...turned, rung: 5 }) })]]), world).faults
    expect(later(14)).toContain(`${dateAt(14)} rung 5: looks like ${FIRST_DAY} rung 3`)
    expect(later(15).filter(fault => fault.includes('looks like 20'))).toEqual([])
    // Of 28 places they may share 19 within a day, and 23 within a fortnight.
    const figure = (moved: number) => '1'.repeat(28 - moved).padEnd(40, '.') + '1'.repeat(moved).padEnd(41, '.'), at = (rung: number, moved: number) => ({ ...boards[rung - 1]!, givens: figure(moved) })
    const within = (moved: number) => dayFaults([at(1, 0), at(2, moved)]).some(fault => fault.includes('looks like'))
    expect([8, 9].map(within)).toEqual([true, false])
    const between = (moved: number) => faultsOf(new Map([[path, textOf({ ...day, boards: boards.with(0, at(1, 0)) })], [pathOf(dateAt(1)), textOf({ ...day, date: dateAt(1), boards: boards.with(0, at(1, moved)) })]]), world).faults.some(fault => fault.includes(`${dateAt(1)} rung 1: looks like ${FIRST_DAY} rung 1`))
    expect([4, 5].map(between)).toEqual([true, false])
  })
  it('knows the boards of the campaign', () => {
    expect([...marks.values()]).toEqual(STAGES.map(({ id }) => id))
  })
  it('finds each kind of damage to a board', () => {
    const { givens } = boards[4]!, at = [...givens].findIndex(sign => sign !== '.')
    expect(faults(change(5, { givens: `${givens.slice(0, at)}.${givens.slice(at + 1)}` }))).toContain('rung 5: has more than one solution')
    expect(faults(change(5, { effort: boards[4]!.effort + 0.1 }))).toContain('rung 5: is said to be')
    const turned = figuresOn(0).findIndex(({ family }) => FAMILIES[family]!.kind === 'half') + 1
    expect(faults(change(turned, { symmetry: 'left-right' }))).toContain(`rung ${turned}: has not the figure "left-right"`)
    expect(dayFaults(boards.map(board => ({ ...board, symmetry: 'turn' })))).toEqual(['its figures are 12, 0, 0, 0'])
    expect(faults(change(5, { ...boards[5]!, rung: 5 }))).toMatch(/rung 5: is of tier 6, not 5.*rung 5: has an effort.*rung 6 asks for no more than rung 5.*rung 6 looks like rung 5.*rung 6: has the solution of 2026-12-21 rung 5/)
    const text = textOf({ ...day, boards }).replace('"rung":5,', '"rung":5,"solution":"1",')
    expect(faultsOf(new Map([[path, text]]), world).faults.join('; ')).toMatch(/is not written as this tool writes it/)
    expect(faultsOf(new Map([[path, text.slice(0, -9)]]), world).faults).toEqual([`${FIRST_DAY}: cannot be read`])
  })
  it('finds a board of the campaign behind a turn and other digits', () => {
    const { shape, grid } = decode(stageOf('5-6')!.givens)!, names = rng('names').shuffle(upTo(9)), copy = Uint8Array.from(grid.toReversed(), digit => (digit ? names[digit - 1]! + 1 : 0))
    expect(faults(change(5, measure(shape, copy, 'turn')!))).toContain('rung 5: has the solution of 5-6')
  })
  it('finds a refused board, a file that does not belong here, and a gap', () => {
    expect(faults(boards, { refused: [{ date: FIRST_DAY, rung: 5, givens: boards[4]!.givens }] })).toBe(`${FIRST_DAY} rung 5: has been refused`)
    const second = pathOf(dateAt(1)), third = pathOf(dateAt(2)), files = new Map([...stock].filter(([one]) => one === path || one === third)), all = (list: Map<string, string>) => faultsOf(list, world).faults
    expect(all(files)).toEqual([`${dateAt(1)}: is missing`])
    expect(all(new Map([[path, text], ['daily/2027/2026-12-22.json', stock.get(second)!], ['daily/notes.txt', '']]))).toEqual(['daily/2027/2026-12-22.json does not belong here', 'daily/notes.txt does not belong here'])
  })
  it('holds a day that has begun to its committed file', () => {
    const now = beginOf(FIRST_DAY), second = pathOf(dateAt(1)), next = stock.get(second)!, committed = new Map([[path, blobOf(text)]]), more = { now, committed }
    const other = textOf({ ...day, boards: change(5, { effort: boards[4]!.effort + 0.1 }) }), of = (files: [string, string][], more: Partial<World>) => faultsOf(new Map(files), { ...world, ...more })
    // As it is committed: nothing is measured again. One moment earlier it is still a day to come, and proved in full.
    expect(of([[path, text]], more)).toEqual({ faults: [], proved: 0 })
    expect(of([[path, text]], { ...more, all: true })).toEqual({ faults: [], proved: 1 })
    expect(of([[path, text]], { now: now - 1, committed })).toEqual({ faults: [], proved: 1 })
    expect(of([[path, other]], more).faults).toContain(`${FIRST_DAY}: has begun, and its file is not the committed one`)
    expect(of([[path, other]], { now: now - 1, committed }).faults.join()).not.toContain('has begun')
    expect(of([], more).faults).toEqual([`${FIRST_DAY}: has begun, and its file is gone`])
    expect(of([[path, text], [second, next]], { now: beginOf(dateAt(1)), committed }).faults).toEqual([`${dateAt(1)}: had begun before it got a file; it keeps the boards of an earlier day`])
    expect(of([[path, text], [second, next]], more).faults).toEqual([])
    // Before the first release nobody has played yet.
    expect(of([[path, text]], { now, committed: new Map() })).toEqual({ faults: [], proved: 1 })
  })
  it('reads from git what is committed', () => {
    const folder = `${ROOT}scratch/daily/test-${process.pid}`, git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=nobody', '-c', 'user.email=nobody', '-c', 'core.autocrlf=false', ...args], { cwd: folder })
    mkdirSync(`${folder}/daily/2026`, { recursive: true })
    try {
      git('init', '--quiet')
      expect(readCommitted('HEAD', folder)).toBeNull()
      writeFileSync(`${folder}/${path}`, text)
      writeFileSync(`${folder}/daily/refused.json`, '[]')
      git('add', '.')
      git('commit', '--quiet', '-m', 'one day')
      writeFileSync(`${folder}/${path}`, 'changed later')
      expect(readCommitted('HEAD', folder)).toEqual(new Map([[path, blobOf(text)]]))
    } finally { rmSync(folder, { recursive: true, force: true }) }
  })
})

describe('the status', () => {
  it('is one line, and counts ahead only as far as there is no gap', () => {
    const dates = (...numbers: number[]) => numbers.map(dateAt)
    expect(statusOf(dates(0, 1, 2, 3, 4), dateAt(1))).toBe('5 days in stock, 2026-12-21 to 2026-12-25, 3 ahead of 2026-12-22')
    expect(statusOf(dates(0, 1, 2, 4), dateAt(1))).toBe('4 days in stock, 2026-12-21 to 2026-12-25, 1 ahead of 2026-12-22; without a file: 2026-12-24')
    expect(statusOf(dates(0, 2, 3), dateAt(2))).toContain('1 ahead of 2026-12-23; without a file: 2026-12-22')
    expect(statusOf(dates(0, 1), dateAt(9))).toContain(', 0 ahead of')
    expect(statusOf([], dateAt(0))).toBe('no day in stock')
  })
})

describe('the picture', () => {
  it('is a PNG that shows the givens dark', () => {
    const png = pictureOf(day.boards.map(board => ({ ...board, label: 'Q-9.5' }))), parts = new Map<string, Buffer>()
    expect(png.subarray(0, 8).toString('latin1')).toBe('\x89PNG\r\n\x1a\n')
    for (let at = 8; at < png.length;) {
      const length = png.readUInt32BE(at), name = png.toString('latin1', at + 4, at + 8)
      expect(png.readUInt32BE(at + 8 + length), name).toBe(crc32(png.subarray(at + 4, at + 8 + length)))
      parts.set(name, png.subarray(at + 8, at + 8 + length))
      at += length + 12
    }
    const width = parts.get('IHDR')!.readUInt32BE(0), rows = inflateSync(parts.get('IDAT')!)
    expect([...parts.keys()]).toEqual(['IHDR', 'IDAT', 'IEND'])
    expect(rows).toHaveLength((width + 1) * parts.get('IHDR')!.readUInt32BE(4))
    day.boards.forEach(({ shape, givens }, i) => {
      const { n } = SHAPES[shape], left = 24 + i % 4 * 384, top = 50 + Math.floor(i / 4) * 410, cell = 360 / n
      // The corner of a cell: the sign stands in its middle.
      expect([...givens].map((_, at) => rows[(top + Math.floor(at / n) * cell + 2) * (width + 1) + 1 + left + at % n * cell + 2]! < 128)).toEqual([...givens].map(sign => sign !== '.'))
    })
  })
})

describe('the calibration', () => {
  const start: Calibration = { day: FIRST_DAY, factors: {} }, sum = { size: 9, tier: 5, runs: 30, median: 1.5, slips: 0.01 }
  const days = (count: number, median: number, runs = 30): number => upTo(count).reduce((now, n) => calibrate(now, { day: dateAt(n + 1), groups: [{ ...sum, median, runs }] }), start).factors['9-5'] ?? 1
  it('moves a factor towards the median, by five percent a day at most', () => {
    expect([days(1, 1.5), days(1, 0.5), days(1, 1.02), days(2, 1.5)]).toEqual([1.05, 0.95, 1.02, 1.1025])
    for (const median of [0.3, 0.77, 1.4, 7]) for (const n of upTo(60)) expect(Math.abs(days(n + 1, median) / days(n, median) - 1)).toBeLessThanOrEqual(0.05 + 1e-9)
    // It arrives and stays, and it never goes beyond a half or two
    expect([days(60, 1.4), days(60, 0.77), days(60, 7), days(60, 0.1)]).toEqual([1.4, 0.77, 2, 0.5])
  })
  it('moves by all the days since the last time, by a quarter at most', () => {
    const after = (days: number, median = 9): number => calibrate(start, { day: dateAt(days), groups: [{ ...sum, median }] }).factors['9-5']!
    expect([after(1), after(3), after(5), after(15), after(16), after(200)]).toEqual([1.05, 1.15, 1.25, 1.25, 1.25, 1.25])
    expect([after(15, 1.1), after(15, 0.9), after(15, 0.1)]).toEqual([1.1, 0.9, 0.75])
    // The first time stands for half a month.
    expect(calibrate({ day: null, factors: {} }, { day: FIRST_DAY, groups: [sum] }).factors['9-5']).toBe(1.25)
  })
  it('waits for thirty runs of a group', () => {
    expect([days(20, 1.5, 29), days(1, 1.5, 30)]).toEqual([1, 1.05])
    const { factors } = calibrate(start, { day: dateAt(1), groups: [sum, { ...sum, size: 12, tier: 8, median: 0.7 }, { ...sum, size: 10, runs: 3 }] })
    expect(factors).toEqual({ '9-5': 1.05, '12-8': 0.95 })
  })
  it('counts no day twice', () => {
    const once = calibrate({ ...start, day: dateAt(4) }, { day: dateAt(5), groups: [sum] })
    expect(once).toEqual({ day: dateAt(5), factors: { '9-5': 1.05 } })
    for (const n of [5, 4]) expect(calibrate(once, { day: dateAt(n), groups: [sum] })).toBe(once)
    expect(calibrate(once, { day: dateAt(6), groups: [sum] }).factors['9-5']).toBe(1.1025)
  })
  it('takes sums and nothing else', () => {
    const file = (groups: unknown, more = {}) => () => readSums({ day: FIRST_DAY, groups, ...more })
    expect(file([sum])()).toEqual({ day: FIRST_DAY, groups: [sum] })
    for (const wrong of [{ ...sum, name: 'Ada' }, { ...sum, size: 8 }, { ...sum, tier: 10 }, { ...sum, tier: 1.5 }, { ...sum, runs: '30' }, { ...sum, median: -1 }, { ...sum, median: NaN }, { ...sum, slips: undefined }]) expect(file([wrong]), JSON.stringify(wrong)).toThrow('Group 1 is not')
    expect(file([sum, sum])).toThrow('Group 2 is not')
    for (const wrong of [file([sum], { players: [] }), file([sum], { day: 'now' }), file(undefined)]) expect(wrong).toThrow('and nothing else')
  })
  it('has factors in the game that lie between a half and two', () => {
    const { factors } = calibration as Calibration
    for (const [group, factor] of Object.entries(factors)) { expect(group).toMatch(/^(9|10|12|15)-[1-9]$/); expect(factor).toBeGreaterThanOrEqual(0.5); expect(factor).toBeLessThanOrEqual(2) }
  })
})
