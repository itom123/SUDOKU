/**
 * What the wing, colour and chain finders share: pairs, common sight, and the implications between candidates.
 *
 * How a chain is written down: `links` run from node to node. A strong link says "if `from` is false, `to` is true",
 * a weak one "if `from` is true, `to` is false". A chain starts and ends with a strong link, so one of its two outer
 * nodes is true. When a last weak link leads back to the start, the chain is a closed loop. `units` is never empty: its
 * first unit is where to look first, for a chain the unit in which it starts.
 */
import { bit, lowest, popcount, sees, type Shape } from '../shape.ts'
import { perShape, placesOf } from './locked.ts'
import { open } from './state.ts'
import { sharedUnits } from './subsets.ts'
import type { Link, LogicState, Mark, Node, Step, TechniqueId } from './types.ts'

/** True for a set of exactly two. */
export function isPair(mask: number): boolean {
  const rest = mask & (mask - 1)
  return rest !== 0 && (rest & (rest - 1)) === 0
}

/** The only two places for a digit in a unit: one of them holds it. */
export interface Pair { unit: number; a: number; b: number }

/** The pairs of a digit, from the table of `placesOf`. Two cells that are a pair in a line and in a box are listed once, with the line. */
export function pairsOf({ n, units }: Shape, places: Uint16Array, digit: number): Pair[] {
  const pairs: Pair[] = []
  for (let u = 0; u < 3 * n; u++) {
    const mask = places[(digit - 1) * 3 * n + u]!
    if (!isPair(mask)) continue
    const a = units[u]![lowest(mask) - 1]!, b = units[u]![lowest(mask & (mask - 1)) - 1]!
    if (u < 2 * n || !pairs.some(pair => pair.a === a && pair.b === b)) pairs.push({ unit: u, a, b })
  }
  return pairs
}

/** The cells with a given number of candidates. */
export function cellsWith({ cand }: LogicState, count: number): number[] {
  const out: number[] = []
  for (let cell = 0; cell < cand.length; cell++) if (popcount(cand[cell]!) === count) out.push(cell)
  return out
}

/** The candidates of a digit that see every one of the cells. */
export const seenByAll = ({ shape, cand }: LogicState, digit: number, cells: readonly number[]): Mark[] =>
  shape.peers[cells[0]!]!.filter(cell => cand[cell]! & bit(digit) && cells.every(other => sees(shape, cell, other))).map(cell => ({ cell, digit }))

export const unique = <T>(list: readonly T[]): T[] => [...new Set(list)]

/** A step, or null when nothing would change on the board. */
export function stepOf(state: LogicState, technique: TechniqueId, parts: Omit<Step, 'technique' | 'place'>): Step | null {
  const drop = open(state, parts.drop)
  return drop.length ? { ...parts, technique, place: [], drop } : null
}

export const node = (digit: number, ...cells: number[]): Node => ({ cells, digit })

/** Links along a row of nodes, strong and weak in turn. */
export const linksAlong = (nodes: readonly Node[], strong = true): Link[] =>
  nodes.slice(1).map((to, i) => ({ from: nodes[i]!, to, strong: (i % 2 === 0) === strong }))

/** The unit that a link runs in; -1 for a link inside a cell. */
export function unitOfLink({ shape, cand }: LogicState, { from, to, strong }: Link): number {
  if (from.digit !== to.digit) return -1
  const ends = [...from.cells, ...to.cells]
  const isAll = (unit: number) => shape.units[unit]!.every(cell => ends.includes(cell) || !(cand[cell]! & bit(from.digit)))
  return sharedUnits(shape, ends).find(unit => !strong || isAll(unit)) ?? -1
}

// ---------------------------------------------------------------------------------------------------------------------

/** Where a box and a line cross. Two or more places of a digit in a crossing are a group: they act as one node of a chain. */
interface Crossing { box: number; line: number; cells: readonly number[] }
/** A crossing as one of its two units sees it: a mask of positions in that unit. */
interface Part { mask: number; crossing: number }

