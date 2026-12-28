/**
 * Two fingers that move apart while the page does not zoom: the player is told once where the switch is (docs/PHONE.md, "Whoever needs it
 * larger"). touch.ts hands the fingers over. This file knows no page, so that a test can run it anywhere.
 */
import { ROLL } from '../motion/press.ts'

export interface Place { readonly x: number; readonly y: number }
/** Where and when a finger came down. `close`: the board had its close view then, or two fingers would open it. That is an answer already. */
export interface Start extends Place { readonly since: number; readonly close: boolean }

/** Two fingers that want to enlarge something come together, within so many ms. A hand that holds the phone has been there for longer. */
const TOGETHER = 300
/** So many times their first distance they go apart, as on a board (board/pointer.ts). */
const APART = 1.2
/** Both of them go, each away from the other: a thumb that presses only rolls, and a hand that rests stays where it is. */
export function movesApart(from: readonly [Start, Start], to: readonly [Place, Place]): boolean {
  const [a, b] = from, [c, d] = to, wide = Math.hypot(b.x - a.x, b.y - a.y)
  if (!wide || a.close || b.close || Math.abs(a.since - b.since) > TOGETHER) return false
  const along = (start: Place, end: Place): number => ((end.x - start.x) * (b.x - a.x) + (end.y - start.y) * (b.y - a.y)) / wide
  return along(c, a) > ROLL && along(b, d) > ROLL && Math.hypot(d.x - c.x, d.y - c.y) > wide * APART
}

/** The player of this device has been told. It outlasts the sign-out. */
export const TOLD = 'ag-sudoku:spread'
interface World {
  shelf?: () => Pick<Storage, 'getItem' | 'setItem'>
  /** The zoom is off, and no other notice stands there. Else nothing is said, and the next time counts. */
  may: () => boolean
  say: () => void
}
export function createTeller({ shelf = () => localStorage, may, say }: World) {
  /** Where the storage is off it is said once on each visit. */
  let told = false
  try { told = shelf().getItem(TOLD) !== null } catch { /* storage is off */ }
  return (from: readonly [Start, Start], to: readonly [Place, Place]): void => {
    if (told || !movesApart(from, to) || !may()) return
    told = true
    try { shelf().setItem(TOLD, '1') } catch { /* storage is off */ }
    say()
  }
}
