import { describe, expect, it } from 'vitest'
import { SHAPES, bit, digitsOf, popcount, sees, type Shape, type ShapeKey } from '../../src/engine/shape.ts'
import { decode, encode } from '../../src/engine/codec.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { fill, solverFor } from '../../src/engine/solver.ts'
import { dig } from '../../src/engine/dig.ts'
import { hiddenSingleBox, hiddenSingleLine, nakedSingle } from '../../src/engine/logic/singles.ts'
import { claiming, pointing } from '../../src/engine/logic/locked.ts'
import { hiddenPair, hiddenQuad, hiddenTriple, nakedPair, nakedQuad, nakedTriple } from '../../src/engine/logic/subsets.ts'
import { finnedJellyfish, finnedSwordfish, finnedXWing, jellyfish, swordfish, xWing } from '../../src/engine/logic/fish.ts'
import { bug, uniqueRectangle1, uniqueRectangle2, uniqueRectangle3, uniqueRectangle4 } from '../../src/engine/logic/uniqueness.ts'
import { LADDER, RUNG } from '../../src/engine/logic/ladder.ts'
import { grade, nextStep } from '../../src/engine/logic/grade.ts'
import { hintFor, solutionOf } from '../../src/engine/logic/hint.ts'
import { apply, copyOf, isSolved, stateOf } from '../../src/engine/logic/state.ts'
import type { Finder, LogicState, Mark, Step, TechniqueId } from '../../src/engine/logic/types.ts'

const nine = SHAPES['9'], ten = SHAPES['10'], twelve = SHAPES['12'], fifteen = SHAPES['15']
const keys = Object.keys(SHAPES) as ShapeKey[]

// Positions are written with rows, columns and boxes counted from 1.
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const but = (n: number, ...gone: number[]) => upTo(n).filter(i => !gone.includes(i))
const at = (shape: Shape, rows: number[], cols: number[]) => rows.flatMap(r => cols.map(c => (r - 1) * shape.n + c - 1))
const marks = (cells: number[], ...digits: number[]): Mark[] => cells.flatMap(cell => digits.map(digit => ({ cell, digit })))
const row = (r: number) => r - 1, col = (shape: Shape, c: number) => shape.n + c - 1, box = (shape: Shape, b: number) => 2 * shape.n + b - 1

/** An empty board where every cell is open to every digit. The examples close it down to one pattern. */
const wide = (shape: Shape) => stateOf(shape, new Uint8Array(shape.size))
const only = (state: LogicState, cells: number[], ...digits: number[]) =>
  cells.forEach(cell => { state.cand[cell] = digits.reduce((mask, d) => mask | bit(d), 0) })
const gone = (state: LogicState, cells: number[], ...digits: number[]) => cells.forEach(cell => digits.forEach(d => { state.cand[cell]! &= ~bit(d) }))
/** In a line the digit keeps these places only. */
const rowHas = (state: LogicState, digit: number, r: number, ...cols: number[]) => gone(state, at(state.shape, [r], but(state.shape.n, ...cols)), digit)
const colHas = (state: LogicState, digit: number, c: number, ...rows: number[]) => gone(state, at(state.shape, but(state.shape.n, ...rows), [c]), digit)

const inOrder = (list: readonly Mark[]) => [...list].sort((a, b) => a.cell - b.cell || a.digit - b.digit)
/** The step and nothing but the step: every elimination, and everything that a drawing needs. */
function expectStep(state: LogicState, find: Finder, want: Omit<Step, 'place' | 'drop'> & Partial<Step>) {
  const step = find(state)
  expect(step && { ...step, place: inOrder(step.place), drop: inOrder(step.drop) })
    .toEqual({ ...want, place: inOrder(want.place ?? []), drop: inOrder(want.drop ?? []) })
}

describe('singles', () => {
  it('hidden single in a box', () => {
    const state = wide(nine)
    gone(state, at(nine, [4, 5, 6], [4, 5, 6]).filter(cell => cell !== 40), 7)
    expectStep(state, hiddenSingleBox, { technique: 'hidden-single-box', place: marks([40], 7), cells: [40], digits: [7], units: [box(nine, 5)] })
    expect(nakedSingle(state)).toBeNull()
  })
  it('hidden single in a row and in a column', () => {
    const state = wide(twelve)
    rowHas(state, 11, 4, 9)
    expectStep(state, hiddenSingleLine, {
      technique: 'hidden-single-line', place: marks(at(twelve, [4], [9]), 11), cells: at(twelve, [4], [9]), digits: [11], units: [row(4)],
    })
    const other = wide(fifteen)
    colHas(other, 15, 2, 14)
    expectStep(other, hiddenSingleLine, {
      technique: 'hidden-single-line', place: marks(at(fifteen, [14], [2]), 15), cells: at(fifteen, [14], [2]), digits: [15], units: [col(fifteen, 2)],
    })
    expect(hiddenSingleBox(state)).toBeNull()
  })
  it('naked single', () => {
    const state = wide(ten), cell = at(ten, [3], [7])
    only(state, cell, 10)
    expectStep(state, nakedSingle, { technique: 'naked-single', place: marks(cell, 10), cells: cell, digits: [10], units: [row(3), col(ten, 7), box(ten, 4)] })
  })
})

