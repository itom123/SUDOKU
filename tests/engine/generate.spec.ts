/** The maker of the boards, its check, and the boards that ship. */
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { FIRST_DAY, dailyBoard } from '../../src/data/boards.ts'
import { decode, encode } from '../../src/engine/codec.ts'
import { dig, orbit, type Symmetry } from '../../src/engine/dig.ts'
import { LADDER, RUNG } from '../../src/engine/logic/ladder.ts'
import type { TechniqueId } from '../../src/engine/logic/types.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { SHAPES, type Shape, type ShapeKey } from '../../src/engine/shape.ts'
import { fill, isUnique, solverFor } from '../../src/engine/solver.ts'
import { DAY_PLACES, PLACES, PLAN, WEEK, choose, chooseDays, fits, givensOf, kinOf, likeness, sorter, stagesOf, topOf, usesOf, type Candidate } from '../../tools/generate.ts'
import { distance, measure, neighbour, solvesPlain } from '../../tools/generate-worker.ts'
import { coversOf, faultsOf, hasFigure, judge, levelFaults, nameOf, readPlan, twinsIn, type Campaign, type Daily } from '../../tools/verify-boards.ts'

vi.setConfig({ testTimeout: 60_000 })

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const plan = readPlan(read('docs/LEVEL-PLAN.md'))
const keys = Object.keys(SHAPES) as ShapeKey[], upTo = (count: number) => Array.from({ length: count }, (_, i) => i)
const place = (id: string) => PLACES.find(one => one.id === id)!

describe('the plan', () => {
  it('holds the numbers of docs/LEVEL-PLAN.md', () => {
    expect(PLAN.map(own => ({ level: own.level, n: SHAPES[own.shape].n, tiers: stagesOf(own).map(({ tiers }) => tiers), givens: own.givens, effort: own.effort })))
      .toEqual(plan.levels.map(({ level, n, tiers, givens, effort }) => ({ level, n, tiers, givens, effort })))
    expect(WEEK.map(({ tier }) => tier)).toEqual(plan.days)
    expect(WEEK[0]!.givens).toEqual(plan.monday)
  })
  it('climbs in even steps from stage to stage, and from day to day', () => {
    const aims = stagesOf(PLAN[7]!).map(({ target }) => target), steps = aims.slice(1).map((aim, i) => aim / aims[i]!)
    expect([aims[0], aims[11]]).toEqual([135, 700])
    for (const step of steps) expect(step).toBeCloseTo((700 / 135) ** (1 / 11), 6)
    for (let day = 1; day < 7; day++) expect(WEEK[day]!.effort[0]).toBeGreaterThan(WEEK[day - 1]!.effort[1])
  })
  it('lets the givens of level 1 fall, and asks of no board less than an easy single for each empty cell', () => {
    const stages = stagesOf(PLAN[0]!)
    expect(stages.map(({ givens }) => givens[0])).toEqual([34, 33, 33, 32, 31, 30, 30, 29, 28, 27, 27, 26])
    expect(stages[0]!.target).toBe(47)
  })
  it('keeps the forcing chain for four stages', () => {
    expect(PLACES.filter(({ forcing }) => forcing[1]).map(({ id }) => id)).toEqual(['9-11', '9-12', '11-12', '12-12'])
  })
})

/** Rows and bands, columns and stacks change places, digits change their names, and a board of square boxes may be tipped over. */
function disguised({ n, r, c, size }: Shape, grid: ArrayLike<number>, random: Rng): Uint8Array {
  const orderOf = (deep: number) => random.shuffle(upTo(n / deep)).flatMap(band => random.shuffle(upTo(deep)).map(i => band * deep + i))
  const rows = orderOf(r), cols = orderOf(c), names = [0, ...random.shuffle(upTo(n).map(i => i + 1))], isTipped = r === c && random() < 0.5
  return Uint8Array.from({ length: size }, (_, cell) => {
    const row = rows[Math.floor(cell / n)]!, col = cols[cell % n]!
    return names[grid[isTipped ? col * n + row : row * n + col]!]!
  })
}
/** A half turn or a mirror, and new names for the digits. */
function turned({ n, size }: Shape, grid: ArrayLike<number>, how: number, random: Rng): Uint8Array {
  const names = [0, ...random.shuffle(upTo(n).map(i => i + 1))]
  return Uint8Array.from({ length: size }, (_, cell) => {
    const row = Math.floor(cell / n), col = cell % n
    return names[grid[(how & 1 ? n - 1 - row : row) * n + (how & 2 ? n - 1 - col : col)]!]!
  })
}

