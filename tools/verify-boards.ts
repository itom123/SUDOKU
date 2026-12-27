/**
 * Proves the boards of the game from the files that ship. Nothing here comes from the generator: what the boards have to be is
 * read from docs/LEVEL-PLAN.md, and the geometry, the second solver, the figures and the search for copies are written once more.
 * Only the ladder is the engine's own, because the hints of the game are given by it.
 *
 *   node tools/verify-boards.ts
 *
 * It prints every fault and a table of the levels, and ends with 1 when there was a fault.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BoardFile, LevelFile } from '../src/data/boards.ts'
import type { Symmetry } from '../src/engine/dig.ts'
import { grade, nextStep } from '../src/engine/logic/grade.ts'
import { LADDER } from '../src/engine/logic/ladder.ts'
import { apply, isSolved, stateOf } from '../src/engine/logic/state.ts'
import type { TechniqueId } from '../src/engine/logic/types.ts'
import { SHAPES, type ShapeKey } from '../src/engine/shape.ts'
import { solverFor } from '../src/engine/solver.ts'

export interface Campaign { version: number; made: string; levels: LevelFile[] }
export interface Daily { version: number; made: string; days: BoardFile[][] }

const STAGES = 12, WEEKS = 53, DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i)
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

// The plan, from its document --------------------------------------------------------------------------------------------------

type Span = [low: number, high: number]
export interface PlanRow { level: number; n: number; /** One for each stage. */ tiers: Span[]; givens: Span; /** The givens fall from the first number to the second. */ falling: boolean; effort: Span }
export interface Plan { levels: PlanRow[]; /** The tier of each weekday. */ days: number[]; /** The givens of a Monday. */ monday: Span }

export function readPlan(text: string): Plan {
  const numbers = (cell: string): number[] => (cell.replaceAll(',', '').match(/\d+/g) ?? []).map(Number)
  const levels = text.split('\n').filter(line => /^\| \d/.test(line)).map((line): PlanRow => {
    const [, level = '', board = '', tier = '', givens = '', effort = ''] = line.split('|')
    const groups = tier.includes('stages') ? tier.split(';').map(numbers) : [[1, STAGES, ...numbers(tier)]]
    const tiers = upTo(STAGES).map((i): Span => {
      const [, , low, high = low] = groups.find(([from, to]) => i + 1 >= from! && i + 1 <= to!) ?? []
      return [low!, high!]
    })
    return { level: Number(level), n: numbers(board)[0]!, tiers, givens: numbers(givens) as Span, falling: givens.includes('falling'), effort: numbers(effort) as Span }
  })
  const days = DAYS.map(day => Number(new RegExp(`${day}(?: tier)? (\\d+)`).exec(text)?.[1])), monday = numbers(/\((\d+ to \d+) givens\)/.exec(text)?.[1] ?? '') as Span
  const isWhole = levels.length === 12 && levels.every(row => row.effort.length === 2 && row.givens.length === 2 && row.tiers.flat().every(Boolean)) && days.every(Boolean) && monday.length === 2
  if (!isWhole) throw new Error('docs/LEVEL-PLAN.md does not read as twelve levels and seven days')
  return { levels, days, monday }
}

// One board --------------------------------------------------------------------------------------------------------------------

/** Rows and columns of a box. */
const BOXES: Readonly<Record<ShapeKey, readonly [r: number, c: number]>> = { '9': [3, 3], '10': [2, 5], '12': [3, 4], '15': [3, 5] }
const SIGNS = '123456789ABCDEF'

/**
 * The solutions of a board, by a way that has nothing in common with the solver of the engine: a Sudoku as an exact cover, with
 * Knuth's Algorithm X. A choice is a digit in a cell. It serves four needs, a filled cell and the digit in a row, in a column and
 * in a box, and each need has to be served once. The need with the fewest choices left is always the next.
 */