describe('locked candidates', () => {
  it('pointing along a row', () => {
    const state = wide(nine)
    gone(state, [...at(nine, [1], [2]), ...at(nine, [2, 3], [1, 2, 3])], 4)
    expectStep(state, pointing, {
      technique: 'pointing', drop: marks(at(nine, [1], [4, 5, 6, 7, 8, 9]), 4), cells: at(nine, [1], [1, 3]), digits: [4], units: [box(nine, 1), row(1)],
    })
  })
  it('pointing down a column of a box with two rows', () => {
    const state = wide(ten)
    gone(state, at(ten, [3, 4], [6, 7, 9, 10]), 10)
    expectStep(state, pointing, {
      technique: 'pointing', drop: marks(at(ten, but(10, 3, 4), [8]), 10), cells: at(ten, [3, 4], [8]), digits: [10], units: [box(ten, 4), col(ten, 8)],
    })
  })
  it('claiming', () => {
    const state = wide(twelve)
    colHas(state, 12, 5, 2, 3)
    expectStep(state, claiming, {
      technique: 'claiming', drop: marks(at(twelve, [1, 2, 3], [6, 7, 8]), 12),
      cells: at(twelve, [2, 3], [5]), digits: [12], units: [col(twelve, 5), box(twelve, 2)],
    })
    expect(pointing(state)).toBeNull()
  })
})

describe('subsets', () => {
  it('naked pair', () => {
    const state = wide(nine), cells = at(nine, [5], [1, 9])
    only(state, cells, 3, 8)
    expectStep(state, nakedPair, { technique: 'naked-pair', drop: marks(at(nine, [5], but(9, 1, 9)), 3, 8), cells, digits: [3, 8], units: [row(5)] })
  })
  it('naked pair in a row and a box at once', () => {
    const state = wide(ten), cells = at(ten, [2], [1, 4])
    only(state, cells, 3, 8)
    expectStep(state, nakedPair, {
      technique: 'naked-pair', drop: marks([...at(ten, [2], but(10, 1, 4)), ...at(ten, [1], [1, 2, 3, 4, 5])], 3, 8),
      cells, digits: [3, 8], units: [row(2), box(ten, 1)],
    })
  })
  it('naked triple, with two digits in each cell', () => {
    const state = wide(nine)
    only(state, at(nine, [1], [4]), 1, 2); only(state, at(nine, [5], [4]), 2, 3); only(state, at(nine, [9], [4]), 1, 3)
    expect(nakedPair(state)).toBeNull()
    expectStep(state, nakedTriple, {
      technique: 'naked-triple', drop: marks(at(nine, but(9, 1, 5, 9), [4]), 1, 2, 3),
      cells: at(nine, [1, 5, 9], [4]), digits: [1, 2, 3], units: [col(nine, 4)],
    })
  })
  it('naked quad', () => {
    const state = wide(fifteen)
    only(state, at(fifteen, [8], [1]), 1, 15); only(state, at(fifteen, [8], [5]), 2, 15)
    only(state, at(fifteen, [8], [9]), 2, 14); only(state, at(fifteen, [8], [13]), 1, 14)
    expect(nakedTriple(state)).toBeNull()
    expectStep(state, nakedQuad, {
      technique: 'naked-quad', drop: marks(at(fifteen, [8], but(15, 1, 5, 9, 13)), 1, 2, 14, 15),
      cells: at(fifteen, [8], [1, 5, 9, 13]), digits: [1, 2, 14, 15], units: [row(8)],
    })
  })
  it('hidden pair', () => {
    const state = wide(nine)
    rowHas(state, 1, 6, 2, 5); rowHas(state, 9, 6, 2, 5)
    expectStep(state, hiddenPair, {
      technique: 'hidden-pair', drop: marks(at(nine, [6], [2, 5]), 2, 3, 4, 5, 6, 7, 8), cells: at(nine, [6], [2, 5]), digits: [1, 9], units: [row(6)],
    })
  })
  it('hidden triple', () => {
    const state = wide(twelve), inBox = at(twelve, [10, 11, 12], [9, 10, 11, 12])
    const [a, b, c] = [at(twelve, [10], [9])[0]!, at(twelve, [11], [10])[0]!, at(twelve, [12], [12])[0]!]
    gone(state, inBox.filter(cell => cell !== a && cell !== b), 4)
    gone(state, inBox.filter(cell => cell !== b && cell !== c), 5)
    gone(state, inBox.filter(cell => cell !== a && cell !== c), 6)
    expect(hiddenPair(state)).toBeNull()
    expectStep(state, hiddenTriple, {
      technique: 'hidden-triple', drop: marks([a, b, c], 1, 2, 3, 7, 8, 9, 10, 11, 12), cells: [a, b, c], digits: [4, 5, 6], units: [box(twelve, 12)],
    })
  })
  it('hidden quad', () => {
    const state = wide(nine)
    colHas(state, 1, 3, 1, 4); colHas(state, 2, 3, 4, 6); colHas(state, 3, 3, 6, 9); colHas(state, 4, 3, 1, 9)
    expect(hiddenTriple(state)).toBeNull()
    expectStep(state, hiddenQuad, {
      technique: 'hidden-quad', drop: marks(at(nine, [1, 4, 6, 9], [3]), 5, 6, 7, 8, 9),
      cells: at(nine, [1, 4, 6, 9], [3]), digits: [1, 2, 3, 4], units: [col(nine, 3)],
    })
  })
})

