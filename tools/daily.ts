/**
 * Keeps the boards of the days in stock: twelve for each day, one for each rung, in daily/YYYY/YYYY-MM-DD.json. The rules stand in
 * docs/DAILY.md, and what each rung asks for in src/data/days.ts.
 *
 *   node tools/daily.ts status                               one line: which days are in stock
 *   node tools/daily.ts ensure [--ahead 14] [--from DATE]    makes the days that are missing
 *   node tools/daily.ts check [--base COMMIT] [--all]        proves every file; ends with 1 on any fault
 *   node tools/daily.ts show DATE                            draws the twelve boards into scratch/daily/DATE.png
 *   node tools/daily.ts replace DATE RUNG                    another board, for a day that has not begun anywhere
 *   node tools/daily.ts measure FILE [--local]               writes down how long the players really took in the last half month
 *   node tools/daily.ts calibrate FILE                       moves the factors in src/data/calibration.json by that
 *
 * The date and the days before it decide what a day holds, so every machine makes the same file. A call of ensure or replace works
 * for 50 seconds (--seconds) on four threads (--threads) and ends with 2 when there is more to do. Then call it again: it goes on
 * where it was. A new day takes about a minute.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker, parentPort, workerData } from 'node:worker_threads'
import { crc32, deflateSync } from 'node:zlib'
import type { BoardFile } from '../src/data/boards.ts'
import { RUNGS, dateAt, dayNumber, hasBegun, pathOf, readDay, type DayBoard, type DayFile, type Rung } from '../src/data/days.ts'
import { decode } from '../src/engine/codec.ts'
import { orbit, type Symmetry } from '../src/engine/dig.ts'
import { nextStep } from '../src/engine/logic/grade.ts'
import { LADDER } from '../src/engine/logic/ladder.ts'
import { apply, isSolved, stateOf } from '../src/engine/logic/state.ts'
import { rng, type Rng } from '../src/engine/rng.ts'
import { SHAPES, type Shape, type ShapeKey } from '../src/engine/shape.ts'
import { fill, isUnique, solverFor } from '../src/engine/solver.ts'
import { measure } from './generate-worker.ts'
import { givensOf, isPlain, kinOf, likeness, topOf, usesOf } from './generate.ts'
import { judge } from './verify-boards.ts'

/** The number of this recipe. Raise it when days are made in another way from now on. */
export const RECIPE = 1
const ROOT = fileURLToPath(new URL('..', import.meta.url)), WORK = 'scratch/daily'
const at = (path: string): string => ROOT + path
/** Git may have changed the ends of the lines when it wrote the file. */
const read = (path: string): string => readFileSync(at(path), 'utf8').replaceAll('\r\n', '\n')
/** Written beside its place first: nobody ever finds half a file. */
function write(path: string, content: string | Uint8Array): void {
  mkdirSync(dirname(at(path)), { recursive: true })
  writeFileSync(at(`${path}.new`), content)
  renameSync(at(`${path}.new`), at(path))
}

// The figures -----------------------------------------------------------------------------------------------------------------

/** How much a cell wants to be a given. The board reaches from -1 to 1 both ways. */
type Field = (x: number, y: number) => number
/**
 * `half`: the figure is the same after half a turn. `side`: it is mirrored, left to right or up and down. `both`: it is mirrored
 * both ways. `quarter`: that, and it is the same after a quarter turn.
 */
interface Family { kind: 'half' | 'side' | 'both' | 'quarter'; draw(random: Rng): Field }

const { PI, abs, atan2, cos, hypot, max, min, sin } = Math
const wave = (turns: number): number => cos(2 * PI * turns)
const between = (random: Rng, low: number, high: number): number => low + (high - low) * random()
const oneOf = <T>(random: Rng, ...list: T[]): T => list[random.int(list.length)]!
/** The distance from the middle, where a ring is a diamond or a square and no circle. */
const DIAMOND: Field = (x, y) => 0.8 * (abs(x) + abs(y)), SQUARE: Field = (x, y) => max(abs(x), abs(y))

/**
 * A random choice of givens looks like noise, so each board gets a figure first. The cells that lie highest in its field stay
 * longest when the board is emptied. A family says what kind of figure it is, and chance how wide, how steep and where.
 */
