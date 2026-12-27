/**
 * Tries to break the logic engine from outside. The slow finders and the step reader below are written from the definitions; they
 * share the numbering of cells, digits and units with the engine, but none of its code.
 *
 * node tools/safe-run.mjs tools/prove-logic.ts <run> <shape or all> <seconds> [seed]   without arguments: sound all 45
 *   sound    every step on random boards: against the solution, and is it the pattern that it names?
 *   missed   the engine against the slow finders, rung by rung, on random boards
 *   rare     the same on positions made for fish, colours and rectangles
 *   hints    hints from the givens and from half-filled boards to the end
 *   rungs    the hardest rung of random minimal boards, and the time per board
 * node tools/safe-run.mjs tools/prove-logic.ts rated <file>   boards with a rating by Sudoku Explainer, one a line
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { SHAPES, bit, type Shape, type ShapeKey } from '../src/engine/shape.ts'
import { decode, encode } from '../src/engine/codec.ts'
import { rng, type Rng } from '../src/engine/rng.ts'
import { fill, isUnique } from '../src/engine/solver.ts'
import { grade } from '../src/engine/logic/grade.ts'
import { hintFor } from '../src/engine/logic/hint.ts'
import { LADDER, RUNG } from '../src/engine/logic/ladder.ts'
import { apply, isSolved, stateOf } from '../src/engine/logic/state.ts'
import type { Link, LogicState, Mark, Node, Step, TechniqueId } from '../src/engine/logic/types.ts'

// The position ------------------------------------------------------------------------------------------------------------

type Kind = 'row' | 'col' | 'box'
interface Geometry { n: number; digits: number[]; units: number[][]; sees: Uint8Array; /** Four cells on two rows and two columns in two boxes. */ rectangles: number[][] }

const geometries = new Map<string, Geometry>()
/** Rows, columns and boxes straight from the size of a box. */
function geometryOf({ key, r, c }: Shape): Geometry {
  const known = geometries.get(key)
  if (known) return known
  const n = r * c, all = Array.from({ length: n * n }, (_, cell) => cell)
  const row = (cell: number) => Math.floor(cell / n), col = (cell: number) => cell % n
  const box = (cell: number) => Math.floor(row(cell) / r) * (n / c) + Math.floor(col(cell) / c)
  const units = [row, col, box].flatMap(line => all.slice(0, n).map(i => all.filter(cell => line(cell) === i)))
  const sees = Uint8Array.from({ length: n ** 4 }, (_, i) => {
    const a = Math.floor(i / n ** 2), b = i % n ** 2
    return a !== b && (row(a) === row(b) || col(a) === col(b) || box(a) === box(b)) ? 1 : 0
  })
  const pairs = all.slice(0, n).flatMap(a => all.slice(a + 1, n).map(b => [a, b] as const))
  const rectangles = pairs.flatMap(([r1, r2]) => pairs.map(([c1, c2]) => [r1 * n + c1, r1 * n + c2, r2 * n + c1, r2 * n + c2])).filter(corners => new Set(corners.map(box)).size === 2)
  const made = { n, digits: all.slice(1, n + 1), units, sees, rectangles }
  geometries.set(key, made)
  return made
}

export interface Position {
  n: number
  digits: number[]
  units: number[][]
  rectangles: number[][]
  /** The cells without a digit. */
  cells: number[]
  /** The open digits of each cell. */
  at: number[][]
  /** The open cells for a digit in a unit: places[unit][digit]. */
  places: number[][][]
  has(cell: number, digit: number): boolean
  sees(a: number, b: number): boolean
}
export function positionOf({ shape, cand }: LogicState): Position {
  const { n, digits, units, sees, rectangles } = geometryOf(shape), size = n * n
  const has = (cell: number, digit: number) => (cand[cell]! >> (digit - 1) & 1) === 1
  const at = Array.from(cand, (_, cell) => digits.filter(digit => has(cell, digit)))
  return {
    n, digits, units, rectangles, at, has, cells: at.flatMap((open, cell) => (open.length ? [cell] : [])),
    places: units.map(unit => [0, ...digits].map(digit => (digit ? unit.filter(cell => has(cell, digit)) : []))),
    sees: (a, b) => sees[a * size + b] === 1,
  }
}
const kindOf = ({ n }: Position, unit: number): Kind => (unit < n ? 'row' : unit < 2 * n ? 'col' : 'box')
const unitsWith = ({ units }: Position, ...cells: number[]): number[] => units.flatMap((unit, u) => (cells.every(cell => unit.includes(cell)) ? [u] : []))
const inOneCrossing = (p: Position, cells: readonly number[]): boolean => {
  const kinds = unitsWith(p, ...cells).map(unit => kindOf(p, unit))
  return kinds.includes('box') && kinds.length > 1
}

// Marks as numbers, so that they can stand in a set --------------------------------------------------------------------------

const keyOf = (cell: number, digit: number): number => cell * 16 + digit
const keysOf = (marks: readonly Mark[]): number[] => marks.map(({ cell, digit }) => keyOf(cell, digit))
const everyMark = (p: Position, use: (cell: number, digit: number) => void): void => { for (const cell of p.cells) for (const digit of p.at[cell]!) use(cell, digit) }
/** The candidates of a digit that see all these cells. */
const seeing = (p: Position, digit: number, cells: readonly number[]): number[] =>
  p.cells.filter(cell => p.has(cell, digit) && cells.every(other => p.sees(cell, other))).map(cell => keyOf(cell, digit))

const count = (set: number): number => { let members = 0; for (; set; set &= set - 1) members++; return members }
const maskOf = (members: Iterable<number>): number => { let set = 0; for (const member of members) set |= 1 << member; return set }
function* choose<T>(list: readonly T[], k: number, from = 0): Generator<T[]> {
  if (!k) { yield []; return }
  for (let i = from; i <= list.length - k; i++) for (const rest of choose(list, k - 1, i + 1)) yield [list[i]!, ...rest]
}
const bothWays = ([a, b]: readonly number[]): [number, number][] => [[a!, b!], [b!, a!]]
/** Works out something about a position only once. */
function once<T>(make: (p: Position) => T): (p: Position) => T {
  const made = new WeakMap<Position, { is: T }>()
  return p => { if (!made.has(p)) made.set(p, { is: make(p) }); return made.get(p)!.is }
}

// Reference finders: everything that a technique can remove (or place) in a position -----------------------------------------

type Reference = (p: Position) => Set<number>
const collect = (find: (p: Position, add: (...keys: number[]) => void) => void): Reference => p => {
  const out = new Set<number>()
  find(p, (...keys) => { for (const key of keys) out.add(key) })
  return out
}
/** Goes through all candidates and keeps those that lead to a contradiction when they are true. */
const refuted = (fails: (p: Position, cell: number, digit: number) => boolean): Reference =>
  collect((p, add) => everyMark(p, (cell, digit) => { if (fails(p, cell, digit)) add(keyOf(cell, digit)) }))

const hiddenSingle = (kinds: Kind[]) => collect((p, add) => p.places.forEach((places, unit) => places.forEach((cells, digit) => {
  if (kinds.includes(kindOf(p, unit)) && cells.length === 1) add(keyOf(cells[0]!, digit))
})))
const nakedSingle = collect((p, add) => p.cells.forEach(cell => { if (p.at[cell]!.length === 1) add(keyOf(cell, p.at[cell]![0]!)) }))

/** Some other unit has its places for the digit only in sight of this one. */
const locked = (kinds: Kind[]) => refuted((p, cell, digit) => p.units.some((unit, u) =>
  kinds.includes(kindOf(p, u)) && !unit.includes(cell) && p.places[u]![digit]!.length > 0 && p.places[u]![digit]!.every(place => p.sees(cell, place))))

/** Do some k of these sets have fewer than k members between them? Then k things have no room. */
function crowded(sets: readonly number[], k: number, from = 0, taken = 0, union = 0): boolean {
  if (taken === k) return true
  for (let i = from; i <= sets.length - (k - taken); i++) {
    const all = union | sets[i]!
    if (count(all) < k && crowded(sets, k, i + 1, taken + 1, all)) return true
  }
  return false
}
/** With the digit in this cell, k cells in its sight have fewer than k digits. */
const naked = (k: number) => refuted((p, cell, digit) => p.units.some(unit =>
  crowded(unit.filter(other => p.at[other]!.length && p.sees(cell, other)).map(other => maskOf(p.at[other]!.filter(d => d !== digit))), k)))