describe('fish', () => {
  it('X-Wing on rows and on columns', () => {
    const state = wide(nine)
    rowHas(state, 5, 2, 3, 8); rowHas(state, 5, 7, 3, 8)
    expectStep(state, xWing, {
      technique: 'x-wing', drop: marks(at(nine, but(9, 2, 7), [3, 8]), 5),
      cells: at(nine, [2, 7], [3, 8]), digits: [5], units: [row(2), row(7), col(nine, 3), col(nine, 8)],
    })
    const turned = wide(fifteen)
    colHas(turned, 13, 1, 4, 15); colHas(turned, 13, 12, 4, 15)
    expectStep(turned, xWing, {
      technique: 'x-wing', drop: marks(at(fifteen, [4, 15], but(15, 1, 12)), 13),
      cells: at(fifteen, [4], [1, 12]).flatMap((c, i) => [c, at(fifteen, [15], [1, 12])[i]!]),
      digits: [13], units: [col(fifteen, 1), col(fifteen, 12), row(4), row(15)],
    })
  })
  it('Swordfish with two places in each row', () => {
    const state = wide(nine)
    rowHas(state, 6, 1, 1, 2); rowHas(state, 6, 4, 2, 6); rowHas(state, 6, 8, 1, 6)
    expect(xWing(state)).toBeNull()
    expectStep(state, swordfish, {
      technique: 'swordfish', drop: marks(at(nine, but(9, 1, 4, 8), [1, 2, 6]), 6),
      cells: [...at(nine, [1], [1, 2]), ...at(nine, [4], [2, 6]), ...at(nine, [8], [1, 6])],
      digits: [6], units: [row(1), row(4), row(8), col(nine, 1), col(nine, 2), col(nine, 6)],
    })
  })
  it('Jellyfish', () => {
    const state = wide(ten)
    rowHas(state, 9, 1, 1, 2); rowHas(state, 9, 4, 2, 6); rowHas(state, 9, 8, 6, 10); rowHas(state, 9, 9, 1, 2, 10)
    expect(swordfish(state)).toBeNull()
    expectStep(state, jellyfish, {
      technique: 'jellyfish', drop: marks(at(ten, but(10, 1, 4, 8, 9), [1, 2, 6, 10]), 9),
      cells: [...at(ten, [1], [1, 2]), ...at(ten, [4], [2, 6]), ...at(ten, [8], [6, 10]), ...at(ten, [9], [1, 2, 10])], digits: [9],
      units: [row(1), row(4), row(8), row(9), col(ten, 1), col(ten, 2), col(ten, 6), col(ten, 10)],
    })
  })
  it('finned X-Wing: only the cells of the box with the fin', () => {
    const state = wide(nine)
    rowHas(state, 5, 2, 3, 8, 9); rowHas(state, 5, 7, 3, 8)
    expect(xWing(state)).toBeNull()
    expectStep(state, finnedXWing, {
      technique: 'finned-x-wing', drop: marks(at(nine, [1, 3], [8]), 5), cells: at(nine, [2, 7], [3, 8]), fins: at(nine, [2], [9]), digits: [5],
      units: [row(2), row(7), col(nine, 3), col(nine, 8)],
    })
  })
  it('sashimi X-Wing: the row of the fins has no candidate where the cover line passes their box', () => {
    const state = wide(ten)
    rowHas(state, 5, 2, 3, 7, 9); rowHas(state, 5, 8, 3, 10)
    expectStep(state, finnedXWing, {
      technique: 'finned-x-wing', drop: marks(at(ten, [1], [10]), 5),
      cells: [...at(ten, [2], [3]), ...at(ten, [8], [3, 10])], fins: at(ten, [2], [7, 9]), digits: [5],
      units: [row(2), row(8), col(ten, 3), col(ten, 10)],
    })
  })
  it('fins in two boxes prove nothing', () => {
    const state = wide(nine)
    rowHas(state, 5, 2, 3, 5, 8, 9); rowHas(state, 5, 7, 3, 8)
    expect(finnedXWing(state)).toBeNull()
  })
  it('finned Swordfish', () => {
    const state = wide(nine)
    rowHas(state, 7, 1, 2, 6); rowHas(state, 7, 5, 2, 9); rowHas(state, 7, 8, 6, 8, 9)
    expect(finnedXWing(state)).toBeNull()
    expectStep(state, finnedSwordfish, {
      technique: 'finned-swordfish', drop: marks(at(nine, [7, 9], [9]), 7),
      cells: [...at(nine, [1], [2, 6]), ...at(nine, [5], [2, 9]), ...at(nine, [8], [6, 9])], fins: at(nine, [8], [8]),
      digits: [7], units: [row(1), row(5), row(8), col(nine, 2), col(nine, 6), col(nine, 9)],
    })
  })
  it('finned Jellyfish with two base rows and two cover columns through the box of the fin', () => {
    const state = wide(nine)
    rowHas(state, 1, 1, 1, 4, 7, 9); rowHas(state, 1, 4, 4, 7, 9); rowHas(state, 1, 7, 1, 4, 9); rowHas(state, 1, 8, 1, 8, 9)
    expect(jellyfish(state)).toBeNull()
    expect(finnedSwordfish(state)).toBeNull()
    expectStep(state, finnedJellyfish, {
      technique: 'finned-jellyfish', drop: marks(at(nine, [9], [7, 9]), 1),
      cells: [...at(nine, [1], [1, 4, 7, 9]), ...at(nine, [4], [4, 7, 9]), ...at(nine, [7], [1, 4, 9]), ...at(nine, [8], [1, 9])], fins: at(nine, [8], [8]), digits: [1],
      units: [row(1), row(4), row(7), row(8), col(nine, 1), col(nine, 4), col(nine, 7), col(nine, 9)],
    })
  })
})

