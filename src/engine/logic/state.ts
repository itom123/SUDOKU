import { bit, candidatesOf, type Shape } from '../shape.ts'
import type { LogicState, Mark, Step } from './types.ts'

export function stateOf(shape: Shape, grid: ArrayLike<number>): LogicState {
  const digits = Uint8Array.from(grid)
  return { shape, grid: digits, cand: candidatesOf(shape, digits) }
}
export const copyOf = (state: LogicState): LogicState => ({ shape: state.shape, grid: state.grid.slice(), cand: state.cand.slice() })

export function place({ shape, grid, cand }: LogicState, { cell, digit }: Mark): void {
  grid[cell] = digit
  cand[cell] = 0
  const keep = ~bit(digit)
  for (const peer of shape.peers[cell]!) cand[peer]! &= keep
}
/** Carries a step out. */
export function apply(state: LogicState, step: Step): void {
  for (const { cell, digit } of step.drop) state.cand[cell]! &= ~bit(digit)
  for (const mark of step.place) place(state, mark)
}
export const isSolved = (state: LogicState): boolean => !state.grid.includes(0)
/** An empty cell without a candidate, or a unit that has no room left for a digit. */
export function isBroken({ shape, grid, cand }: LogicState): boolean {
  for (let cell = 0; cell < shape.size; cell++) if (!grid[cell] && !cand[cell]) return true
  return shape.units.some(unit => unit.reduce((all, cell) => all | (grid[cell] ? bit(grid[cell]!) : cand[cell]!), 0) !== shape.full)
}
/** The marks that are still candidates, once each. */
export function open(state: LogicState, marks: Mark[]): Mark[] {
  const seen = new Set<number>()
  return marks.filter(({ cell, digit }) => {
    const key = cell * 16 + digit
    if (!(state.cand[cell]! & bit(digit)) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
