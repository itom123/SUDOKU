import { describe, expect, it } from 'vitest'
import { SHAPES, bit, digitsOf, popcount, sees, type ShapeKey } from '../../src/engine/shape.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { dig } from '../../src/engine/dig.ts'
import { apply, place, stateOf } from '../../src/engine/logic/state.ts'
import { hiddenSingleBox, hiddenSingleLine, nakedSingle } from '../../src/engine/logic/singles.ts'
import { claiming, pointing } from '../../src/engine/logic/locked.ts'
import { hiddenPair, nakedPair } from '../../src/engine/logic/subsets.ts'
import { emptyRectangle, skyscraper, turbotFish, twoStringKite } from '../../src/engine/logic/single-digit.ts'
import { wWing, xyWing, xyzWing } from '../../src/engine/logic/wings.ts'
import { simpleColouring } from '../../src/engine/logic/colouring.ts'
import { aic, forcingChain, groupedAic, xChain, xyChain } from '../../src/engine/logic/chains.ts'
import { alsXz } from '../../src/engine/logic/als.ts'
import type { Finder, LogicState, Mark, Node, Step } from '../../src/engine/logic/types.ts'

const keys = Object.keys(SHAPES) as ShapeKey[]
const FINDERS: readonly (readonly [Step['technique'], Finder])[] = [
  ['skyscraper', skyscraper], ['two-string-kite', twoStringKite], ['turbot-fish', turbotFish], ['empty-rectangle', emptyRectangle],
  ['xy-wing', xyWing], ['xyz-wing', xyzWing], ['w-wing', wWing], ['simple-colouring', simpleColouring], ['x-chain', xChain],
  ['xy-chain', xyChain], ['als-xz', alsXz], ['aic', aic], ['grouped-aic', groupedAic], ['forcing-chain', forcingChain],
]

// Cells are named r2c7, units r2, c7 and b1, and a candidate is its digit before the cell: 12r2c7.
const numbers = (name: string) => name.match(/\d+/g)!.map(Number) as [number, number]
const cellAt = ({ shape }: LogicState, name: string) => { const [r, c] = numbers(name); return (r - 1) * shape.n + c - 1 }
const unitAt = ({ shape }: LogicState, name: string) => 'rcb'.indexOf(name[0]!) * shape.n + numbers(name)[0] - 1
const cellName = ({ shape }: LogicState, cell: number) => `r${shape.rowOf[cell]! + 1}c${shape.colOf[cell]! + 1}`
const unitName = ({ shape }: LogicState, unit: number) => `${'rcb'[Math.floor(unit / shape.n)]}${(unit % shape.n) + 1}`
const markNames = (s: LogicState, marks: readonly Mark[]) => marks.map(m => m.digit + cellName(s, m.cell)).sort()
const words = (text: string) => text.split(' ').filter(Boolean)

/**
 * An empty board where every digit is open everywhere, with a pattern cut into it. 'r1c1: 1 2' leaves two digits in a cell,
 * '12: r2 r2c1 r2c7' leaves two places for digit 12 in row 2.
 */
function cut(key: ShapeKey, ...rules: string[]): LogicState {
  const s = stateOf(SHAPES[key], new Uint8Array(SHAPES[key].size))
  for (const rule of rules) {
    const [head, rest] = rule.split(': ') as [string, string]
    if (head[0] === 'r') { s.cand[cellAt(s, head)]! &= words(rest).reduce((mask, d) => mask | bit(Number(d)), 0); continue }
    const [unit, ...places] = words(rest) as [string, ...string[]], stay = places.map(name => cellAt(s, name))
    for (const cell of s.shape.units[unitAt(s, unit)]!) if (!stay.includes(cell)) s.cand[cell]! &= ~bit(Number(head))
  }
  return s
}
const each = (list: number[], name: (i: number) => string) => list.map(name).join(' ')

// ---------------------------------------------------------------------------------------------------------------------
// A step has to prove itself with what it shows: true links, and no way out for the candidates that go.

/** Two digits of one cell cannot both be true, nor can one digit at places that see each other. */
const clash = (s: LogicState, a: Node, b: Node): boolean => a.digit === b.digit
  ? a.cells.every(x => b.cells.every(y => sees(s.shape, x, y)))
  : a.cells.length === 1 && b.cells.length === 1 && a.cells[0] === b.cells[0]