describe('unique rectangles', () => {
  const rectangle = (rows: [number, number], cols: [number, number], shape = nine) => {
    const state = wide(shape)
    only(state, at(shape, rows, cols), 3, 7)
    return state
  }
  it('type 1', () => {
    const state = rectangle([1, 2], [2, 7], ten)
    only(state, at(ten, [2], [7]), 3, 7, 9, 10)
    expectStep(state, uniqueRectangle1, {
      technique: 'unique-rectangle-1', drop: marks(at(ten, [2], [7]), 3, 7),
      cells: [...at(ten, [1], [2, 7]), ...at(ten, [2], [2])], fins: at(ten, [2], [7]), digits: [3, 7],
      units: [row(1), row(2), col(ten, 2), col(ten, 7)],
    })
  })
  it('needs exactly two boxes and four empty cells', () => {
    const four = rectangle([1, 4], [2, 5])
    only(four, at(nine, [4], [5]), 3, 7, 9)
    const filled = rectangle([1, 2], [2, 5])
    filled.grid[at(nine, [2], [5])[0]!] = 3
    filled.cand[at(nine, [2], [5])[0]!] = 0
    for (const state of [four, filled]) for (const find of [uniqueRectangle1, uniqueRectangle2, uniqueRectangle3, uniqueRectangle4]) expect(find(state)).toBeNull()
  })
  it('type 2, with the roof in two boxes and in one', () => {
    const state = rectangle([1, 2], [2, 5])
    only(state, at(nine, [2], [2, 5]), 3, 7, 9)
    expectStep(state, uniqueRectangle2, {
      technique: 'unique-rectangle-2', drop: marks(at(nine, [2], but(9, 2, 5)), 9),
      cells: at(nine, [1], [2, 5]), fins: at(nine, [2], [2, 5]), digits: [3, 7, 9], units: [row(2)],
    })
    const upright = rectangle([1, 4], [1, 2])
    only(upright, at(nine, [4], [1, 2]), 3, 7, 9)
    expectStep(upright, uniqueRectangle2, {
      technique: 'unique-rectangle-2', drop: marks([...at(nine, [4], but(9, 1, 2)), ...at(nine, [5, 6], [1, 2, 3])], 9),
      cells: at(nine, [1], [1, 2]), fins: at(nine, [4], [1, 2]), digits: [3, 7, 9], units: [row(4), box(nine, 4)],
    })
  })
  it('type 3 with one more cell and with two', () => {
    const state = rectangle([1, 2], [2, 5])
    only(state, at(nine, [2], [2]), 3, 7, 1); only(state, at(nine, [2], [5]), 3, 7, 2); only(state, at(nine, [2], [8]), 1, 2)
    expectStep(state, uniqueRectangle3, {
      technique: 'unique-rectangle-3', drop: marks(at(nine, [2], but(9, 2, 5, 8)), 1, 2),
      cells: at(nine, [1], [2, 5]), fins: at(nine, [2], [2, 5, 8]), digits: [3, 7, 1, 2], units: [row(2)],
    })
    only(state, at(nine, [2], [8]), 1, 4); only(state, at(nine, [2], [9]), 2, 4)
    expectStep(state, uniqueRectangle3, {
      technique: 'unique-rectangle-3', drop: marks(at(nine, [2], but(9, 2, 5, 8, 9)), 1, 2, 4), cells: at(nine, [1], [2, 5]), fins: at(nine, [2], [2, 5, 8, 9]),
      digits: [3, 7, 1, 2, 4], units: [row(2)],
    })
  })
  it('type 4', () => {
    const state = rectangle([1, 2], [2, 5])
    only(state, at(nine, [2], [2]), 3, 7, 1); only(state, at(nine, [2], [5]), 3, 7, 2, 9)
    rowHas(state, 7, 2, 2, 5)
    expectStep(state, uniqueRectangle4, {
      technique: 'unique-rectangle-4', drop: marks(at(nine, [2], [2, 5]), 3),
      cells: at(nine, [1], [2, 5]), fins: at(nine, [2], [2, 5]), digits: [7, 3], units: [row(2)],
    })
  })
})

