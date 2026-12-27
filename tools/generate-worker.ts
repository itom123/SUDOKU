/**
 * Looks for boards that the plan in tools/generate.ts can use, and prints each as a line of JSON; the last line says how many
 * boards it made. tools/generate.ts starts some of these at a time.
 *
 *   node tools/safe-run.mjs tools/generate-worker.ts <shape or stage> <seconds> <seed>
 */
import { decode, encode } from '../src/engine/codec.ts'
import { dig, orbit, type Symmetry } from '../src/engine/dig.ts'
import { grade, nextStep } from '../src/engine/logic/grade.ts'
import { LADDER } from '../src/engine/logic/ladder.ts'
import { apply, isSolved, stateOf } from '../src/engine/logic/state.ts'
import { rng, type Rng } from '../src/engine/rng.ts'
import { SHAPES, type Shape, type ShapeKey } from '../src/engine/shape.ts'
import { fill, isUnique, solverFor } from '../src/engine/solver.ts'
import type { BoardFile } from '../src/data/boards.ts'
import { PLACES, fits, givensOf, isPlain, isSquare, kinOf, readPool, usesOf, type Place, type Span } from './generate.ts'

/** Random boards take their figure from this list. A quarter turn often ends with too many givens, so it has more turns. */
const figuresOf = (shape: ShapeKey): Symmetry[] => (isSquare(shape) ? ['turn', 'turn', 'turn', 'left-right', 'up-down', 'quarter', 'quarter'] : ['turn', 'turn', 'left-right', 'up-down'])
const pick = <T>(list: readonly T[], random: Rng): T => list[random.int(list.length)]!
/** The search for a second solution gives up after so many nodes, and the givens stay. */
const NODES = 4000
/** A board that takes the solver more nodes than this would open slowly on a phone. */
const SLOW = 2000

/** A board as the files keep it; null when no rung up to `most` leads to its end. */
export function measure(shape: Shape, givens: ArrayLike<number>, symmetry: Symmetry, most = Infinity): BoardFile | null {
  const { solved, rating, tier, effort, counts } = grade(shape, givens, { stopAbove: most })
  if (!solved) return null
  // From easy to hard, whatever came first on the way.
  const techniques = Object.fromEntries(LADDER.filter(({ id }) => counts[id]).map(({ id }) => [id, counts[id]!])) as BoardFile['techniques']
  return { givens: encode(givens), rating, tier, effort, symmetry, techniques }
}

const PLAIN = LADDER.filter(({ uniqueness }) => !uniqueness)
/** Does the ladder come to the end without the rungs that count on one solution? */
export function solvesPlain(shape: Shape, givens: ArrayLike<number>): boolean {
  const state = stateOf(shape, givens)
  for (let step = nextStep(state, Infinity, PLAIN); step; step = nextStep(state, Infinity, PLAIN)) apply(state, step)
  return isSolved(state)
}

// Climbing ---------------------------------------------------------------------------------------------------------------------

/** How far a board is from a place; 0 when it fits. One step too many or too few counts like a third more or less effort. */
export function distance(place: Place, board: BoardFile | null): number {
  if (!board) return Infinity
  if (fits(place, board)) return 0
  const off = ([low, high]: Span, value: number) => Math.max(0, low - value, value - high)
  const effort = Math.max(0, Math.log(place.effort[0] / board.effort), Math.log(board.effort / place.effort[1]))
  const others = off(place.tiers, board.tier) + off(place.uses, usesOf(board)) + off(place.forcing, board.techniques['forcing-chain'] ?? 0) + (place.plain && !isPlain(board) ? 1 : 0)
  return 0.01 + effort + others * 0.3 + off(place.givens, givensOf(board)) * 0.05
}

function orbitsOf(shape: Shape, symmetry: Symmetry): number[][] {
  const seen = new Set<number>()
  return Array.from({ length: shape.size }, (_, cell) => cell).flatMap(cell => {
    if (seen.has(cell)) return []
    const cells = orbit(shape, cell, symmetry)
    cells.forEach(one => seen.add(one))
    return [cells]
  })
}

/**
 * A board close to another one, with the same figure. One or two orbits come back, and all go that are not needed any more, down
 * to `floor` givens. One time in four it begins with an orbit that goes, and what is left may get another solution: then orbits
 * come in until it is the only one. Null when nothing changed or a search ran too long.
 */
export function neighbour(shape: Shape, givens: ArrayLike<number>, symmetry: Symmetry, floor: number, random: Rng): Uint8Array | null {
  const grid = Uint8Array.from(givens), nothing = new Uint8Array(shape.size), orbits = random.shuffle(orbitsOf(shape, symmetry))
  const put = (cells: readonly number[], from: ArrayLike<number>) => { for (const cell of cells) grid[cell] = from[cell]! }
  const given = orbits.filter(([cell]) => grid[cell!]), empty = orbits.filter(([cell]) => !grid[cell!]), come: number[][] = []
  const isMoved = random.int(4) === 0, gone = isMoved ? given.splice(0, 1) : []
  gone.forEach(cells => put(cells, nothing))
  const { solution } = solverFor(shape)(grid, { limit: 1, maxNodes: NODES, random })
  if (!solution) return null
  let count = grid.filter(Boolean).length
  for (let more = isMoved ? 0 : 1 + random.int(2); more > 0 || count < floor || !isUnique(shape, grid, NODES); more--) {
    const cells = empty.pop() ?? gone.pop()
    if (!cells) return null
    put(cells, solution)
    come.push(cells)
    count += cells.length
  }
  // With the old solution those that just came go last, or the board would stay as it was; with a new one they go first, or little would stay.
  for (const cells of isMoved ? [...come, ...given] : [...given, ...come]) {
    if (count - cells.length < floor) continue
    put(cells, nothing)
    if (isUnique(shape, grid, NODES)) count -= cells.length
    else put(cells, solution)
  }
  return grid.some((digit, cell) => digit !== givens[cell]) ? grid : null
}

