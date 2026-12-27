/** The logic engine against the slow finders and the step reader of tools/prove-logic.ts, which are written from the definitions. */
import { describe, expect, it, vi } from 'vitest'
import { SHAPES, digitsOf, type ShapeKey } from '../../src/engine/shape.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { isUnique, solverFor } from '../../src/engine/solver.ts'
import { grade } from '../../src/engine/logic/grade.ts'
import { solutionOf } from '../../src/engine/logic/hint.ts'
import { LADDER, RUNG } from '../../src/engine/logic/ladder.ts'
import { apply, isSolved, stateOf } from '../../src/engine/logic/state.ts'
import type { Mark, Step, TechniqueId } from '../../src/engine/logic/types.ts'
import { climbAll, climbDigit, climbRectangle, faultsOf, gradeFaults, halfFilled, hintFaults, randomBoard, rectangleFaults, shareOf } from '../../tools/prove-logic.ts'

vi.setConfig({ testTimeout: 60_000 })

const nine = SHAPES['9']
const upTo = (count: number) => Array.from({ length: count }, (_, i) => i)
const boardAt = (key: ShapeKey, name: string, i: number, share = shareOf(SHAPES[key], i)) => randomBoard(SHAPES[key], rng(`${name}-${key}-${i}`), share)

/** How many boards each part takes, for a large one takes much longer, and how many different rungs have to turn up. */
const AMOUNT: Record<ShapeKey, { sound: number; against: number; rare: number; hints: number; rungs: number }> = {
  '9': { sound: 250, against: 12, rare: 300, hints: 25, rungs: 30 },
  '10': { sound: 100, against: 5, rare: 160, hints: 12, rungs: 28 },
  '12': { sound: 25, against: 1, rare: 80, hints: 5, rungs: 25 },
  '15': { sound: 8, against: 1, rare: 30, hints: 2, rungs: 23 },
}

describe.each(Object.keys(SHAPES) as ShapeKey[])('board %s', key => {
  const shape = SHAPES[key], amount = AMOUNT[key]
  it('every step is right, is the pattern that it names, and removes just what this pattern removes', () => {
    for (const i of upTo(amount.sound)) expect(gradeFaults(shape, boardAt(key, 'proof', i)).faults).toEqual([])
  })
  it('no rung passes over a step that its slow finder sees', () => {
    const used = new Set<TechniqueId>(), use = (step: Step) => used.add(step.technique)
    for (const i of upTo(amount.rare)) for (const climbOne of [climbDigit, climbRectangle]) expect(climbOne(shape, rng(`rare-${key}-${i}`), use)).toEqual([])
    // Boards that need more than triples, so that the upper rungs have their turn.
    let hard = 0
    for (let i = 0; hard < amount.against; i++) {
      const board = boardAt(key, 'against', i, shape.n === 15 ? 0.45 : 0), { rating } = grade(shape, board.givens)
      if (rating < RUNG['x-wing'].rating) continue
      hard++
      expect(climbAll(stateOf(shape, board.givens), board.solution, rng(i), use)).toEqual([])
    }
    expect(used.size).toBeGreaterThanOrEqual(amount.rungs)
  })
  it('hints lead from any position to the end, and name every wrong digit', () => {
    let long = 0
    for (let i = 0, done = 0; done < amount.hints; i++) {
      const board = boardAt(key, 'hint', i), random = rng(i), { solved, rating } = grade(shape, board.givens)
      if (!solved || rating < RUNG.pointing.rating) continue
      // From the givens on with nothing but hints, then from a half-filled board with moves of the player's own.
      const share = done++ % 2 * 0.3, result = hintFaults(shape, board, halfFilled(board, share, random), random, share)
      expect(result.faults).toEqual([])
      long += result.long
    }
    // Hints that need eliminations first are the ones that can go wrong.
    expect(long).toBeGreaterThan(amount.hints)
  })
})

/** With sets of five cells at most (four on a large board) the first two came out as 8.2 and the third could not be solved at all. */
it.each<[TechniqueId, string]>([
  ['aic', '5..3...7..8..4.23.4.9...6.5......4......74..36..1.27.....85.....65.....2.....7...'],
  ['aic', '8....A.5.6.6...84.9.2A5....3.93...9...A47.6...8....8..A3.62..1A..9........71...8..3..2....15.24.....'],
  ['als-xz', '6.8...C.7......9..7B.4.8175.4...6.3...1.74B...5...3....8.B6.2....A.9........2....A.1..C......8..9.2.....B....5...8........7B.2........9..1..3C..'],
])('almost locked sets of any size are found: %s is enough', (id, text) => {
  const { shape, grid } = decode(text)!
  expect(grade(shape, grid)).toMatchObject({ solved: true, rating: RUNG[id].rating })
})