describe('BUG+1', () => {
  // Found by a search: the rules alone leave two candidates everywhere but in one cell.
  const positions: [ShapeKey, string, string][] = [
    ['9', '398645712715328496462719853.5.8.1.4..8.9.4.6..492.7.38576192384834576.2.921483675', 'r5c7=1'],
    ['10', '.4..A21935193524A786219437856A57..892341.3.241685..58.134A2.78136594A24A29587613.25.96317436417A5298', 'r1c4=6'],
  ]
  it.each(positions)('on the %s board', (key, digits, answer) => {
    const { shape, grid } = decode(digits)!
    const [, r, c, digit] = /^r(\d+)c(\d+)=(\d+)$/.exec(answer)!.map(Number) as [number, number, number, number]
    const cell = at(shape, [r], [c]), state = stateOf(shape, grid)
    expect(shape.key).toBe(key)
    expect(solutionOf(shape, grid)![cell[0]!]).toBe(digit)
    expectStep(state, bug, {
      technique: 'bug', place: marks(cell, digit), cells: cell, digits: [digit], units: [row(r), col(shape, c), 2 * shape.n + shape.boxOf[cell[0]!]!],
    })
    // With one more candidate anywhere else it is no longer the pattern.
    const pair = Array.from(state.cand.keys()).find(other => other !== cell[0] && state.cand[other])!
    state.cand[pair] = shape.full
    expect(bug(state)).toBeNull()
  })
  it('does not fire when a digit has three places outside the units of the wide cell', () => {
    const state = wide(nine)
    state.cand.fill(bit(1) | bit(2))
    state.cand[0] = bit(1) | bit(2) | bit(3)
    expect(bug(state)).toBeNull()
  })
})

const MINE: readonly (readonly [TechniqueId, Finder])[] = [
  ['hidden-single-box', hiddenSingleBox], ['hidden-single-line', hiddenSingleLine], ['naked-single', nakedSingle], ['pointing', pointing], ['claiming', claiming],
  ['naked-pair', nakedPair], ['hidden-pair', hiddenPair], ['naked-triple', nakedTriple], ['hidden-triple', hiddenTriple], ['x-wing', xWing], ['swordfish', swordfish],
  ['unique-rectangle-1', uniqueRectangle1], ['unique-rectangle-2', uniqueRectangle2], ['unique-rectangle-3', uniqueRectangle3], ['unique-rectangle-4', uniqueRectangle4],
  ['naked-quad', nakedQuad], ['bug', bug], ['hidden-quad', hiddenQuad], ['finned-x-wing', finnedXWing], ['jellyfish', jellyfish],
  ['finned-swordfish', finnedSwordfish], ['finned-jellyfish', finnedJellyfish],
]
const SINGLES = MINE.slice(0, 3), PATTERNS = MINE.slice(3)
it('stands in the ladder under the right names', () => {
  for (const [id, find] of MINE) expect(RUNG[id].find, id).toBe(find)
})

/** Takes one candidate away that is wrong, as a harder technique would. */
function help(state: LogicState, solution: Uint8Array, random: Rng) {
  const cells = Array.from(state.cand.keys()).filter(cell => state.cand[cell]! & ~bit(solution[cell]!))
  const cell = cells[random.int(cells.length)]!, wrong = digitsOf(state.cand[cell]! & ~bit(solution[cell]!))
  gone(state, [cell], wrong[random.int(wrong.length)]!)
}
/** Goes through a board to its end with the finders of this file, and shows every position without a single. */
function walk(shape: Shape, givens: Uint8Array, solution: Uint8Array, random: Rng, look: (state: LogicState) => Step[]) {
  const state = stateOf(shape, givens)
  while (!isSolved(state)) {
    const single = SINGLES.map(([, find]) => find(state)).find(Boolean)
    if (single) { expect(solution[single.place[0]!.cell]).toBe(single.place[0]!.digit); apply(state, single); continue }
    const steps = look(state)
    if (steps.length) apply(state, steps[random.int(steps.length)]!)
    else help(state, solution, random)
  }
}