/** With the digit in this cell, k other digits of a unit have fewer than k cells. */
const hidden = (k: number) => refuted((p, cell, digit) => unitsWith(p, cell).some(u =>
  crowded(p.digits.filter(d => d !== digit && p.places[u]![d]!.length).map(d => maskOf(p.places[u]![d]!.filter(place => place !== cell).map(place => p.units[u]!.indexOf(place)))), k)))
/**
 * With the digit in this cell, k parallel lines have places for it in fewer than k crossing lines. Fins are the places that go because
 * the cell sees them in its box. A cover line has to hold a place of the base lines, as in HoDoKu: so one of the k has a place in the
 * crossing line of the cell. (Without that it is a Franken fish, whose cover takes in a box. The ladder has none.)
 */
const fish = (k: number, fins: boolean) => refuted((p, cell, digit) => (['row', 'col'] as const).some(kind => {
  const across = (place: number) => (kind === 'row' ? place % p.n : Math.floor(place / p.n))
  const lines = p.units.flatMap((unit, u) => (kindOf(p, u) === kind && !unit.includes(cell) && p.places[u]![digit]!.length ? [p.places[u]![digit]!] : []))
  const left = lines.map(places => maskOf(places.filter(place => across(place) !== across(cell) && !(fins && p.sees(cell, place))).map(across)))
  return lines.some((places, i) => places.some(place => across(place) === across(cell)) && crowded(left.filter((_, j) => j !== i), k, 0, 1, left[i]!))
}))

const pairsOf = (p: Position, digit: number): { unit: number; ends: number[] }[] =>
  p.places.flatMap((places, unit) => (places[digit]!.length === 2 ? [{ unit, ends: places[digit]! }] : []))
/** a = b - c = e: two pairs, and b sees c. When a sees e as well it is a loop, and one of b and c is true too. */
const twoPairs = (fits: (p: Position, one: number, two: number, joints: number[]) => boolean) => collect((p, add) => {
  for (const digit of p.digits) for (const one of pairsOf(p, digit)) for (const two of pairsOf(p, digit))
    for (const [a, b] of bothWays(one.ends)) for (const [c, e] of bothWays(two.ends)) {
      const hits = new Set([a, b, c, e]).size === 4 && p.sees(b, c) && fits(p, one.unit, two.unit, [b, c]) ? seeing(p, digit, [a, e]) : []
      if (hits.length) add(...hits, ...(p.sees(a, e) ? seeing(p, digit, [b, c]) : []))
    }
})
const isSkyscraper = (p: Position, one: number, two: number, joints: number[]): boolean => {
  const kind = kindOf(p, one)
  return kind !== 'box' && kindOf(p, two) === kind && unitsWith(p, ...joints).some(unit => kindOf(p, unit) === (kind === 'row' ? 'col' : 'row'))
}
const isKite = (p: Position, one: number, two: number, joints: number[]): boolean =>
  [kindOf(p, one), kindOf(p, two)].sort().join() === 'col,row' && unitsWith(p, ...joints).some(unit => kindOf(p, unit) === 'box')

/** A box with its places on a cross, neither arm empty; a pair with one end on an arm, away from the box. The other end meets the other arm. */
const emptyRectangle = collect((p, add) => {
  const rows = p.units.slice(0, p.n), cols = p.units.slice(p.n, 2 * p.n)
  p.units.slice(2 * p.n).forEach((box, b) => {
    for (const digit of p.digits) for (const row of rows) for (const col of cols) {
      const middle = row.find(cell => col.includes(cell))!, places = p.places[2 * p.n + b]![digit]!
      if (!box.includes(middle) || !places.every(cell => row.includes(cell) || col.includes(cell))) continue
      if (!places.some(cell => !row.includes(cell)) || !places.some(cell => !col.includes(cell))) continue
      for (const { unit, ends } of pairsOf(p, digit)) for (const [near, far] of bothWays(ends)) for (const [arm, other, upright] of [[row, col, 'col'], [col, row, 'row']] as const) {
        if (kindOf(p, unit) !== upright || !arm.includes(near) || box.includes(near)) continue
        const cell = p.units[unitsWith(p, far).find(u => kindOf(p, u) !== upright && kindOf(p, u) !== 'box')!]!.find(place => other.includes(place))!
        if (!box.includes(cell) && p.has(cell, digit)) add(keyOf(cell, digit))
      }
    }
  })
})

const pairCells = (p: Position): number[] => p.cells.filter(cell => p.at[cell]!.length === 2)
const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every(member => b.includes(member))
const xyWing = collect((p, add) => {
  const twos = pairCells(p)
  for (const pivot of twos) for (const one of twos) for (const two of twos) for (const [x, y] of bothWays(p.at[pivot]!))
    if (p.sees(pivot, one) && p.sees(pivot, two)) for (const z of p.digits)
      if (z !== x && z !== y && same(p.at[one]!, [x, z]) && same(p.at[two]!, [y, z])) add(...seeing(p, z, [one, two]))
})
const xyzWing = collect((p, add) => {
  const twos = pairCells(p)
  for (const pivot of p.cells) if (p.at[pivot]!.length === 3) for (const z of p.at[pivot]!) {
    const [x, y] = p.at[pivot]!.filter(digit => digit !== z) as [number, number]
    for (const one of twos) for (const two of twos)
      if (p.sees(pivot, one) && p.sees(pivot, two) && same(p.at[one]!, [x, z]) && same(p.at[two]!, [y, z])) add(...seeing(p, z, [pivot, one, two]))
  }
})
const wWing = collect((p, add) => {
  const twos = pairCells(p)
  for (const one of twos) for (const two of twos) if (one !== two && same(p.at[one]!, p.at[two]!) && !p.sees(one, two)) for (const [x, z] of bothWays(p.at[one]!))
    for (const places of p.places) if (places[x]!.length && places[x]!.every(cell => p.sees(cell, one) || p.sees(cell, two))) add(...seeing(p, z, [one, two]))
})

/** Four open cells in two rows, two columns and two boxes that all have the digits a and b. Every type needs two that have nothing else. */
const rectanglesOf = once((p: Position) => p.rectangles.flatMap(corners => {
  if (corners.filter(cell => p.at[cell]!.length === 2).length < 2) return []
  const common = p.at[corners[0]!]!.filter(digit => corners.every(cell => p.has(cell, digit)))
  return [...choose(common, 2)].map(pair => ({ corners, pair }))
}))
/** Two corners on one line have the pair alone; the roof, on the other line, has more in both cells. */
const roofs = (use: (p: Position, add: (...keys: number[]) => void, roof: number[], pair: number[], more: number[]) => void) => collect((p, add) => {
  for (const { corners, pair } of rectanglesOf(p)) for (const roof of choose(corners, 2)) {
    const floor = corners.filter(cell => !roof.includes(cell))
    if (!unitsWith(p, ...roof).some(unit => kindOf(p, unit) !== 'box') || floor.some(cell => p.at[cell]!.length > 2) || roof.some(cell => p.at[cell]!.length === 2)) continue
    use(p, add, roof, pair, p.digits.filter(digit => !pair.includes(digit) && roof.some(cell => p.has(cell, digit))))
  }
})
const uniqueRectangle1 = collect((p, add) => {
  for (const { corners, pair } of rectanglesOf(p)) {
    const wider = corners.filter(cell => p.at[cell]!.length > 2)
    if (wider.length === 1) add(...pair.map(digit => keyOf(wider[0]!, digit)))
  }
})
const uniqueRectangle2 = roofs((p, add, roof, _pair, more) => {
  if (more.length === 1) add(...seeing(p, more[0]!, roof))
})
const uniqueRectangle3 = roofs((p, add, roof, _pair, more) => {
  for (const unit of unitsWith(p, ...roof)) {
    const rest = p.units[unit]!.filter(cell => p.at[cell]!.length && !roof.includes(cell))
    for (const k of [1, 2, 3]) for (const set of choose(rest, k)) {
      const digits = [...new Set([...more, ...set.flatMap(cell => p.at[cell]!)])]
      if (digits.length === k + 1) for (const cell of rest) if (!set.includes(cell)) add(...digits.filter(digit => p.has(cell, digit)).map(digit => keyOf(cell, digit)))
    }
  }
})
const uniqueRectangle4 = roofs((p, add, roof, pair) => {
  for (const unit of unitsWith(p, ...roof)) for (const [digit, partner] of bothWays(pair))
    if (p.places[unit]![digit]!.length === 2) add(...roof.map(cell => keyOf(cell, partner)))
})
/** All open cells have two digits but one, which has three; one of these stands three times in the units of the cell, everything else twice. */
const bug = collect((p, add) => {
  const wide = p.cells.filter(cell => p.at[cell]!.length !== 2), [odd] = wide
  if (wide.length !== 1 || p.at[odd!]!.length !== 3) return
  for (const digit of p.at[odd!]!) if (p.places.every((places, unit) => places.every((cells, d) =>
    cells.length === 0 || cells.length === (d === digit && p.units[unit]!.includes(odd!) ? 3 : 2)))) add(keyOf(odd!, digit))
})