const crossingsOf = perShape(({ n, units }) => {
  const list: Crossing[] = [], parts: Part[][] = units.map(() => [])
  for (let box = 2 * n; box < 3 * n; box++) for (let line = 0; line < 2 * n; line++) {
    const cells = units[line]!.filter(cell => units[box]!.includes(cell))
    if (!cells.length) continue
    for (const u of [box, line]) parts[u]!.push({ mask: cells.reduce((mask, cell) => mask | (1 << units[u]!.indexOf(cell)), 0), crossing: list.length })
    list.push({ box, line, cells })
  }
  return { list, parts }
})

/**
 * Which links a chain may use. digit: those of one digit. cell: strong ones only inside cells of two candidates.
 * all: both. group: both, and groups as nodes.
 */
export type LinkKind = 'digit' | 'cell' | 'all' | 'group'

/** The name of a node: a digit in a cell, or in the crossing with the number place - size. */
const keyOf = (place: number, digit: number): number => place * 16 + digit

/** The strong links as pairs of keys: when `from` falls, `to` is true. */
interface Strong { from: number[]; to: number[] }

function strongLinks(state: LogicState, kind: LinkKind): Strong {
  const { cand, shape } = state, { n, size, units } = shape, { parts } = crossingsOf(shape)
  const strong: Strong = { from: [], to: [] }
  const both = (a: number, b: number) => { strong.from.push(a, b); strong.to.push(b, a) }
  if (kind !== 'digit') cand.forEach((mask, cell) => { if (isPair(mask)) both(keyOf(cell, lowest(mask)), keyOf(cell, lowest(mask & (mask - 1)))) })
  if (kind === 'cell') return strong
  const places = placesOf(state)
  for (let digit = 1; digit <= n; digit++) for (let u = 0; u < 3 * n; u++) {
    const mask = places[(digit - 1) * 3 * n + u]!
    const keyAt = (at: number) => keyOf(units[u]![lowest(at) - 1]!, digit)
    if (isPair(mask)) both(keyAt(mask), keyAt(mask & (mask - 1)))
    else if (kind === 'group' && mask) groupLinks(strong, mask, parts[u]!, keyAt, part => keyOf(size + part.crossing, digit))
  }
  return strong
}

/** When a place or a group of a unit falls, the digit is in what is left there, if that is one place or one group. */
function groupLinks({ from, to }: Strong, mask: number, parts: readonly Part[], keyAt: (at: number) => number, keyFor: (part: Part) => number): void {
  const around = (at: number): Part | undefined => { for (const part of parts) if (!(at & ~part.mask)) return part }
  // All in one crossing is pointing or claiming, not a choice between two nodes.
  if (around(mask)) return
  const link = (key: number, rest: number) => {
    if (!(rest & (rest - 1))) { from.push(key); to.push(keyAt(rest)); return }
    const part = around(rest)
    if (part) { from.push(key); to.push(keyFor(part)) }
  }
  for (let m = mask; m; m &= m - 1) link(keyAt(m), mask & ~(m & -m))
  for (const part of parts) if (popcount(mask & part.mask) > 1) link(keyFor(part), mask & ~part.mask)
}

/** The implications of a position. A set of nodes is a bit mask over some 32-bit words. */
export interface Graph {
  readonly count: number
  /** Nodes below this number have a strong link: first candidates by cell and digit, then groups. The other candidates follow. */
  readonly linked: number
  /** Words in a set of nodes, and in a set of linked nodes. */
  readonly words: number
  readonly linkedWords: number
  readonly cells: readonly (readonly number[])[]
  readonly digits: readonly number[]
  /** Is the node one candidate, not a group? */
  readonly single: readonly boolean[]
  /** What falls when node p is true: a set at p * words. */
  readonly weak: Uint32Array
  /** What is true when node q falls: up to four nodes at q * 4, then -1. */
  readonly strong: Int16Array
  /** What is true after a weak and a strong link from p: a set at p * linkedWords. */
  readonly next: Uint32Array
}

export const has = (sets: Uint32Array, words: number, set: number, member: number): boolean =>
  ((sets[set * words + (member >> 5)]! >>> (member & 31)) & 1) === 1