const placesIn = (s: LogicState, unit: number, digit: number) => s.shape.units[unit]!.filter(cell => s.cand[cell]! & bit(digit))
/** One of the two is true: they are all candidates of a cell, or all places of a digit in a unit. */
const eitherOr = (s: LogicState, a: Node, b: Node): boolean => a.digit !== b.digit
  ? a.cells[0] === b.cells[0] && s.cand[a.cells[0]!] === (bit(a.digit) | bit(b.digit))
  : !a.cells.some(cell => b.cells.includes(cell)) && s.shape.units.some((_, u) => { const all = placesIn(s, u, a.digit); return all.length === a.cells.length + b.cells.length && [...a.cells, ...b.cells].every(cell => all.includes(cell)) })
/** A candidate, or places of a digit that lie in one box and one line. */
const isNode = ({ shape, cand }: LogicState, { cells, digit }: Node): boolean => cells.length > 0 && cells.every(cell => cand[cell]! & bit(digit))
  && new Set(cells.map(cell => shape.boxOf[cell])).size === 1 && [shape.rowOf, shape.colOf].some(line => new Set(cells.map(cell => line[cell])).size === 1)
const sameNode = (a: Node, b: Node) => a.digit === b.digit && a.cells.join() === b.cells.join()
const nodesIn = (s: LogicState, cell: number): Node[] => digitsOf(s.cand[cell]!).map(digit => ({ cells: [cell], digit }))

/** The starts of a forcing chain: the candidates of its cell, or the places of its digit in the unit. */
const startsOf = (s: LogicState, step: Step): Node[] =>
  step.cells.length === 1 ? nodesIn(s, step.cells[0]!) : placesIn(s, step.units[0]!, step.digits[0]!).map(cell => ({ cells: [cell], digit: step.digits[0]! }))

function problemsOf(s: LogicState, step: Step): string[] {
  const { technique, drop, cells, fins = [], units, links = [] } = step, out: string[] = []
  if (!drop.length || step.place.length || !cells.length || !step.digits.length || !units.length) out.push('something is missing')
  if (drop.some(m => !(s.cand[m.cell]! & bit(m.digit)))) out.push('a candidate that goes was not there')
  if (new Set(markNames(s, drop)).size !== drop.length || new Set([...cells, ...fins]).size !== cells.length + fins.length) out.push('something is named twice')
  for (const { from, to, strong } of links) if (!(strong ? eitherOr : clash)(s, from, to)) out.push('a link is not true')
  if (links.some(link => !isNode(s, link.from) || !isNode(s, link.to))) out.push('a node is neither a cell nor a group')

  // The links follow each other, strong and weak in turn. Colours are a net, and the sets of ALS-XZ have links of their own.
  const starts = technique === 'forcing-chain' ? startsOf(s, step) : []
  if (!['simple-colouring', 'als-xz'].includes(technique)) links.forEach((link, i) => {
    const before = links[i - 1]
    if (before && sameNode(before.to, link.from) ? before.strong === link.strong : i > 0 && !starts.some(start => sameNode(start, link.from))) out.push('the chain is torn')
  })

  // With z true there must be no way to make one end of every strong link true (or to fill every cell of the pattern).
  const choices = links.filter(link => link.strong).map(({ from, to }) => [from, to])
  if (starts.length) choices.unshift(starts)
  if (technique === 'xyz-wing' || technique === 'als-xz') choices.push(...[...cells, ...fins].map(cell => nodesIn(s, cell)))
  const possible = (i: number, taken: readonly Node[]): boolean =>
    i === choices.length || choices[i]!.some(next => taken.every(node => !clash(s, node, next)) && possible(i + 1, [...taken, next]))
  for (const { cell, digit } of drop) if (possible(0, [{ cells: [cell], digit }])) out.push('an elimination does not follow')
  return out
}

function expectStep(s: LogicState, find: Finder, want: { drop: string; cells: string; fins?: string; digits: string; units: string; links?: number }) {
  const step = find(s)
  expect(step).not.toBeNull()
  const list = (cells: readonly number[] = []) => cells.map(cell => cellName(s, cell))
  expect(markNames(s, step!.drop)).toEqual(words(want.drop).sort())
  expect({ cells: list(step!.cells), fins: list(step!.fins), digits: step!.digits, units: step!.units.map(u => unitName(s, u)), links: step!.links?.length ?? 0 })
    .toEqual({ cells: words(want.cells), fins: words(want.fins ?? ''), digits: words(want.digits).map(Number), units: words(want.units), links: want.links ?? 0 })
  expect(problemsOf(s, step!)).toEqual([])
}