export function coversOf(key: ShapeKey, givens: string, limit = 2): string[] {
  const [r, c] = BOXES[key], n = r * c, cells = n * n
  const needsOf = (choice: number): number[] => {
    const cell = Math.floor(choice / n), digit = choice % n, row = Math.floor(cell / n), col = cell % n, box = Math.floor(row / r) * r + Math.floor(col / c)
    return [cell, cells + row * n + digit, 2 * cells + col * n + digit, 3 * cells + box * n + digit]
  }
  const served = upTo(cells * n).map(needsOf), open = new Map(upTo(4 * cells).map(need => [need, new Set<number>()]))
  served.forEach((needs, choice) => needs.forEach(need => open.get(need)!.add(choice)))
  const chosen: number[] = [], found: string[] = []
  const take = (choice: number): Set<number>[] | null => {
    if (!served[choice]!.every(need => open.has(need))) return null
    chosen.push(choice)
    return served[choice]!.map(need => {
      const rivals = open.get(need)!
      for (const rival of rivals) for (const other of served[rival]!) if (other !== need) open.get(other)?.delete(rival)
      open.delete(need)
      return rivals
    })
  }
  const back = (choice: number, taken: Set<number>[]): void => {
    chosen.pop()
    for (const need of served[choice]!.toReversed()) {
      const rivals = taken.pop()!
      open.set(need, rivals)
      for (const rival of rivals) for (const other of served[rival]!) if (other !== need) open.get(other)?.add(rival)
    }
  }
  const search = (): void => {
    if (!open.size) { found.push(chosen.toSorted((a, b) => a - b).map(choice => SIGNS[choice % n]).join('')); return }
    let best = new Set<number>(), fewest = Infinity
    for (const choices of open.values()) if (choices.size < fewest) { best = choices; fewest = choices.size; if (fewest < 2) break }
    for (const choice of [...best]) {
      const taken = take(choice)!
      search()
      back(choice, taken)
      if (found.length >= limit) return
    }
  }
  for (const [cell, sign] of [...givens].entries()) if (sign !== '.' && !take(cell * n + SIGNS.indexOf(sign))) return []
  search()
  return found
}

/** Where a cell comes to lie; a figure is the same after its move. A quarter turn needs square boxes. */
const MOVES: Readonly<Record<Symmetry, (row: number, col: number, last: number) => [row: number, col: number]>> = {
  turn: (row, col, last) => [last - row, last - col],
  'left-right': (row, col, last) => [row, last - col],
  'up-down': (row, col, last) => [last - row, col],
  quarter: (row, col, last) => [col, last - row],
}
export function hasFigure(givens: string, n: number, symmetry: Symmetry): boolean {
  const move = MOVES[symmetry]
  return Boolean(move) && [...givens].every((sign, cell) => {
    const [row, col] = move(Math.floor(cell / n), cell % n, n - 1)
    return (sign === '.') === (givens[row * n + col] === '.')
  })
}

const KEYS = ['effort', 'givens', 'rating', 'symmetry', 'techniques', 'tier']
/** More than this many positions to look at, and a phone would take too long to open the board. */
const NODES = 2000
const givensIn = ({ givens }: BoardFile): number => [...givens].filter(sign => sign !== '.').length
const idsFrom = ({ techniques }: BoardFile, tier: number): TechniqueId[] => LADDER.filter(rung => rung.tier >= tier && techniques[rung.id]).map(({ id }) => id)
const topOf = (board: BoardFile): TechniqueId | undefined => idsFrom(board, 1).at(-1)
/** How many steps are of the hardest tier. */
const usesIn = (board: BoardFile): number => idsFrom(board, board.tier).reduce((sum, id) => sum + board.techniques[id]!, 0)
const needsOneSolution = ({ techniques }: BoardFile): boolean => LADDER.some(({ id, uniqueness }) => uniqueness && techniques[id])

