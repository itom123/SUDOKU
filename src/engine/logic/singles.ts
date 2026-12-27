import { lowest, unitsOf } from '../shape.ts'
import type { Finder, LogicState, Step, TechniqueId } from './types.ts'

const placing = (technique: TechniqueId, cell: number, digit: number, units: number[]): Step =>
  ({ technique, place: [{ cell, digit }], drop: [], cells: [cell], digits: [digit], units })

/** The digits that have exactly one open cell in a unit, as a mask. */
function lonely(cand: Uint16Array, unit: readonly number[]): number {
  let once = 0, twice = 0
  for (const cell of unit) { const m = cand[cell]!; twice |= once & m; once |= m }
  return once & ~twice
}

/** A digit with one place left in a unit. The step names the cell, the digit and that unit. */
function hiddenSingle({ shape, cand }: LogicState, technique: TechniqueId, from: number, to: number): Step | null {
  for (let u = from; u < to; u++) {
    const unit = shape.units[u]!
    const mask = lonely(cand, unit)
    if (!mask) continue
    const digit = lowest(mask)
    return placing(technique, unit.find(cell => cand[cell]! & mask & -mask)!, digit, [u])
  }
  return null
}
export const hiddenSingleBox: Finder = state => hiddenSingle(state, 'hidden-single-box', 2 * state.shape.n, 3 * state.shape.n)
export const hiddenSingleLine: Finder = state => hiddenSingle(state, 'hidden-single-line', 0, 2 * state.shape.n)

/** A cell with one candidate left. The units are the three that take the other digits away. */
export const nakedSingle: Finder = ({ shape, cand }) => {
  for (let cell = 0; cell < shape.size; cell++) {
    const m = cand[cell]!
    if (m && !(m & (m - 1))) return placing('naked-single', cell, lowest(m), unitsOf(shape, cell))
  }
  return null
}

/** Which singles count: those in boxes, those in lines as well, or lone candidates too. */
export type SingleKind = 'box' | 'line' | 'cell'
/** All cells that singles up to a kind can fill at once. */
export function fillable({ shape, cand }: LogicState, kind: SingleKind): Set<number> {
  const out = new Set<number>()
  for (let u = kind === 'box' ? 2 * shape.n : 0; u < 3 * shape.n; u++) {
    const mask = lonely(cand, shape.units[u]!)
    if (mask) for (const cell of shape.units[u]!) if (cand[cell]! & mask) out.add(cell)
  }
  if (kind === 'cell') cand.forEach((m, cell) => { if (m && !(m & (m - 1))) out.add(cell) })
  return out
}