describe('one digit', () => {
  it('skyscraper on two rows', () => expectStep(cut('15', '12: r2 r2c1 r2c7', '12: r14 r14c1 r14c9'), skyscraper,
    { drop: '12r1c9 12r3c9 12r13c7 12r15c7', cells: 'r2c7 r2c1 r14c1 r14c9', digits: '12', units: 'r2 r14 c1', links: 3 }))
  it('skyscraper on two columns, with boxes of two rows', () => expectStep(cut('10', '4: c2 r3c2 r9c2', '4: c9 r4c9 r9c9'), skyscraper,
    { drop: '4r3c6 4r3c7 4r3c8 4r3c10 4r4c1 4r4c3 4r4c4 4r4c5', cells: 'r3c2 r9c2 r9c9 r4c9', digits: '4', units: 'c2 c9 r9', links: 3 }))
  it('two-string kite', () => {
    const s = cut('12', '7: r2 r2c3 r2c9', '7: c2 r3c2 r8c2')
    expectStep(s, twoStringKite, { drop: '7r8c9', cells: 'r2c9 r2c3 r3c2 r8c2', digits: '7', units: 'r2 c2 b1', links: 3 })
    expect(skyscraper(s)).toBeNull()
    expect(turbotFish(s)).toBeNull()
  })
  it('turbot fish through a box', () => {
    const s = cut('10', '4: b3 r3c1 r4c3', '4: r9 r9c3 r9c8')
    expectStep(s, turbotFish, { drop: '4r3c8', cells: 'r9c8 r9c3 r4c3 r3c1', digits: '4', units: 'r9 b3 c3', links: 3 })
    expect(skyscraper(s) ?? twoStringKite(s)).toBeNull()
  })
  it('empty rectangle in a wide box, the crossing itself closed', () => expectStep(cut('15', '5: b5 r5c6 r5c7 r5c10 r4c8 r6c8', '5: c2 r5c2 r11c2'), emptyRectangle,
    { drop: '5r11c8', cells: 'r4c8 r5c6 r5c7 r5c10 r6c8 r5c2 r11c2', digits: '5', units: 'b5 c2', links: 3 }))
  it('empty rectangle with a pair in a row, the crossing open', () => expectStep(cut('10', '8: b1 r1c1 r1c2 r1c4 r2c2', '8: r7 r7c2 r7c9'), emptyRectangle,
    { drop: '8r1c9', cells: 'r1c1 r1c2 r1c4 r2c2 r7c2 r7c9', digits: '8', units: 'b1 r7', links: 3 }))
  it('no empty rectangle when the box has one arm only, or a place off the cross', () => {
    expect(emptyRectangle(cut('15', '5: b5 r5c6 r5c7 r5c10', '5: c2 r5c2 r11c2'))).toBeNull()
    expect(emptyRectangle(cut('15', '5: b5 r5c6 r5c7 r4c8 r6c9', '5: c2 r5c2 r11c2'))).toBeNull()
  })
  it('colours: a cell that sees both', () => expectStep(cut('9', '6: r1 r1c1 r1c5', '6: c5 r1c5 r6c5', '6: b5 r6c5 r4c6'), simpleColouring,
    { drop: '6r4c1', cells: 'r1c1 r6c5', fins: 'r1c5 r4c6', digits: '6', units: 'r1', links: 3 }))
  it('colours: one that meets itself', () => expectStep(cut('12', '3: r1 r1c1 r1c6', '3: c6 r1c6 r9c6', '3: r9 r9c6 r9c2', '3: c2 r9c2 r3c2'), simpleColouring,
    { drop: '3r1c1 3r3c2 3r9c6', cells: 'r1c6 r9c2', fins: 'r1c1 r9c6 r3c2', digits: '3', units: 'b1', links: 4 }))
  it('X-chain of six places', () => expectStep(cut('15', '9: r1 r1c1 r1c8', '9: r7 r7c8 r7c13', '9: r12 r12c13 r12c4'), xChain,
    { drop: '9r2c4 9r3c4 9r10c1 9r11c1', cells: 'r1c1 r1c8 r7c8 r7c13 r12c13 r12c4', digits: '9', units: 'r1', links: 5 }))
  it('leaves chains of four places to their own names', () => {
    for (const s of [cut('15', '12: r2 r2c1 r2c7', '12: r14 r14c1 r14c9'), cut('12', '7: r2 r2c3 r2c9', '7: c2 r3c2 r8c2'), cut('10', '4: b3 r3c1 r4c3', '4: r9 r9c3 r9c8')])
      expect(xChain(s)).toBeNull()
  })
  it('X-chain that closes to a loop', () => expectStep(cut('9', '2: r1 r1c1 r1c5', '2: r4 r4c5 r4c9', '2: r7 r7c9 r7c1'), xChain,
    { drop: each([2, 3, 5, 6, 8, 9], r => `2r${r}c1 2r${r}c5 2r${r}c9`), cells: 'r1c1 r1c5 r4c5 r4c9 r7c9 r7c1', digits: '2', units: 'r1', links: 6 }))
})