/** What is wrong with a board by itself, and its solution. */
export function judge(key: ShapeKey, board: BoardFile): { faults: string[]; solution: string } {
  const faults: string[] = [], shape = SHAPES[key], n = BOXES[key][0] * BOXES[key][1], { givens } = board
  if (!same(Object.keys(board).filter(name => name !== 'id').sort(), KEYS)) faults.push(`holds ${Object.keys(board).join(', ')}`)
  if (typeof givens !== 'string' || givens.length !== n * n || [...givens].some(sign => sign !== '.' && !SIGNS.slice(0, n).includes(sign))) return { faults: [...faults, `is no board of ${n} x ${n}`], solution: '' }
  const grid = Uint8Array.from(givens, sign => SIGNS.indexOf(sign) + 1)

  const covers = coversOf(key, givens), engine = solverFor(shape)(grid, { limit: 2 }), solution = covers[0] ?? ''
  if (covers.length !== 1) return { faults: [...faults, covers.length ? 'has more than one solution' : 'has no solution'], solution }
  if (engine.count !== 1 || Array.from(engine.solution!, digit => SIGNS[digit - 1]).join('') !== solution) faults.push('the two solvers do not agree')
  if (engine.nodes > NODES) faults.push(`takes ${engine.nodes} nodes to open`)
  if (!hasFigure(givens, n, board.symmetry) || (board.symmetry === 'quarter' && BOXES[key][0] !== BOXES[key][1])) faults.push(`has not the figure "${board.symmetry}"`)

  const { solved, steps, rating, tier, effort, counts } = grade(shape, grid)
  if (!solved) return { faults: [...faults, 'is not solved by the ladder'], solution }
  if (rating !== board.rating || tier !== board.tier || effort !== board.effort) faults.push(`is said to be ${board.rating}, tier ${board.tier}, effort ${board.effort}, but is ${rating}, tier ${tier}, effort ${effort}`)
  const sorted = (techniques: BoardFile['techniques']) => Object.entries(techniques).sort(([a], [b]) => (a < b ? -1 : 1))
  if (!same(sorted(counts), sorted(board.techniques))) faults.push(`needs ${JSON.stringify(counts)}, not ${JSON.stringify(board.techniques)}`)
  if (steps.some(({ place, drop }) => place.some(({ cell, digit }) => solution[cell] !== SIGNS[digit - 1]) || drop.some(({ cell, digit }) => solution[cell] === SIGNS[digit - 1]))) faults.push('a step goes against the solution')
  if ((counts['forcing-chain'] ?? 0) > 1) faults.push('needs more than one forcing chain')
  if (needsOneSolution(board)) {
    const state = stateOf(shape, grid), plain = LADDER.filter(({ uniqueness }) => !uniqueness)
    for (let step = nextStep(state, Infinity, plain); step; step = nextStep(state, Infinity, plain)) apply(state, step)
    if (!isSolved(state)) faults.push('cannot be solved without counting on one solution')
  }
  return { faults, solution }
}

// Copies -----------------------------------------------------------------------------------------------------------------------

const ordersOf = (list: number[]): number[][] => (list.length < 2 ? [list] : list.flatMap((first, i) => ordersOf(list.toSpliced(i, 1)).map(rest => [first, ...rest])))
/** The orders of nine columns that keep the boxes: three boxes in any order, and in each its three columns. */
const COLUMNS = ordersOf([0, 1, 2]).flatMap(boxes => boxes.reduce<number[][]>((begun, box) => begun.flatMap(columns => ordersOf([0, 1, 2]).map(order => [...columns, ...order.map(i => box * 3 + i)])), [[]]))

/**
 * One name for a solution and all its copies. For 9 x 9 it is the first in the alphabet of everything that comes from it when
 * rows and columns change roles, when they change places within the rules, and when digits change their names: turned and mirrored
 * boards are among these. For the other shapes only turns, mirrors and new names of the digits are gone through.
 */
export function nameOf(key: ShapeKey, solution: string): string {
  const n = BOXES[key].reduce((r, c) => r * c), rows = upTo(n).map(row => [...solution.slice(row * n, (row + 1) * n)].map(sign => SIGNS.indexOf(sign)))
  /** Reads a row in an order of the columns, with the digits named after their places in the row `top`. */
  const reader = (lines: number[][], top: number, order: number[]) => {
    const names: string[] = []
    order.forEach((col, i) => { names[lines[top]![col]!] = SIGNS[i]! })
    return (row: number): string => { let text = ''; for (const col of order) text += names[lines[row]![col]!]; return text }
  }
  if (key !== '9') {
    const there = upTo(n), back = there.toReversed()
    return [there, back].flatMap(down => [there, back].map(across => { const read = reader(rows, down[0]!, across); return down.map(read).join('') })).sort()[0]!
  }
  let best = ''
  const bands = [0, 1, 2].map(band => [0, 1, 2].map(i => band * 3 + i))
  for (const lines of [rows, upTo(9).map(col => rows.map(row => row[col]!))]) for (const order of COLUMNS) for (let top = 0; top < 9; top++) {
    const own = bands[Math.floor(top / 3)]!, mates = own.filter(row => row !== top)
    // The second row of the first name begins with 4. That can always be had, and most orders of the columns do not have it.
    if (mates.every(row => lines[row]![order[0]!] !== lines[top]![order[3]!])) continue
    const read = reader(lines, top, order), readBand = (band: number[]) => band.map(read).sort().join(''), second = readBand(mates)
    if (best && second > best.slice(0, 18)) continue
    const text = second + bands.filter(band => band !== own).map(readBand).sort().join('')
    if (!best || text < best) best = text
  }
  return best
}