describe.each(keys)('copies on board %s', key => {
  const shape = SHAPES[key], random = rng(`copies-${key}`), solutions = upTo(12).map(() => fill(shape, random))
  it('have the same mark and the same name, however they are turned', () => {
    for (const solution of solutions) for (const how of [0, 1, 2, 3]) {
      const copy = turned(shape, solution, how, random)
      expect(kinOf(shape, copy)).toBe(kinOf(shape, solution))
      expect(nameOf(key, encode(copy))).toBe(nameOf(key, encode(solution)))
    }
  })
  it('are found by their mark behind every other disguise too', () => {
    for (const solution of solutions) {
      const copy = disguised(shape, solution, random)
      expect(encode(copy)).not.toBe(encode(solution))
      expect(kinOf(shape, copy)).toBe(kinOf(shape, solution))
      if (key === '9') expect(nameOf(key, encode(copy))).toBe(nameOf(key, encode(solution)))
    }
  })
  it('are not seen where there are none', () => {
    expect(new Set(solutions.map(solution => kinOf(shape, solution))).size).toBe(solutions.length)
    expect(new Set(solutions.map(solution => nameOf(key, encode(solution)))).size).toBe(solutions.length)
  })
})

describe('the worker', () => {
  it.each(keys)('goes to a neighbour with the same figure and one solution on board %s', key => {
    const shape = SHAPES[key], random = rng(`neighbour-${key}`), figures: Symmetry[] = key === '9' ? ['turn', 'left-right', 'up-down', 'quarter'] : ['turn', 'left-right', 'up-down']
    for (const symmetry of figures) {
      const floor = Math.round(shape.size * 0.42), start = dig(shape, fill(shape, random), random, symmetry, floor)
      const near = upTo(12).map(() => neighbour(shape, start, symmetry, floor, random)).filter(grid => grid !== null)
      expect(near.filter(grid => likeness(encode(start), encode(grid)) > 0.6).length).toBeGreaterThan(6)
      for (const grid of near) {
        expect(isUnique(shape, grid)).toBe(true)
        expect(encode(grid)).not.toBe(encode(start))
        expect(grid.filter(Boolean).length).toBeGreaterThanOrEqual(floor)
        for (let cell = 0; cell < shape.size; cell++) for (const other of orbit(shape, cell, symmetry)) expect(Boolean(grid[cell])).toBe(Boolean(grid[other]))
      }
    }
  })
  it('measures a board as the files keep it, and gives up above the hardest rung that is wanted', () => {
    const { shape, grid } = decode('5..3...7..8..4.23.4.9...6.5......4......74..36..1.27.....85.....65.....2.....7...')!, board = measure(shape, grid, 'turn')!
    expect(board).toMatchObject({ rating: RUNG.aic.rating, tier: 8, symmetry: 'turn', givens: encode(grid) })
    const order = LADDER.map(({ id }) => id)
    expect(Object.keys(board.techniques)).toEqual(order.filter(id => board.techniques[id]))
    expect(topOf(board)).toBe('aic')
    expect(measure(shape, grid, 'turn', RUNG['xy-chain'].rating)).toBeNull()
  })
  it('counts a board as nearer when it asks for more of what the place wants', () => {
    const board = measure(SHAPES['9'], decode('5..3...7..8..4.23.4.9...6.5......4......74..36..1.27.....85.....65.....2.....7...')!.grid, 'turn')!, aim = place('8-9')
    const at = (effort: number, more = {}) => distance(aim, { ...board, effort, techniques: { 'xy-chain': 2 }, givens: '1'.repeat(28) + '.'.repeat(53), ...more })
    expect(at(aim.target)).toBe(0)
    expect(at(aim.target / 2)).toBeLessThan(at(aim.target / 3))
    expect(at(aim.target, { tier: 7 })).toBeGreaterThan(0)
    expect(distance(aim, null)).toBe(Infinity)
  })
})

const NEW_AT_FOUR: TechniqueId[] = ['x-wing', 'skyscraper', 'two-string-kite']
/** Boards of level 4 that exist only on paper: the choice looks at nothing but these numbers. */
function paper(count: number, random: Rng, ids = NEW_AT_FOUR): Candidate[] {
  return upTo(count).map(i => {
    const cells = new Set(random.shuffle(upTo(81)).slice(0, 25 + random.int(6))), techniques: Candidate['techniques'] = { 'naked-single': 40 }
    for (const id of random.shuffle([...ids]).slice(0, 1 + random.int(2))) techniques[id] = 1 + random.int(2)
    const board = { givens: upTo(81).map(cell => (cells.has(cell) ? '1' : '.')).join(''), rating: 4, tier: 4, effort: Math.round(10 * 74 * (131 / 74) ** random()) / 10, symmetry: random.shuffle<Symmetry>(['turn', 'turn', 'left-right', 'up-down', 'quarter'])[0]!, techniques, kin: `${i}` }
    return { ...board, rating: RUNG[topOf(board)].rating }
  })
}