/** A net of pairs can be filled in two ways. A way with two places in sight of each other fails; what falls in every other way goes. */
const colouring = collect((p, add) => {
  for (const digit of p.digits) {
    const pairs = pairsOf(p, digit).map(({ ends }) => ends)
    for (const start of new Set(pairs.flat())) {
      const sides = new Map([[start, 0]])
      for (let grown = true; grown;) {
        grown = false
        for (const ends of pairs) for (const [a, b] of bothWays(ends)) if (sides.has(a) && !sides.has(b)) { sides.set(b, 1 - sides.get(a)!); grown = true }
      }
      const net = [...sides.keys()], ways = [0, 1].map(side => net.filter(cell => sides.get(cell) === side))
      const alive = ways.filter(way => !way.some(a => way.some(b => p.sees(a, b))))
      for (const cell of p.cells) if (p.has(cell, digit) && alive.every(way => !way.includes(cell) && (net.includes(cell) || way.some(other => p.sees(cell, other))))) add(keyOf(cell, digit))
    }
  }
})

/** Every chain of one digit with three pairs or more, no place twice, walked one by one. */
const xChain = collect((p, add) => {
  for (const digit of p.digits) {
    const pairs = pairsOf(p, digit).flatMap(({ ends }) => bothWays(ends))
    const walk = (path: number[]): void => {
      if (path.length >= 6) add(...seeing(p, digit, [path[0]!, path.at(-1)!]))
      for (const [a, b] of pairs) if (p.sees(path.at(-1)!, a) && !path.includes(a) && !path.includes(b)) walk([...path, a, b])
    }
    pairs.forEach(walk)
  }
})

/** What a true node forces by itself. A node is one place or more of a digit; more than one lie where a box and a line cross. */
interface Forced { falls: number[]; rises: Node[] }
type Passes = 'cells' | 'all' | 'groups'
/** Follows "this is true" link by link. `passes` tells what hands it on: cells with two digits, pairs in units as well, or groups too. */
function follower(p: Position, passes: Passes): (start: Node) => Set<number> {
  const known = new Map<string, Forced>()
  const name = ({ cells, digit }: Node) => `${digit}:${cells.join()}`
  const forcedBy = ({ cells, digit }: Node): Forced => {
    const falls = seeing(p, digit, cells), rises: Node[] = []
    if (cells.length === 1) falls.push(...p.at[cells[0]!]!.filter(other => other !== digit).map(other => keyOf(cells[0]!, other)))
    const gone = new Set(falls)
    for (const key of falls) {
      const cell = key >> 4, d = key & 15, open = p.at[cell]!
      if (open.length === 2) rises.push({ cells: [cell], digit: open.find(other => other !== d)! })
      if (passes !== 'cells') for (const unit of unitsWith(p, cell)) {
        const all = p.places[unit]![d]!, rest = all.filter(place => !gone.has(keyOf(place, d)))
        if (passes === 'groups' ? rest.length === 1 || (rest.length > 1 && inOneCrossing(p, rest)) : rest.length === 1 && all.length === 2) rises.push({ cells: rest, digit: d })
      }
    }
    return { falls, rises: rises.filter((one, i) => rises.findIndex(other => name(other) === name(one)) === i) }
  }
  return start => {
    const fallen = new Set<number>(), seen = new Set([name(start)])
    for (const queue = [start]; queue.length;) {
      const next = queue.pop()!
      if (!known.has(name(next))) known.set(name(next), forcedBy(next))
      const { falls, rises } = known.get(name(next))!
      for (const key of falls) fallen.add(key)
      for (const node of rises) if (!seen.has(name(node))) { seen.add(name(node)); queue.push(node) }
    }
    return fallen
  }
}
/** For every candidate all that falls when it is true. */
const wavesOf = (passes: Passes) => once((p: Position) => {
  const follow = follower(p, passes), waves = new Map<number, Set<number>>()
  everyMark(p, (cell, digit) => waves.set(keyOf(cell, digit), follow({ cells: [cell], digit })))
  return waves
})
const grouped = wavesOf('groups')
const contradicts = (waves: (p: Position) => Map<number, Set<number>>) => collect((p, add) => { for (const [key, fallen] of waves(p)) if (fallen.has(key)) add(key) })
/** One of the digits of a cell is true, and one of the places in a unit: what falls each time goes. */
const forcing = collect((p, add) => {
  const falls = (cell: number, digit: number) => grouped(p).get(keyOf(cell, digit))!
  const choices = [...p.cells.map(cell => p.at[cell]!.map(digit => falls(cell, digit))), ...p.places.flatMap(places => places.map((cells, digit) => cells.map(cell => falls(cell, digit))))]
  for (const [first, ...rest] of choices) if (rest.length) for (const key of first!) if (rest.every(fallen => fallen.has(key))) add(key)
})

interface Als { cells: number[]; digits: number[]; /** By digit. */ places: number[][] }
/** All sets of cells in a unit that have one digit more than cells. */
function almostLocked(p: Position): Als[] {
  const out = new Map<string, Als>()
  for (const unit of p.units) {
    const open = unit.filter(cell => p.at[cell]!.length), masks = open.map(cell => maskOf(p.at[cell]!))
    const walk = (from: number, cells: number[], union: number): void => {
      if (cells.length && count(union) === cells.length + 1) {
        const places = [0, ...p.digits].map(digit => (digit ? cells.filter(cell => p.has(cell, digit)) : []))
        out.set(cells.join(), { cells, places, digits: p.digits.filter(digit => places[digit]!.length) })
      }
      for (let i = from; i < open.length; i++) walk(i + 1, [...cells, open[i]!], union | masks[i]!)
    }
    walk(0, [], 0)
  }
  return [...out.values()]
}
const alsXz = collect((p, add) => {
  const sets = almostLocked(p)
  for (const a of sets) {
    const joined = new Map<Als, number[]>()
    for (const x of a.digits) {
      const near = new Set(seeing(p, x, a.places[x]!).map(key => key >> 4))
      for (const b of sets) if (b.places[x]!.length && b.places[x]!.every(cell => near.has(cell)) && !b.cells.some(cell => a.cells.includes(cell))) joined.set(b, [...(joined.get(b) ?? []), x])
    }
    for (const [b, exes] of joined) {
      for (const z of a.digits) if (b.places[z]!.length && exes.some(x => x !== z)) add(...seeing(p, z, [...a.places[z]!, ...b.places[z]!]))
      if (exes.length > 1) for (const { digits, places } of [a, b]) for (const z of digits) if (!exes.includes(z)) add(...seeing(p, z, places[z]!))
    }
  }
})

export const REFERENCE: Readonly<Record<TechniqueId, Reference>> = {
  'hidden-single-box': hiddenSingle(['box']), 'hidden-single-line': hiddenSingle(['row', 'col']), 'naked-single': nakedSingle,
  pointing: locked(['box']), claiming: locked(['row', 'col']),
  'naked-pair': naked(2), 'naked-triple': naked(3), 'naked-quad': naked(4), 'hidden-pair': hidden(2), 'hidden-triple': hidden(3), 'hidden-quad': hidden(4),
  'x-wing': fish(2, false), swordfish: fish(3, false), jellyfish: fish(4, false),
  'finned-x-wing': fish(2, true), 'finned-swordfish': fish(3, true), 'finned-jellyfish': fish(4, true),
  skyscraper: twoPairs(isSkyscraper), 'two-string-kite': twoPairs(isKite), 'turbot-fish': twoPairs(() => true), 'empty-rectangle': emptyRectangle,
  'xy-wing': xyWing, 'xyz-wing': xyzWing, 'w-wing': wWing,
  'unique-rectangle-1': uniqueRectangle1, 'unique-rectangle-2': uniqueRectangle2, 'unique-rectangle-3': uniqueRectangle3, 'unique-rectangle-4': uniqueRectangle4, bug,
  'simple-colouring': colouring, 'x-chain': xChain, 'xy-chain': contradicts(wavesOf('cells')), 'als-xz': alsXz,
  aic: contradicts(wavesOf('all')), 'grouped-aic': contradicts(grouped), 'forcing-chain': forcing,
}

