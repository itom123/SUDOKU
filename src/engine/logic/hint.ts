import { bit, type Shape } from '../shape.ts'
import { solverFor } from '../solver.ts'
import { nextStep } from './grade.ts'
import { apply, stateOf } from './state.ts'
import { sharedUnits } from './subsets.ts'
import type { LogicState, Mark, Step, TechniqueId } from './types.ts'

export type Hint =
  /** These digits are wrong. */
  | { kind: 'mistake'; cells: number[] }
  | { kind: 'done' }
  /** `path` leads to the next digit: the eliminations that it needs, if any, and then the placement. `step` is the first of them. */
  | { kind: 'step'; step: Step; path: Step[] }

/** The only solution of a board; null when it has none or more than one. */
export function solutionOf(shape: Shape, givens: ArrayLike<number>): Uint8Array | null {
  const { count, solution } = solverFor(shape)(givens, { limit: 2 })
  return count === 1 ? solution : null
}

/** What to tell a player who asks for help. It starts from the digits on the board and the rules, not from the player's notes. */
export function hintFor(shape: Shape, givens: ArrayLike<number>, digits: ArrayLike<number>, solution: ArrayLike<number>): Hint {
  const grid = Uint8Array.from(givens, (given, cell) => given || digits[cell]!)
  const wrong = Array.from(grid.keys()).filter(cell => grid[cell] && grid[cell] !== solution[cell])
  if (wrong.length) return { kind: 'mistake', cells: wrong }
  if (!grid.includes(0)) return { kind: 'done' }
  // A cell that the player filled early can hide a rectangle that the ladder needs. The way from the givens still knows it.
  const path = needed(stateOf(shape, grid), wayOn(shape, grid, grid) ?? wayOn(shape, givens, grid) ?? [])
  if (!path.length) throw new Error('The ladder does not solve this board.')
  return { kind: 'step', step: path[0]!, path }
}

/** The easiest way from `start` to a digit that is missing in `grid`; null when the ladder ends before it. */
function wayOn(shape: Shape, start: ArrayLike<number>, grid: ArrayLike<number>): Step[] | null {
  const state = stateOf(shape, start)
  const way: Step[] = []
  for (let step = nextStep(state); step; step = nextStep(state)) {
    way.push(step)
    if (step.place.some(({ cell }) => !grid[cell])) return way
    apply(state, step)
  }
  return null
}

/** The last step and, going back from it, the steps that take away what is still open here and what a later one of these rests on. */
function needed({ shape, cand }: LogicState, way: readonly Step[]): Step[] {
  const path = way.slice(-1)
  for (const step of way.slice(0, -1).reverse())
    if (step.drop.some(gone => cand[gone.cell]! & bit(gone.digit) && path.some(later => restsOn(shape, later, gone)))) path.unshift(step)
  return path
}

/** What a pattern counts: all candidates of its cells, or the places of its digits in its first so many units. */
interface Counts { cells?: boolean; units?: number }
const cells: Counts = { cells: true }, units = (first: number): Counts => ({ units: first })
/** Nothing but its strong links. */
const links: Counts = {}
const COUNTS: Readonly<Record<TechniqueId, Counts>> = {
  'hidden-single-box': units(1), 'hidden-single-line': units(1), 'naked-single': cells, pointing: units(1), claiming: units(1),
  'naked-pair': cells, 'naked-triple': cells, 'naked-quad': cells, 'hidden-pair': units(1), 'hidden-triple': units(1), 'hidden-quad': units(1),
  'x-wing': units(2), swordfish: units(3), jellyfish: units(4), 'finned-x-wing': units(2), 'finned-swordfish': units(3), 'finned-jellyfish': units(4),
  skyscraper: links, 'two-string-kite': links, 'turbot-fish': links, 'empty-rectangle': links,
  'xy-wing': links, 'xyz-wing': cells, 'w-wing': links, 'als-xz': cells,
  'unique-rectangle-1': cells, 'unique-rectangle-2': cells, 'unique-rectangle-3': cells, 'unique-rectangle-4': { cells: true, units: 1 }, bug: cells,
  'simple-colouring': links, 'x-chain': links, 'xy-chain': links, aic: links, 'grouped-aic': links, 'forcing-chain': { cells: true, units: 1 },
}

/** Would the pattern of a step fall if this candidate were still there? Better one yes too many than one too few. */
function restsOn(shape: Shape, step: Step, { cell, digit }: Mark): boolean {
  // BUG+1 is a statement about the whole board.
  if (step.technique === 'bug') return true
  const { cells: countsCells = false, units: first = 0 } = COUNTS[step.technique]
  const inside = (unit: number) => shape.units[unit]!.includes(cell)
  return (countsCells && [...step.cells, ...(step.fins ?? [])].includes(cell))
    || (step.digits.includes(digit) && step.units.slice(0, first).some(inside))
    // A strong link stands for the only two candidates of a cell, or for the only places of a digit in a unit.
    || (step.links ?? []).some(({ from, to, strong }) => strong && (from.digit === to.digit
      ? digit === from.digit && sharedUnits(shape, [...from.cells, ...to.cells]).some(inside)
      : from.cells.includes(cell)))
}