export const FAMILIES: Readonly<Record<string, Family>> = {
  stripes: { kind: 'half', draw: r => { const a = between(r, 20, 70) * oneOf(r, 1, -1) * PI / 180, k = between(r, 0.9, 1.7), p = oneOf(r, 0, 0.5); return (x, y) => wave(k * (x * cos(a) + y * sin(a)) + p) } },
  spiral: { kind: 'half', draw: r => { const k = between(r, 0.6, 1.5) * oneOf(r, 1, -1), p = r(), far = oneOf(r, DIAMOND, hypot); return (x, y) => wave(atan2(y, x) / PI + k * far(x, y) + p) } },
  // It always lies: two that stand side by side read as a double S.
  snake: { kind: 'half', draw: r => { const k = between(r, 0.8, 1.2), bend = between(r, 0.25, 0.45) * oneOf(r, 1, -1), w = between(r, 2, 4), p = oneOf(r, 0, 0.5); return (x, y) => wave(k * y + bend * sin(w * x) + p) } },
  checker: { kind: 'half', draw: r => { const k = between(r, 0.4, 1.2), l = between(r, 0.4, 1.2), s = oneOf(r, 1, -1); return (x, y) => s * sin(2 * PI * k * x) * sin(2 * PI * l * y) } },
  leaf: { kind: 'half', draw: r => { const k = between(r, 0.6, 1), thin = between(r, 1.6, 2.4), s = oneOf(r, 1, -1), p = r(); return (x, y) => wave(k * hypot(x + s * y, thin * (x - s * y)) + p) } },
  ring: { kind: 'both', draw: r => { const k = between(r, 0.8, 1.4), p = r(), far = oneOf(r, DIAMOND, hypot, SQUARE); return (x, y) => wave(k * far(x, y) + p) } },
  star: { kind: 'both', draw: r => { const k = between(r, 0.6, 1.3), p = r(), s = oneOf(r, 1, -1), m = between(r, 0.5, 1); return (x, y) => s * cos(4 * atan2(y, x)) + m * wave(k * hypot(x, y) + p) } },
  lattice: { kind: 'both', draw: r => { const k = between(r, 0.6, 1.3), l = between(r, 0.6, 1.3), s = oneOf(r, 1, -1); return (x, y) => s * wave(k * x) * wave(l * y) } },
  cross: { kind: 'both', draw: r => { const edge = between(r, 0.55, 0.95), m = between(r, 0.5, 1); return (x, y) => -min(m * abs(abs(x) - abs(y)), abs(max(abs(x), abs(y)) - edge)) } },
  chevron: { kind: 'side', draw: r => { const k = between(r, 0.9, 1.4), s = between(r, 0.7, 1.4) * oneOf(r, 1, -1), p = r(); return (x, y) => wave(k * (y - s * abs(x)) + p) } },
  arches: { kind: 'side', draw: r => { const k = between(r, 0.9, 1.4), y0 = between(r, 0.6, 1.2) * oneOf(r, 1, -1), p = r(); return (x, y) => wave(k * hypot(x, y - y0) + p) } },
  vase: { kind: 'side', draw: r => { const k = between(r, 0.9, 1.4), bend = between(r, 0.2, 0.45), w = between(r, 2, 4), q = between(r, 0, 7), p = r(); return (x, y) => wave(k * abs(x) + bend * sin(w * y + q) + p) } },
  rays: { kind: 'side', draw: r => { const y0 = between(r, 0.9, 1.3) * oneOf(r, 1, -1), m = oneOf(r, 2, 3, 4), p = oneOf(r, 0, 0.5); return (x, y) => wave(1.3 * m * atan2(x, abs(y - y0)) / PI + p) } },
  rosette: { kind: 'quarter', draw: r => { const k = between(r, 0.6, 1.3), p = r(), s = oneOf(r, 1, -1), m = between(r, 0.8, 1.8); return (x, y) => s * cos(8 * atan2(y, x)) + m * wave(k * hypot(x, y) + p) } },
  crown: { kind: 'quarter', draw: r => { const k = between(r, 0.7, 1.3), p = r(), s = oneOf(r, 1, -1); return (x, y) => wave(k * max(abs(x), abs(y)) + p) + s * wave(0.8 * k * (abs(x) + abs(y)) + p) } },
}
const NAMES = Object.keys(FAMILIES)

/** Boards for these rungs are rare. Figures that move four cells at once hardly ever give one, and of the others only these do so in good time. */
const RARE: Readonly<Record<number, readonly string[]>> = {
  7: ['stripes', 'spiral', 'checker', 'leaf', 'chevron', 'vase'], 9: ['stripes', 'spiral', 'checker', 'leaf', 'chevron'], 10: NAMES.filter(name => ['half', 'side'].includes(FAMILIES[name]!.kind)),
}
/** A quarter turn needs square boxes. With its mirrors it moves eight cells at once, and only the first four rungs have boards enough for that. */
const suits = (name: string, { rung }: Rung): boolean => (RARE[rung]?.includes(name) ?? true) && (FAMILIES[name]!.kind !== 'quarter' || rung <= 4)
/** So many days a rung does not meet the same family again. */
const REST = 3
/** Those with the smallest choice choose first. */
const CHOOSERS = RUNGS.toSorted((a, b) => NAMES.filter(name => suits(name, a)).length - NAMES.filter(name => suits(name, b)).length)
const plans: string[][] = []
/** Which family draws for each rung: twelve different ones every day, and one with a quarter turn among them. */
export function familiesOn(day: number): readonly string[] {
  while (plans.length <= day) {
    const random = rng(`figures ${plans.length}`), before = plans.slice(-REST)
    let plan: string[]
    do {
      plan = []
      for (const rung of CHOOSERS) {
        const i = rung.rung - 1, free = NAMES.filter(name => suits(name, rung) && !plan.includes(name) && !before.some(other => other[i] === name))
        plan[i] = free[random.int(free.length)] ?? ''
      }
    } while (plan.includes('') || !plan.some(name => FAMILIES[name]!.kind === 'quarter'))
    plans.push(plan)
  }
  return plans[day]!
}
/**
 * The families of a day, with the symmetry that the file names. Six boards are the same after half a turn, and the mirrored ones are
 * so left to right and up and down in turn. What is mirrored both ways may count as any of these.
 */
export function figuresOn(day: number): { family: string; symmetry: Symmetry }[] {
  const plan = familiesOn(day)
  let turns = plan.filter(name => FAMILIES[name]!.kind === 'half').length, sides = day
  return plan.map(family => {
    const { kind } = FAMILIES[family]!
    if (kind === 'quarter') return { family, symmetry: 'quarter' }
    if (kind === 'half' || (kind === 'both' && turns++ < RUNGS.length / 2)) return { family, symmetry: 'turn' }
    return { family, symmetry: sides++ % 2 ? 'up-down' : 'left-right' }
  })
}

/**
 * No figure may read as a sign. One that is the same after a quarter turn, but has no mirror, can look like a hooked cross. And an
 * upright cross in the middle is one, with arms of two cells or more.
 */
export function isSign(givens: string): boolean {
  const n = Math.sqrt(givens.length), last = n - 1, has = (row: number, col: number): boolean => givens[row * n + col] !== '.'
  const isSame = (move: (row: number, col: number) => boolean): boolean => [...givens].every((sign, cell) => (sign !== '.') === move(Math.floor(cell / n), cell % n))
  if (isSame((row, col) => has(col, last - row)) && !isSame((row, col) => has(row, last - col))) return true
  // A board of an even size has two lines in its middle.
  const low = Math.floor(last / 2), high = last - low
  return [low, high].every(line => [low - 2, low - 1, high + 1, high + 2].every(i => has(i, line) && has(line, i))) && ![low - 1, high + 1].some(row => has(row, low - 1) || has(row, high + 1))
}

/** So large a part of their places two figures of one size may share within a day, and within so many days. */
const ALIKE = 0.7, AGAIN = 0.85, DAYS = 14
/** A figure as it stands, turned and mirrored: it stays the same one. */
function viewsOf(givens: string): string[] {
  const n = Math.sqrt(givens.length), from = (view: string, at: (row: number, col: number) => number): string => Array.from(view, (_, cell) => view[at(Math.floor(cell / n), cell % n)]).join(''), views: string[] = []
  for (let i = 0, view = givens; i < 4; i++, view = from(view, (row, col) => (n - 1 - col) * n + row)) views.push(view, from(view, (row, col) => row * n + n - 1 - col))
  return views
}
const looksLike = (a: string, b: string, most: number): boolean => a.length === b.length && viewsOf(a).some(view => likeness(view, b) > most)

