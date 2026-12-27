/** Patterns of one digit: two pairs of places joined by a weak link, and the empty rectangle. */
import { bit, sees, unitKind, type Shape } from '../shape.ts'
import { linksAlong, node, pairsOf, seenByAll, stepOf } from './links.ts'
import { cellsAt, placesOf } from './locked.ts'
import { sharedUnits } from './subsets.ts'
import type { Finder, LogicState, Step } from './types.ts'

type Form = 'skyscraper' | 'two-string-kite' | 'turbot-fish'

/** The name of a strong, weak, strong chain, from the units of its two pairs and the unit of the weak link between them. */
function formOf(shape: Shape, one: number, two: number, between: number): Form {
  const a = unitKind(shape, one), b = unitKind(shape, two), inBox = unitKind(shape, between) === 'box'
  if (a === 'box' || b === 'box' || (a === b) === inBox) return 'turbot-fish'
  return a === b ? 'skyscraper' : 'two-string-kite'
}

/** One of the two outer cells holds the digit, so it goes from every cell that sees both. cells: along the chain. units: the pairs, then the weak link. */
function twoPairs(state: LogicState, form: Form): Step | null {
  const { shape } = state, places = placesOf(state)
  for (let digit = 1; digit <= shape.n; digit++) {
    const pairs = pairsOf(shape, places, digit)
    for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) for (let turn = 0; turn < 4; turn++) {
      const one = pairs[i]!, two = pairs[j]!
      const start = turn & 1 ? one.b : one.a, inner = turn & 1 ? one.a : one.b
      const next = turn & 2 ? two.b : two.a, end = turn & 2 ? two.a : two.b
      if (start === next || start === end || inner === end || !sees(shape, inner, next)) continue
      const between = sharedUnits(shape, [inner, next])[0]!
      if (formOf(shape, one.unit, two.unit, between) !== form) continue
      const drop = seenByAll(state, digit, [start, end])
      if (!drop.length) continue
      // When the outer cells see each other as well, the chain is a loop and the inner cells act like them.
      if (sees(shape, start, end)) drop.push(...seenByAll(state, digit, [inner, next]))
      const cells = [start, inner, next, end]
      return stepOf(state, form, { drop, cells, digits: [digit], units: [one.unit, two.unit, between], links: linksAlong(cells.map(cell => node(digit, cell))) })
    }
  }
  return null
}

/** Pairs in two rows (or two columns) that share a column (or a row) at one end. */
export const skyscraper: Finder = state => twoPairs(state, 'skyscraper')
/** A pair in a row and a pair in a column that meet in a box. */
export const twoStringKite: Finder = state => twoPairs(state, 'two-string-kite')
/** Every other strong, weak, strong chain, above all those with a pair in a box. */
export const turbotFish: Finder = state => twoPairs(state, 'turbot-fish')

/**
 * All places of the digit in a box lie on a cross of one row and one column, not all on one arm. A pair outside the box
 * starts on one arm; the digit goes from the cell where the other arm meets the line through the far end of the pair.
 * cells: those in the box, then the near and the far end of the pair. units: the box, then the line of the pair.
 */
export const emptyRectangle: Finder = state => {
  const { shape, cand } = state, { n, r, c, units, rowOf, colOf, boxOf } = shape
  const places = placesOf(state)
  const across = Array.from({ length: r }, (_, i) => ((1 << c) - 1) << (i * c))
  const down = Array.from({ length: c }, (_, j) => across.reduce((mask, _, i) => mask | (1 << (i * c + j)), 0))
  for (let digit = 1; digit <= n; digit++) {
    const pairs = pairsOf(shape, places, digit).filter(pair => pair.unit < 2 * n)
    if (pairs.length) for (let box = 2 * n; box < 3 * n; box++) {
      const mask = places[(digit - 1) * 3 * n + box]!
      for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
        if (mask & ~(across[i]! | down[j]!) || !(mask & ~across[i]!) || !(mask & ~down[j]!)) continue
        const middle = units[box]![i * c + j]!, row = rowOf[middle]!, col = colOf[middle]!
        for (const pair of pairs) for (const near of [pair.a, pair.b]) {
          const far = near === pair.a ? pair.b : pair.a, upright = pair.unit >= n
          if (boxOf[near] === boxOf[middle] || (upright ? rowOf[near] !== row : colOf[near] !== col)) continue
          const cell = upright ? rowOf[far]! * n + col : row * n + colOf[far]!
          if (boxOf[cell] === boxOf[middle] || !(cand[cell]! & bit(digit))) continue
          const inBox = cellsAt(shape, box, mask), onArm = (other: number) => (upright ? rowOf[other] === row : colOf[other] === col)
          return stepOf(state, 'empty-rectangle', {
            drop: [{ cell, digit }], cells: [...inBox, near, far], digits: [digit], units: [box, pair.unit],
            links: linksAlong([node(digit, far), node(digit, near), node(digit, ...inBox.filter(onArm)), node(digit, ...inBox.filter(other => !onArm(other)))]),
          })
        }
      }
    }
  }
  return null
}
