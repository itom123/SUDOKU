import type { Shape } from '../shape.ts'
import { open } from './state.ts'
import type { Finder, LogicState, Step, TechniqueId } from './types.ts'

/** Remembers one table for each shape. */
export function perShape<T>(build: (shape: Shape) => T): (shape: Shape) => T {
  const made = new Map<string, T>()
  return shape => {
    if (!made.has(shape.key)) made.set(shape.key, build(shape))
    return made.get(shape.key)!
  }
}

/**
 * Where each digit can still go: for digit d and unit u the open cells, as a mask over the unit's cells in reading order,
 * at (d - 1) * 3n + u. It is 0 once the unit holds the digit.
 */
export function placesOf({ shape, cand }: LogicState): Uint16Array {
  const { n, r, c, size, boxOf } = shape
  const places = new Uint16Array(3 * n * n)
  for (let cell = 0; cell < size; cell++) {
    const row = Math.floor(cell / n), col = cell % n
    const inBox = 1 << ((row % r) * c + col % c)
    for (let m = cand[cell]!; m; m &= m - 1) {
      const at = (31 - Math.clz32(m & -m)) * 3 * n
      places[at + row]! |= 1 << col
      places[at + n + col]! |= 1 << row
      places[at + 2 * n + boxOf[cell]!]! |= inBox
    }
  }
  return places
}
/** The cells of a unit that a mask names. */
export const cellsAt = (shape: Shape, unit: number, mask: number): number[] => shape.units[unit]!.filter((_, i) => mask >> i & 1)

/** Two units that share cells; the shared cells stand as a mask in each of them. */
interface Crossing { from: number; to: number; inFrom: number; inTo: number }
function crossings({ n, units }: Shape, boxFirst: boolean): Crossing[] {
  const maskIn = (unit: number, other: number) => units[unit]!.reduce((mask, cell, i) => (units[other]!.includes(cell) ? mask | 1 << i : mask), 0)
  const out: Crossing[] = []
  for (let box = 2 * n; box < 3 * n; box++) for (let line = 0; line < 2 * n; line++) {
    const [from, to] = boxFirst ? [box, line] : [line, box]
    const inFrom = maskIn(from, to)
    if (inFrom) out.push({ from, to, inFrom, inTo: maskIn(to, from) })
  }
  return out
}
const boxToLine = perShape(shape => crossings(shape, true))
const lineToBox = perShape(shape => crossings(shape, false))

/**
 * All places of a digit in one unit lie in a second one, so the digit leaves the rest of the second. The step names those
 * places, the digit, and the two units in this order.
 */
function locked(state: LogicState, technique: TechniqueId, ways: readonly Crossing[]): Step | null {
  const { shape } = state
  const places = placesOf(state)
  for (let digit = 1; digit <= shape.n; digit++) {
    const at = (digit - 1) * 3 * shape.n
    for (const { from, to, inFrom, inTo } of ways) {
      const here = places[at + from]!
      if (!(here & (here - 1)) || here & ~inFrom) continue
      const rest = places[at + to]! & ~inTo
      if (!rest) continue
      return {
        technique, place: [], drop: open(state, cellsAt(shape, to, rest).map(cell => ({ cell, digit }))),
        cells: cellsAt(shape, from, here), digits: [digit], units: [from, to],
      }
    }
  }
  return null
}
export const pointing: Finder = state => locked(state, 'pointing', boxToLine(state.shape))
export const claiming: Finder = state => locked(state, 'claiming', lineToBox(state.shape))