/** Cells that are given or empty together, and how high they lie in the field. */
interface Group { cells: number[]; height: number }
/** All cells in groups, from the lowest to the highest. A little chance decides between cells of the same height. */
function groupsOf(shape: Shape, symmetries: readonly Symmetry[], field: Field, random: Rng): Group[] {
  const { n, size } = shape, seen = new Set<number>(), groups: Group[] = []
  for (let cell = 0; cell < size; cell++) {
    if (seen.has(cell)) continue
    const cells = [cell]
    for (const one of cells) for (const symmetry of symmetries) for (const other of orbit(shape, one, symmetry)) if (!cells.includes(other)) cells.push(other)
    for (const one of cells) seen.add(one)
    // Rounded, because the last digits of a cosine may differ from one machine to another.
    groups.push({ cells, height: Math.round(1e6 * (field((2 * (cell % n) - n + 1) / n, (2 * Math.floor(cell / n) - n + 1) / n) + random() / 20)) })
  }
  return groups.sort((a, b) => a.height - b.height)
}
/** The search for a second solution gives up after so many nodes, and the givens stay. */
const NODES = 4000
/** Empties the groups in their order as long as the solution stays the only one, down to `floor` givens. */
function carve(shape: Shape, solution: ArrayLike<number>, groups: readonly Group[], floor: number): Uint8Array {
  const grid = Uint8Array.from(solution)
  let givens = shape.size
  for (const { cells } of groups) {
    if (givens - cells.length < floor) continue
    for (const cell of cells) grid[cell] = 0
    if (isUnique(shape, grid, NODES)) givens -= cells.length
    else for (const cell of cells) grid[cell] = solution[cell]!
  }
  return grid
}
/** How clear the figure is: how often a given lies higher in the field than an empty cell. 1 is the pure figure, 0.5 is noise. */
export function clarityOf(groups: readonly Group[], grid: ArrayLike<number>): number {
  let above = 0, givens = 0, empty = 0
  for (const { cells } of groups) if (grid[cells[0]!]) { above += empty * cells.length; givens += cells.length } else empty += cells.length
  return above / (givens * empty)
}

// The tries -------------------------------------------------------------------------------------------------------------------

const PLAIN = LADDER.filter(({ id, uniqueness }) => !uniqueness && id !== 'forcing-chain')
/** Is there a way for whoever does not count on one solution? A forcing chain is none: no board of a day asks for one. */
function solvesPlainly({ givens }: BoardFile): boolean {
  const { shape, grid } = decode(givens)!, state = stateOf(shape, grid)
  for (let step = nextStep(state, Infinity, PLAIN); step; step = nextStep(state, Infinity, PLAIN)) apply(state, step)
  return isSolved(state)
}
/** What keeps a board from standing on a rung; nothing when it fits. The rules are those for the middle stages of the levels. */
export function misfits({ rung, tier, givens: [least, most], effort: [low, high] }: Rung, board: BoardFile): string[] {
  const count = givensOf(board), found: string[] = []
  if (board.tier !== tier) found.push(`is of tier ${board.tier}, not ${tier}`)
  if (!(board.effort >= low && board.effort <= high)) found.push(`has an effort of ${board.effort}, not ${low} to ${high}`)
  if (count < least || count > most) found.push(`has ${count} givens, not ${least} to ${most}`)
  if (rung >= 5 && usesOf(board) < 2) found.push('needs its hardest tier only once')
  if (rung >= 10 && !isPlain(board)) found.push('counts on one solution')
  if (board.techniques['forcing-chain']) found.push('needs a forcing chain')
  // This takes long, so it comes last.
  if (!found.length && !isPlain(board) && !solvesPlainly(board)) found.push('needs a forcing chain, or counts on one solution')
  return found
}

/** `kin` is the mark of the board: all its copies have the same one, see kinOf. */
export interface Found { board: DayBoard; kin: string; score: number }
/** What so many tries brought: how many boards fitted, and the best of them, best first. */
export interface Chunk { hits: number; best: Found[] }
/** For each rung the tries in a chunk, two seconds of work at most, and how many boards that fit are compared before one is taken. */
const WORK_OF: readonly (readonly [tries: number, enough: number])[] = [[400, 12], [1500, 12], [1500, 12], [1500, 12], [1500, 12], [1500, 12], [1500, 12], [1200, 12], [1200, 6], [800, 12], [300, 12], [80, 12]]
/** So many are kept of a chunk, each with another figure, for the case that the best one cannot be taken. */
const KEPT = 6
/** A board that takes the solver more nodes than this would open slowly on a phone. */
const SLOW = 2000
/** The technique of the day goes before a figure that is only a little clearer, or the most frequent one would come every day. */
const THEME = 0.08

/** One chunk of tries for a rung of a day. Every try has a seed of its own, so it does not matter who makes it, and when. */
export function look(date: string, rung: number, chunk: number): Chunk {
  const plan = RUNGS[rung - 1]!, shape = SHAPES[plan.shape], day = dayNumber(date), { family, symmetry } = figuresOn(day)[rung - 1]!, { kind, draw } = FAMILIES[family]!
  const rungs = LADDER.filter(({ id, uniqueness }) => id !== 'forcing-chain' && (rung < 10 || !uniqueness)), own = rungs.filter(({ tier }) => tier === plan.tier)
  const hardest = max(...rungs.filter(({ tier }) => tier <= plan.tier).map(({ rating }) => rating)), theme = own[(day + rung) % own.length]!.id
  const [tries] = WORK_OF[rung - 1]!, found: Found[] = []
  for (let i = chunk * tries; i < (chunk + 1) * tries; i++) {
    const random = rng(`${date} ${rung} ${i}`), drawn = draw(random), field: Field = symmetry === 'up-down' ? (x, y) => drawn(y, x) : drawn
    const groups = groupsOf(shape, kind === 'both' ? ['left-right', 'up-down'] : kind === 'quarter' ? ['quarter', 'left-right'] : [symmetry], field, random), [least, most] = plan.givens
    const grid = carve(shape, fill(shape, random), groups, least + random.int(Math.floor((most - least) / 2) + 1)), { solution, nodes } = solverFor(shape)(grid)
    // Measuring takes long, and most boards need none. One node: singles alone solve it, and it belongs to rung 1.
    if (nodes > SLOW || (nodes === 1 && rung > 1) || grid.filter(Boolean).length > most) continue
    const board = measure(shape, grid, symmetry, hardest)
    if (!board || misfits(plan, board).length || isSign(board.givens)) continue
    found.push({ board: { rung, shape: plan.shape, ...board }, kin: kinOf(shape, solution!), score: Math.round(1e4 * (clarityOf(groups, grid) + (topOf(board) === theme ? THEME : 0))) / 1e4 })
  }
  const best: Found[] = []
  for (const one of found.sort((a, b) => b.score - a.score)) if (best.length < KEPT && !best.some(({ board }) => looksLike(board.givens, one.board.givens, AGAIN))) best.push(one)
  return { hits: found.length, best }
}