/** Boards that share a solution, each with the first one that has it. */
export function twinsIn(boards: readonly { id: string; key: ShapeKey; solution: string }[]): [id: string, first: string][] {
  const names = new Map<string, string>()
  return boards.flatMap(({ id, key, solution }): [string, string][] => {
    const name = nameOf(key, solution), first = names.get(name)
    if (first) return [[id, first]]
    names.set(name, id)
    return []
  })
}

// Levels and days --------------------------------------------------------------------------------------------------------------

const TOLERANCE = 0.04, LIKENESS = 0.8
/** The only stages that may need a forcing chain. */
const FORCING = ['9-11', '9-12', '11-12', '12-12']
function likeness(a: string, b: string): number {
  const both = [...a].filter((sign, i) => sign !== '.' && b[i] !== '.').length
  return both / Math.min(...[a, b].map(givens => [...givens].filter(sign => sign !== '.').length))
}

/** The rules of the plan for one level. */
export function levelFaults({ level, n, tiers, givens: [from, to], falling, effort: [first, last] }: PlanRow, stages: readonly BoardFile[]): string[] {
  const faults: string[] = [], say = (stage: number, text: string) => faults.push(`${level}-${stage + 1}: ${text}`)
  // Tier 9 is two rungs, and one of them is kept for the last stages: there the needs of tier 8 count as well.
  const fresh = (board: BoardFile): string => idsFrom(board, level === 9 ? 8 : level).join()
  stages.forEach((board, i) => {
    const [low, high] = tiers[i]!, before = stages[i - 1], count = givensIn(board), { tier, effort, techniques } = board
    if (tier < low || tier > high) say(i, `tier ${tier} is not ${low} to ${high}`)
    if (falling ? (i === 0 && count !== from) || (i === STAGES - 1 && count !== to) || (before && count > givensIn(before)) : count < from || count > to) say(i, `${count} givens`)
    // Each empty cell costs at least one easy single, so a board with many of them cannot come down to a lower aim.
    const aim = Math.max(first * (last / first) ** (i / (STAGES - 1)), (n * n - count) * n / 9)
    if (Math.abs(effort / aim - 1) > TOLERANCE) say(i, `effort ${effort} is more than 4 percent from ${aim.toFixed(1)}`)
    if (before && effort <= before.effort) say(i, `effort ${effort} does not rise`)
    if (level > 1 && i === 0 && usesIn(board) !== 1) say(i, `the entrance needs its hardest tier ${usesIn(board)} times`)
    if (level >= 5 && level <= 9 && i >= 4 && usesIn(board) < 2) say(i, 'needs the new tier only once')
    if (level >= 4 && level <= 9 && before && fresh(board) === fresh(before)) say(i, `asks for the same as the stage before it: ${fresh(board)}`)
    if (techniques['forcing-chain'] && !FORCING.includes(`${level}-${i + 1}`)) say(i, 'needs a forcing chain')
    if (level > 9 && needsOneSolution(board)) say(i, 'counts on one solution')
    stages.slice(0, i).forEach((other, j) => { if (likeness(board.givens, other.givens) > LIKENESS) say(i, `looks like ${level}-${j + 1}`) })
  })
  const figures = (['turn', 'left-right', 'up-down', 'quarter'] as const).map(figure => stages.filter(({ symmetry }) => symmetry === figure).length), [turns, ...others] = figures
  if (turns! < 5 || turns! > 7 || others.some((count, i) => !count && (i < 2 || n === 9))) faults.push(`level ${level}: the figures are ${figures.join(', ')}`)
  for (const { id, tier } of LADDER) if (tier === level && !stages.some(board => topOf(board) === id)) faults.push(`level ${level}: ${id} is never the hardest`)
  return faults
}