describe.each(keys)('on random boards of shape %s', key => {
  const shape = SHAPES[key]
  // A 15 x 15 board that is dug out to the end takes long to make, so only some of them are.
  const floorOf = (i: number) => (shape.n < 15 || i % 6 === 0 ? 0 : 95)
  it('no step removes or contradicts the solution on 300 boards', () => {
    const random = rng(`sound-${key}`), hits = new Map<TechniqueId, number>()
    for (let i = 0; i < 300; i++) {
      const full = fill(shape, random)
      const givens = dig(shape, full, random, i % 2 ? 'turn' : 'left-right', floorOf(i))
      walk(shape, givens, full, random, state => {
        const before = copyOf(state)
        const steps = PATTERNS.flatMap(([id, find]) => {
          const step = find(state)
          if (!step) return []
          hits.set(id, (hits.get(id) ?? 0) + 1)
          const news = [...step.drop, ...step.place]
          const sound = step.drop.every(m => full[m.cell] !== m.digit) && step.place.every(m => full[m.cell] === m.digit)
          const fresh = news.length > 0 && news.every(m => state.cand[m.cell]! & bit(m.digit))
          // For a drawing: the pattern stands in empty cells, and every unit that is named holds a part of it.
          const pattern = [...step.cells, ...(step.fins ?? [])]
          const drawn = pattern.length > 0 && new Set(pattern).size === pattern.length && pattern.every(cell => state.cand[cell]) && step.digits.length > 0
            && step.units.length > 0 && step.units.every(unit => shape.units[unit]!.some(cell => pattern.includes(cell)))
          if (step.technique !== id || !sound || !fresh || !drawn) throw new Error(`${id} on ${encode(givens)} at ${encode(state.grid)}: ${JSON.stringify(step)}`)
          return [step]
        })
        expect(state).toEqual(before)
        return steps
      })
    }
    // Every pattern that is not rare has to turn up, or the test would prove little.
    const usual = ['pointing', 'claiming', 'naked-pair', 'hidden-pair', 'naked-triple', 'x-wing', 'swordfish', 'unique-rectangle-1', 'unique-rectangle-4',
      'finned-x-wing', 'finned-swordfish', 'finned-jellyfish'] as const
    for (const id of usual) expect(hits.get(id) ?? 0, id).toBeGreaterThan(5)
  }, 120_000)
})

/** Slow searches straight from the definitions, to see that the quick ones pass nothing over. */
describe('misses no pattern that a slow search finds', () => {
  function* choose<T>(list: readonly T[], k: number, from = 0): Generator<T[]> {
    if (!k) { yield []; return }
    for (let i = from; i <= list.length - k; i++) for (const rest of choose(list, k - 1, i + 1)) yield [list[i]!, ...rest]
  }
  const some = <T>(all: Iterable<T>, test: (one: T) => boolean) => { for (const one of all) if (test(one)) return true; return false }
  const union = (masks: number[]) => masks.reduce((a, b) => a | b, 0)

  const hasNaked = ({ shape, cand }: LogicState, k: number) => shape.units.some(unit => some(choose(unit.filter(cell => popcount(cand[cell]!) > 1), k), cells => {
    const digits = union(cells.map(cell => cand[cell]!))
    return popcount(digits) === k && shape.units.some(u => cells.every(cell => u.includes(cell)) && u.some(cell => !cells.includes(cell) && cand[cell]! & digits))
  }))
  const hasHidden = ({ shape, cand }: LogicState, k: number) => shape.units.some(unit => {
    const open = upTo(shape.n).filter(d => unit.filter(cell => cand[cell]! & bit(d)).length > 1)
    return some(choose(open, k), digits => {
      const mask = union(digits.map(bit)), cells = unit.filter(cell => cand[cell]! & mask)
      return cells.length === k && cells.some(cell => cand[cell]! & ~mask)
    })
  })
  function hasFish({ shape, cand }: LogicState, k: number, finned: boolean) {
    const { n, units, rowOf, colOf, boxOf } = shape, lines = upTo(n).map(i => i - 1)
    return upTo(n).some(digit => [0, n].some(side => {
      const holds = (cell: number) => Boolean(cand[cell]! & bit(digit)), across = side ? rowOf : colOf
      const places = lines.map(i => units[side + i]!.filter(holds))
      return some(choose(lines.filter(i => places[i]!.length > 1), k), base => {
        const body = base.flatMap(i => places[i]!)
        return some(choose([...new Set(body.map(cell => across[cell]!))], k), cover => {
          const fins = body.filter(cell => !cover.includes(across[cell]!)), boxes = new Set(fins.map(cell => boxOf[cell]))
          if (finned ? boxes.size !== 1 || base.some(i => places[i]!.every(cell => boxes.has(boxOf[cell]))) : fins.length) return false
          if (cover.some(line => !body.some(cell => across[cell] === line))) return false
          return cover.some(line => units[n - side + line]!.some(cell => holds(cell) && !body.includes(cell) && fins.every(fin => sees(shape, fin, cell))))
        })
      })
    }))
  }
  const slow: [Finder, (state: LogicState) => boolean][] = [
    [nakedPair, s => hasNaked(s, 2)], [nakedTriple, s => hasNaked(s, 3)], [nakedQuad, s => hasNaked(s, 4)],
    [hiddenPair, s => hasHidden(s, 2)], [hiddenTriple, s => hasHidden(s, 3)], [hiddenQuad, s => hasHidden(s, 4)],
    [xWing, s => hasFish(s, 2, false)], [swordfish, s => hasFish(s, 3, false)], [finnedXWing, s => hasFish(s, 2, true)], [finnedSwordfish, s => hasFish(s, 3, true)],
  ]
  it.each([['9', 100], ['10', 40], ['12', 10]] as [ShapeKey, number][])('on shape %s', (key, wanted) => {
    const shape = SHAPES[key], random = rng(`slow-${key}`)
    for (let positions = 0; positions < wanted;) {
      const full = fill(shape, random)
      walk(shape, dig(shape, full, random, 'turn', 0), full, random, state => {
        if (positions++ >= wanted) return []
        return slow.flatMap(([find, exists]) => {
          const step = find(state)
          expect(Boolean(step), `${find.name} at ${encode(state.grid)}`).toBe(exists(state))
          return step ? [step] : []
        })
      })
    }
  }, 60_000)
})

