import { bit, type Shape } from '../shape.ts'
import { LADDER, RUNG } from './ladder.ts'
import { fillable } from './singles.ts'
import { apply, copyOf, isBroken, isSolved, stateOf } from './state.ts'
import type { LogicState, Step, TechniqueId } from './types.ts'

export interface Grade {
  /** The ladder came to the end. Its uniqueness rungs take it for granted that there is one solution: `solved` does not prove it. */
  solved: boolean
  /** The way taken: at every position the easiest step there is. */
  steps: Step[]
  /** The hardest rung on the way; 0 when no step was needed. */
  rating: number
  /** The first campaign level that may ask for everything on the way. */
  tier: number
  counts: Partial<Record<TechniqueId, number>>
  /** The work of a person, in easy singles of a 9 x 9 board. Like the bottlenecks it is 0 when the board was not solved. */
  effort: number
  bottlenecks: number
}
export interface GradeOptions { /** Give up as soon as nothing up to this rating goes on. */ stopAbove?: number }

const SINGLES: readonly TechniqueId[] = ['hidden-single-box', 'hidden-single-line', 'naked-single']
const BEYOND_SINGLES = LADDER.filter(rung => !SINGLES.includes(rung.id))

/** The easiest step of a position, or null when no rung up to `stopAbove` finds one. */
export function nextStep(state: LogicState, stopAbove = Infinity, rungs = LADDER): Step | null {
  for (const { rating, find } of rungs) {
    if (rating > stopAbove) return null
    const step = find(state)
    if (step) return step
  }
  return null
}

/** The number of cells that rungs up to `most` can fill from here while no digit is written. It stops counting above two. */
function waysOn(state: LogicState, most: number): number {
  const kind = most < RUNG['hidden-single-line'].rating ? 'box' : most < RUNG['naked-single'].rating ? 'line' : 'cell'
  const trial = copyOf(state)
  for (;;) {
    const ways = fillable(trial, kind).size
    const step = ways > 2 ? null : nextStep(trial, most, BEYOND_SINGLES)
    if (!step) return ways
    apply(trial, { ...step, place: [] })
    // A chain can prove a digit. It stays unwritten here, but as the only candidate of its cell it counts.
    for (const { cell, digit } of step.place) {
      if (trial.cand[cell] === bit(digit)) return ways
      trial.cand[cell] = bit(digit)
    }
  }
}

/**
 * The work of a finished way. A step costs 2 ^ (rating - 1.2) * n / 9: a hidden single in a box of a 9 x 9 board costs 1, every
 * point of rating doubles that, and a larger board takes longer to look through.
 * Bottlenecks come on top. Take the position before a digit and the hardest rung used since the digit before it. If all rungs up
 * to that one can fill only one or two cells from there, and more are empty, the way on is hard to find: the rung costs once more
 * for one cell and half more for two.
 */
function effortOf(start: LogicState, steps: readonly Step[]): { effort: number; bottlenecks: number } {
  const { n } = start.shape
  const cost = (rating: number) => 2 ** (rating - 1.2) * n / 9
  const state = copyOf(start)
  let effort = 0, bottlenecks = 0, hardest = 0
  let empty = state.grid.filter(digit => !digit).length
  for (const step of steps) {
    const { rating } = RUNG[step.technique]
    effort += cost(rating)
    hardest = Math.max(hardest, rating)
    if (step.place.length) {
      const ways = waysOn(state, hardest)
      if (ways <= 2 && ways < empty) { bottlenecks++; effort += cost(hardest) / ways }
      empty -= step.place.length
      hardest = 0
    }
    apply(state, step)
  }
  return { effort: Math.round(effort * 10) / 10, bottlenecks }
}

/** Solves a board the way a person would, always with the easiest step there is, and measures the way. */
export function grade(shape: Shape, givens: ArrayLike<number>, { stopAbove }: GradeOptions = {}): Grade {
  const start = stateOf(shape, givens), state = copyOf(start)
  const steps: Step[] = [], counts: Grade['counts'] = {}
  let rating = 0, tier = 0
  for (let step = nextStep(state, stopAbove); step; step = nextStep(state, stopAbove)) {
    const rung = RUNG[step.technique]
    rating = Math.max(rating, rung.rating)
    tier = Math.max(tier, rung.tier)
    counts[rung.id] = (counts[rung.id] ?? 0) + 1
    steps.push(step)
    apply(state, step)
  }
  const solved = isSolved(state) && !isBroken(state)
  return { solved, steps, rating, tier, counts, ...(solved ? effortOf(start, steps) : { effort: 0, bottlenecks: 0 }) }
}
