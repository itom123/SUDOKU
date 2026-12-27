/** What an act has changed on a board, seen from outside. The words, the sounds and the movements are all made from it. */
import type { Mark } from '../../engine/logic/types.ts'
import { bit, digitsOf, unitKind, type Shape } from '../../engine/shape.ts'
import { completeUnits, conflicts, type Game } from '../../game/game.ts'
import type { Barred } from '../board/contract.ts'

export interface News {
  /** Digits that came, and digits that went. A digit that took the place of another one only came. */
  readonly came: readonly Mark[]
  readonly went: readonly Mark[]
  /** Notes and colours that came or went, as sets. Notes that a digit has moved on its way are not told. */
  readonly noted: number
  readonly unnoted: number
  readonly painted: number
  readonly unpainted: number
  /** Units, as numbered in Shape, and digits that are complete now and were not before. */
  readonly units: readonly number[]
  readonly digits: readonly number[]
  /** A new digit that stands in one unit with another of its kind, and where that is. */
  readonly clash: { readonly cell: number; readonly other: number } | null
  /** New digits and new notes that a digit on the board rules out, and new digits of which the player is told that they are wrong. */
  readonly barred: readonly Barred[]
}

export function newsOf(before: Game, after: Game): News {
  const { shape } = after, came: Mark[] = [], went: Mark[] = [], barred: Barred[] = []
  const twins = (cell: number, digit: number) => shape.peers[cell]!.filter(peer => after.digits[peer] === digit)
  let noted = 0, unnoted = 0, painted = 0, unpainted = 0
  for (let cell = 0; cell < shape.size; cell++) {
    const old = before.digits[cell]!, digit = after.digits[cell]!
    if (digit !== old) { if (digit) came.push({ cell, digit }); else went.push({ cell, digit: old }) }
    const was = before.corner[cell]! | before.centre[cell]!, is = after.corner[cell]! | after.centre[cell]!
    noted |= is & ~was; unnoted |= was & ~is
    // Each pen for itself: a note may be written with one while the other has it already
    if (!digit) for (const mark of digitsOf(after.corner[cell]! & ~before.corner[cell]! | after.centre[cell]! & ~before.centre[cell]!)) {
      const by = twins(cell, mark)
      if (by.length) barred.push({ cell, digit: mark, by })
    }
    painted |= after.colours[cell]! & ~before.colours[cell]!; unpainted |= before.colours[cell]! & ~after.colours[cell]!
  }
  if (came.length + went.length) {
    noted = unnoted = 0
    barred.splice(0, Infinity, ...came.map(mark => ({ ...mark, by: twins(mark.cell, mark.digit) })).filter(({ cell, by }) => by.length || after.told[cell]))
  }
  if (!came.length) return { came, went, noted, unnoted, painted, unpainted, units: [], digits: [], clash: null, barred }
  const full = new Set(completeUnits(before)), bad = conflicts(after), first = came.find(({ cell }) => bad.has(cell))
  const other = first && shape.peers[first.cell]!.find(peer => after.digits[peer] === first.digit)
  return {
    came, went, noted, unnoted, painted, unpainted, units: completeUnits(after).filter(unit => !full.has(unit)),
    digits: [...new Set(came.map(({ digit }) => digit))].filter(digit => { const at = cellsWith(after, digit); return at.length === shape.n && !at.some(cell => bad.has(cell)) && cellsWith(before, digit).length < shape.n }),
    clash: first && other !== undefined ? { cell: first.cell, other } : null, barred,
  }
}
export const cellsWith = ({ digits }: Pick<Game, 'digits'>, digit: number): number[] => Array.from(digits.keys()).filter(cell => digits[cell] === digit)

/** A movement over the board: its cells one after the other, `step` ms apart. */
export interface Sweep { readonly cells: readonly number[]; readonly step: number }
const SWEEP_MS = 240
/** From the new digit a row or a column runs to both its ends, a box from near to far. */
export function sweepsOf(shape: Shape, unit: number, from: number): Sweep[] {
  const cells = shape.units[unit]!, { rowOf, colOf, n } = shape
  if (unitKind(shape, unit) === 'box') {
    const far = (cell: number) => Math.max(Math.abs(rowOf[cell]! - rowOf[from]!), Math.abs(colOf[cell]! - colOf[from]!))
    return [{ cells: [...cells].sort((a, b) => far(a) - far(b)), step: SWEEP_MS / (n - 1) }]
  }
  const at = Math.max(0, cells.indexOf(from)), step = SWEEP_MS / Math.max(at, n - 1 - at)
  return [{ cells: cells.slice(0, at + 1).reverse(), step }, { cells: cells.slice(at + 1), step }].filter(sweep => sweep.cells.length)
}
/** Eyes and nerves bear three changes of light in a second, not more. The rest of them only sounds. */
export function sparing(now: () => number = () => performance.now(), most = 3, within = 1000): () => boolean {
  let starts: number[] = []
  return () => {
    const at = now()
    starts = starts.filter(start => at - start < within)
    if (starts.length >= most) return false
    starts.push(at)
    return true
  }
}
export const has = (set: number, digit: number): boolean => (set & bit(digit)) !== 0