/**
 * The best board of a rung, or null as long as there are too few tries. It counts the chunks from the first one up to a gap, or
 * until enough boards have been found, and looks at none beyond that. So the answer is the same however many work at it.
 */
export function bestOf(rung: number, done: ReadonlyMap<number, Chunk>, isFree: (found: Found) => boolean): Found | null {
  const [, enough] = WORK_OF[rung - 1]!, free: Found[] = []
  let hits = 0
  for (let i = 0; done.has(i); i++) {
    const chunk = done.get(i)!
    hits += chunk.hits
    free.push(...chunk.best.filter(isFree))
    if (hits >= enough && free.length) return free.sort((a, b) => b.score - a.score)[0]!
  }
  return null
}

// The stock -------------------------------------------------------------------------------------------------------------------

/** A board that somebody has looked at and put aside. It never comes back. */
export interface Refused { date: string; rung: number; givens: string }
const REFUSED = 'daily/refused.json', OTHERS = [REFUSED, 'daily/README.md']
const readRefused = (): Refused[] => (existsSync(at(REFUSED)) ? JSON.parse(read(REFUSED)) as Refused[] : [])

const lines = (list: readonly unknown[]): string => `[\n${list.map(one => JSON.stringify(one)).join(',\n')}\n]`
/** One board to a line, so that a change can be seen. */
export const textOf = ({ date, made, boards }: DayFile): string => `{"date":"${date}","made":${made},"boards":${lines(boards.map(
  ({ rung, shape, givens, symmetry, rating, tier, effort, techniques }) => ({ rung, shape, givens, symmetry, rating, tier, effort, techniques })))}}\n`

/** All files of the days by their path. */
export function readStock(): Map<string, string> {
  if (!existsSync(at('daily'))) return new Map()
  const names = readdirSync(at('daily'), { recursive: true, withFileTypes: true }).filter(file => file.isFile()).map(({ parentPath, name }) => `${parentPath}/${name}`.replaceAll('\\', '/').slice(at('').replaceAll('\\', '/').length))
  return new Map(names.filter(name => !OTHERS.includes(name)).sort().map(name => [name, read(name)]))
}
/** The mark of a board: all its copies have the same one, see kinOf. */
const markOf = (givens: string): string => { const { shape, grid } = decode(givens)!; return kinOf(shape, solverFor(shape)(grid).solution!) }
/** The marks of the boards of the campaign, with their ids. */
export function readMarks(): Map<string, string> {
  const { levels } = JSON.parse(read('src/data/boards/campaign.json')) as { levels: { stages: (BoardFile & { id: string })[] }[] }
  return new Map(levels.flatMap(({ stages }) => stages.map(({ id, givens }): [string, string] => [markOf(givens), id])))
}
/** The boards of the days around a day, where no figure may come back. */
const around = (days: ReadonlyMap<string, readonly DayBoard[]>, date: string): { date: string; rung: number; givens: string }[] =>
  [...days].flatMap(([other, boards]) => (abs(dayNumber(other) - dayNumber(date)) <= DAYS ? boards.map(({ rung, givens }) => ({ date: other, rung, givens })) : []))

/** The name of a file in git: it tells whether two contents are the same. */
export const blobOf = (text: string): string => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex')
/** The files of the days in a commit, by their path, or null when there is no such commit. */
export function readCommitted(base: string, root = ROOT): Map<string, string> | null {
  const { status, stdout } = spawnSync('git', ['ls-tree', '-r', '-z', '--full-tree', base, '--', 'daily/'], { cwd: root, encoding: 'utf8' })
  return status === 0 ? new Map(stdout.split('\0').filter(Boolean).map((line): [string, string] => { const [entry = '', path = ''] = line.split('\t'); return [path, entry.split(' ')[2]!] }).filter(([path]) => !OTHERS.includes(path))) : null
}

/** Everything that the check has to know beside the files themselves. */
export interface World {
  now: number
  /** The files as the players have them; null when nothing is known of that. */
  committed: ReadonlyMap<string, string> | null
  /** Marks of all other boards of the game, with their names. */
  marks: ReadonlyMap<string, string>
  refused: readonly Refused[]
  /** Prove the days that have begun in full as well. */
  all?: boolean
}
/** The twelve boards of a day beside one another. */
export function dayFaults(boards: readonly DayBoard[]): string[] {
  const faults: string[] = [], kinds = (['turn', 'left-right', 'up-down', 'quarter'] as const).map(kind => boards.filter(({ symmetry }) => symmetry === kind).length), [turns = 0, ...others] = kinds
  if (turns < 5 || turns > 7 || others.some(count => !count)) faults.push(`its figures are ${kinds.join(', ')}`)
  boards.forEach((board, i) => {
    if (i && board.effort <= boards[i - 1]!.effort) faults.push(`rung ${i + 1} asks for no more than rung ${i}`)
    if (isSign(board.givens)) faults.push(`the figure of rung ${i + 1} reads as a sign`)
    boards.slice(0, i).forEach((other, j) => { if (looksLike(board.givens, other.givens, ALIKE)) faults.push(`rung ${i + 1} looks like rung ${j + 1}`) })
  })
  return faults
}
/**
 * Everything that is wrong with the stock. A day that has begun must be as it is committed. Its boards were proved when they came,
 * and after a later change of the ladder they may measure differently, but they must stay. So of these only the solutions are worked
 * out again, unless `all` asks for more.
 */
