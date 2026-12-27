import { digitsOf, popcount, unitsOf, type Shape } from '../shape.ts'
import { cellsAt, placesOf } from './locked.ts'
import { open } from './state.ts'
import type { Finder, LogicState, Step, TechniqueId } from './types.ts'

/**
 * Goes through the choices of k masks (two bits or more each) that together with `base` have exactly `size` bits, and
 * returns the first answer of `use`. Subsets, fish and the third kind of rectangle are all this one search.
 */
export function tight(masks: ArrayLike<number>, k: number, use: (chosen: number[], union: number) => Step | null, base = 0, size = k): Step | null {
  const fit: number[] = []
  for (let i = 0; i < masks.length; i++) if (masks[i]! & (masks[i]! - 1) && popcount(masks[i]! | base) <= size) fit.push(i)
  const chosen: number[] = []
  const walk = (from: number, union: number): Step | null => {
    if (chosen.length === k) return popcount(union) === size ? use([...chosen], union) : null
    for (let i = from; i <= fit.length - (k - chosen.length); i++) {
      const all = union | masks[fit[i]!]!
      if (popcount(all) > size) continue
      chosen.push(fit[i]!)
      const found = walk(i + 1, all)
      if (found) return found
      chosen.pop()
    }
    return null
  }
  return walk(0, base)
}

/** The units that hold all these cells. */
export const sharedUnits = (shape: Shape, cells: readonly number[]): number[] =>
  unitsOf(shape, cells[0]!).filter(unit => cells.every(cell => unitsOf(shape, cell).includes(unit)))

/** k cells of a unit with k digits between them: these digits leave the other cells of every unit that holds all k cells. */
function naked(state: LogicState, k: number, technique: TechniqueId): Step | null {
  const { shape, cand } = state
  const masks = new Uint16Array(shape.n)
  for (const unit of shape.units) {
    for (let i = 0; i < shape.n; i++) masks[i] = cand[unit[i]!]!
    const found = tight(masks, k, (chosen, mask) => {
      const cells = chosen.map(i => unit[i]!)
      const others = (u: number) => shape.units[u]!.filter(cell => cand[cell]! & mask && !cells.includes(cell))
      const units = sharedUnits(shape, cells).filter(u => others(u).length)
      if (!units.length) return null
      const digits = digitsOf(mask)
      const drop = open(state, units.flatMap(others).flatMap(cell => digits.map(digit => ({ cell, digit }))))
      return { technique, place: [], drop, cells, digits, units }
    })
    if (found) return found
  }
  return null
}

/** k digits of a unit with k cells between them: every other digit leaves these cells. */
function hidden(state: LogicState, k: number, technique: TechniqueId): Step | null {
  const { shape, cand } = state
  const places = placesOf(state)
  const wide = 3 * shape.n, masks = new Uint16Array(shape.n)
  for (let unit = 0; unit < wide; unit++) {
    for (let d = 0; d < shape.n; d++) masks[d] = places[d * wide + unit]!
    const found = tight(masks, k, (chosen, at) => {
      const digits = chosen.map(d => d + 1), keep = chosen.reduce((mask, d) => mask | 1 << d, 0)
      const cells = cellsAt(shape, unit, at)
      const drop = cells.flatMap(cell => digitsOf(cand[cell]! & ~keep).map(digit => ({ cell, digit })))
      return drop.length ? { technique, place: [], drop, cells, digits, units: [unit] } : null
    })
    if (found) return found
  }
  return null
}

export const nakedPair: Finder = state => naked(state, 2, 'naked-pair')
export const nakedTriple: Finder = state => naked(state, 3, 'naked-triple')
export const nakedQuad: Finder = state => naked(state, 4, 'naked-quad')
export const hiddenPair: Finder = state => hidden(state, 2, 'hidden-pair')
export const hiddenTriple: Finder = state => hidden(state, 3, 'hidden-triple')
export const hiddenQuad: Finder = state => hidden(state, 4, 'hidden-quad')