describe('the choice', () => {
  const four = PLAN[3]!
  it('keeps every rule of a level, as the check reads them', () => {
    const boards = choose(four, paper(900, rng('paper')), rng('choose'), 20)
    expect(boards).toHaveLength(12)
    expect(levelFaults(plan.levels[3]!, boards)).toEqual([])
    for (const [i, board] of boards.entries()) expect(fits(stagesOf(four)[i]!, board)).toBe(true)
  })
  it('is the same from the same pool', () => {
    const pool = paper(400, rng('again'))
    expect(choose(four, pool, rng('one'), 5)).toEqual(choose(four, pool, rng('one'), 5))
  })
  it('says what is missing instead of breaking a rule', () => {
    expect(() => choose(four, paper(900, rng('paper')).filter(({ effort }) => effort < 118), rng('choose'), 5)).toThrow('There is no board yet for 4-12')
    expect(() => choose(four, paper(900, rng('paper'), ['skyscraper']), rng('choose'), 5)).toThrow('no choice keeps every rule')
  })
  it('gives each weekday 53 boards with the figures in turn and the rungs in equal parts', () => {
    const boards = chooseDays(3, paper(4000, rng('days')), rng('thursday'))
    expect(new Set(boards.map(({ kin }) => kin)).size).toBe(53)
    expect(boards.every(board => fits(DAY_PLACES[3]!, board))).toBe(true)
    expect(boards.slice(0, 6).map(({ symmetry }) => symmetry).sort()).toEqual(['left-right', 'quarter', 'turn', 'turn', 'turn', 'up-down'])
    for (const id of NEW_AT_FOUR) expect(Math.abs(boards.filter(board => topOf(board) === id).length - 53 / 3)).toBeLessThan(3)
  })
  it('takes for a place no more than thirty boards of a kind, and none with a solution that it has', () => {
    const stage = place('4-6'), wants = sorter([stage]), [board] = paper(900, rng('paper')).filter(one => fits(stage, one))
    expect(upTo(40).filter(i => wants({ ...board!, kin: `${i}` }))).toHaveLength(30)
    const others = sorter([stage])
    expect([others(board!), others(board!), others({ ...board!, kin: 'another' })]).toEqual([true, false, true])
    expect(wants({ ...board!, kin: 'new', effort: 500 })).toBe(false)
  })
})

const campaign = JSON.parse(read('src/data/boards/campaign.json')) as Campaign, daily = JSON.parse(read('src/data/boards/daily.json')) as Daily
const stage = (id: string) => campaign.levels.flatMap(({ stages }) => stages).find(board => board.id === id)!