// Reading a step back from the board -----------------------------------------------------------------------------------------

const strictly = (condition: boolean, what: string): void => { if (!condition) throw new Error(what) }
const isNode = (p: Position, { cells, digit }: Node): boolean =>
  cells.length > 0 && cells.every(cell => p.has(cell, digit)) && (cells.length === 1 || inOneCrossing(p, cells))
/** They cannot both be true. */
const isWeak = (p: Position, a: Node, b: Node): boolean => a.digit === b.digit
  ? a.cells.every(one => b.cells.every(two => p.sees(one, two)))
  : a.cells.length === 1 && b.cells.length === 1 && a.cells[0] === b.cells[0]
/** They cannot both be false. */
const isStrong = (p: Position, a: Node, b: Node): boolean => a.digit === b.digit
  ? p.places.some(places => places[a.digit]!.length > 0 && same(places[a.digit]!, [...a.cells, ...b.cells]))
  : a.cells.length === 1 && b.cells.length === 1 && a.cells[0] === b.cells[0] && same(p.at[a.cells[0]!]!, [a.digit, b.digit])
const isSame = (a: Node, b: Node): boolean => a.digit === b.digit && same(a.cells, b.cells)
/** The candidates that cannot stand together with any of the nodes. */
function hitBy(p: Position, nodes: readonly Node[]): number[] {
  const out: number[] = []
  everyMark(p, (cell, digit) => { if (nodes.every(node => isWeak(p, { cells: [cell], digit }, node))) out.push(keyOf(cell, digit)) })
  return out
}
function checkLinks(p: Position, links: readonly Link[]): void {
  for (const { from, to, strong } of links) {
    strictly(isNode(p, from) && isNode(p, to), 'an end of a link is no node')
    strictly((strong ? isStrong : isWeak)(p, from, to), strong ? 'a strong link is not strong' : 'a weak link is not weak')
  }
}
/** The nodes of a chain whose links are strong and weak in turn and hang together; it starts with a link of the given kind. */
function nodesAlong(p: Position, links: readonly Link[], strong: boolean): Node[] {
  checkLinks(p, links)
  links.forEach((link, i) => {
    strictly(link.strong === ((i % 2 === 0) === strong), 'the links are not strong and weak in turn')
    if (i) strictly(isSame(links[i - 1]!.to, link.from), 'the chain is torn')
  })
  return [...links.map(link => link.from), links.at(-1)!.to]
}
/** One of the two ends is true, and in a closed loop one of the two at every weak link. */
function chainHits(p: Position, step: Step): { nodes: Node[]; hits: number[] } {
  const links = step.links ?? [], nodes = nodesAlong(p, links, true), closed = links.length % 2 === 0
  if (closed) strictly(isSame(nodes.at(-1)!, nodes[0]!), 'an even chain does not close')
  else strictly(links.at(-1)!.strong, 'a chain ends with a weak link')
  const ends = closed ? [nodes[0]!, nodes.at(-2)!] : [nodes[0]!, nodes.at(-1)!]
  strictly(closed === isWeak(p, ends[0]!, ends[1]!), closed ? 'a loop is not closed' : 'a loop is not named')
  const hits = [ends, ...(closed ? links.filter(link => !link.strong).map(({ from, to }) => [from, to]) : [])].flatMap(pair => hitBy(p, pair))
  return { nodes: closed ? nodes.slice(0, -1) : nodes, hits }
}
const single = (digit: number, ...cells: number[]): Node => ({ cells, digit })
const expectChain = (p: Position, step: Step, nodes: Node[]): void => {
  const links = step.links ?? []
  strictly(links.length === nodes.length - 1 && nodesAlong(p, links, true).every((node, i) => isSame(node, nodes[i]!)), 'the links do not follow the pattern')
}