describe('cells with two or three candidates', () => {
  it('XY-wing, with a pincer in the box', () => expectStep(cut('10', 'r1c1: 1 2', 'r2c5: 1 3', 'r1c8: 2 3'), xyWing,
    { drop: '3r1c2 3r1c3 3r1c4 3r1c5 3r2c6 3r2c7 3r2c8 3r2c9 3r2c10', cells: 'r1c1 r1c8 r2c5', digits: '3 2 1', units: 'r1 b1', links: 5 }))
  it('XYZ-wing', () => expectStep(cut('12', 'r1c1: 1 2 3', 'r2c3: 1 3', 'r1c9: 2 3'), xyzWing,
    { drop: '3r1c2 3r1c3 3r1c4', cells: 'r1c1 r1c9 r2c3', digits: '3 2 1', units: 'r1 b1' }))
  it('W-wing', () => expectStep(cut('15', 'r1c1: 14 15', 'r8c12: 14 15', '15: c7 r1c7 r8c7'), wWing,
    { drop: '14r1c12 14r8c1', cells: 'r1c1 r8c12 r1c7 r8c7', digits: '14 15', units: 'c7', links: 5 }))
  it('W-wing with a group of places', () => expectStep(cut('12', 'r2c1: 4 9', 'r11c7: 4 9', '9: r1 r1c2 r1c4 r1c7'), wWing,
    { drop: '4r2c7 4r11c1', cells: 'r2c1 r11c7 r1c2 r1c4 r1c7', digits: '4 9', units: 'r1', links: 5 }))
  it('no W-wing when a place sees neither cell', () => expect(wWing(cut('12', 'r2c1: 4 9', 'r11c7: 4 9', '9: r1 r1c2 r1c4 r1c7 r1c12'))).toBeNull())
  it('XY-chain of four cells', () => expectStep(cut('10', 'r1c1: 1 2', 'r1c7: 2 3', 'r5c7: 3 4', 'r5c10: 4 1'), xyChain,
    { drop: '1r1c10 1r5c1', cells: 'r1c1 r1c7 r5c7 r5c10', digits: '1 2 3 4', units: 'r1', links: 7 }))
  it('XY-chain that closes to a loop', () => expectStep(cut('9', 'r1c1: 1 2', 'r1c5: 2 3', 'r5c5: 3 4', 'r5c1: 4 1'), xyChain,
    { drop: each([2, 3, 4, 6, 7, 8, 9], i => `2r1c${i} 3r${i}c5 4r5c${i} 1r${i}c1`), cells: 'r1c1 r5c1 r5c5 r1c5', digits: '2 1 4 3', units: 'c1', links: 8 }))
  it('leaves the XY-wing to its own name', () => expect(xyChain(cut('9', 'r1c1: 1 2', 'r1c5: 1 3', 'r5c1: 2 3'))).toBeNull())
  it('ALS-XZ with three cells on each side', () => expectStep(cut('15', 'r1c1: 1 2', 'r1c2: 2 3 4', 'r1c3: 2 3 4', 'r8c1: 1 5 6', 'r8c2: 5 6', 'r8c3: 4 5 6'), alsXz,
    { drop: '4r2c3 4r3c3', cells: 'r8c1 r8c2 r8c3', fins: 'r1c1 r1c2 r1c3', digits: '4 1', units: 'b7 b1', links: 1 }))
  it('ALS-XZ where two digits link the sets', () => expectStep(cut('12', 'r1c1: 1 3', 'r1c2: 2 3', 'r5c1: 1 4', 'r5c2: 2 4'), alsXz, {
    drop: [each([3, 4, 5, 6, 7, 8, 9, 10, 11, 12], c => `3r1c${c} 4r5c${c}`), each([2, 3, 4, 6, 7, 8, 9, 10, 11, 12], r => `1r${r}c1 2r${r}c2`),
      each([1, 2, 3, 4], c => `3r2c${c} 3r3c${c} 4r4c${c} 4r6c${c}`)].join(' '),
    cells: 'r1c2 r5c2', fins: 'r1c1 r5c1', digits: '3 4 2 1', units: 'c2 c1', links: 2,
  }))
})