it('a hint still knows the way when the player has filled a corner of the rectangle that the board needs', () => {
  const { shape, grid: givens } = decode('..25.A...C3.7.C.5..4.2.B.1.A.2..7.9...6.2.4B.........37...A.1.3..C...7..5..6B..A9..C..B...5...6.C3...9.72....B1...9...58............8..C..3.194.')!
  const { grid: digits } = decode('..257A.9.C3.79C35..4A2.B.1.A32..7.9...6.2.4B.....C...37...A.1.3..C...7..5..6B.2A93.C..B.C.53..6.C3...9.72....B1..79...58............8..C.B3.194.')!
  // The ladder does the board, but from these digits on it finds not a single one.
  expect(grade(shape, givens).solved).toBe(true)
  expect(grade(shape, digits).steps.some(step => step.place.length)).toBe(false)
  const { faults, hidden } = hintFaults(shape, { givens, solution: solutionOf(shape, givens)! }, digits, rng(1))
  expect(faults).toEqual([])
  expect(hidden).toBeGreaterThan(0)
})

it('the step reader is not blind: it refuses a step with any part changed', () => {
  const seen = new Map<TechniqueId, number>()
  let accepted = 0, tried = 0
  for (const i of upTo(120)) {
    const { givens } = boardAt('9', 'blind', i, 0), { steps } = grade(nine, givens), state = stateOf(nine, givens)
    for (const step of steps) {
      if ((seen.get(step.technique) ?? 0) < 4) {
        seen.set(step.technique, (seen.get(step.technique) ?? 0) + 1)
        for (const damaged of damagesOf(step, state.cand)) {
          tried++
          if (!faultsOf(state, damaged).length) accepted++
        }
      }
      apply(state, step)
    }
  }
  expect(seen.size).toBeGreaterThan(20)
  expect(tried).toBeGreaterThan(400)
  expect(accepted).toBe(0)
})
/** The step with one mark too many, one too few, another cell, another digit, and a chain with a link that is turned or left out. */
function damagesOf(step: Step, cand: Uint16Array): Step[] {
  const elsewhere = [...cand.keys()].find(cell => cand[cell] && ![...step.cells, ...(step.fins ?? []), ...step.drop.map(mark => mark.cell)].includes(cell))
  const extra: Mark[] = elsewhere === undefined ? [] : [{ cell: elsewhere, digit: digitsOf(cand[elsewhere]!)[0]! }]
  const out: Step[] = [{ ...step, digits: step.digits.map(digit => digit % 9 + 1) }, { ...step, units: [] }]
  if (step.drop.length) out.push({ ...step, drop: step.drop.slice(1) }, ...extra.map(mark => ({ ...step, drop: [...step.drop, mark] })))
  if (elsewhere !== undefined) out.push({ ...step, cells: [elsewhere, ...step.cells.slice(1)] })
  const { links = [] } = step
  if (links.length) out.push({ ...step, links: links.slice(1) }, { ...step, links: [{ ...links[0]!, strong: !links[0]!.strong }, ...links.slice(1)] })
  return out
}

describe('uniqueness', () => {
  it('a rectangle with a given corner, or in four boxes, is refused', () => {
    const step: Step = { technique: 'unique-rectangle-1', place: [], drop: [], cells: [0, 3, 9], fins: [12], digits: [1, 2], units: [0, 1, 9, 12] }, givens = new Uint8Array(81)
    expect(rectangleFaults(nine, givens, step)).toEqual([])
    expect(rectangleFaults(nine, givens, { ...step, cells: [0, 3, 27], fins: [30] })).toHaveLength(1)
    givens[12] = 5
    expect(rectangleFaults(nine, givens, step)).toHaveLength(1)
  })
  it('a board with two solutions is called solved only by way of a rung that takes one for granted', () => {
    let claims = 0
    for (const i of upTo(120)) {
      const { givens } = boardAt('9', 'two', i, 0), random = rng(i), given = [...givens.keys()].filter(cell => givens[cell])
      givens[given[random.int(given.length)]!] = 0
      if (isUnique(nine, givens)) continue
      const { solved, steps } = grade(nine, givens)
      if (!solved) continue
      claims++
      expect(steps.some(step => RUNG[step.technique].uniqueness)).toBe(true)
      expect(solutionOf(nine, givens)).toBeNull()
    }
    // So `solved` alone is no proof that a board has one solution.
    expect(claims).toBeGreaterThan(1)
  })
})

/**
 * Boards of the Patterns Game with their official ratings by Sudoku Explainer 1.2.1:
 * http://forum.enjoysudoku.com/patterns-game-results-t6291.html
 */