/** The implications for one kind of links; null when there is no strong link. */
export function graphOf(state: LogicState, kind: LinkKind): Graph | null {
  const { from, to } = strongLinks(state, kind)
  if (!from.length) return null
  const { cand, shape } = state, { size, units, peers } = shape, crossings = crossingsOf(shape).list

  const id = new Int16Array(keyOf(size + crossings.length, 0)).fill(-1), places: number[] = [], digits: number[] = []
  const number = (key: number) => {
    if (id[key]! >= 0) return
    id[key] = places.push(key >> 4) - 1
    digits.push(key & 15)
  }
  Int16Array.from(from).sort().forEach(number)
  const linked = places.length
  cand.forEach((mask, cell) => { for (let m = mask; m; m &= m - 1) number(keyOf(cell, lowest(m))) })
  const count = places.length, words = (count + 31) >> 5, linkedWords = (linked + 31) >> 5
  const single = places.map(place => place < size)
  const cells = places.map((place, p) => (single[p] ? [place] : crossings[place - size]!.cells.filter(cell => cand[cell]! & bit(digits[p]!))))

  const strong = new Int16Array(linked * 4).fill(-1)
  from.forEach((key, i) => {
    let at = id[key]! * 4
    while (strong[at]! >= 0) at++
    strong[at] = id[to[i]!]!
  })

  const weak = new Uint32Array(count * words), next = new Uint32Array(count * linkedWords)
  /** p makes q fall; then the partners of q are true. */
  const fell = (p: number, q: number) => {
    weak[p * words + (q >> 5)]! |= 1 << (q & 31)
    if (q >= linked) return
    for (let at = q * 4; at < q * 4 + 4 && strong[at]! >= 0; at++) next[p * linkedWords + (strong[at]! >> 5)]! |= 1 << (strong[at]! & 31)
  }
  for (let p = 0; p < count; p++) {
    const place = places[p]!, digit = digits[p]!
    if (single[p]) {
      for (const peer of peers[place]!) { const q = id[keyOf(peer, digit)]!; if (q >= 0) fell(p, q) }
      if (kind !== 'digit') for (let m = cand[place]! & ~bit(digit); m; m &= m - 1) fell(p, id[keyOf(place, lowest(m))]!)
      continue
    }
    // A group and a candidate, or two groups, exclude each other when they share a unit but no cell.
    const { box, line } = crossings[place - size]!, own = cells[p]!
    const exclude = (q: number) => { fell(p, q); fell(q, p) }
    for (const cell of [...units[box]!, ...units[line]!]) { const q = id[keyOf(cell, digit)]!; if (q >= 0 && !own.includes(cell)) exclude(q) }
    for (let q = p - 1; q >= 0 && !single[q]; q--) {
      const other = crossings[places[q]! - size]!
      if (digits[q] === digit && (other.box === box || other.line === line) && !cells[q]!.some(cell => own.includes(cell))) exclude(q)
    }
  }
  return { count, linked, words, linkedWords, cells, digits, single, weak, strong, next }
}

/** For every node p all that falls when p is true, along chains of any length: a set at p * words. */
export function fallsOf({ count, linked, words, linkedWords, weak, next }: Graph): Uint32Array {
  const falls = weak.slice()
  const absorb = (p: number): boolean => {
    let fresh = 0
    for (let w = 0; w < linkedWords; w++) for (let m = next[p * linkedWords + w]!; m; m &= m - 1) {
      const other = (w * 32 + 31 - Math.clz32(m & -m)) * words
      for (let i = 0, at = p * words; i < words; i++, at++) {
        const more = falls[other + i]! & ~falls[at]!
        if (more) { falls[at]! |= more; fresh |= more }
      }
    }
    return fresh !== 0
  }
  // Up and down in turn, until a whole round brings nothing new.
  for (let again = true, up = true; again; up = !up) {
    again = false
    for (let i = 0; i < linked; i++) if (absorb(up ? i : linked - 1 - i)) again = true
  }
  for (let p = linked; p < count; p++) absorb(p)
  return falls
}