describe('chains through several digits', () => {
  it('ends with the same digit', () => expectStep(cut('9', 'r1c1: 5 7', '7: c6 r1c6 r8c6', '5: r8 r8c6 r8c2'), aic,
    { drop: '5r1c2 5r2c2 5r3c2 5r7c1 5r9c1', cells: 'r1c1 r1c6 r8c6 r8c2', digits: '5 7', units: 'r1', links: 5 }))
  it('ends with two digits in cells that see each other', () => expectStep(cut('15', '4: r1 r1c1 r1c9', '6: c9 r1c9 r9c9', '8: r9 r9c9 r9c1'), aic,
    { drop: '8r1c1 4r9c1', cells: 'r1c1 r1c9 r9c9 r9c1', digits: '4 6 8', units: 'r1', links: 5 }))
  it('ends in one cell, which also is a loop', () => expectStep(
    cut('12', 'r2c2: 1 6 7 8', 'r2c9: 1 3 7 8', 'r7c9: 3 5 7 8', 'r7c2: 5 6 7 8', '1: r2 r2c2 r2c9', '3: c9 r2c9 r7c9', '5: r7 r7c9 r7c2', '6: c2 r7c2 r2c2'), aic,
    { drop: '7r2c2 8r2c2 7r2c9 8r2c9 7r7c9 8r7c9 7r7c2 8r7c2', cells: 'r2c2 r2c9 r7c9 r7c2', digits: '1 3 5 6', units: 'r2', links: 8 }))
  it('closes to a loop', () => expectStep(cut('10', 'r1c1: 1 2', '2: c7 r1c7 r6c7', '1: r6 r6c7 r6c1'), aic, {
    drop: [each([2, 3, 4, 5, 6, 8, 9, 10], c => `2r1c${c}`), each([3, 4, 5, 6, 7, 8, 9, 10], d => `${d}r6c7`), each([2, 3, 4, 5, 7, 8, 9, 10], r => `1r${r}c1`)].join(' '),
    cells: 'r1c1 r6c1 r6c7 r1c7', digits: '2 1', units: 'c1', links: 6,
  }))
  it('runs through a group', () => {
    const s = cut('12', '3: r1 r1c2 r1c7 r1c8', '3: c6 r3c6 r10c6')
    expectStep(s, groupedAic, { drop: '3r10c2', cells: 'r1c2 r1c7 r1c8 r3c6 r10c6', digits: '3', units: 'r1', links: 3 })
    expect(aic(s)).toBeNull()
  })
  it('forces from a cell', () => {
    const s = cut('9', 'r1c1: 1 2 3', 'r1c5: 1 9', 'r5c1: 2 9', 'r1c9: 3 7', 'r5c9: 7 9')
    expectStep(s, forcingChain, { drop: '9r5c5', cells: 'r1c1', digits: '1 2 3', units: 'b1', links: 11 })
    expect(groupedAic(s)).toBeNull()
  })
  it('forces from the places in a unit', () => {
    const s = cut('15', '5: r1 r1c1 r1c6 r1c11', 'r4c1: 5 8', 'r6c6: 5 8', 'r10c11: 5 7', 'r10c8: 7 8')
    expectStep(s, forcingChain, { drop: '8r4c8', cells: 'r1c1 r1c6 r1c11', digits: '5', units: 'r1', links: 11 })
    expect(groupedAic(s)).toBeNull()
  })
})