describe('published boards', () => {
  /** The rungs that Sudoku Explainer has too, with its values and in its order. The version of the game rates the XYZ-wing below the XY-wing. */
  const EXPLAINER: readonly (readonly [TechniqueId, number])[] = [
    ['hidden-single-box', 1.2], ['hidden-single-line', 1.5], ['naked-single', 2.3], ['pointing', 2.6], ['claiming', 2.8], ['naked-pair', 3.0], ['x-wing', 3.2], ['hidden-pair', 3.4],
    ['naked-triple', 3.6], ['swordfish', 3.8], ['hidden-triple', 4.0], ['xyz-wing', 4.2], ['xy-wing', 4.4],
    ['unique-rectangle-1', 4.5], ['unique-rectangle-2', 4.5], ['unique-rectangle-3', 4.5], ['unique-rectangle-4', 4.5], ['naked-quad', 5.0], ['jellyfish', 5.2], ['hidden-quad', 5.4], ['bug', 5.6],
  ]
  it.each<[number, string]>([
    [1.2, '001230000004000000005000461000502007500040002100603000826000300000000800000096100'],
    [1.5, '001230000004000000005000463000702008800040001100603000956000700000000900000056100'],
    [2.3, '000012300000400000102005600305000060600070008020000107007900403000001000003280000'],
    [2.6, '000273000000904000006000200360000059500000007780000023008000100000409000000351000'],
    [2.8, '001200030002401005640300000716000040000000000020000861000003082300709100060005300'],
    [3.0, '000123000000405000001000600370000056500000002280000079008000400000209000000534000'],
    [3.2, '000123000000405000001000400530000026200000007680000035008000600000309000000284000'],
    [3.4, '000123000000405000006000500360000075700000008840000063004000900000802000000739000'],
    [3.6, '000123000000405000006000500780000035300000002210000076008000900000204000000579000'],
    [3.8, '000024800000500000904007200608000020700010009040000705003700406000001000002350000'],
    [4.0, '000123000000405000001000500610000035300000007890000012009000700000807000000362000'],
    [4.2, '000123000000405000006000500470000035300000002260000081004000900000204000000387000'],
    [4.4, '000651000040020080000000000700000009120030045800000001000000000030040020000719000'],
    [4.5, '000273000000104000002000400320000054500000007780000039008000100000506000000731000'],
    [5.0, '000000000010234050002000100050306040020000070030805090004000700070159030000000000'],
    [5.2, '000823000000405000001000500470000035300000002260000091004000900000204000000389000'],
    [5.4, '000000000007605400010030050030000020004060800080000090090010070006807200000000000'],
    [5.6, '000123000000405000002000400630000059500000007780000061008000100000706000000591000'],
  ])('rated %f: our finders come to the same figure', (rating, text) => {
    const { shape, grid } = decode(text)!, state = stateOf(shape, grid)
    let hardest = 0
    while (!isSolved(state)) {
      const [step, value] = EXPLAINER.map(([id, value]) => [RUNG[id].find(state), value] as const).find(([step]) => step)!
      hardest = Math.max(hardest, value)
      apply(state, step!)
    }
    expect(hardest).toBe(rating)
  })
  it.each<[number, TechniqueId, string]>([
    [6.7, 'xy-chain', '000012300000400000104005200607000080400070003080000504008500109000006000005320000'],
    [7.3, 'aic', '000012300000400000103005600705000060600070008020000107001300409000001000002780000'],
    [7.8, 'grouped-aic', '000123000000405000004000600740000036300000002280000045008000900000809000000372000'],
    [8.4, 'forcing-chain', '000032500000400000605008400908000030300060004070000806009700602000009000004510000'],
  ])('rated %f: the hardest rung is the %s', (_rating, id, text) => {
    expect(grade(nine, decode(text)!.grid)).toMatchObject({ solved: true, rating: RUNG[id].rating })
  })
  it.each([
    ['rated 9.2', '001200030004506002270800000529000060000000000060000289000002058800703900090005300'],
    ['rated 9.5', '000012300000400000401005600705000010600020007030000806003600109000001000006590000'],
    ['AI Escargot, Arto Inkala 2006', '100007090030020008009600500005300900010080002600004000300000010040000007007000300'],
    ['Arto Inkala 2010', '005300000800000020070010500400005300010070006003200080060500009004000030000009700'],
  ])('%s: beyond the ladder, and every step up to there is right', (_name, text) => {
    const { grid } = decode(text)!, { solved, faults } = gradeFaults(nine, { givens: grid, solution: solverFor(nine)(grid).solution! })
    expect(solved).toBe(false)
    expect(faults).toEqual([])
  })
})

it('the ladder rises, in rating and in campaign level', () => {
  for (const [i, { rating, tier }] of LADDER.slice(1).entries()) {
    expect(rating).toBeGreaterThanOrEqual(LADDER[i]!.rating)
    expect(tier).toBeGreaterThanOrEqual(LADDER[i]!.tier)
  }
})