const board = (text: string) => decode(text)!
/** The first board of the known list with 17 givens, and one that no ladder without nets can do. */
const SEVENTEEN = '000000010400000000020000000000050407008000300001090000300400200050100000000806000'
const INKALA = '800000000003600000070090200050007000000045700000100030001000068008500010090000400'
/** A random board with one solution. */
const random9 = (seed: string, shape = nine) => { const random = rng(seed); return dig(shape, fill(shape, random), random, 'turn', 0) }

describe('grade', () => {
  it('counts the way through a small end game', () => {
    // Rows 1 and 4 miss 6 9 and 9 3 in their first two cells: two digits are on offer before the first and the second step.
    const solution = board('693784512487512936125963874932651487568247391741398625319475268856129743274836159').grid
    const givens = solution.slice()
    for (const cell of at(nine, [1, 4], [1, 2])) givens[cell] = 0
    const result = grade(nine, givens)
    expect(result).toMatchObject({ solved: true, rating: 1.2, tier: 1, counts: { 'hidden-single-box': 4 }, effort: 5, bottlenecks: 2 })
    expect(result.steps).toHaveLength(4)
  })
  it('weighs a step by its rung and by the size of the board', () => {
    const solution = fill(fifteen, rng('one')), givens = solution.slice()
    givens[0] = 0
    expect(grade(fifteen, givens)).toMatchObject({ solved: true, effort: 1.7, bottlenecks: 0 })
  })
  it('solves a known board and tells the same each time', () => {
    const { shape, grid } = board(SEVENTEEN)
    const result = grade(shape, grid), state = stateOf(shape, grid)
    result.steps.forEach(step => apply(state, step))
    expect(result.solved).toBe(true)
    expect(encode(state.grid)).toBe(encode(solutionOf(shape, grid)!))
    expect(grade(shape, grid)).toEqual(result)
  })
  it('always takes the easiest rung there is, and sums up what it took', () => {
    for (let i = 0; i < 40; i++) {
      const givens = random9(`easiest-${i}`), result = grade(nine, givens), state = stateOf(nine, givens)
      for (const step of result.steps) {
        expect(LADDER.find(rung => rung.find(state))!.id).toBe(step.technique)
        apply(state, step)
      }
      const used = Object.entries(result.counts) as [TechniqueId, number][]
      expect(used.reduce((sum, [, count]) => sum + count, 0)).toBe(result.steps.length)
      expect(result.rating).toBe(Math.max(...used.map(([id]) => RUNG[id].rating)))
      expect(result.tier).toBe(Math.max(...used.map(([id]) => RUNG[id].tier)))
      const steps = result.steps.reduce((sum, step) => sum + 2 ** (RUNG[step.technique].rating - 1.2), 0)
      expect(result.effort).toBeGreaterThanOrEqual(Math.round(steps * 10) / 10)
      expect(result.effort).toBeLessThanOrEqual(2 * steps + 0.1)
    }
  })
  it('gives up where a harder rung is needed', () => {
    const hard = Array.from({ length: 60 }, (_, i) => random9(`stop-${i}`)).find(givens => grade(nine, givens).rating > 3)!
    const full = grade(nine, hard), short = grade(nine, hard, { stopAbove: 3 })
    expect(short).toMatchObject({ solved: false, effort: 0, bottlenecks: 0 })
    expect(short.rating).toBeLessThanOrEqual(3)
    expect(full.steps.slice(0, short.steps.length)).toEqual(short.steps)
    expect(grade(nine, hard, { stopAbove: full.rating })).toEqual(full)
  })
  it('does not claim to solve what it can not', () => {
    for (const text of [INKALA, '.'.repeat(81), '11' + '.'.repeat(79)]) expect(grade(nine, board(text).grid).solved).toBe(false)
  })
})