type Two = [number, number]
type Three = [number, number, number]
type Four = [number, number, number, number]
/** Reads the pattern of a step from the board. Throws when it is not there, and returns all that it removes (or places). */
type Reading = (p: Position, step: Step) => number[]
const readSingle = (kinds: Kind[]): Reading => (p, { cells, digits: [digit], units: [unit] }) => {
  strictly(kinds.includes(kindOf(p, unit!)) && cells.length === 1 && same(p.places[unit!]![digit!]!, cells), 'the digit has another place')
  return [keyOf(cells[0]!, digit!)]
}
const readLocked = (from: Kind[], to: Kind[]): Reading => (p, { cells, digits: [digit], units: [one, two] }) => {
  strictly(from.includes(kindOf(p, one!)) && to.includes(kindOf(p, two!)), 'the units are of the wrong kind')
  strictly(cells.length > 1 && same(p.places[one!]![digit!]!, cells) && cells.every(cell => p.units[two!]!.includes(cell)), 'the places are not locked')
  return p.places[two!]![digit!]!.filter(cell => !cells.includes(cell)).map(cell => keyOf(cell, digit!))
}
const readNaked = (k: number): Reading => (p, { cells, digits, units }) => {
  strictly(cells.length === k && digits.length === k && same([...new Set(cells.flatMap(cell => p.at[cell]!))], digits), 'the cells hold other digits')
  strictly(units.length > 0 && units.every(unit => cells.every(cell => p.units[unit]!.includes(cell))), 'a unit does not hold the cells')
  return digits.flatMap(digit => seeing(p, digit, cells))
}
const readHidden = (k: number): Reading => (p, { cells, digits, units: [unit] }) => {
  strictly(cells.length === k && digits.length === k && same([...new Set(digits.flatMap(digit => p.places[unit!]![digit]!))], cells), 'the digits have other places')
  strictly(digits.every(digit => p.places[unit!]![digit]!.length > 1), 'a digit has one place only')
  return cells.flatMap(cell => p.at[cell]!.filter(digit => !digits.includes(digit)).map(digit => keyOf(cell, digit)))
}
const readFish = (k: number, finned: boolean): Reading => (p, { cells, digits: [digit], units, fins = [] }) => {
  const base = units.slice(0, k), cover = units.slice(k), kinds = [base, cover].map(lines => [...new Set(lines.map(unit => kindOf(p, unit)))].join())
  strictly(base.length === k && cover.length === k && new Set(units).size === 2 * k && ['row|col', 'col|row'].includes(kinds.join('|')), 'the lines are not k and k')
  const covered = (cell: number) => cover.some(unit => p.units[unit]!.includes(cell)), places = base.flatMap(unit => p.places[unit]![digit!]!)
  strictly(same(places.filter(covered), cells) && same(places.filter(cell => !covered(cell)), fins), 'cells or fins are not those of the base lines')
  strictly(finned === fins.length > 0 && (!finned || unitsWith(p, ...fins).some(unit => kindOf(p, unit) === 'box')), 'the fins are not in one box')
  return cover.flatMap(unit => p.places[unit]![digit!]!).filter(cell => !places.includes(cell) && fins.every(fin => p.sees(cell, fin))).map(cell => keyOf(cell, digit!))
}
const readTwoPairs = (fits: (p: Position, one: number, two: number, joints: number[]) => boolean): Reading => (p, step) => {
  const [a, b, c, e] = step.cells as Four, [digit] = step.digits as [number], [one, two, joint] = step.units as Three
  strictly(same(p.places[one]![digit]!, [a, b]) && same(p.places[two]![digit]!, [c, e]), 'the pairs are no pairs')
  strictly(fits(p, one, two, [b, c]) && [b, c].every(cell => p.units[joint]!.includes(cell)), 'the pairs meet in another way')
  expectChain(p, step, [a, b, c, e].map(cell => single(digit, cell)))
  return [...seeing(p, digit, [a, e]), ...(p.sees(a, e) ? seeing(p, digit, [b, c]) : [])]
}
const readRectangle = (p: Position, corners: number[], pair: number[]): void => {
  strictly(corners.length === 4 && corners.every(cell => pair.every(digit => p.has(cell, digit))), 'the corners do not all have the pair')
  strictly((['row', 'col', 'box'] as const).every(kind => new Set(corners.flatMap(cell => unitsWith(p, cell).filter(unit => kindOf(p, unit) === kind))).size === 2), 'no rectangle in two boxes')
}
const readRoof = (p: Position, { cells: floor, fins = [], digits }: Step, pair = digits.slice(0, 2)): { roof: number[]; more: number[] } => {
  const roof = fins.slice(0, 2)
  readRectangle(p, [...floor, ...roof], pair)
  strictly(floor.every(cell => p.at[cell]!.length === 2) && roof.every(cell => p.at[cell]!.length > 2), 'floor or roof is wrong')
  strictly(unitsWith(p, ...roof).some(unit => kindOf(p, unit) !== 'box'), 'the roof is no side')
  return { roof, more: [...new Set(roof.flatMap(cell => p.at[cell]!))].filter(digit => !pair.includes(digit)) }
}
const readChain = (fits: (nodes: Node[], strongs: number, step: Step) => boolean): Reading => (p, step) => {
  const { nodes, hits } = chainHits(p, step)
  strictly(fits(nodes, step.links!.filter(link => link.strong).length, step), 'a chain of another kind')
  strictly(same([...new Set(nodes.flatMap(node => node.cells))], step.cells) && same([...new Set(nodes.map(node => node.digit))], step.digits), 'cells or digits are not those of the chain')
  const inUnit = step.links!.find(({ from, to }) => from.digit === to.digit)!
  strictly(step.units.length === 1 && [...inUnit.from.cells, ...inUnit.to.cells].every(cell => p.units[step.units[0]!]!.includes(cell)), 'the unit is not where the chain starts')
  return hits
}
const READ: Readonly<Record<TechniqueId, Reading>> = {
  'hidden-single-box': readSingle(['box']), 'hidden-single-line': readSingle(['row', 'col']),
  'naked-single': (p, { cells: [cell], digits, units }) => {
    strictly(same(p.at[cell!]!, digits) && digits.length === 1 && same(units, unitsWith(p, cell!)), 'the cell has another digit')
    return [keyOf(cell!, digits[0]!)]
  },
  pointing: readLocked(['box'], ['row', 'col']), claiming: readLocked(['row', 'col'], ['box']),
  'naked-pair': readNaked(2), 'naked-triple': readNaked(3), 'naked-quad': readNaked(4), 'hidden-pair': readHidden(2), 'hidden-triple': readHidden(3), 'hidden-quad': readHidden(4),
  'x-wing': readFish(2, false), swordfish: readFish(3, false), jellyfish: readFish(4, false),
  'finned-x-wing': readFish(2, true), 'finned-swordfish': readFish(3, true), 'finned-jellyfish': readFish(4, true),
  skyscraper: readTwoPairs(isSkyscraper), 'two-string-kite': readTwoPairs(isKite),
  'turbot-fish': readTwoPairs((...all) => !isSkyscraper(...all) && !isKite(...all)),
  'empty-rectangle': (p, step) => {
    const [digit] = step.digits as [number], [box, unit] = step.units as Two, inBox = step.cells.slice(0, -2), [near, far] = step.cells.slice(-2) as Two
    strictly(kindOf(p, box) === 'box' && same(p.places[box]![digit]!, inBox) && same(p.places[unit]![digit]!, [near, far]), 'box or pair is wrong')
    const across = unitsWith(p, near).find(u => kindOf(p, u) !== 'box' && u !== unit)!
    const arm = inBox.filter(cell => p.units[across]!.includes(cell)), other = inBox.filter(cell => !arm.includes(cell))
    strictly(kindOf(p, unit) !== 'box' && arm.length > 0 && other.length > 0 && !p.units[box]!.includes(near), 'an arm is missing')
    const crossing = unitsWith(p, ...other).filter(u => kindOf(p, u) === kindOf(p, unit))
    strictly(crossing.length === 1 && arm.some(cell => !p.units[crossing[0]!]!.includes(cell)), 'the box has no cross')
    expectChain(p, step, [single(digit, far), single(digit, near), single(digit, ...arm), single(digit, ...other)])
    return hitBy(p, [single(digit, far), single(digit, ...other)])
  },
  'xy-wing': (p, step) => {
    const [pivot, one, two] = step.cells as Three, [z, x, y] = step.digits as Three, [first, second] = step.units as Two
    strictly(same(p.at[pivot]!, [x, y]) && same(p.at[one]!, [x, z]) && same(p.at[two]!, [y, z]), 'the cells have other digits')
    strictly([pivot, one].every(cell => p.units[first]!.includes(cell)) && [pivot, two].every(cell => p.units[second]!.includes(cell)), 'a unit does not join the cells')
    expectChain(p, step, [single(z, one), single(x, one), single(x, pivot), single(y, pivot), single(y, two), single(z, two)])
    return seeing(p, z, [one, two])
  },
  'xyz-wing': (p, step) => {
    const [pivot, one, two] = step.cells as Three, [z, x, y] = step.digits as Three, [first, second] = step.units as Two
    strictly(same(p.at[pivot]!, [x, y, z]) && same(p.at[one]!, [x, z]) && same(p.at[two]!, [y, z]), 'the cells have other digits')
    strictly([pivot, one].every(cell => p.units[first]!.includes(cell)) && [pivot, two].every(cell => p.units[second]!.includes(cell)), 'a unit does not join the cells')
    return seeing(p, z, [pivot, one, two])
  },
  'w-wing': (p, step) => {
    const [one, two, ...places] = step.cells as [number, number, ...number[]], [z, x] = step.digits as Two, [unit] = step.units as [number]
    const near = places.filter(cell => p.sees(cell, one)), far = places.filter(cell => !p.sees(cell, one))
    strictly(same(p.at[one]!, [x, z]) && same(p.at[two]!, [x, z]) && !p.sees(one, two), 'the two cells are wrong')
    strictly(same(p.places[unit]![x]!, places) && near.length > 0 && far.length > 0 && far.every(cell => p.sees(cell, two)), 'the unit does not join them')
    expectChain(p, step, [single(z, one), single(x, one), single(x, ...near), single(x, ...far), single(x, two), single(z, two)])
    return seeing(p, z, [one, two])
  },
  'unique-rectangle-1': (p, { cells, fins = [], digits, units }) => {
    readRectangle(p, [...cells, ...fins], digits)
    strictly(cells.length === 3 && cells.every(cell => p.at[cell]!.length === 2) && p.at[fins[0]!]!.length > 2, 'not three cells with the pair alone')
    strictly(units.length === 4 && [...cells, ...fins].every(cell => units.filter(unit => p.units[unit]!.includes(cell)).length === 2), 'the units are not the four lines')
    return digits.map(digit => keyOf(fins[0]!, digit))
  },
  'unique-rectangle-2': (p, step) => {
    const { roof, more } = readRoof(p, step)
    strictly(more.length === 1 && step.digits[2] === more[0] && step.fins!.length === 2, 'the roof has more than one digit')
    return seeing(p, more[0]!, roof)
  },
  'unique-rectangle-3': (p, step) => {
    const { roof, more } = readRoof(p, step), set = step.fins!.slice(2), [unit] = step.units as [number]
    const digits = [...new Set([...more, ...set.flatMap(cell => p.at[cell]!)])]
    strictly(set.length > 0 && digits.length === set.length + 1 && [...roof, ...set].every(cell => p.units[unit]!.includes(cell)), 'the set is not locked')
    strictly(same([...new Set([...step.digits.slice(0, 2), ...digits])], step.digits), 'other digits are named')
    return p.units[unit]!.filter(cell => !roof.includes(cell) && !set.includes(cell)).flatMap(cell => digits.filter(digit => p.has(cell, digit)).map(digit => keyOf(cell, digit)))
  },
  'unique-rectangle-4': (p, step) => {
    const { roof } = readRoof(p, step), [digit, partner] = step.digits as [number, number], [unit] = step.units as [number]
    strictly(step.digits.length === 2 && step.fins!.length === 2 && same(p.places[unit]![digit]!, roof), 'the digit has another place')
    return roof.map(cell => keyOf(cell, partner))
  },
  bug: (p, { cells: [cell], digits: [digit] }) => {
    const found = [...bug(p)]
    strictly(found.includes(keyOf(cell!, digit!)), 'no such pattern')
    return found
  },
  'simple-colouring': (p, { cells, fins = [], digits: [digit], links = [], drop }) => {
    checkLinks(p, links)
    strictly(links.every(({ from, to, strong }) => strong && from.digit === digit && to.digit === digit && cells.includes(from.cells[0]!) !== cells.includes(to.cells[0]!)), 'a pair has one colour')
    const net = new Set(links.slice(0, 1).flatMap(link => link.from.cells))
    for (const _ of links) for (const { from, to } of links) if (net.has(from.cells[0]!) || net.has(to.cells[0]!)) { net.add(from.cells[0]!); net.add(to.cells[0]!) }
    strictly(same([...net], [...cells, ...fins]) && !cells.some(cell => fins.includes(cell)), 'the colours are not one net')
    const pairs = new Set(pairsOf(p, digit!).filter(({ ends }) => ends.some(cell => net.has(cell))).map(({ ends }) => ends.join()))
    strictly(links.length === pairs.size && links.every(({ from, to }) => pairs.has([from.cells[0]!, to.cells[0]!].sort((a, b) => a - b).join())), 'a pair of the net is missing')
    if (drop.some(mark => net.has(mark.cell))) {
      strictly(fins.some(a => fins.some(b => p.sees(a, b))), 'the false colour does not meet itself')
      return fins.map(cell => keyOf(cell, digit!))
    }
    return p.cells.filter(cell => p.has(cell, digit!) && !net.has(cell) && [cells, fins].every(side => side.some(other => p.sees(cell, other)))).map(cell => keyOf(cell, digit!))
  },
  'x-chain': readChain((nodes, strongs, step) => step.digits.length === 1 && strongs >= 3 && nodes.every(node => node.cells.length === 1)),
  'xy-chain': readChain((nodes, strongs, step) => strongs >= 4 && nodes.every(node => node.cells.length === 1) && step.links!.every(({ from, to, strong }) => strong === (from.digit !== to.digit))),
  aic: readChain((nodes, strongs) => strongs >= 2 && nodes.every(node => node.cells.length === 1)),
  'grouped-aic': readChain((nodes, strongs) => strongs >= 2 && nodes.some(node => node.cells.length > 1)),
  'als-xz': (p, { cells, fins = [], digits, units, links = [], drop }) => {
    checkLinks(p, links)
    const sets = [cells, fins], holding = (set: number[], digit: number) => set.filter(cell => p.has(cell, digit)), own = sets.map(set => [...new Set(set.flatMap(cell => p.at[cell]!))])
    strictly(sets.every((set, i) => own[i]!.length === set.length + 1 && set.every(cell => p.units[units[i]!]!.includes(cell))) && !cells.some(cell => fins.includes(cell)), 'a set is not almost locked')
    const exes = [...new Set(links.map(link => link.from.digit))]
    strictly(exes.length > 0 && exes.length < 3 && links.length === exes.reduce((sum, x) => sum + holding(cells, x).length * holding(fins, x).length, 0), 'not all places of x are linked')
    strictly(links.every(({ from, to, strong }) => !strong && cells.includes(from.cells[0]!) && fins.includes(to.cells[0]!)) && exes.every(x => own.every(set => set.includes(x))), 'x does not link the sets')
    strictly(same([...new Set([...drop.map(mark => mark.digit), ...exes])], digits), 'other digits are named')
    const common = own[0]!.filter(z => own[1]!.includes(z) && (exes.length > 1 || !exes.includes(z)))
    return [...common.flatMap(z => seeing(p, z, [...holding(cells, z), ...holding(fins, z)])),
      ...(exes.length > 1 ? sets.flatMap((set, i) => own[i]!.filter(z => !exes.includes(z)).flatMap(z => seeing(p, z, holding(set, z)))) : [])]
  },
  'forcing-chain': (p, { cells, digits, units: [unit], links = [] }) => {
    const starts = cells.length === 1 ? p.at[cells[0]!]!.map(digit => single(digit, cells[0]!)) : cells.map(cell => single(digits[0]!, cell))
    strictly(cells.every(cell => p.units[unit!]!.includes(cell)), 'the unit does not hold the starts')
    strictly(starts.length > 1 && (cells.length === 1 ? same(p.at[cells[0]!]!, digits) : digits.length === 1 && same(p.places[unit!]![digits[0]!]!, cells)), 'the starts are not all there are')
    const ends: Node[] = [], goals: Node[] = [], open = [...starts]
    let at = 0
    while (open.length) {
      const next = open.findIndex(start => at < links.length && isSame(links[at]!.from, start))
      strictly(next >= 0, 'a branch is missing')
      open.splice(next, 1)
      let to = at + 1
      while (to < links.length && links[to]!.strong !== links[to - 1]!.strong && isSame(links[to - 1]!.to, links[to]!.from)) to++
      const nodes = nodesAlong(p, links.slice(at, to), false)
      strictly(!links[to - 1]!.strong, 'a branch ends with a strong link')
      ends.push(nodes.at(-2)!); goals.push(nodes.at(-1)!)
      at = to
    }
    strictly(at === links.length && goals.every(goal => isSame(goal, goals[0]!)), 'the branches do not meet')
    return hitBy(p, ends)
  },
}
/** What is wrong with a step in a position: nothing, one hopes. */
export function faultsOf(state: LogicState, step: Step, p = positionOf(state)): string[] {
  const out: string[] = [], placed = keysOf(step.place), dropped = keysOf(step.drop)
  try {
    const want = new Set(READ[step.technique](p, step)), says = placed.length ? placed : dropped
    if (placed.length && dropped.length || !says.length) out.push('it does both or nothing')
    if (says.some(key => !want.has(key))) out.push('it says more than the pattern')
    if ([...want].some(key => !says.includes(key))) out.push('it says less than the pattern')
  } catch (error) { out.push((error as Error).message) }
  const pattern = [...step.cells, ...(step.fins ?? [])]
  if (!step.cells.length || !step.digits.length || !step.units.length) out.push('nothing to look at')
  if (new Set(pattern).size !== pattern.length || new Set([...placed, ...dropped]).size !== placed.length + dropped.length) out.push('something is named twice')
  if (step.drop.some(({ cell, digit }) => !p.has(cell, digit))) out.push('a candidate that goes was not there')
  return out
}