it('finds nothing on an empty board and on a full one', () => {
  for (const key of keys) for (const [, find] of FINDERS) {
    expect(find(cut(key))).toBeNull()
    expect(find(stateOf(SHAPES[key], fill(SHAPES[key], rng(key))))).toBeNull()
  }
})

/**
 * Positions from the technique pages of HoDoKu by Bernhard Hobiger (https://hodoku.sourceforge.net/en/techniques.php):
 * the board, the candidates that were already gone, and what goes. A candidate is written digit, row, column.
 */
describe('published positions', () => it.each<[string, Finder, string, string, string]>([
  ['skyscraper', skyscraper, '697.....2..1972.63..3..679.912...6.737426.95.8657.9.241486932757.9.24..6..68.7..9', '', '117 118 134 135'],
  ['skyscraper', skyscraper, '..1.28759.879.5132952173486.2.7..34....5..27.714832695....9.817.78.5196319..87524', '', '414'],
  ['kite', twoStringKite, '.81.2.6...42.6..89.568..24.69314275842835791617568932451..3689223...846.86.2.....', '', '524'],
  ['kite', twoStringKite, '3617..295842395671.5.2614831.8526.34625....18.341..5264..61.85258...2167216857349', '', '976'],
  ['turbot fish', turbotFish, '7...54.1..6387.4255.4...7..27.4....14..92...7.....7542852.43.7939.782.54.4759.283', '617 817 136 638 843 943 646 647 852 853 156 656 657 161 162 163 663', '664'],
  ['empty rectangle', emptyRectangle, '598643..2..37596486741285934572..83.9.63.7425.324.5.6...59.438.341872956..953.2.4', '', '149'],
  ['XY-wing', xyWing, '8..36.9....9.1.863.63.89..5924673158386951724571824396432196587698537......248639', '', '226'],
  ['XY-wing', xyWing, '714.6.5388..453..7356718429....24.854.....3.2285376941978631254.....7..6........3', '', '942 943 954 955 956'],
  ['XYZ-wing', xyzWing, '869453721...9215682158..4396215349874.761.352...2..146...1.28.39327856141..34.2.5', '', '792'],
  ['XYZ-wing', xyzWing, '673.8.2.9514.92..3982.....5167359..28.9.1.536..58..791..614.928..1..8354..8...167', '', '635 636'],
  ['W-wing', wWing, '9251346878..65943243672895164..1.8..15.48..6.3.8.6..145..276348263841...784395126', '', '549'],
  ['W-wing', wWing, '6..95..7...9.2.....58.31...164389752...175946597246..8925417683...562.....6893...', '', '417 427 437 489 499'],
  ['colour trap', simpleColouring, '214..6.....79.2..4...4.7.....187..32..269.....48.21..642.7.9861..9168...18624...9', '937 938 387 587 787 588 788 789', '319 339 381'],
  ['colour wrap', simpleColouring, '659...13...1.3.6252.3165.49.2..9631.36.7..59.91.3.4.6279.6..2535.6...9811.2...476', '814 815 424 826 443 843 849 855 856 863 875 285 896', '819 821 824 832 844 853 867 876 892 895'],
  ['X-chain', xChain, '3.452..8...6.9.....5..7.3.....689.23...734....631527...1.96......9.4..6.6.8217..5', '', '742'],
  ['X-chain', xChain, '...35178.8576293411..874..25.91628.4681.4.2.......816.718....2.....1...8.6..8..17', '', '361 362 363'],
  ['XY-chain', xyChain, '361749528584...79.792.....4923574.8.416...357857631249678...4121452879..239416875', '', '324 334 376'],
  ['XY-chain', xyChain, '57.4.169.9482761536.....74...9...3.44...935.63.5...9.1254367819......265196528437', '', '815 835 844 854 864'],
  ['ALS-XZ', alsXz, '.2518..34...3.65.2...2..1...42..1.5..6..2.3..8..7..2...7.9.382523......1.....2.63', '717 431 731 931 839 758 858 958 968 483 488 594 595', '735 736'],
  ['ALS-XZ, two links', alsXz, '.......3.6..5..18..83.1..2....9573...6.....92...........6...254.487...13..23.....',
    '111 615 616 636 453 457 261 262 164 464 664 465 467 667 668 669 171 971 172 972 985 986 791 792 895 995 196 896 996', '141 149 151 153 161 162 163 212 413 463 725 925 926'],
  ['chain', aic, '....8.2....5....4..2...5...962837.....32146971745..832..1......697348521248751369', '', '718'],
  ['grouped loop', groupedAic, '.5243196..367...1519.....2.2.......694.......56....7493.9......6.5.1.....8.5..69.', '825 826 833 837 839 254 255 256 779 789 495 496 499 799', '143 153 275 276 286 364 399 864'],
])('%s', (_name, find, board, gone, drop) => {
  const { shape, grid } = decode(board)!, s = stateOf(shape, grid)
  const mark = (text: string): Mark => ({ digit: Number(text[0]), cell: (Number(text[1]) - 1) * 9 + Number(text[2]) - 1 })
  for (const { cell, digit } of words(gone).map(mark)) s.cand[cell]! &= ~bit(digit)
  const step = find(s)
  expect(markNames(s, step?.drop ?? [])).toEqual(markNames(s, words(drop).map(mark)))
  expect(problemsOf(s, step!)).toEqual([])
}))