describe('the check', () => {
  it.each(keys)('has a second solver that finds what the first one finds on board %s', key => {
    const shape = SHAPES[key], random = rng(`covers-${key}`)
    for (const i of upTo(key === '15' ? 4 : 12)) {
      const grid = dig(shape, fill(shape, random), random, 'turn', Math.round(shape.size * 0.42)), given = [...grid.keys()].filter(cell => grid[cell])
      // Every third board loses some givens and may have more solutions than one, and every third gets a wrong one.
      if (i % 3 === 1) for (const cell of random.shuffle(given).slice(0, shape.n)) grid[cell] = 0
      if (i % 3 === 2) grid[given[0]!] = grid[given[0]!]! % shape.n + 1
      const { count, solution } = solverFor(shape)(grid, { limit: 2 }), covers = coversOf(key, encode(grid))
      expect(covers).toHaveLength(count)
      if (count === 1) expect(covers[0]).toBe(encode(solution!))
    }
  })
  it('knows the figures', () => {
    const figure = (rows: string) => rows.replaceAll(' ', '')
    expect(hasFigure(figure('1.. .2. ..3'), 3, 'turn')).toBe(true)
    expect(hasFigure(figure('1.. .2. ..3'), 3, 'left-right')).toBe(false)
    expect(hasFigure(figure('1.2 .3. ...'), 3, 'left-right')).toBe(true)
    expect(hasFigure(figure('1.. 2.. 3..'), 3, 'up-down')).toBe(true)
    expect(hasFigure(figure('1.2 ... 3.4'), 3, 'quarter')).toBe(true)
    expect(hasFigure(figure('1.. .2. ..3'), 3, 'quarter')).toBe(false)
  })
  it('finds each kind of damage to a board', () => {
    const board = stage('5-6'), faults = (change: Partial<typeof board>) => judge('9', { ...board, ...change }).faults.join('; '), first = [...board.givens].findIndex(sign => sign !== '.')
    const put = (cell: number, sign: string) => board.givens.slice(0, cell) + sign + board.givens.slice(cell + 1)
    expect(faults({})).toBe('')
    expect(faults({ givens: board.givens.slice(1) })).toContain('is no board of 9 x 9')
    expect(faults({ givens: '.'.repeat(81) })).toContain('more than one solution')
    expect(faults({ givens: put([...board.givens].indexOf('.'), board.givens[first]!) })).not.toBe('')
    // Not "turn": a quarter turn is one as well.
    expect(faults({ symmetry: board.symmetry === 'left-right' ? 'up-down' : 'left-right' })).toContain('has not the figure')
    expect(faults({ effort: board.effort + 0.1 })).toContain('is said to be')
    expect(faults({ techniques: { ...board.techniques, 'x-wing': 7 } })).toContain('needs')
    expect(faults({ solution: 'x' } as object)).toContain('holds')
  })
  it('finds what is wrong between the boards of a level', () => {
    const row = plan.levels[4]!, { stages } = campaign.levels[4]!, faults = (list: typeof stages) => levelFaults(row, list).join('; ')
    expect(faults(stages)).toBe('')
    expect(faults(stages.with(3, stages[4]!).with(4, stages[3]!))).toContain('does not rise')
    expect(faults(stages.with(6, { ...stages[7]!, effort: stages[6]!.effort }))).toContain('looks like')
    expect(faults(stages.map(board => ({ ...board, symmetry: 'turn' })))).toContain('the figures are')
    expect(faults(stages.map(board => ({ ...board, tier: 6 })))).toContain('tier 6 is not 5 to 5')
    expect(faults(stages.map(board => ({ ...board, techniques: { 'xy-wing': 2 } })))).toContain('swordfish is never the hardest')
    expect(faults(stages.map(board => ({ ...board, techniques: { ...board.techniques, 'forcing-chain': 1 } })))).toContain('needs a forcing chain')
  })
  it('finds a board that comes twice, turned and with other digits', () => {
    const solutionOf = (id: string) => { const { shape, grid } = decode(stage(id).givens)!; return { id, key: shape.key, solution: solverFor(shape)(grid).solution! } }
    const boards = ['2-5', '2-6', '10-4', '12-1'].map(solutionOf), random = rng('twice'), disguise = ({ key, solution }: typeof boards[0]) => turned(SHAPES[key], solution, 3, random)
    const list = [...boards, { ...boards[0]!, id: '7-3', solution: disguise(boards[0]!) }, { ...boards[3]!, id: '12-9', solution: disguise(boards[3]!) }]
    expect(twinsIn(list.map(board => ({ ...board, solution: encode(board.solution) })))).toEqual([['7-3', '2-5'], ['12-9', '12-1']])
  })
})

describe('the boards that ship', () => {
  it('keep every rule of the plan', () => {
    expect(faultsOf(campaign, daily, plan)).toEqual([])
  })
  it('ask for every technique of the ladder as the hardest one of some stage', () => {
    const tops = new Set(campaign.levels.flatMap(({ stages }) => stages.map(topOf)))
    expect(LADDER.filter(({ id }) => !tops.has(id)).map(({ id }) => id)).toEqual([])
  })
  it('can all be solved without a rung that counts on one solution', () => {
    for (const board of campaign.levels.flatMap(({ stages }) => stages.slice(-1))) { const { shape, grid } = decode(board.givens)!; expect(solvesPlain(shape, grid)).toBe(true) }
  })
  it('bring each weekday its strength', async () => {
    for (let day = 0; day < 7 * 60; day++) {
      const date = new Date(Date.parse(`${FIRST_DAY}T00:00:00Z`) + day * 86_400_000), board = (await dailyBoard(date.toISOString().slice(0, 10)))!
      expect(board.tier).toBe(plan.days[(date.getUTCDay() + 6) % 7])
      expect(givensOf(board)).toBeLessThanOrEqual(32)
      expect(usesOf(board)).toBeGreaterThan(0)
    }
  })
})