// Boards and positions to try -------------------------------------------------------------------------------------------------

const wrongIn = (solution: ArrayLike<number>, step: Step): boolean =>
  step.drop.some(({ cell, digit }) => solution[cell] === digit) || step.place.some(({ cell, digit }) => solution[cell] !== digit)

/** Takes givens away one by one, in random order and without symmetry, as long as one solution is left. */
export function minimal(shape: Shape, solution: ArrayLike<number>, random: Rng, floor = 0): Uint8Array {
  const grid = Uint8Array.from(solution)
  let givens = shape.size
  for (const cell of random.shuffle([...grid.keys()])) {
    if (givens <= floor) break
    const digit = grid[cell]!
    grid[cell] = 0
    if (isUnique(shape, grid, 3000)) givens--
    else grid[cell] = digit
  }
  return grid
}
export interface Board { givens: Uint8Array; solution: Uint8Array }
export function randomBoard(shape: Shape, random: Rng, share = 0): Board {
  const solution = fill(shape, random)
  return { solution, givens: minimal(shape, solution, random, Math.round(shape.size * share)) }
}
/** Some of the solution, as a player may have written it. */
export const halfFilled = ({ solution }: Board, share: number, random: Rng): Uint8Array => solution.map(digit => (random() < share ? digit : 0))
/** Removes one wrong candidate, as a harder technique would. */
export function nudge(state: LogicState, solution: ArrayLike<number>, random: Rng): void {
  const wrong: number[] = []
  everyMark(positionOf(state), (cell, digit) => { if (solution[cell] !== digit) wrong.push(keyOf(cell, digit)) })
  if (!wrong.length) return
  const key = wrong[random.int(wrong.length)]!
  state.cand[key >> 4]! &= ~bit(key & 15)
}

/**
 * The true places of one digit and some others. No other digit is in the way, so such positions are quick to make and to search. In
 * every second one some lines have their places in few crossing lines, with a stray one now and then: a fish, with fins or without.
 */
export function oneDigit(shape: Shape, random: Rng): { state: LogicState; solution: Uint8Array } {
  const { n } = shape, solution = fill(shape, random), state = stateOf(shape, new Uint8Array(shape.size)), digit = 1 + random.int(n), density = (2 + 2 * random()) / n
  const [line, across] = random.int(2) ? [shape.rowOf, shape.colOf] : [shape.colOf, shape.rowOf], few = random.int(2) ? 2 + random.int(3) : 0
  const base = new Set(random.shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, few)), cover = new Set<number>()
  solution.forEach((own, cell) => { if (own === digit && base.has(line[cell]!)) cover.add(across[cell]!) })
  const share = (cell: number) => (!base.has(line[cell]!) ? density : cover.has(across[cell]!) ? 0.6 : 0.04)
  solution.forEach((own, cell) => { state.cand[cell] = own === digit || random() < share(cell) ? bit(digit) : 0 })
  return { state, solution }
}
/**
 * A rectangle with a pair in its floor and more in its roof, some cells beside the roof that hold few digits, and the rest of its units
 * wide open. It belongs to no board, but the finders do not know that.
 */