describe('hints', () => {
  const givens = random9('hint-0'), solution = solutionOf(nine, givens)!
  it('finds the only solution, and none where there are two or no', () => {
    expect(encode(solution)).toBe(encode(solverFor(nine)(givens).solution!))
    expect(solutionOf(nine, new Uint8Array(81))).toBeNull()
    expect(solutionOf(nine, board('11' + '.'.repeat(79)).grid)).toBeNull()
  })
  it('names wrong digits before anything else', () => {
    const digits = givens.slice(), [a, b, c] = Array.from(givens.keys()).filter(cell => !givens[cell]) as [number, number, number]
    digits[a] = solution[a]!; digits[b] = solution[b]! % 9 + 1; digits[c] = solution[c]! % 9 + 1
    expect(hintFor(nine, givens, digits, solution)).toEqual({ kind: 'mistake', cells: [b, c] })
  })
  it('is done when the board is', () => {
    expect(hintFor(nine, givens, solution, solution)).toEqual({ kind: 'done' })
  })
  it('takes the digits with or without the givens', () => {
    const own = solution.map((digit, cell) => (givens[cell] || cell % 3 ? 0 : digit)), all = own.map((digit, cell) => givens[cell] || digit)
    expect(hintFor(nine, givens, own, solution)).toEqual(hintFor(nine, givens, all, solution))
  })
  /** After the eliminations of a path its last step has to be plain to see. */
  function follow(shape: Shape, digits: ArrayLike<number>, path: Step[]) {
    const state = stateOf(shape, digits), last = path.at(-1)!, { cell, digit } = last.place[0]!
    path.slice(0, -1).forEach(step => { expect(step.place).toEqual([]); apply(state, step) })
    if (last.technique === 'naked-single') expect(state.cand[cell]).toBe(bit(digit))
    else if (/^hidden-single/.test(last.technique)) expect(shape.units[last.units[0]!]!.filter(other => state.cand[other]! & bit(digit))).toEqual([cell])
    else expect(state.cand[cell]! & bit(digit)).toBeTruthy()
  }
  it('still knows a way when a cell that was filled early hides a rectangle', () => {
    const start = board('.4.......B31.8.6...C......3.6.....C.3...7.19...B465.2C..3..A...1A.5..7.29.7..B.51...6..B..7A.C838...32.4...9.3.....6.A......5...9.2.21C.......7.').grid
    const digits = board('.4......6B31.8.6...C......3.6.....C.3...7619...B46572C..3..A.9.1A453.7629.73.B.51.A.6.4B..7A.C838.1.32.47.B9.3....26.A....6.5...9.2.21C.......7.').grid
    const full = solutionOf(twelve, start)!, state = stateOf(twelve, digits)
    // From these digits the ladder alone comes to no further one.
    for (let step = nextStep(state); step; step = nextStep(state)) { expect(step.place).toEqual([]); apply(state, step) }
    const hint = hintFor(twelve, start, digits, full)
    if (hint.kind !== 'step') throw new Error(hint.kind)
    const { cell, digit } = hint.path.at(-1)!.place[0]!
    expect(digits[cell]).toBe(0)
    expect(full[cell]).toBe(digit)
    expect(hint.path.some(step => step.technique === 'unique-rectangle-1')).toBe(true)
    follow(twelve, digits, hint.path)
    const open = stateOf(twelve, digits).cand
    for (const step of hint.path.slice(0, -1)) expect(step.drop.some(m => open[m.cell]! & bit(m.digit))).toBe(true)
  })
  it('says so when the ladder can not go on at all', () => {
    const { grid } = board(INKALA)
    expect(() => hintFor(nine, grid, grid, solutionOf(nine, grid)!)).toThrow('does not solve')
  })
  it.each(keys)('leads to the next digit from any position on shape %s', key => {
    const shape = SHAPES[key], random = rng(`hints-${key}`)
    let long = 0, shorter = 0
    while (long < 20) {
      const full = fill(shape, random), start = dig(shape, full, random, 'turn', shape.n < 15 ? 0 : 95)
      const { solved, rating } = grade(shape, start)
      if (!solved || rating <= RUNG['naked-single'].rating) continue
      const digits = start.slice()
      while (digits.includes(0)) {
        const hint = hintFor(shape, start, digits, full)
        if (hint.kind !== 'step') throw new Error(hint.kind)
        expect(hint.step).toBe(hint.path[0])
        for (const step of hint.path) {
          expect(step.drop.every(m => full[m.cell] !== m.digit)).toBe(true)
          expect(step.place.every(m => full[m.cell] === m.digit)).toBe(true)
        }
        follow(shape, digits, hint.path)
        // The hint is the easiest-first way without the steps that the digit does not need.
        const state = stateOf(shape, digits), way: Step[] = []
        do { way.push(nextStep(state)!); apply(state, way.at(-1)!) } while (!way.at(-1)!.place.length)
        expect(way.filter(step => hint.path.some(kept => JSON.stringify(kept) === JSON.stringify(step)))).toEqual(hint.path)
        if (way.length > 1) long++
        if (hint.path.length < way.length) shorter++
        // The player follows the hint, and now and then fills some other cell.
        const empty = Array.from(digits.keys()).filter(cell => !digits[cell])
        const cell = random.int(4) ? hint.path.at(-1)!.place[0]!.cell : empty[random.int(empty.length)]!
        digits[cell] = full[cell]!
      }
      expect(hintFor(shape, start, digits, full)).toEqual({ kind: 'done' })
    }
    expect(shorter).toBeGreaterThan(5)
  }, 60_000)
})
