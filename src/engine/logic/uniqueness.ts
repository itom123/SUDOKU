import { bit, digitsOf, popcount, unitsOf } from '../shape.ts'
import { placesOf } from './locked.ts'
import { open } from './state.ts'
import { sharedUnits, tight } from './subsets.ts'
import type { Finder, LogicState, Mark, Step } from './types.ts'

/** Four empty cells in two lines, two crossing lines and two boxes. The floor holds only the pair; the roof holds it too. */
interface Rectangle { floor: number[]; roof: number[]; pair: number; lines: number[] }

/**
 * Two digits that change places on such four cells would give a second solution, so the cells must not come down to the pair
 * alone. A given among them would forbid the change; all four are empty here, so none is.
 */
function eachRectangle({ shape, cand }: LogicState, look: (rectangle: Rectangle) => Step | null): Step | null {
  const { n, units, boxOf } = shape
  for (const side of [0, n]) for (let i = 0; i < n; i++) for (let a = 0; a < n; a++) {
    const line = units[side + i]!, pair = cand[line[a]!]!
    if (popcount(pair) !== 2) continue
    for (let b = a + 1; b < n; b++) {
      if (cand[line[b]!] !== pair) continue
      for (let j = 0; j < n; j++) {
        const floor = [line[a]!, line[b]!], roof = [units[side + j]![a]!, units[side + j]![b]!]
        if (j === i || roof.some(cell => (cand[cell]! & pair) !== pair)) continue
        if (new Set([...floor, ...roof].map(cell => boxOf[cell])).size !== 2) continue
        const found = look({ floor, roof, pair, lines: [side + i, side + j, n - side + a, n - side + b] })
        if (found) return found
      }
    }
  }
  return null
}
const marks = (cells: readonly number[], digits: readonly number[]): Mark[] => cells.flatMap(cell => digits.map(digit => ({ cell, digit })))

/** Three cells hold only the pair: the fourth, given as the fin, holds neither digit of it. The units are the four lines. */
export const uniqueRectangle1: Finder = state => eachRectangle(state, ({ floor, roof, pair, lines }) => {
  const wider = roof.filter(cell => state.cand[cell] !== pair)
  if (wider.length !== 1) return null
  const digits = digitsOf(pair)
  return {
    technique: 'unique-rectangle-1', place: [], drop: marks(wider, digits),
    cells: [...floor, ...roof.filter(cell => !wider.includes(cell))], digits, units: lines, fins: wider,
  }
})

/** Both roof cells hold the pair and the same third digit: one of them must be that digit, so it leaves every cell that sees both. */
export const uniqueRectangle2: Finder = state => eachRectangle(state, ({ floor, roof, pair }) => {
  const [p, q] = roof.map(cell => state.cand[cell]! & ~pair) as [number, number]
  if (p !== q || popcount(p) !== 1) return null
  const [digit] = digitsOf(p) as [number]
  const others = (unit: number) => state.shape.units[unit]!.filter(cell => !roof.includes(cell) && state.cand[cell]! & p)
  const units = sharedUnits(state.shape, roof).filter(unit => others(unit).length)
  if (!units.length) return null
  const drop = open(state, marks(units.flatMap(others), [digit]))
  return { technique: 'unique-rectangle-2', place: [], drop, cells: floor, digits: [...digitsOf(pair), digit], units, fins: roof }
})

/**
 * One roof cell must hold a digit beyond the pair, so for a unit that has both roof cells the two count as one cell with
 * these digits. With m more cells it makes a naked subset of m + 1 digits, which leave the rest of the unit. The fins are the
 * roof first, then the m cells; the digits are the pair first, then those of the subset.
 */
export const uniqueRectangle3: Finder = state => eachRectangle(state, ({ floor, roof, pair }) => {
  const { shape, cand } = state
  const beyond = roof.reduce((mask, cell) => mask | cand[cell]!, 0) & ~pair
  if (roof.some(cell => cand[cell] === pair)) return null
  for (const unit of sharedUnits(shape, roof)) for (let m = Math.max(1, popcount(beyond) - 1); m <= 3; m++) {
    const rest = shape.units[unit]!.filter(cell => !roof.includes(cell))
    const found = tight(rest.map(cell => cand[cell]!), m, (chosen, mask) => {
      const set = chosen.map(i => rest[i]!)
      const drop = open(state, marks(rest.filter(cell => !set.includes(cell)), digitsOf(mask)))
      const digits = [...digitsOf(pair), ...digitsOf(mask & ~pair)]
      return drop.length ? { technique: 'unique-rectangle-3', place: [], drop, cells: floor, digits, units: [unit], fins: [...roof, ...set] } : null
    }, beyond, m + 1)
    if (found) return found
  }
  return null
})

/** A digit of the pair has no other place in a unit than the roof, so one roof cell holds it and neither may hold its partner. */
export const uniqueRectangle4: Finder = state => eachRectangle(state, ({ floor, roof, pair }) => {
  const { shape, cand } = state
  if (roof.some(cell => cand[cell] === pair)) return null
  for (const unit of sharedUnits(shape, roof)) for (const digit of digitsOf(pair)) {
    if (shape.units[unit]!.some(cell => !roof.includes(cell) && cand[cell]! & bit(digit))) continue
    const partner = digitsOf(pair).filter(other => other !== digit)
    return { technique: 'unique-rectangle-4', place: [], drop: marks(roof, partner), cells: floor, digits: [digit, ...partner], units: [unit], fins: roof }
  }
  return null
})

/**
 * BUG+1. If every open cell had two candidates and every digit two places in each of its units, all cells could change to
 * their other candidate: two solutions or none. With one cell of three candidates, the digit that breaks this pattern is
 * therefore true.
 */
export const bug: Finder = state => {
  const { shape, cand } = state
  let odd = -1
  for (let cell = 0; cell < shape.size; cell++) {
    const count = popcount(cand[cell]!)
    if (count === 0 || count === 2) continue
    if (count !== 3 || odd >= 0) return null
    odd = cell
  }
  if (odd < 0) return null
  const places = placesOf(state), wide = 3 * shape.n, own = unitsOf(shape, odd)
  const digit = digitsOf(cand[odd]!).find(d => places.every((mask, i) =>
    mask === 0 || popcount(mask) === (Math.floor(i / wide) === d - 1 && own.includes(i % wide) ? 3 : 2)))
  return digit ? { technique: 'bug', place: [{ cell: odd, digit }], drop: [], cells: [odd], digits: [digit], units: own } : null
}