export function faultsOf(files: ReadonlyMap<string, string>, { now, committed, marks, refused, all }: World): { faults: string[]; proved: number } {
  const faults: string[] = [], known = new Map(marks), dates: string[] = [], days = new Map<string, readonly DayBoard[]>()
  let proved = 0
  for (const [path, text] of files) {
    const date = path.slice(-15, -5), before = committed?.get(path)
    if (!(dayNumber(date) >= 0) || path !== pathOf(date)) { faults.push(`${path} does not belong here`); continue }
    dates.push(date)
    let boards: DayBoard[]
    try {
      const day = readDay(JSON.parse(text), date)
      boards = day.boards
      if (textOf(day) !== text || !(Number.isInteger(day.made) && day.made > 0 && day.made <= RECIPE)) faults.push(`${date}: is not written as this tool writes it`)
    } catch { faults.push(`${date}: cannot be read`); continue }

    const isKept = before === blobOf(text)
    if (committed?.size && hasBegun(date, now) && !isKept) faults.push(`${date}: ${before ? 'has begun, and its file is not the committed one' : 'had begun before it got a file; it keeps the boards of an earlier day'}`)
    if (all || !isKept || !hasBegun(date, now)) {
      proved++
      for (const { rung, shape, ...board } of boards) faults.push(...(shape === RUNGS[rung - 1]!.shape ? [...judge(shape, board).faults, ...misfits(RUNGS[rung - 1]!, board)] : ['is of the wrong size']).map(fault => `${date} rung ${rung}: ${fault}`))
      faults.push(...dayFaults(boards).map(fault => `${date}: ${fault}`))
      const near = around(days, date)
      for (const { rung, givens } of boards) for (const other of near) if (looksLike(givens, other.givens, AGAIN)) faults.push(`${date} rung ${rung}: looks like ${other.date} rung ${other.rung}`)
    }
    days.set(date, boards)
    for (const { rung, givens } of boards) {
      const { shape, grid } = decode(givens)!, { count, solution } = solverFor(shape)(grid), id = `${date} rung ${rung}`
      if (count !== 1) { faults.push(`${id}: has not one solution`); continue }
      const mark = kinOf(shape, solution!), first = known.get(mark)
      if (first) faults.push(`${id}: has the solution of ${first}`); else known.set(mark, id)
      if (refused.some(other => other.givens === givens)) faults.push(`${id}: has been refused`)
    }
  }
  for (const path of committed?.keys() ?? []) if (!files.has(path) && hasBegun(path.slice(-15, -5), now)) faults.push(`${path.slice(-15, -5)}: has begun, and its file is gone`)
  const there = new Set(dates), last = max(...dates.map(dayNumber))
  for (let n = 0; n <= last; n++) { const date = dateAt(n); if (!there.has(date) && !(committed?.size && hasBegun(date, now))) faults.push(`${date}: is missing`) }
  return { faults: [...new Set(faults)], proved }
}

/** One line about the stock. `today` is the day in UTC. */
export function statusOf(dates: readonly string[], today: string): string {
  if (!dates.length) return 'no day in stock'
  const there = new Set(dates), first = dayNumber(dates[0]!), last = dayNumber(dates.at(-1)!), missing = Array.from({ length: last - first + 1 }, (_, i) => dateAt(first + i)).filter(date => !there.has(date))
  const ahead = max(0, dayNumber(missing.find(date => date >= today) ?? dateAt(last + 1)) - 1 - dayNumber(today))
  return `${dates.length} days in stock, ${dates[0]} to ${dates.at(-1)}, ${ahead} ahead of ${today}${missing.length ? `; without a file: ${missing.join(', ')}` : ''}`
}

// Making days -----------------------------------------------------------------------------------------------------------------

/** What the tries were made with. After a change of the maker or of the ladder the old ones are of no use. */
function keyOf(): string {
  const engine = ['src/engine', 'src/engine/logic'].flatMap(folder => readdirSync(at(folder)).filter(name => name.endsWith('.ts')).sort().map(name => `${folder}/${name}`))
  return createHash('sha256').update(['tools/daily.ts', 'tools/generate.ts', 'tools/generate-worker.ts', 'src/data/days.ts', ...engine].map(read).join()).digest('hex').slice(0, 12)
}
interface Note extends Chunk { key: string; rung: number; chunk: number }
const notesOf = (date: string): string => `${WORK}/${date}.jsonl`
/** The chunks of a day that earlier calls have finished, for each rung. */
function readNotes(date: string, key: string): Map<number, Chunk>[] {
  const done = RUNGS.map(() => new Map<number, Chunk>())
  if (existsSync(at(notesOf(date)))) for (const line of read(notesOf(date)).split('\n')) {
    // The last line can be cut when a call was stopped.
    try { const note = JSON.parse(line) as Note; if (note.key === key) done[note.rung - 1]!.set(note.chunk, { hits: note.hits, best: note.best }) } catch { /* not a whole line */ }
  }
  return done
}

/** A day to be made. `kept`: the boards that stay as they are. */
export interface Job { date: string; kept: readonly (DayBoard | null)[] }
/** The twelve boards of a day as far as the tries go. `near`: the givens of the days around it. A board that was refused does not come back with other digits either. */
export function assemble({ date, kept }: Job, done: readonly ReadonlyMap<number, Chunk>[], marks: ReadonlyMap<string, string>, refused: readonly Refused[], near: readonly string[]): (DayBoard | null)[] {
  const boards = [...kept], gone = [...near, ...refused.filter(old => old.date === date).map(({ givens }) => givens)]
  RUNGS.forEach(({ rung }, i) => {
    boards[i] ??= bestOf(rung, done[i]!, ({ board: { givens }, kin }) => !marks.has(kin) && !refused.some(old => old.givens === givens)
      && !boards.some(other => other && looksLike(other.givens, givens, ALIKE)) && !gone.some(other => looksLike(other, givens, AGAIN)))?.board ?? null
  })
  return boards
}

