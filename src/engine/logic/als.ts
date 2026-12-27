/** ALS-XZ: two almost locked sets, each k cells of a unit with k + 1 candidates between them. */
import { bit, digitsOf, popcount } from '../shape.ts'
import { node, stepOf, unique } from './links.ts'
import { perShape } from './locked.ts'
import type { Finder, LogicState, Mark, Step } from './types.ts'

interface Als { cells: number[]; mask: number; unit: number }

/** All sets, small ones first. A set that lies in a box and in a line is listed with the box. */
function almostLocked({ shape, cand }: LogicState): Als[] {
  const { n, units, boxOf } = shape
  const free = units.map(unit => unit.filter(cell => cand[cell]))
  const out: Als[] = [], cells: number[] = []
  const grow = (unit: number, from: number, mask: number, size: number): void => {
    const list = free[unit]!, left = size - cells.length
    if (!left) {
      if (popcount(mask) === size + 1 && (unit >= 2 * n || cells.some(cell => boxOf[cell] !== boxOf[cells[0]!]))) out.push({ cells: cells.slice(), mask, unit })
      return
    }
    for (let i = from; i <= list.length - left; i++) {
      const more = mask | cand[list[i]!]!
      if (popcount(more) > size + 1) continue
      cells.push(list[i]!)
      grow(unit, i + 1, more, size)
      cells.pop()
    }
  }
  for (let size = 1; size < n; size++) for (let unit = 0; unit < 3 * n; unit++) grow(unit, 0, 0, size)
  return out
}

const lit = (cell: number): number => 1 << (cell & 31)
/** For each cell the cells that it sees, as a bit mask of 32-bit words. */
const sightOf = perShape(({ size, peers }) => {
  const words = (size + 31) >> 5, sets = new Uint32Array(size * words)
  peers.forEach((seen, cell) => { for (const peer of seen) sets[cell * words + (peer >> 5)]! |= lit(peer) })
  return sets
})

/**
 * Two sets without a common cell share x, and every x of one sees every x of the other. So x is missing in one of them,
 * which is then locked: another common digit z stands in one of the two sets, and goes from the cells that see all its places
 * in both. With a second digit like x both sets are locked: each keeps its other digits, and the two hold both x between them.
 */
export const alsXz: Finder = state => {
  const { shape, cand } = state, { n, size, peers } = shape
  const words = (size + 31) >> 5, sight = sightOf(shape)
  const sets = almostLocked(state)

  // Bit masks of cells. From at(s, digit): the places for the digit in set s, and those outside that see all of them. From at(s, 0): all cells of s.
  const at = (s: number, digit: number) => (s * (n + 1) + digit) * words
  const inside = new Uint32Array(at(sets.length, 0)), outside = new Uint32Array(inside.length)
  const enter = (s: number, digit: number, cells: readonly number[]) => {
    const start = at(s, digit)
    for (const cell of cells) inside[start + (cell >> 5)]! |= lit(cell)
    if (digit) for (const cell of peers[cells[0]!]!)
      if (cand[cell]! & bit(digit) && cells.every(own => sight[own * words + (cell >> 5)]! & lit(cell))) outside[start + (cell >> 5)]! |= lit(cell)
  }
  /** The places outside that see all places in one set, or in both. */
  const seen = (digit: number, a: number, b = a): Mark[] => {
    const out: Mark[] = []
    for (let w = 0, i = at(a, digit), j = at(b, digit); w < words; w++)
      for (let m = outside[i + w]! & outside[j + w]!; m; m &= m - 1) out.push({ cell: w * 32 + 31 - Math.clz32(m & -m), digit })
    return out
  }
  const isBound = (digit: number, a: number, b: number): boolean => {
    for (let w = 0, i = at(a, digit), j = at(b, digit); w < words; w++) if (inside[j + w]! & ~outside[i + w]!) return false
    return true
  }
  const isApart = (a: number, b: number): boolean => {
    for (let w = 0, i = at(a, 0), j = at(b, 0); w < words; w++) if (inside[i + w]! & inside[j + w]!) return false
    return true
  }

  // The sets before this one, by a digit and its first place in the set: at digit * size + cell.
  const earlier: number[][] = []
  for (let a = 0; a < sets.length; a++) {
    const { cells, mask } = sets[a]!, digits = digitsOf(mask)
    const own = digits.map(digit => cells.filter(cell => cand[cell]! & bit(digit)))
    enter(a, 0, cells)
    digits.forEach((digit, i) => enter(a, digit, own[i]!))
    for (const x of digits) for (const { cell } of seen(x, a)) for (const b of earlier[x * size + cell] ?? []) {
      if (!isBound(x, a, b) || !isApart(a, b)) continue
      const others = digitsOf(mask & sets[b]!.mask & ~bit(x)), y = others.find(digit => isBound(digit, a, b))
      const drop = !y ? others.flatMap(z => seen(z, a, b))
        : [...seen(x, a, b), ...seen(y, a, b), ...[a, b].flatMap(s => digitsOf(sets[s]!.mask & ~bit(x) & ~bit(y)).flatMap(z => seen(z, s)))]
      if (drop.length) return stepFor(state, sets[a]!, sets[b]!, y ? [x, y] : [x], drop)
    }
    digits.forEach((digit, i) => (earlier[digit * size + own[i]![0]!] ??= []).push(a))
  }
  return null
}

/** cells and fins: the two sets. digits: first those that go. links: a weak one from every x of one set to every x of the other. */
function stepFor(state: LogicState, a: Als, b: Als, exes: readonly number[], drop: Mark[]): Step | null {
  const nodesIn = ({ cells }: Als, digit: number) => cells.filter(cell => state.cand[cell]! & bit(digit)).map(cell => node(digit, cell))
  return stepOf(state, 'als-xz', {
    drop, cells: a.cells, fins: b.cells, digits: unique([...drop.map(mark => mark.digit), ...exes]), units: [a.unit, b.unit],
    links: exes.flatMap(x => nodesIn(a, x).flatMap(from => nodesIn(b, x).map(to => ({ from, to, strong: false })))),
  })
}