/** A board on the way to a place, and how far it still is. */
interface Point { board: BoardFile | null; givens: Uint8Array; symmetry: Symmetry; away: number }
/** What a run lends to its climbs. `look` measures a board, `show` hands it on when it is of use. */
interface Run { random: Rng; until: number; look(givens: Uint8Array, symmetry: Symmetry): BoardFile | null; show(board: BoardFile): void }

/**
 * Goes from a board to a place, neighbour by neighbour, and returns the nearest point it reached. A step may lead away as long as
 * the climb was no nearer some steps before, and the first steps may lead away a little more, or a start close to the place would
 * never be left. How many steps before, and how much more, is drawn for each climb, because the ways differ.
 */
function climb(place: Place, start: Point, { random, until, look, show }: Run): Point {
  const shape = SHAPES[place.shape], { symmetry } = start, memory = Math.round(10 ** (1 + random())), past = new Array<number>(memory).fill(start.away + random() * 0.5)
  let now = start, best = start
  for (let step = 0, still = 0; best.away && still < memory * 12 && performance.now() < until; step++, still++) {
    const givens = neighbour(shape, now.givens, symmetry, place.givens[0], random), board = givens && look(givens, symmetry)
    if (!givens || !board) continue
    const away = distance(place, board)
    if (away <= now.away || away <= past[step % memory]!) { now = { board, givens, symmetry, away }; show(board) }
    past[step % memory] = now.away
    if (now.away < best.away) { best = now; still = 0 }
  }
  return best
}

// The run ----------------------------------------------------------------------------------------------------------------------

/** The hardest rung that a place allows. */
const mostOf = ({ tiers, forcing }: Place): number => Math.max(...LADDER.filter(({ id, tier }) => tier <= tiers[1] && (forcing[1] || id !== 'forcing-chain')).map(({ rating }) => rating))
/** Climbs start from so many points that lie nearest to the place. */
const STARTS = 40

function main([what = '9', seconds = '45', seed = '1']: string[]): void {
  const place = PLACES.find(({ id }) => id === what), shape = SHAPES[place?.shape ?? what as ShapeKey], figures = figuresOf(shape.key)
  const places = PLACES.filter(other => other.shape === shape.key), aims = place ? [place] : places, most = Math.max(...aims.map(mostOf))
  const random = rng(seed), until = performance.now() + Number(seconds) * 1000
  const isOfUse = (board: BoardFile): boolean => places.some(other => fits(other, board))
  const print = (board: BoardFile, more = {}): void => {
    const { grid } = decode(board.givens)!, { solution, nodes } = solverFor(shape)(grid)
    // A board that needs a rectangle or BUG must have a way without them too, for players who do not want to rely on one solution.
    if (nodes <= SLOW && (isPlain(board) || solvesPlain(shape, grid))) console.log(JSON.stringify({ ...board, kin: kinOf(shape, solution!), ...more }))
  }
  let made = 0
  const run: Run = {
    random, until,
    look: (givens, symmetry) => { made++; return measure(shape, givens, symmetry, most) },
    show: board => { if (isOfUse(board)) print(board) },
  }
  const dug = (): Omit<Point, 'away'> => {
    const [low, high] = pick(aims, random).givens, symmetry = pick(figures, random), givens = dig(shape, fill(shape, random), random, symmetry, low + random.int(high - low + 1), NODES)
    return { board: run.look(givens, symmetry), givens, symmetry }
  }

  if (place) {
    const byDistance = (a: Point, b: Point) => a.away - b.away, reached: Point[] = []
    const points = readPool(place.pool).map((board): Point => ({ board, givens: decode(board.givens)!.grid, symmetry: board.symmetry, away: distance(place, board) })).filter(({ away }) => away)
    while (performance.now() < until) {
      points.sort(byDistance).splice(STARTS)
      // The nearest are taken most often. The fewer there are, the more climbs begin with a new board.
      let start = random.int(STARTS) < points.length ? points[Math.floor(points.length * random() ** 2)]! : null
      if (!start) { const begin = dug(); start = { ...begin, away: distance(place, begin.board) } }
      const end = climb(place, start, run)
      // Where one climb ends the next one can go on.
      if (end.away && end.away < start.away) { points.push(end); reached.push(end) }
    }
    // What came near but fits nowhere is a step for the next run.
    for (const { board } of reached.sort(byDistance).slice(0, 3)) if (board && !isOfUse(board)) print(board, { step: place.id })
  } else while (performance.now() < until) { const { board } = dug(); if (board) run.show(board) }
  console.log(JSON.stringify({ made }))
}
if (import.meta.main) main(process.argv.slice(2))