const THREAD = 'daily: tries'
interface Task { date: string; rung: number; chunk: number }
/** Makes days, one after the other, and hands each on when it is whole. Returns those that are still missing when the time is up. */
async function make(jobs: readonly Job[], seconds: number, threads: number, finish: (date: string, boards: DayBoard[]) => void): Promise<string[]> {
  const until = performance.now() + seconds * 1000, key = keyOf(), marks = readMarks(), refused = readRefused(), left = [...jobs], days = new Map<string, readonly DayBoard[]>()
  const keep = (date: string, boards: readonly DayBoard[]): void => { days.set(date, boards); for (const { givens } of boards) marks.set(markOf(givens), date) }
  for (const [path, text] of readStock()) if (!jobs.some(({ date }) => pathOf(date) === path)) { const { date, boards } = JSON.parse(text) as DayFile; keep(date, boards) }
  const work = new Map(jobs.map(({ date }) => [date, { done: readNotes(date, key), asked: RUNGS.map(() => new Set<number>()) }]))
  mkdirSync(at(WORK), { recursive: true })

  /** The next chunk of the first day that is not whole: for the rung on which the fewest are at work, and of equals for the hardest. */
  function next(): Task | null {
    for (let job = left[0]; job; job = left[0]) {
      const { date } = job, { done, asked } = work.get(date)!, boards = assemble(job, done, marks, refused, around(days, date).map(({ givens }) => givens)), open = RUNGS.filter((_, i) => !boards[i]).reverse()
      if (!open.length) {
        keep(date, boards as DayBoard[])
        finish(date, boards as DayBoard[])
        left.shift()
        continue
      }
      if (performance.now() >= until) return null
      const busy = (rung: number): number => asked[rung - 1]!.size, { rung } = open.reduce((best, other) => (busy(other.rung) < busy(best.rung) ? other : best))
      let chunk = 0
      while (done[rung - 1]!.has(chunk) || asked[rung - 1]!.has(chunk)) chunk++
      asked[rung - 1]!.add(chunk)
      return { date, rung, chunk }
    }
    return null
  }
  await Promise.all(Array.from({ length: threads }, async () => {
    const thread = new Worker(new URL(import.meta.url), { workerData: THREAD })
    try {
      for (let task = next(); task; task = next()) {
        const { date, rung, chunk } = task
        thread.postMessage(task)
        const [answer] = await once(thread, 'message') as [Chunk]
        appendFileSync(at(notesOf(date)), `${JSON.stringify({ key, rung, chunk, ...answer } satisfies Note)}\n`)
        work.get(date)!.done[rung - 1]!.set(chunk, answer)
        work.get(date)!.asked[rung - 1]!.delete(chunk)
      }
    } finally { await thread.terminate() }
  }))
  next()
  return left.map(({ date }) => date)
}
const effortsOf = (boards: readonly DayBoard[]): string => boards.map(({ effort }) => effort).join(' ')

async function ensure(ahead: number, from: string | undefined, seconds: number, threads: number): Promise<void> {
  const now = Date.now(), today = dayNumber(new Date(now).toISOString().slice(0, 10)), committed = readCommitted('origin/main')
  const days = Array.from({ length: max(0, today + ahead + 1) }, (_, i) => dateAt(i)), begun = days.filter(date => hasBegun(date, now))
  if (from && !(dayNumber(from) >= 0)) throw new Error(`${from} is no day with boards`)
  // A day that began without a file is played with the boards of an earlier day, and keeps them. Only before the first release the past can still be filled.
  const isLate = (date: string): boolean => begun.includes(date) && (!from || Boolean(committed?.size))
  const open = days.filter(date => date >= (from ?? '') && !existsSync(at(pathOf(date)))), missing = open.filter(date => !isLate(date))
  if (from && missing.length < open.length) console.log(`These days began without a file and keep the boards of an earlier day: ${open.filter(isLate).join(', ')}`)
  // Nobody needs the tries of a day that can no longer be changed.
  for (const date of begun) if (!missing.includes(date)) rmSync(at(notesOf(date)), { force: true })
  const left = missing.length ? await make(missing.map(date => ({ date, kept: RUNGS.map(() => null) })), seconds, threads, (date, boards) => {
    write(pathOf(date), textOf({ date, made: RECIPE, boards }))
    console.log(`${date} is made: ${effortsOf(boards)}`)
  }) : []
  console.log(left.length ? `Still missing: ${left.length}, from ${left[0]} on. Call this again` : `Nothing is missing up to ${days.at(-1)}`)
  if (left.length) process.exitCode = 2
}

/** Another board for one rung. The other eleven stay as they are, and the old board never comes back. */
async function replace(date: string, rung: number, seconds: number, threads: number): Promise<void> {
  if (!(dayNumber(date) >= 0) || !RUNGS[rung - 1]) throw new Error('replace takes a day and a rung from 1 to 12')
  if (hasBegun(date)) throw new Error(`${date} has begun: its boards never change`)
  if (!existsSync(at(pathOf(date)))) throw new Error(`${date} has no file yet`)
  const { boards } = readDay(JSON.parse(read(pathOf(date))), date), old = boards[rung - 1]!, refused = readRefused()
  if (!refused.some(({ givens }) => givens === old.givens)) refused.push({ date, rung, givens: old.givens })
  // The list goes first: if this call is stopped here, the check finds the old board on it.
  write(REFUSED, `${lines(refused)}\n`)
  const left = await make([{ date, kept: boards.map(board => (board === old ? null : board)) }], seconds, threads, (_, fresh) => {
    write(pathOf(date), textOf({ date, made: RECIPE, boards: fresh }))
    console.log(`${date} rung ${rung}: ${old.effort} went, ${fresh[rung - 1]!.effort} came`)
    // The game keeps today and the next two days on the device, so that they can be played without a network.
    if (hasBegun(dateAt(dayNumber(date) - 2))) console.log('Some devices may hold the old board already. Better replace a board more than two days ahead')
  })
  if (left.length) { console.log(`There is no other board for rung ${rung} yet: call this again`); process.exitCode = 2 }
}

// The picture -----------------------------------------------------------------------------------------------------------------