/** Singles, locked sets and pairs until none is left. */
function exhaust(s: LogicState): void {
  const simple = [hiddenSingleBox, hiddenSingleLine, nakedSingle, pointing, claiming, nakedPair, hiddenPair]
  for (let step: Step | null; (step = simple.reduce<Step | null>((found, find) => found ?? find(s), null));) apply(s, step)
}
/** Runs every finder in turn, checks what it says and carries it out, for some rounds or until there is nothing to find. */
function tryAll(s: LogicState, solution: ArrayLike<number>, bad: Set<string>, count: Map<string, number>, between: (s: LogicState) => void, rounds = Infinity): void {
  for (let moved = true; moved && rounds > 0; rounds--) {
    moved = false
    for (const [technique, find] of FINDERS) {
      between(s)
      const cand = s.cand.slice(), grid = s.grid.slice(), step = find(s)
      if (cand.some((mask, cell) => mask !== s.cand[cell]) || grid.some((digit, cell) => digit !== s.grid[cell])) bad.add(`${technique}: changes the position`)
      if (!step) continue
      if (step.technique !== technique) bad.add(`${technique}: wrong name`)
      if (step.drop.some(m => solution[m.cell] === m.digit)) bad.add(`${technique}: removes the solution`)
      if (JSON.stringify(find(s)) !== JSON.stringify(step)) bad.add(`${technique}: says something else the second time`)
      for (const problem of problemsOf(s, step)) bad.add(`${technique}: ${problem}`)
      count.set(technique, (count.get(technique) ?? 0) + 1)
      apply(s, step)
      moved = true
    }
  }
}

describe.each(keys)('every step is sound and proves itself, board %s', key => {
  const shape = SHAPES[key]
  it('on 300 random boards after the simple steps', () => {
    const random = rng(`logic-b-${key}`), bad = new Set<string>(), count = new Map<string, number>()
    for (let i = 0; i < 300; i++) {
      const solution = fill(shape, random), givens = dig(shape, solution, random, 'turn', Math.round(shape.size * (key === '15' ? 0.44 : 0.3)))
      tryAll(stateOf(shape, givens), solution, bad, count, exhaust)
    }
    expect([...bad]).toEqual([])
    expect(count.size).toBeGreaterThan(9)
  }, 60_000)
  it('on positions with random notes, where every finder has work', () => {
    const random = rng(`notes-${key}`), bad = new Set<string>(), count = new Map<string, number>()
    for (let i = 0; i < 40; i++) {
      const solution = fill(shape, random), s = stateOf(shape, new Uint8Array(shape.size))
      const often = Array.from({ length: shape.n + 1 }, () => random() * 0.4)
      s.cand.forEach((_, cell) => { s.cand[cell] = often.reduce((mask, p, digit) => (digit && random() < p ? mask | bit(digit) : mask), bit(solution[cell]!)) })
      for (let cell = 0; cell < shape.size; cell++) if (random() < 0.15) place(s, { cell, digit: solution[cell]! })
      tryAll(s, solution, bad, count, () => {}, 2)
    }
    expect([...bad]).toEqual([])
    expect(FINDERS.filter(([technique]) => !count.has(technique)).map(([technique]) => technique)).toEqual([])
  }, 60_000)
})