export function rectangleState(shape: Shape, random: Rng): LogicState {
  const { rectangles, digits, units } = geometryOf(shape), state = stateOf(shape, new Uint8Array(shape.size))
  const set = (list: number[]) => list.reduce((all, digit) => all | bit(digit), 0), some = (list: number[], least: number) => random.shuffle([...list]).slice(0, least + random.int(list.length - least + 1))
  const [a, b, ...others] = random.shuffle([...digits]) as Four, corners = rectangles[random.int(rectangles.length)]!
  const roof = [[0, 1], [2, 3], [0, 2], [1, 3]][random.int(4)]!.map(i => corners[i]!), size = random.int(4), pool = others.slice(0, size + 1)
  const unit = random.shuffle(units.filter(cells => roof.every(cell => cells.includes(cell))))[0]!, beside = unit.filter(cell => !roof.includes(cell))
  const near = new Set(units.filter(cells => corners.some(cell => cells.includes(cell))).flat())
  state.cand.forEach((_, cell) => { state.cand[cell] = near.has(cell) ? shape.full & ~set(random.int(3) ? [] : some(digits, 0).slice(0, 2)) : 0 })
  for (const cell of corners) state.cand[cell] = set([a, b, ...(roof.includes(cell) ? some(pool, random.int(5) ? 1 : 0) : [])])
  for (const cell of random.shuffle([...beside]).slice(0, size)) state.cand[cell] = set(some(pool, 2))
  // Now and then one of the pair has no other place beside the roof: the fourth type.
  if (!random.int(3)) for (const cell of beside) state.cand[cell]! &= ~bit(a)
  return state
}

type Use = (step: Step) => void
/** The rungs whose slow finder is exact in any position. The others may see a simpler pattern as well, one that an easier rung takes first. */
const ANYWHERE: readonly TechniqueId[] = ['skyscraper', 'two-string-kite', 'empty-rectangle', 'xy-wing', 'xyz-wing', 'unique-rectangle-1', 'unique-rectangle-2', 'unique-rectangle-3', 'unique-rectangle-4', 'bug',
  'simple-colouring']
/**
 * Goes up the ladder to the first rung that finds a step, and compares every rung on the way with its slow finder; beyond it those that
 * can be compared anywhere. The first step is returned, so that the caller can go on from there.
 */
export function climb(state: LogicState, faults: string[], use: Use = () => {}, rungs = LADDER): Step | null {
  const p = positionOf(state)
  let first: Step | null = null
  for (const { id, find } of rungs) {
    if (first && (first.place.length || !ANYWHERE.includes(id))) continue
    const say = (what: string) => faults.push(`${id}: ${what} at ${encode(state.grid)} ${Array.from(state.cand, set => set.toString(16)).join()}`)
    const step = find(state), all = REFERENCE[id](p)
    if (!step) { if (all.size) say('missed'); continue }
    for (const fault of faultsOf(state, step, p)) say(fault)
    if (keysOf([...step.place, ...step.drop]).some(key => !all.has(key))) say('the slow finder does not see this')
    use(step)
    first ??= step
  }
  return first
}
/** Climbs again and again to the end of a board. Where the ladder ends, a wrong candidate is taken away to go on. */
export function climbAll(state: LogicState, solution: ArrayLike<number>, random: Rng, use?: Use, isOver: () => boolean = () => false): string[] {
  const faults: string[] = []
  while (!isSolved(state) && !isOver()) {
    const step = climb(state, faults, use)
    if (!step) { nudge(state, solution, random); continue }
    if (wrongIn(solution, step)) faults.push(`${step.technique}: against the solution at ${encode(state.grid)}`)
    apply(state, step)
  }
  return faults
}
/** The rungs that need one digit only. The others look at what else is in a cell, and in these positions there is nothing else. */
const ONE_DIGIT: readonly TechniqueId[] = ['hidden-single-box', 'hidden-single-line', 'pointing', 'claiming', 'x-wing', 'swordfish', 'jellyfish', 'finned-x-wing', 'finned-swordfish',
  'finned-jellyfish', 'skyscraper', 'two-string-kite', 'turbot-fish', 'empty-rectangle', 'simple-colouring', 'x-chain', 'grouped-aic', 'forcing-chain']
/** The same for one digit alone, up to the position where no rung finds anything. */
export function climbDigit(shape: Shape, random: Rng, use?: Use): string[] {
  const { state, solution } = oneDigit(shape, random), faults: string[] = [], rungs = LADDER.filter(({ id }) => ONE_DIGIT.includes(id))
  for (let step = climb(state, faults, use, rungs); step; step = climb(state, faults, use, rungs)) {
    if (wrongIn(solution, step)) faults.push(`${step.technique}: against the solution`)
    apply(state, step)
  }
  return faults
}
/** The rungs for rectangles on a position made for them. */
export function climbRectangle(shape: Shape, random: Rng, use?: Use): string[] {
  const faults: string[] = []
  climb(rectangleState(shape, random), faults, use, LADDER.filter(({ id }) => id.startsWith('unique')))
  return faults
}

/** The corners of a rectangle: none may be a given, for then two solutions would not follow, and they lie in two boxes. */
export function rectangleFaults(shape: Shape, givens: ArrayLike<number>, step: Step): string[] {
  if (!RUNG[step.technique].uniqueness || step.technique === 'bug') return []
  const corners = [...step.cells, ...(step.fins ?? [])].slice(0, 4), lines = (at: Uint8Array) => new Set(corners.map(cell => at[cell])).size
  return [
    ...(corners.some(cell => givens[cell]) ? ['a corner is a given'] : []),
    ...(corners.length !== 4 || lines(shape.rowOf) !== 2 || lines(shape.colOf) !== 2 || lines(shape.boxOf) !== 2 ? ['not two rows, two columns and two boxes'] : []),
  ]
}
/** Everything that is wrong with the way a board was graded. */
export function gradeFaults(shape: Shape, { givens, solution }: Board): { faults: string[]; steps: Step[]; solved: boolean; rating: number } {
  const { steps, solved, rating } = grade(shape, givens), state = stateOf(shape, givens), faults: string[] = []
  for (const step of steps) {
    const say = (what: string) => faults.push(`${step.technique}: ${what} on ${encode(givens)} at ${encode(state.grid)}`)
    if (wrongIn(solution, step)) say('it goes against the solution')
    for (const fault of [...faultsOf(state, step), ...rectangleFaults(shape, givens, step)]) say(fault)
    apply(state, step)
  }
  if (solved !== isSolved(state) || (solved && encode(state.grid) !== encode(solution))) faults.push(`solved is ${solved} on ${encode(givens)}`)
  return { faults, steps, solved, rating }
}

/** `long` counts the hints with more than one step, `hidden` those that show a pattern with a cell that is filled by now. */
interface Followed { faults: string[]; hints: number; long: number; hidden: number }
/**
 * Follows hints to the end of a board. Every hint has to lead to a right digit by steps whose patterns are on the board at that moment,
 * also after steps were left out of the way. Every wrong digit has to be named. `own` is the share of moves that the player makes
 * without the hint; they make a board easy, so the hard moments come up only when it is 0.
 */
