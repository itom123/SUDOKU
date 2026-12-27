import { digitsOf, popcount } from '../shape.ts'
import { placesOf } from './locked.ts'
import { tight } from './subsets.ts'
import type { Finder, LogicState, Step, TechniqueId } from './types.ts'

/** The members of a mask, counted from 0. */
const bits = (mask: number): number[] => digitsOf(mask).map(d => d - 1)

/** One digit in n parallel lines. With `side` 0 the rows are the base and the places in them are columns; with n it is the other way round. */
interface Field { state: LogicState; technique: TechniqueId; digit: number; side: number; lines: Uint16Array }

/**
 * The step of a fish: `base` lines and `cover` places as masks. Candidates go in the lines `among` at the places `at`, as far
 * as the cover reaches. The step names the cells where base and cover meet, the other base cells as fins, and the units: base
 * lines first, then cover lines.
 */
function fishStep({ state, technique, digit, side, lines }: Field, base: number, cover: number, among: number, at: number): Step | null {
  const { n } = state.shape
  const cells = (from: number, places: number) => bits(from).flatMap(i => bits(lines[i]! & places).map(p => (side ? p * n + i : i * n + p)))
  const drop = cells(among & ~base, cover & at).map(cell => ({ cell, digit }))
  if (!drop.length) return null
  const fins = cells(base, ~cover)
  return {
    technique, place: [], drop, cells: cells(base, cover), digits: [digit],
    units: [...bits(base).map(i => side + i), ...bits(cover).map(p => n - side + p)],
    ...(fins.length ? { fins } : {}),
  }
}

/** Runs through the digits, first with rows and then with columns as the base. */
function eachField(state: LogicState, technique: TechniqueId, look: (field: Field) => Step | null): Step | null {
  const { n } = state.shape
  const places = placesOf(state)
  for (let digit = 1; digit <= n; digit++) for (const side of [0, n]) {
    const at = (digit - 1) * 3 * n + side
    const found = look({ state, technique, digit, side, lines: places.subarray(at, at + n) })
    if (found) return found
  }
  return null
}

/** k lines whose places for a digit lie in k crossing lines: the digit leaves the rest of the crossing lines. */
const fish = (state: LogicState, k: number, technique: TechniqueId): Step | null => eachField(state, technique, field =>
  tight(field.lines, k, (base, cover) => fishStep(field, base.reduce((mask, i) => mask | 1 << i, 0), cover, state.shape.full, cover)))

/**
 * A fish with extra places in its base lines, the fins, all in one box. Either a fin holds the digit or the fish is whole, so
 * the digit leaves the cover cells of that box outside the base lines: only these see every fin. In the sashimi form a base line
 * keeps fewer than two candidates without its fins; nothing else changes.
 */
const finned = (state: LogicState, k: number, technique: TechniqueId): Step | null => eachField(state, technique, field => {
  const { n, r, c } = state.shape
  const { lines, side } = field
  const [deep, broad] = side ? [c, r] : [r, c]
  for (let top = 0; top < n; top += deep) for (let left = 0; left < n; left += broad) {
    const band = ((1 << deep) - 1) << top, inside = ((1 << broad) - 1) << left
    // The box needs the digit in two lines: one with the fins and one with something to remove.
    let busy = 0
    for (let i = top; i < top + deep; i++) if (lines[i]! & inside) busy |= 1 << i
    if (!(busy & (busy - 1))) continue

    /** Fills the cover up with places in the box that the base lines use, and leaves at least one of these as a fin. */
    const complete = (base: number, union: number): Step | null => {
      if (!(base & busy) || !(busy & ~base)) return null
      let own = 0
      for (const i of bits(base & busy)) own |= lines[i]! & inside
      const missing = k - popcount(union), free = own & ~union
      for (let extra = 0; ; extra = (extra - free) & free) {
        const found = popcount(extra) === missing && extra !== free ? fishStep(field, base, union | extra, band, inside) : null
        if (found || extra === free) return found
      }
    }
    const walk = (from: number, wanted: number, base: number, union: number): Step | null => {
      if (!wanted) return complete(base, union)
      for (let i = from; i <= n - wanted; i++) {
        const line = lines[i]!
        // What the cover has to take in: every place but those in the box of the fins.
        const must = band >> i & 1 ? line & ~inside : line
        if (!must || !(line & (line - 1))) continue
        const all = union | must, count = popcount(all)
        if (count > k || (count === k && !(all & inside))) continue
        const found = walk(i + 1, wanted - 1, base | 1 << i, all)
        if (found) return found
      }
      return null
    }
    const found = walk(0, k, 0, 0)
    if (found) return found
  }
  return null
})

export const xWing: Finder = state => fish(state, 2, 'x-wing')
export const swordfish: Finder = state => fish(state, 3, 'swordfish')
export const jellyfish: Finder = state => fish(state, 4, 'jellyfish')
export const finnedXWing: Finder = state => finned(state, 2, 'finned-x-wing')
export const finnedSwordfish: Finder = state => finned(state, 3, 'finned-swordfish')
export const finnedJellyfish: Finder = state => finned(state, 4, 'finned-jellyfish')