describe('no chain is missed', () => {
  /** The nodes that a chain may use, straight from the definition of a group. */
  const nodesOf = (s: LogicState, groups: boolean): Node[] => {
    const { n, units, size } = s.shape
    const out = Array.from({ length: size }, (_, cell) => nodesIn(s, cell)).flat()
    if (groups) for (let digit = 1; digit <= n; digit++) for (let box = 2 * n; box < 3 * n; box++) for (let line = 0; line < 2 * n; line++) {
      const cells = placesIn(s, box, digit).filter(cell => units[line]!.includes(cell))
      if (cells.length > 1) out.push({ cells, digit })
    }
    return out
  }
  /** The slow way: for each candidate, what falls when it is true, and after how many strong links it falls itself. */
  function follow(s: LogicState, groups: boolean) {
    const nodes = nodesOf(s, groups)
    const clashes = nodes.map(a => nodes.flatMap((b, i) => (a !== b && clash(s, a, b) ? [i] : [])))
    const leftOver = (a: Node, b: Node) => s.shape.units.some((_, u) => {
      const all = placesIn(s, u, a.digit), rest = all.filter(cell => !a.cells.includes(cell))
      return rest.length > 0 && rest.length < all.length && rest.every(cell => b.cells.includes(cell)) && !all.every(cell => b.cells.includes(cell))
    })
    const partners = nodes.map(a => nodes.flatMap((b, i) => (a !== b && (a.digit === b.digit ? leftOver(a, b) : clash(s, a, b) && popcount(s.cand[a.cells[0]!]!) === 2) ? [i] : [])))
    return nodes.flatMap((node, z) => {
      if (node.cells.length > 1) return []
      const fell = new Set<number>(), rose = new Set([z])
      let turns = Infinity, front = [z]
      for (let turn = 0; front.length; turn++) {
        if (turn && turns === Infinity && front.some(p => clashes[p]!.includes(z))) turns = turn
        const next: number[] = []
        for (const p of front) for (const q of clashes[p]!) if (q !== z && !fell.has(q)) { fell.add(q); for (const r of partners[q]!) if (!rose.has(r)) { rose.add(r); next.push(r) } }
        front = next
      }
      return [{ node, turns, fell: new Set([...fell].map(q => nodes[q]!)) }]
    })
  }
  const shortest = (all: ReturnType<typeof follow>) => Math.min(...all.map(one => one.turns))
  const strongLinks = (step: Step | null) => step?.links!.filter(link => link.strong).length ?? Infinity

  it.each([['9', 40], ['10', 20], ['12', 4]] as const)('board %s, against a slow search', (key, boards) => {
    const shape = SHAPES[key], random = rng(`slow-${key}`)
    let positions = 0
    for (let i = 0; i < boards; i++) {
      const s = stateOf(shape, dig(shape, fill(shape, random), random, 'turn', Math.round(shape.size * 0.3)))
      for (let round = 0; round < 3; round++) {
        exhaust(s)
        if (!s.grid.includes(0)) break
        positions++
        const grouped = follow(s, true), forced = forcingChain(s)
        expect(strongLinks(aic(s))).toBe(shortest(follow(s, false)))
        expect(strongLinks(groupedAic(s))).toBe(shortest(grouped))
        // A choice in a cell or a unit forces z exactly when z would empty that cell or unit.
        const emptied = grouped.some(({ node: z, fell }) => {
          const gone = (cell: number, digit: number) => [...fell].some(q => q.digit === digit && q.cells.length === 1 && q.cells[0] === cell)
          return s.cand.some((mask, cell) => popcount(mask) > 1 && cell !== z.cells[0] && digitsOf(mask).every(digit => gone(cell, digit)))
            || shape.units.some((_, u) => digitsOf(shape.full).some(digit => { const all = placesIn(s, u, digit); return all.length > 1 && all.every(cell => gone(cell, digit)) }))
        })
        expect(forced !== null).toBe(emptied || shortest(grouped) < Infinity)
        if (!forced) break
        apply(s, forced)
      }
    }
    expect(positions).toBeGreaterThan(5)
  }, 60_000)
})
