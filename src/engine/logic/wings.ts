/** Wings: a few cells with two or three candidates that cannot all miss the digit z. digits: z first. */
import { bit, digitsOf, lowest, sees } from '../shape.ts'
import { cellsWith, isPair, linksAlong, node, seenByAll, stepOf } from './links.ts'
import { cellsAt, placesOf } from './locked.ts'
import { sharedUnits } from './subsets.ts'
import type { Finder, Mark } from './types.ts'

/** Pivot xy with the pincers xz and yz: one pincer is z. cells: the pivot first. */
export const xyWing: Finder = state => {
  const { shape, cand } = state
  for (const pivot of cellsWith(state, 2)) {
    const pincers = shape.peers[pivot]!.filter(cell => isPair(cand[cell]!))
    for (let i = 0; i < pincers.length; i++) for (let j = i + 1; j < pincers.length; j++) {
      const a = pincers[i]!, b = pincers[j]!
      if ((cand[a]! ^ cand[b]!) !== cand[pivot]) continue
      const z = lowest(cand[a]! & cand[b]!), x = lowest(cand[a]! & cand[pivot]!), y = lowest(cand[b]! & cand[pivot]!)
      const drop = seenByAll(state, z, [a, b])
      if (drop.length) return stepOf(state, 'xy-wing', {
        drop, cells: [pivot, a, b], digits: [z, x, y], units: [sharedUnits(shape, [pivot, a])[0]!, sharedUnits(shape, [pivot, b])[0]!],
        links: linksAlong([node(z, a), node(x, a), node(x, pivot), node(y, pivot), node(y, b), node(z, b)]),
      })
    }
  }
  return null
}

/** Pivot xyz with the pincers xz and yz: one of the three is z. cells: the pivot first. */
export const xyzWing: Finder = state => {
  const { shape, cand } = state
  for (const pivot of cellsWith(state, 3)) {
    const pincers = shape.peers[pivot]!.filter(cell => isPair(cand[cell]!) && !(cand[cell]! & ~cand[pivot]!))
    for (let i = 0; i < pincers.length; i++) for (let j = i + 1; j < pincers.length; j++) {
      const a = pincers[i]!, b = pincers[j]!
      if (cand[a] === cand[b]) continue
      const z = lowest(cand[a]! & cand[b]!), x = lowest(cand[a]! & ~cand[b]!), y = lowest(cand[b]! & ~cand[a]!)
      const drop = seenByAll(state, z, [pivot, a, b])
      if (drop.length) return stepOf(state, 'xyz-wing', {
        drop, cells: [pivot, a, b], digits: [z, x, y], units: [sharedUnits(shape, [pivot, a])[0]!, sharedUnits(shape, [pivot, b])[0]!],
      })
    }
  }
  return null
}

/**
 * Two cells xz that do not see each other, and a unit where every place for x sees one of them: both cannot be x, so one is z.
 * A unit with just two places is taken first. cells: the two cells, then the places that see the first, then the others.
 */
export const wWing: Finder = state => {
  const { shape, cand } = state, { n } = shape, twos = cellsWith(state, 2)
  // What would go if a unit joined the two cells.
  const chances: { one: number; two: number; x: number; z: number; drop: Mark[] }[] = []
  for (const one of twos) for (const two of twos) if (one < two && cand[one] === cand[two] && !sees(shape, one, two)) for (const x of digitsOf(cand[one]!)) {
    const z = lowest(cand[one]! & ~bit(x)), drop = seenByAll(state, z, [one, two])
    if (drop.length) chances.push({ one, two, x, z, drop })
  }
  const places = placesOf(state)
  for (const plain of [true, false]) for (const { one, two, x, z, drop } of chances) for (let unit = 0; unit < 3 * n; unit++) {
    const mask = places[(x - 1) * 3 * n + unit]!
    if (!mask || isPair(mask) !== plain) continue
    const spots = cellsAt(shape, unit, mask)
    const near = spots.filter(cell => sees(shape, one, cell)), far = spots.filter(cell => !near.includes(cell))
    if (near.length && far.length && far.every(cell => sees(shape, two, cell))) return stepOf(state, 'w-wing', {
      drop, cells: [one, two, ...near, ...far], digits: [z, x], units: [unit],
      links: linksAlong([node(z, one), node(x, one), node(x, ...near), node(x, ...far), node(x, two), node(z, two)]),
    })
  }
  return null
}