export function hintFaults(shape: Shape, { givens, solution }: Board, digits: Uint8Array, random: Rng, own = 0): Followed {
  const faults: string[] = [], grid = digits.map((digit, cell) => givens[cell] || digit)
  let hints = 0, long = 0, hiding = 0
  while (grid.includes(0)) {
    const say = (what: string) => faults.push(`${what} on ${encode(givens)} at ${encode(grid)}`)
    const empty = [...grid.keys()].filter(cell => !grid[cell]), slip = grid.slice(), slips = random.shuffle([...empty]).slice(0, 1 + random.int(3))
    for (const cell of slips) slip[cell] = (solution[cell]! + random.int(shape.n - 1)) % shape.n + 1
    const wrong = hintFor(shape, givens, slip, solution)
    if (wrong.kind !== 'mistake' || !same(wrong.cells, slips)) say('a wrong digit is not named')

    const hint = hintFor(shape, givens, grid, solution)
    hints++
    if (hint.kind !== 'step') { say(`the hint is ${hint.kind}`); break }
    const state = stateOf(shape, grid), last = hint.path.at(-1)!
    if (hint.step !== hint.path[0] || !last.place.length || hint.path.slice(0, -1).some(step => step.place.length)) say('the path does not lead to a digit')
    if (hint.path.length > 1) long++
    // A cell that the player filled can hide a rectangle; then the hint shows it as it was from the givens on.
    const isHidden = hint.path.some(step => [...step.cells, ...(step.fins ?? [])].some(cell => grid[cell]))
    if (isHidden) hiding++
    for (const step of hint.path) {
      if (wrongIn(solution, step)) say(`${step.technique}: the hint goes against the solution`)
      // Without the steps that were left out more candidates may be open, so a pattern may remove more than the step says, never less.
      if (!isHidden) for (const fault of faultsOf(state, step)) if (fault !== 'it says less than the pattern') say(`${step.technique}: ${fault}`)
      apply(state, step)
    }
    const { cell, digit } = last.place[0]!
    if (grid[cell]) { say('the hint names a cell that is filled'); break }
    const next = random() < own ? empty[random.int(empty.length)]! : cell
    grid[next] = next === cell ? digit : solution[next]!
  }
  const { kind } = hintFor(shape, givens, grid, solution)
  if (!faults.length && (kind !== 'done' || encode(grid) !== encode(solution))) faults.push(`the board is not solved in the end: ${encode(givens)}`)
  return { faults, hints, long, hidden: hiding }
}

// The runs ---------------------------------------------------------------------------------------------------------------------

const tally = <T>(map: Map<T, number>, key: T, by = 1): void => { map.set(key, (map.get(key) ?? 0) + by) }
const sum = (map: Map<string, number>): number => [...map.values()].reduce((all, one) => all + one, 0)
const inLadder = (map: Map<string, number>): string => LADDER.filter(({ id }) => map.has(id)).map(({ id }) => `${id} ${map.get(id)}`).join(', ')
/** Fully dug and half dug boards in turn: a large board that is dug out to the end is often beyond the ladder. */
export const shareOf = (shape: Shape, i: number): number => (shape.n > 10 ? [0, 0.42, 0.45][i % 3]! : [0, 0, 0.36][i % 3]!)

function report(name: string, facts: string, faults: string[]): void {
  console.log(`${name}: ${facts}, faults ${faults.length}`)
  for (const fault of faults.slice(0, 5)) console.log(`  ${fault}`)
  if (faults.length) process.exitCode = 1
}
type Run = (shape: Shape, until: number, seed: string) => void
const RUNS: Record<string, Run> = {
  sound(shape, until, seed) {
    const faults: string[] = [], used = new Map<string, number>()
    let boards = 0, steps = 0, solved = 0
    for (; performance.now() < until; boards++) {
      const result = gradeFaults(shape, randomBoard(shape, rng(`sound-${shape.key}-${seed}-${boards}`), shareOf(shape, boards)))
      faults.push(...result.faults)
      steps += result.steps.length
      if (result.solved) solved++
      for (const step of result.steps) tally(used, step.technique)
    }
    report(`sound ${shape.key}`, `boards ${boards}, solved ${solved}, steps ${steps}`, faults)
    console.log(`  ${inLadder(used)}`)
  },
  missed(shape, until, seed) {
    const faults: string[] = [], hits = new Map<string, number>()
    let boards = 0
    for (let i = 0; performance.now() < until; i++) {
      const random = rng(`missed-${shape.key}-${seed}-${i}`), { givens, solution } = randomBoard(shape, random, shareOf(shape, i)), { solved, rating } = grade(shape, givens)
      if (solved && rating < RUNG['naked-pair'].rating && i % 20) continue
      boards++
      faults.push(...climbAll(stateOf(shape, givens), solution, random, step => tally(hits, step.technique), () => performance.now() > until))
    }
    report(`missed ${shape.key}`, `boards ${boards}, steps ${sum(hits)}`, faults)
    console.log(`  ${inLadder(hits)}`)
  },
  rare(shape, until, seed) {
    const faults: string[] = [], hits = new Map<string, number>()
    let boards = 0
    for (; performance.now() < until; boards++) faults.push(...(boards % 2 ? climbDigit : climbRectangle)(shape, rng(`rare-${shape.key}-${seed}-${boards}`), step => tally(hits, step.technique)))
    report(`rare ${shape.key}`, `positions made ${boards}, steps ${sum(hits)}`, faults)
    console.log(`  ${inLadder(hits)}`)
  },
  hints(shape, until, seed) {
    const faults: string[] = []
    let boards = 0, hints = 0, long = 0, hidden = 0
    for (let i = 0; performance.now() < until; i++) {
      const random = rng(`hints-${shape.key}-${seed}-${i}`), board = randomBoard(shape, random, shareOf(shape, i)), { solved, rating } = grade(shape, board.givens)
      if (!solved || (rating < RUNG.pointing.rating && i % 10)) continue
      // From the givens on and hints alone, or from a board that is half filled, with moves of the player's own.
      const share = boards % 2 * 0.5 * random(), result = hintFaults(shape, board, halfFilled(board, share, random), random, share)
      boards++
      faults.push(...result.faults)
      hints += result.hints
      long += result.long
      hidden += result.hidden
    }
    report(`hints ${shape.key}`, `boards ${boards}, hints ${hints}, with eliminations ${long}, rectangles hidden by a filled cell ${hidden}`, faults)
  },
  rungs(shape, until, seed) {
    const top = new Map<string, number>(), times: number[] = []
    let boards = 0, unsolved = 0
    for (; performance.now() < until; boards++) {
      const { givens } = randomBoard(shape, rng(`rungs-${shape.key}-${seed}-${boards}`)), start = performance.now(), { solved, counts } = grade(shape, givens)
      times.push(performance.now() - start)
      if (solved) tally(top, LADDER.findLast(({ id }) => counts[id])!.id)
      else unsolved++
    }
    times.sort((a, b) => a - b)
    const at = (share: number) => times[Math.min(times.length - 1, Math.floor(times.length * share))]!.toFixed(1)
    console.log(`rungs ${shape.key}: boards ${boards}, not solved ${unsolved} (${(100 * unsolved / boards).toFixed(2)} %)`)
    console.log(`  time per board in ms: average ${(times.reduce((sum, time) => sum + time, 0) / boards).toFixed(1)}, median ${at(0.5)}, 95 % under ${at(0.95)}, worst ${at(1)}`)
    console.log(`  hardest rung: ${inLadder(top)}`)
  },
}
/** Lines of a board and its official rating: what our own ladder says about each group. */
function rated(file: string): void {
  const groups = new Map<number, number[]>()
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const [text = '', rating = ''] = line.trim().split(/\s+/), board = decode(text)
    if (!board) continue
    const { solved, rating: own } = grade(board.shape, board.grid), group = Math.floor(Number(rating))
    groups.set(group, [...(groups.get(group) ?? []), solved ? own : Infinity])
  }
  for (const [group, own] of [...groups].sort(([a], [b]) => a - b)) {
    own.sort((a, b) => a - b)
    const say = (rating = Infinity) => (rating < Infinity ? String(rating) : 'not solved')
    console.log(`rated ${group}: boards ${own.length}, not solved ${own.filter(rating => rating === Infinity).length}, own rating from ${say(own[0])} to ${say(own.at(-1))}, median ${say(own[own.length >> 1])}`)
  }
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/prove-logic.ts')) {
  const [what = 'sound', key = 'all', seconds = '45', seed = '1'] = process.argv.slice(2), shape = SHAPES[key as ShapeKey], run = RUNS[what]
  if (what === 'rated') rated(key)
  else if (!run || (!shape && key !== 'all')) console.log(`${Object.keys(RUNS).join(' | ')}  <${Object.keys(SHAPES).join(' | ')} | all>  <seconds> [seed], or rated <file>`)
  else if (shape) run(shape, performance.now() + Number(seconds) * 1000, seed)
  // All shapes at the same time, each in a process of its own.
  else for (const one of Object.keys(SHAPES)) spawn(process.execPath, [process.argv[1], what, one, seconds, seed], { stdio: 'inherit' }).on('exit', code => { if (code) process.exitCode = 1 })
}