/** Everything that is wrong with the two files. */
export function faultsOf({ levels, ...campaign }: Campaign, { days, ...daily }: Daily, plan: Plan): string[] {
  const faults: string[] = [], solved: { id: string; key: ShapeKey; solution: string }[] = []
  const look = (id: string, key: ShapeKey, board: BoardFile): void => {
    const { faults: own, solution } = judge(key, board)
    faults.push(...own.map(text => `${id}: ${text}`))
    if (solution) solved.push({ id, key, solution })
  }
  for (const file of [campaign, daily]) if (!Number.isInteger(file.version) || !/^\d{4}-\d\d-\d\d$/.test(file.made) || Object.keys(file).length !== 2) faults.push(`a file begins with ${JSON.stringify(file)}`)

  const ids = levels.flatMap(({ stages }) => stages.map(({ id }) => id)), wanted = plan.levels.flatMap(({ level }) => upTo(STAGES).map(i => `${level}-${i + 1}`))
  if (!same(ids, wanted) || !same(levels.map(({ level, shape }) => [level, Number(shape)]), plan.levels.map(({ level, n }) => [level, n]))) return [...faults, 'the campaign is not 1-1 to 12-12 on the boards of the plan']
  levels.forEach(({ shape, stages }, i) => {
    stages.forEach(board => look(board.id, shape, board))
    faults.push(...levelFaults(plan.levels[i]!, stages))
  })
  const all = levels.flatMap(({ stages }) => stages), crown = all.at(-1)!
  if (all.some(board => board !== crown && (board.effort >= crown.effort || board.rating > crown.rating))) faults.push(`${crown.id}: is not the hardest of all`)

  if (!same(days.map(list => list.length), DAYS.map(() => WEEKS))) return [...faults, `there are not ${WEEKS} boards for each of seven days`]
  days.forEach((list, day) => list.forEach((board, week) => {
    const id = `${DAYS[day]} ${week + 1}`, count = givensIn(board), [low, high] = day ? [25, 30] : plan.monday, before = days[day - 1]?.[week]
    look(id, '9', board)
    if (board.tier !== plan.days[day]) faults.push(`${id}: tier ${board.tier}, not ${plan.days[day]}`)
    if (count < low || count > high) faults.push(`${id}: ${count} givens`)
    if (board.techniques['forcing-chain']) faults.push(`${id}: needs a forcing chain`)
    if (before && before.effort >= board.effort) faults.push(`${id}: is not harder than the day before`)
  }))
  return [...faults, ...twinsIn(solved).map(([id, first]) => `${id}: has the solution of ${first}`)]
}

/** A line for each level and each weekday. */
function table({ levels }: Campaign, { days }: Daily): string {
  const range = (list: number[]): string => (Math.min(...list) === Math.max(...list) ? String(list[0]) : `${Math.min(...list)} to ${Math.max(...list)}`)
  const line = (name: string, boards: BoardFile[], efforts: string) => [name, range(boards.map(givensIn)), range(boards.map(({ rating }) => rating)), range(boards.map(({ tier }) => tier)), efforts, new Set(boards.map(topOf)).size].map((cell, i) => String(cell).padEnd([10, 11, 12, 8, 26, 0][i]!)).join('')
  return [
    `${'level'.padEnd(10)}${'givens'.padEnd(11)}${'rating'.padEnd(12)}${'tier'.padEnd(8)}${'effort of 1, 6, 12'.padEnd(26)}hardest rungs`,
    ...levels.map(({ level, stages }) => line(String(level), stages, [0, 5, 11].map(i => stages[i]!.effort).join(', '))),
    ...days.map((list, day) => line(DAYS[day]!, list, range(list.map(({ effort }) => effort)))),
  ].join('\n')
}

if (import.meta.main) {
  const read = (path: string): string => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8'), started = performance.now()
  const campaign = JSON.parse(read('src/data/boards/campaign.json')) as Campaign, daily = JSON.parse(read('src/data/boards/daily.json')) as Daily
  const faults = faultsOf(campaign, daily, readPlan(read('docs/LEVEL-PLAN.md')))
  console.log(faults.map(fault => `FAULT ${fault}`).concat(table(campaign, daily)).join('\n'))
  console.log(`${campaign.levels.flatMap(({ stages }) => stages).length + daily.days.flat().length} boards, ${faults.length} faults, ${((performance.now() - started) / 1000).toFixed(1)} s`)
  if (faults.length) process.exitCode = 1
}