/** The signs for the picture: seven rows of five points, each row a digit of base 32. */
const FONT: Readonly<Record<string, string>> = {
  0: 'ehjnphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'sihhhis', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '722222c', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh',
  N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv', '.': '00000cc', '-': '000v000',
}
/** Boards side by side as a PNG in shades of grey: givens are dark, so that the figure can be seen from afar. */
export function pictureOf(boards: readonly { label: string; shape: ShapeKey; givens: string }[], across = 4): Buffer {
  const side = 360, gap = 24, head = 26, width = across * (side + gap) + gap, height = Math.ceil(boards.length / across) * (side + head + gap) + gap, points = new Uint8Array(width * height).fill(255)
  const box = (x: number, y: number, w: number, h: number, shade: number): void => { for (let row = y; row < y + h; row++) points.fill(shade, row * width + x, row * width + x + w) }
  const text = (words: string, x: number, y: number, size: number, shade: number): void => [...words.toUpperCase()].forEach((sign, i) => [...FONT[sign] ?? ''].forEach((row, r) => {
    for (let c = 0; c < 5; c++) if (Number.parseInt(row, 32) >> (4 - c) & 1) box(x + (6 * i + c) * size, y + r * size, size, size, shade)
  }))
  boards.forEach(({ label, shape, givens }, i) => {
    const { n, r, c } = SHAPES[shape], cell = side / n, size = cell >= 30 ? 3 : 2, left = gap + i % across * (side + gap), top = gap + Math.floor(i / across) * (side + head + gap) + head
    text(label, left, top - head, 2, 0)
    ;[...givens].forEach((sign, at) => {
      const x = left + at % n * cell, y = top + Math.floor(at / n) * cell
      box(x, y, cell, cell, sign === '.' ? 244 : 30)
      if (sign !== '.') text(sign, x + (cell - 5 * size >> 1), y + (cell - 7 * size >> 1), size, 235)
    })
    for (let k = 0; k <= n; k++) { box(left + min(side - 1, k * cell), top, 1, side, k % c ? 214 : 120); box(left, top + min(side - 1, k * cell), side, 1, k % r ? 214 : 120) }
  })

  const chunk = (name: string, data: Uint8Array): Buffer => {
    const out = Buffer.alloc(data.length + 12)
    out.writeUInt32BE(data.length)
    out.write(name, 4, 'latin1')
    out.set(data, 8)
    out.writeUInt32BE(crc32(out.subarray(4, -4)), data.length + 8)
    return out
  }
  const size = Buffer.alloc(13), rows = Buffer.alloc((width + 1) * height)
  size.writeUInt32BE(width); size.writeUInt32BE(height, 4); size[8] = 8
  for (let y = 0; y < height; y++) rows.set(points.subarray(y * width, (y + 1) * width), y * (width + 1) + 1)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', size), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

function show(date: string): void {
  if (!existsSync(at(pathOf(date)))) throw new Error(`${date} has no file`)
  const { made, boards } = readDay(JSON.parse(read(pathOf(date))), date), figures = made === RECIPE ? figuresOn(dayNumber(date)) : [], target = `${WORK}/${date}.png`
  write(target, pictureOf(boards.map(board => ({ ...board, label: `${board.rung}  ${board.effort}  ${topOf(board)}` }))))
  for (const board of boards) console.log(`${String(board.rung).padStart(2)}  ${(figures[board.rung - 1]?.family ?? '').padEnd(9)} ${board.symmetry.padEnd(10)} ${givensOf(board)} givens, tier ${board.tier}, effort ${board.effort}, ${topOf(board)}`)
  console.log(target)
}

// The calibration -------------------------------------------------------------------------------------------------------------

/**
 * How much longer than its par people really need for a board, by size and tier, as `9-5`. A group that is not named has 1. `day` is
 * the last day whose runs have been counted.
 */
export interface Calibration { day: string | null; factors: { [group: string]: number } }
/** `median`: of the time taken divided by par, with par as the formula gives it, without a factor. `slips`: wrong digits for each cell to fill. */
export interface Sum { size: number; tier: number; runs: number; median: number; slips: number }
const RUNS = 30, STEP = 0.05, STRIDE = 0.25, LEAST = 0.5, MOST = 2
/** The sums in a file. Anything else in it is refused, so no name can come in this way. */
export function readSums(value: unknown): { day: string; groups: Sum[] } {
  const { day, groups, ...rest } = value as { day: string; groups: Sum[] }, keys = ['median', 'runs', 'size', 'slips', 'tier'], isNumber = (one: unknown, low: number, high: number): boolean => typeof one === 'number' && one >= low && one <= high
  if (Object.keys(rest).length || !(dayNumber(day) >= 0) || !Array.isArray(groups)) throw new Error('The file has to hold a day and its groups, and nothing else')
  groups.forEach((group, i) => {
    const { size, tier, runs, median, slips } = group
    const isRight = Object.keys(group).sort().join() === keys.join() && String(size) in SHAPES && Number.isInteger(tier) && isNumber(tier, 1, 9) && Number.isInteger(runs) && isNumber(runs, 0, 1e9) && isNumber(median, 0, 1e6) && isNumber(slips, 0, 1e3)
    if (!isRight || groups.findIndex(other => other.size === size && other.tier === tier) !== i) throw new Error(`Group ${i + 1} is not a size, a tier, a number of runs, a median and a share of slips, once for each size and tier`)
  })
  return { day, groups }
}
/** So many days are looked at: from one event to the next one, which are at most 16 days apart. */
const DAY = 86_400_000, SPAN = 16
/**
 * The question to the database: what the runs of this day and of the fifteen before it come to. Only the first run on a board counts, one
 * without hints, and only for players whom the others see in the ranking. The database works out the sums itself, so no name and no
 * single run leaves it. Par is that of src/game/score.ts without a factor.
 */
export function sumsUpTo(day: string): string {
  const until = Date.parse(`${day}T00:00:00Z`) + DAY, from = until - SPAN * DAY
  // Player by player: so the index finds these days, and the runs of all the years are not read.
  return `WITH one AS (
    SELECT r.size, r.tier, 1.0 * r.slips / r.empty AS slips, r.elapsed / (1000 * round(360 * pow(r.effort / 65.0, 0.6))) AS ratio
    FROM players p LEFT JOIN faces f ON f.player_id = p.id CROSS JOIN runs r INDEXED BY runs_by_time ON r.player_id = p.id AND r.at >= ${from} AND r.at < ${until}
    WHERE ifnull(f.shown, 1) = 1 AND r.nth = 1 AND r.parts ->> 'again' = 1 AND r.parts ->> 'hints' = 1
  ), sorted AS (
    SELECT size, tier, slips, ratio, row_number() OVER (PARTITION BY size, tier ORDER BY ratio) AS place, count(*) OVER (PARTITION BY size, tier) AS runs FROM one
  )
  SELECT size, tier, runs, round(avg(CASE WHEN place IN ((runs + 1) / 2, runs / 2 + 1) THEN ratio END), 4) AS median, round(avg(slips), 4) AS slips
  FROM sorted WHERE runs >= ${RUNS} GROUP BY size, tier ORDER BY size, tier`.replace(/\s+/g, ' ')
}
/** Asks for the sums up to yesterday, the last day that is over in UTC, and writes the file that `calibrate` reads. It changes nothing in the database. */
function measureInto(file: string, local: boolean): void {
  const day = dateAt(dayNumber(new Date().toISOString().slice(0, 10)) - 1)
  if (!file) throw new Error('measure takes the name of the file to write')
  if (!(dayNumber(day) >= 0)) throw new Error('No day with boards is over yet')
  const { status, stdout, stderr } = spawnSync(process.execPath, [at('node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'ag-sudoku', local ? '--local' : '--remote', '--json', '--command', sumsUpTo(day)], { cwd: ROOT, encoding: 'utf8' })
  if (status !== 0) throw new Error(`The database has not answered: ${(stderr || stdout).trim().slice(-500)}`)
  const [answer] = JSON.parse(stdout) as [{ results: Sum[] }], sums = readSums({ day, groups: answer.results })
  writeFileSync(file, `${JSON.stringify(sums, null, 2)}\n`)
  console.log(`${sums.groups.reduce((all, { runs }) => all + runs, 0)} runs in ${sums.groups.length} groups, ${SPAN} days up to ${day}`)
}
/**
 * The factors after the next measurement: each moves towards the median of its group, by five percent for each day since the last one and
 * by a quarter at most. The first measurement stands for half a month.
 */
export function calibrate(before: Calibration, { day, groups }: { day: string; groups: readonly Sum[] }): Calibration {
  if (before.day !== null && day <= before.day) return before
  const factors = { ...before.factors }, step = min(STRIDE, STEP * (before.day === null ? SPAN : dayNumber(day) - dayNumber(before.day)))
  for (const { size, tier, runs, median } of groups) {
    if (runs < RUNS) continue
    const old = factors[`${size}-${tier}`] ?? 1, aim = min(MOST, max(LEAST, median)), next = min(old * (1 + step), max(old * (1 - step), aim))
    // Rounded towards the old one, or a step could be a little larger than allowed.
    factors[`${size}-${tier}`] = (next > old ? Math.floor(next * 1e4 + 1e-6) : Math.ceil(next * 1e4 - 1e-6)) / 1e4
  }
  return { day, factors: Object.fromEntries(Object.entries(factors).filter(([, factor]) => factor !== 1).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))) }
}

function calibrateBy(file: string): void {
  const path = 'src/data/calibration.json', before = JSON.parse(read(path)) as Calibration, sums = readSums(JSON.parse(readFileSync(file, 'utf8')))
  if (!hasBegun(sums.day)) throw new Error(`${sums.day} has not come yet`)
  const after = calibrate(before, sums), of = ({ factors }: Calibration, { size, tier }: Sum): number => factors[`${size}-${tier}`] ?? 1
  for (const sum of sums.groups) console.log(`${sum.size} x ${sum.size}, tier ${sum.tier}: ${sum.runs} runs, median ${sum.median}, slips ${sum.slips}, factor ${of(before, sum)}${of(after, sum) === of(before, sum) ? ' stays' : ` to ${of(after, sum)}`}`)
  if (after === before) { console.log(`The runs up to ${before.day} have been counted already: nothing moves`); return }
  if (JSON.stringify(after.factors) === JSON.stringify(before.factors)) { console.log('Nothing moves'); return }
  write(path, `${JSON.stringify(after, null, 2)}\n`)
}

// The command line ------------------------------------------------------------------------------------------------------------

function check(base: string | undefined, all: boolean): void {
  const started = performance.now(), committed = readCommitted(base ?? 'origin/main'), stock = readStock()
  if (base && !committed) throw new Error(`There is no commit ${base}`)
  const { faults, proved } = faultsOf(stock, { now: Date.now(), committed, marks: readMarks(), refused: readRefused(), all })
  for (const fault of faults) console.log(`FAULT ${fault}`)
  if (!committed) console.log('There is no origin/main here, so nobody can tell whether a day that has begun was changed')
  console.log(`Days: ${stock.size}, proved in full: ${proved}, faults: ${faults.length}, ${((performance.now() - started) / 1000).toFixed(1)} s`)
  if (faults.length) process.exitCode = 1
}

if (workerData === THREAD) parentPort!.on('message', ({ date, rung, chunk }: Task) => parentPort!.postMessage(look(date, rung, chunk)))
else if (import.meta.main) try {
  const text = (preset?: string) => ({ type: 'string' as const, ...(preset && { default: preset }) }), args = process.argv.slice(2)
  const { positionals: [command, first = '', second = ''], values } = parseArgs({ args, allowPositionals: true, options: { ahead: text('14'), from: text(), base: text(), seconds: text('50'), threads: text('4'), all: { type: 'boolean' }, local: { type: 'boolean' }, here: { type: 'boolean' } } })
  const number = (name: 'ahead' | 'seconds' | 'threads'): number => { const value = Number(values[name]); if (!Number.isInteger(value)) throw new Error(`--${name} takes a whole number`); return value }
  const seconds = number('seconds'), threads = max(1, min(4, number('threads')))
  if (['ensure', 'replace', 'check'].includes(command!) && !values.here) {
    // Heavy work: once more by way of safe-run, which keeps to the sound cores and to a low priority.
    process.exitCode = spawnSync(process.execPath, [at('tools/safe-run.mjs'), at('tools/daily.ts'), ...args, '--here'], { stdio: 'inherit' }).status ?? 1
  } else if (command === 'status') console.log(statusOf([...readStock().keys()].map(path => path.slice(-15, -5)), new Date().toISOString().slice(0, 10)))
  else if (command === 'ensure') await ensure(number('ahead'), values.from, seconds, threads)
  else if (command === 'check') check(values.base, Boolean(values.all))
  else if (command === 'show') show(first)
  else if (command === 'replace') await replace(first, Number(second), seconds, threads)
  else if (command === 'measure') measureInto(first, Boolean(values.local))
  else if (command === 'calibrate') calibrateBy(first)
  else throw new Error('status | ensure [--ahead 14] [--from DATE] | check [--base COMMIT] [--all] | show DATE | replace DATE RUNG | measure FILE [--local] | calibrate FILE')
} catch (error) {
  console.log((error as Error).message)
  process.exitCode = 1
}
