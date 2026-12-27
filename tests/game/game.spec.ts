import { describe, expect, it } from 'vitest'
import { SHAPES, bit, candidatesOf, conflictsOf, digitsOf, sees, type ShapeKey } from '../../src/engine/shape.ts'
import { decode } from '../../src/engine/codec.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { fill, solverFor } from '../../src/engine/solver.ts'
import {
  AUTO, LAYERS, PENS, backToRight, cellsOf, check, completeUnits, conflicts, countHint, dropWrong, erase, fillNotes, follow, isClean, isFinished, isFull, isStarted,
  missingIn, newGame, note, notePenOf, paint, penFor, redo, remaining, setAuto, standing, tell, toldCells, undo, use, wipe, withTime, write, type Board, type Game, type NotePen, type Pen, type Policy,
} from '../../src/game/game.ts'

const keys = Object.keys(SHAPES) as ShapeKey[]
function boardOf(key: ShapeKey, seed: string): Board {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '1-1', shape, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * 0.42)), solution }
}
/** A board with few givens, so that small examples have room. */
function open(text: string): Board {
  const { shape, grid } = decode(text)!
  return { stage: '1-1', shape, givens: grid, solution: solverFor(shape)(grid, { limit: 1 }).solution! }
}
const EMPTY = open('.'.repeat(81))
/** The well-known board of the encyclopaedias. Its first row is 5 3 . | . 7 . | . . . and is solved by 5 3 4 6 7 8 9 1 2. */
const KNOWN = open('53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79')
const at = (row: number, col: number, n = 9): number => (row - 1) * n + col - 1
const notesOf = (game: Game, cell: number, pen: NotePen = 'corner'): number[] => digitsOf(game[pen][cell]!)
const layersOf = (game: Game) => ({ auto: game.auto, ...Object.fromEntries(LAYERS.map(layer => [layer, Array.from(game[layer])])) })
const wrongFor = (board: Board, cell: number): number => board.solution[cell]! % board.shape.n + 1
const solve = (game: Game): Game => Array.from(game.solution).reduce((now, digit, cell) => (now.digits[cell] === digit ? now : write(now, [cell], digit)), game)

describe('a digit', () => {
  it('goes into the cell, and written again clears it', () => {
    const one = write(newGame(KNOWN), [2], 4)
    expect(one.digits[2]).toBe(4)
    expect(write(one, [2], 4).digits[2]).toBe(0)
    expect(write(one, [2], 1).digits[2]).toBe(1)
  })
  it('never changes a given, and nothing at all is the same game', () => {
    const game = newGame(KNOWN)
    expect(write(game, [0], 9)).toBe(game)
    expect(note(game, [0], 9, 'corner')).toBe(game)
    expect(erase(game, [0, 1])).toBe(game)
    expect(undo(game)).toBe(game)
    expect(redo(game)).toBe(game)
    expect(write(game, [0, 2], 4).digits.slice(0, 3)).toEqual(Uint8Array.of(5, 3, 4))
  })
  it('is refused when the board does not have it', () => {
    const game = newGame(KNOWN)
    for (const digit of [0, 10, -1, 1.5, NaN]) {
      expect(write(game, [2], digit)).toBe(game)
      expect(note(game, [2], digit, 'centre')).toBe(game)
    }
    for (const colour of [0, 5, NaN]) expect(paint(game, [2], colour)).toBe(game)
    expect(write(game, [-1, 81, 400], 4)).toBe(game)
    expect(paint(game, [-1, 81], 1)).toBe(game)
  })
  it('takes its notes from every peer and from nobody else, and one undo brings them all back', () => {
    let game = newGame(EMPTY)
    const all = Array.from({ length: 81 }, (_, cell) => cell), here = at(5, 5)
    game = note(note(note(game, all, 7, 'corner'), all, 7, 'centre'), all, 3, 'corner')
    const after = write(game, [here], 7)
    for (const cell of all) {
      const seen = sees(EMPTY.shape, cell, here)
      expect(notesOf(after, cell)).toEqual(seen ? [3] : [3, 7])
      expect(notesOf(after, cell, 'centre')).toEqual(seen ? [] : [7])
    }
    expect(after.past).toHaveLength(game.past.length + 1)
    expect(layersOf(undo(after))).toEqual(layersOf(game))
    expect(layersOf(redo(undo(after)))).toEqual(layersOf(after))
  })
  it('gives the notes back when it is cleared or replaced, but not under another equal digit', () => {
    const [a, b, seenByBoth, own] = [at(1, 1), at(5, 5), at(1, 5), at(1, 9)]
    let game = note(newGame(EMPTY), [seenByBoth, own], 5, 'corner')
    game = write(write(game, [a], 5), [b], 5)
    expect(notesOf(game, seenByBoth)).toEqual([])
    const freed = write(game, [a], 5)
    expect(notesOf(freed, own)).toEqual([5])
    expect(notesOf(freed, seenByBoth)).toEqual([])
    expect(notesOf(erase(freed, [b]), seenByBoth)).toEqual([5])
    expect(notesOf(write(game, [a], 6), own)).toEqual([5])
  })
  it('gives nothing back that the player has erased since', () => {
    const [a, near] = [at(1, 1), at(1, 5)]
    let game = note(note(newGame(EMPTY), [near], 5, 'corner'), [near], 6, 'corner')
    game = erase(write(game, [a], 5), [near])
    expect(notesOf(write(game, [a], 5), near)).toEqual([])
  })
  it('leaves a note alone that was written against the rule', () => {
    const game = note(write(newGame(EMPTY), [at(1, 1)], 5), [at(1, 5)], 5, 'corner')
    expect(notesOf(game, at(1, 5))).toEqual([5])
    expect(notesOf(erase(game, [at(1, 1)]), at(1, 5))).toEqual([5])
  })
  it('covers the notes of its own cell and shows them again', () => {
    let game = newGame(EMPTY)
    for (const digit of [1, 2, 3]) game = note(game, [40], digit, 'corner')
    game = write(game, [40], 5)
    expect(note(game, [40], 9, 'corner')).toBe(game)
    expect(notesOf(erase(game, [40]), 40)).toEqual([1, 2, 3])
  })
})

describe('several cells', () => {
  const row = [at(3, 1), at(3, 2), at(3, 3), at(3, 4), at(3, 5)], apart = [at(1, 1), at(4, 4)]
  it('take a note together and lose it when all have it', () => {
    let game = note(newGame(EMPTY), [row[1]!], 4, 'centre')
    game = note(game, row, 4, 'centre')
    expect(row.map(cell => notesOf(game, cell, 'centre'))).toEqual(row.map(() => [4]))
    expect(game.past).toHaveLength(2)
    game = note(game, row, 4, 'centre')
    expect(row.every(cell => !game.centre[cell])).toBe(true)
  })
  it('leave out the filled ones when notes are written', () => {
    let game = write(newGame(EMPTY), [row[0]!], 9)
    game = note(game, row, 4, 'corner')
    expect(notesOf(game, row[0]!)).toEqual([])
    expect(note(game, row, 4, 'corner').corner.some(Boolean)).toBe(false)
  })
  it('take a corner note instead of a digit when they see each other', () => {
    let game = use(newGame(EMPTY), 'digit', row, 4)
    expect(penFor(game, 'digit', row)).toBe('corner')
    expect(row.map(cell => [game.digits[cell], ...notesOf(game, cell)])).toEqual(row.map(() => [0, 4]))
    game = use(game, 'digit', row, 4)
    expect(game.corner.some(Boolean)).toBe(false)
  })
  it('take the digit when none sees another, and are cleared when all hold it', () => {
    const game = use(newGame(EMPTY), 'digit', apart, 4)
    expect(apart.map(cell => game.digits[cell])).toEqual([4, 4])
    expect(use(write(game, [apart[0]!], 5), 'digit', apart, 4).digits[apart[0]!]).toBe(4)
    expect(use(game, 'digit', apart, 4).digits.some(Boolean)).toBe(false)
  })
  it('count only where the player can write: a given beside an empty cell does not make a note of the digit', () => {
    expect(penFor(newGame(KNOWN), 'digit', [0, 2])).toBe('digit')
    expect(use(newGame(KNOWN), 'digit', [0, 2], 4).digits[2]).toBe(4)
  })
  it('take colours, on givens too, several at a time', () => {
    let game = paint(paint(newGame(KNOWN), [0, 2], 1), [2], 3)
    expect([game.colours[0], game.colours[2]]).toEqual([1, 5])
    game = paint(game, [0, 2], 3)
    expect([game.colours[0], game.colours[2]]).toEqual([5, 5])
    expect([...paint(game, [0, 2], 3).colours.slice(0, 3)]).toEqual([1, 0, 1])
    expect([...paint(game, [0, 2, 99], 3).colours.slice(0, 3)]).toEqual([1, 0, 1]) // a cell that does not exist has no say
  })
})

describe('erase', () => {
  const full = (): Game => {
    let game = newGame(EMPTY)
    game = paint(note(note(game, [40], 1, 'corner'), [40], 2, 'centre'), [40], 4)
    return write(game, [40], 9)
  }
  const shows = (game: Game) => [game.digits[40], notesOf(game, 40), notesOf(game, 40, 'centre'), game.colours[40]]
  it('clears the digit first, then the notes, then the colours', () => {
    let game = full()
    expect(shows(game)).toEqual([9, [1], [2], 8])
    expect(shows(game = erase(game, [40]))).toEqual([0, [1], [2], 8])
    expect(shows(game = erase(game, [40]))).toEqual([0, [], [], 8])
    expect(shows(game = erase(game, [40]))).toEqual([0, [], [], 0])
    expect(erase(game, [40])).toBe(game)
  })
  it('begins with what the pen writes, if it shows', () => {
    expect(shows(erase(full(), [40], 'colour'))).toEqual([9, [1], [2], 0])
    expect(shows(erase(full(), [40], 'corner'))).toEqual([0, [1], [2], 8])
    const bare = erase(full(), [40])
    expect(shows(erase(bare, [40], 'corner'))).toEqual([0, [], [2], 8])
    expect(shows(erase(bare, [40], 'centre'))).toEqual([0, [1], [], 8])
  })
  it('clears the same thing in all the cells', () => {
    const game = note(write(newGame(EMPTY), [0], 5), [40], 7, 'corner')
    const once = erase(game, [0, 40])
    expect([once.digits[0], notesOf(once, 40)]).toEqual([0, [7]])
    expect(notesOf(erase(once, [0, 40]), 40)).toEqual([])
  })
})

describe('all candidates', () => {
  it('are filled in as one act that one undo takes back', () => {
    for (const key of keys) {
      const board = boardOf(key, `fill-${key}`), before = note(newGame(board), [board.givens.indexOf(0)], 1, 'corner')
      const game = fillNotes(before)
      expect([...game.corner]).toEqual([...candidatesOf(board.shape, board.givens)])
      expect(game.centre.some(Boolean)).toBe(false)
      expect(game.past).toHaveLength(before.past.length + 1)
      expect(layersOf(undo(game))).toEqual(layersOf(before))
    }
  })
  it('leave the own notes in place when asked to', () => {
    const mine = note(newGame(KNOWN), [2], 9, 'corner'), game = fillNotes(mine, true)
    expect([notesOf(game, 2), notesOf(game, 2, 'centre')]).toEqual([[9], []])
    expect(game.corner[3]).toBe(candidatesOf(KNOWN.shape, KNOWN.givens)[3])
    expect(fillNotes(game, true)).toBe(game)
  })
  it('go into the pen that the board has: the corners, unless there are centre notes only', () => {
    const start = newGame(KNOWN), corner = note(start, [2], 4, 'corner'), centre = note(start, [2], 4, 'centre'), both = note(corner, [3], 6, 'centre')
    expect([start, corner, centre, both].map(notePenOf)).toEqual(['corner', 'corner', 'centre', 'corner'])
    for (const [before, pen, other] of [[start, 'corner', 'centre'], [corner, 'corner', 'centre'], [centre, 'centre', 'corner']] as const) for (const keep of [false, true]) {
      const game = fillNotes(before, keep)
      expect([notePenOf(game), game[pen].some(Boolean), game[other].some(Boolean)]).toEqual([pen, true, false])
    }
    // Where the player has mixed them himself, his cells stay as they are
    const mixed = fillNotes(both, true)
    expect([notesOf(mixed, 2), notesOf(mixed, 3, 'centre'), notesOf(mixed, 3)]).toEqual([[4], [6], []])
    expect(mixed.centre.filter(Boolean)).toHaveLength(1)
  })
  it.each(keys)('stay true to the board while digits come and go, %s', key => {
    const board = boardOf(key, `true-${key}`), random = rng(`true-${key}`), empty = [...board.givens.keys()].filter(cell => !board.givens[cell])
    let game = newGame(board, true)
    expect([game.auto, game.past.length]).toEqual([true, 0])
    for (let i = 0; i < 120; i++) {
      const cell = empty[random.int(empty.length)]!
      game = random() < 0.35 ? erase(game, [cell]) : write(game, [cell], 1 + random.int(board.shape.n))
      if (!game.digits[cell] && !game.corner[cell]) break // the last erase took the notes
      const open = candidatesOf(board.shape, game.digits)
      expect(empty.every(c => game.digits[c] || game.corner[c] === open[c] || !game.corner[c])).toBe(true)
    }
  })
  it('do not come back where the player has struck them out', () => {
    let game = newGame(EMPTY, true)
    game = note(game, [at(1, 5)], 5, 'corner')
    game = write(write(game, [at(1, 1)], 5), [at(1, 1)], 5)
    expect(notesOf(game, at(1, 5))).toEqual([1, 2, 3, 4, 6, 7, 8, 9])
    expect(notesOf(game, at(1, 6))).toHaveLength(9)
  })
  it('go on and off, and undo knows it', () => {
    const own = note(newGame(EMPTY), [0], 5, 'centre'), on = setAuto(own, true)
    expect([on.auto, notesOf(on, 0, 'centre'), notesOf(on, 1, 'centre').length]).toEqual([true, [5], 9])
    expect(setAuto(on, true)).toBe(on)
    expect(layersOf(undo(on))).toEqual(layersOf(own))
    expect(redo(undo(on)).auto).toBe(true)
    const off = setAuto(on, false)
    expect([off.auto, off.centre]).toEqual([false, on.centre])
    expect(undo(off).auto).toBe(true)
  })
})

describe('wrong digits', () => {
  const cell = 2, wrong = 1 // 4 is right; 1 breaks no rule in row, column and box of the given digits
  it('conflicts follow the rules alone', () => {
    const game = write(newGame(KNOWN), [cell], wrong)
    expect(conflicts(game).size).toBe(0)
    expect([...check(game)]).toEqual([cell])
    const clash = write(newGame(KNOWN), [cell], 5)
    expect([...conflicts(clash)].sort()).toEqual([0, cell])
    expect(conflicts(clash)).toEqual(conflictsOf(KNOWN.shape, clash.digits))
  })
  it('are not counted before the player is told', () => {
    for (const policy of ['off', 'conflicts'] as const) {
      const game = write(newGame(KNOWN), [cell], wrong, policy)
      expect([game.mistakes, toldCells(game).size]).toEqual([0, 0])
    }
  })
  it('count once by a check, whatever is asked, undone and redone', () => {
    let game = write(write(newGame(KNOWN), [cell], wrong), [3], 6)
    game = tell(game)
    expect([game.mistakes, [...toldCells(game)]]).toEqual([1, [cell]])
    expect(tell(game)).toBe(game)
    game = undo(undo(game))
    expect([game.digits[cell], toldCells(game).size, game.mistakes]).toEqual([0, 0, 1])
    game = tell(redo(redo(game)))
    expect([game.digits[cell], [...toldCells(game)], game.mistakes]).toEqual([wrong, [cell], 1])
  })
  it('count again as a new entry', () => {
    let game = tell(write(newGame(KNOWN), [cell], wrong))
    game = write(write(game, [cell], wrong), [cell], wrong)
    expect([game.mistakes, toldCells(game).size]).toEqual([1, 0])
    game = tell(game)
    expect([game.mistakes, toldCells(game).size]).toEqual([2, 1])
    game = undo(undo(game)) // the first entry again: it was told long ago
    expect([game.digits[cell], toldCells(game).size, tell(game).mistakes]).toEqual([wrong, 1, 2])
  })
  it('are not given away by undo: an entry nobody asked about stays silent', () => {
    let game = write(write(newGame(KNOWN), [cell], wrong), [cell], 2)
    game = undo(tell(game))
    expect([game.digits[cell], toldCells(game).size, game.mistakes]).toEqual([wrong, 0, 1])
    expect(toldCells(redo(game)).size).toBe(1)
  })
  it('a right digit is not marked when redo brings it back after a check', () => {
    let game = write(write(newGame(KNOWN), [cell], wrong), [cell], 4)
    game = redo(tell(undo(game)))
    expect([game.digits[cell], toldCells(game).size, game.mistakes]).toEqual([4, 0, 1])
    expect([...toldCells(undo(game))]).toEqual([cell])
  })
  it('are marked and counted at once when the player wants it so', () => {
    let game = write(newGame(KNOWN), [cell], wrong, 'instant')
    expect([game.mistakes, [...toldCells(game)]]).toEqual([1, [cell]])
    game = write(game, [3], 6, 'instant')
    expect(game.mistakes).toBe(1)
    game = redo(undo(undo(game, 'instant'), 'instant'), 'instant')
    expect([game.mistakes, [...toldCells(game)]]).toEqual([1, [cell]])
    game = write(write(game, [cell], wrong, 'instant'), [cell], wrong, 'instant')
    expect(game.mistakes).toBe(2)
  })
  it('are taken away in one act, or by going back', () => {
    let game = write(write(write(newGame(KNOWN), [3], 6), [cell], wrong), [5], 8)
    game = write(game, [6], wrongFor(KNOWN, 6))
    const dropped = dropWrong(game)
    expect([check(dropped).size, dropped.digits[3], dropped.digits[5], dropped.past.length]).toEqual([0, 6, 8, 5])
    const back = backToRight(game)
    expect([check(back).size, back.digits[3], back.digits[5], back.past.length, back.future.length]).toEqual([0, 6, 0, 1, 3])
    expect(backToRight({ ...game, past: [] }).digits).toEqual(dropped.digits)
    expect(backToRight(back)).toBe(back)
  })
  it('that are older than all remembered steps go alone, and the work since then stays', () => {
    for (const key of keys) {
      const board = boardOf(key, `forgotten-${key}`), [first, ...others] = [...board.givens.keys()].filter(at => !board.givens[at])
      let game = write(newGame(board), [first!], wrongFor(board, first!))
      for (const at of others.slice(0, 20)) game = write(game, [at], board.solution[at]!)
      const back = backToRight({ ...game, past: game.past.slice(-15) })
      expect([check(back).size, others.slice(0, 20).every(at => back.digits[at] === board.solution[at]), back.past.length]).toEqual([0, true, 16])
      expect(undo(back).digits).toEqual(game.digits)
    }
  })
})

describe('the end', () => {
  it('is when every digit is that of the solution', () => {
    const game = solve(newGame(KNOWN))
    expect([isFull(game), isFinished(game), isClean(game)]).toEqual([true, true, true])
    expect(remaining(game)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
    expect(completeUnits(game)).toHaveLength(27)
    const slip = write(game, [2], 1)
    expect([isFull(slip), isFinished(slip), isClean(slip)]).toEqual([true, false, false])
  })
  it('is clean without a hint, a check that found something, or a mistake shown at once', () => {
    const start = newGame(KNOWN)
    expect(isClean(solve(tell(start)))).toBe(true)
    expect(isClean(solve(countHint(start)))).toBe(false)
    expect(isClean(solve(tell(write(start, [2], 1))))).toBe(false)
    expect(isClean(solve(undo(write(start, [2], 1, 'instant'))))).toBe(false)
    expect(isClean(solve(undo(write(start, [2], 1))))).toBe(true)
    expect(isClean(solve(fillNotes(start)))).toBe(true)
  })
  it('counts what is left, never less than nothing', () => {
    let game = newGame(KNOWN)
    expect(remaining(game)[0]).toBe(KNOWN.givens.filter(digit => !digit).length)
    expect(remaining(game).slice(1).reduce((sum, count) => sum + count)).toBe(remaining(game)[0])
    for (let cell = 0; cell < 81; cell++) game = write(game, [cell], 5)
    expect(remaining(game)[5]).toBe(0)
  })
  it('takes no digit for placed that stands in red, and every given', () => {
    const given = KNOWN.givens.findIndex(Boolean), digit = KNOWN.givens[given]!, cell = KNOWN.shape.peers[given]!.find(peer => !KNOWN.givens[peer])!, start = newGame(KNOWN)
    const left = (game: Game, clashes?: ReadonlySet<number>) => remaining({ shape: game.shape, digits: standing(game, clashes) })[digit]!, before = left(start), slip = write(start, [cell], digit)
    expect([left(slip), left(slip, conflicts(slip)), left(tell(slip))]).toEqual([before - 1, before, before])
    expect(standing(slip, conflicts(slip))[given]).toBe(digit)
    expect(standing(start)).toBe(start.digits)
  })
  it('sees a full row by its digits, right or wrong', () => {
    let game = newGame(EMPTY)
    const swapped = [2, 1, 3, 4, 5, 6, 7, 8, 9]
    swapped.forEach((digit, col) => { game = write(game, [col], digit) })
    expect(completeUnits(game)).toEqual([0])
    expect(digitsOf(missingIn(erase(game, [4]), 0))).toEqual([5])
    expect(digitsOf(missingIn(write(game, [0], 1), 0))).toEqual([2])
  })
})

describe('other acts', () => {
  it('starting again is one step that undo takes back', () => {
    const game = withTime(tell(paint(note(write(newGame(KNOWN), [2], 1), [3], 6, 'corner'), [0], 2)), 61_000.4), again = wipe(game)
    expect(again.digits).toEqual(KNOWN.givens)
    expect([again.corner.some(Boolean), again.colours.some(Boolean), again.told.some(Boolean)]).toEqual([false, false, false])
    expect([again.elapsed, again.mistakes]).toEqual([61_000, 1])
    expect(layersOf(undo(again))).toEqual(layersOf(game))
    const auto = newGame(KNOWN, true)
    expect(layersOf(wipe(write(auto, [2], 4)))).toEqual(layersOf(auto))
  })
  it('a hint is counted, and what it says is one step', () => {
    const start = countHint(newGame(KNOWN))
    expect([start.hints, isStarted(start), isStarted(newGame(KNOWN))]).toEqual([1, true, false])
    const drop = follow(start, { drop: [{ cell: 2, digit: 1 }, { cell: 2, digit: 2 }, { cell: 0, digit: 5 }] })
    expect([notesOf(drop, 2), notesOf(drop, 2, 'centre')]).toEqual([[4], []])
    expect(drop.corner[0]).toBe(0)
    expect(layersOf(undo(drop))).toEqual(layersOf(start))
    const own = note(note(note(start, [2], 1, 'centre'), [2], 4, 'centre'), [2], 1, 'corner')
    const less = follow(own, { drop: [{ cell: 2, digit: 1 }] })
    expect([notesOf(less, 2, 'centre'), notesOf(less, 2)]).toEqual([[4], []])
    // Notes of the player stay in their pen, and the cells of the hint that have none get the same kind
    const [mine, bare] = [note(note(start, [2], 1, 'centre'), [2], 4, 'centre'), note(note(start, [3], 2, 'corner'), [3], 6, 'corner')].map(game => follow(game, { drop: [{ cell: 2, digit: 1 }, { cell: 3, digit: 2 }] })) as [Game, Game]
    expect([notesOf(mine, 2, 'centre'), notesOf(mine, 3, 'centre'), mine.corner.some(Boolean)]).toEqual([[4], [6], false])
    expect([notesOf(bare, 2), notesOf(bare, 3), bare.centre.some(Boolean)]).toEqual([[2, 4], [6], false])
    const place = follow(start, { place: [{ cell: 2, digit: 4 }, { cell: 0, digit: 1 }] })
    expect([place.digits[2], place.digits[0], place.past.length]).toEqual([4, 5, 1])
    expect(follow(place, { drop: [{ cell: 2, digit: 4 }] })).toBe(place)
  })
  it('a step knows where it took place', () => {
    const noted = note(newGame(EMPTY), [1, 2, 10], 7, 'corner')
    expect(cellsOf(noted.past[0]!)).toEqual([1, 2, 10])
    expect(cellsOf(write(noted, [0], 7).past[1]!)).toEqual([0])
    expect(cellsOf([AUTO])).toEqual([])
  })
  it('hold on all shapes, to the last digit', () => {
    for (const key of keys) {
      const board = boardOf(key, `last-${key}`), { n, size } = board.shape, game = solve(newGame(board, true))
      expect([isFinished(game), isClean(game), completeUnits(game).length]).toEqual([true, true, 3 * n])
      let back = game
      while (back.past.length) back = undo(back)
      expect(layersOf(back)).toEqual(layersOf(newGame(board, true)))
      while (back.future.length) back = redo(back)
      expect(layersOf(back)).toEqual(layersOf(game))
      const last = board.givens.lastIndexOf(0)
      expect(last).toBeLessThan(size)
      expect(write(newGame(board), [last], n).digits[last]).toBe(n)
    }
  })
})

/**
 * The same rules once more, written in the plainest way: every entry has a number of its own, every note knows whether a
 * digit has struck it, and undo goes back to a full copy.
 */
interface Entry { digit: number; id: number }
interface Plain { cells: (Entry | null)[]; notes: Record<NotePen, Map<number, boolean>[]>; colours: Set<number>[]; auto: boolean }
class Model {
  readonly board: Board
  now: Plain
  past: Plain[] = []
  future: Plain[] = []
  told = new Set<number>()
  ids = 0
  constructor(board: Board) {
    this.board = board
    const notes = () => Array.from(board.givens, () => new Map<number, boolean>())
    this.now = { cells: Array.from(board.givens, () => null), notes: { corner: notes(), centre: notes() }, colours: Array.from(board.givens, () => new Set<number>()), auto: false }
  }
  digit(cell: number, state = this.now): number { return this.board.givens[cell] || state.cells[cell]?.digit || 0 }
  seen(cell: number, digit: number): boolean { return this.board.shape.peers[cell]!.some(peer => this.digit(peer) === digit) }
  text(state = this.now): string {
    return JSON.stringify([state.cells, state.auto, state.colours.map(set => [...set].sort()), ...(['corner', 'centre'] as const).map(pen => state.notes[pen].map(map => [...map].sort()))])
  }
  act(edit: () => void): boolean {
    const before = structuredClone(this.now), was = this.text()
    edit()
    if (this.text() === was) { this.now = before; return false }
    this.past.push(before)
    this.future = []
    return true
  }
  set(cell: number, digit: number): void {
    if (this.board.givens[cell] || this.digit(cell) === digit) return
    this.now.cells[cell] = digit ? { digit, id: ++this.ids } : null
    for (const pen of ['corner', 'centre'] as const) this.now.notes[pen].forEach((map, other) => map.forEach((struck, noted) => {
      if (noted === digit && sees(this.board.shape, cell, other)) map.set(noted, true)
      else if (struck && !this.seen(other, noted)) map.set(noted, false)
    }))
  }
  shown(cell: number, pen: NotePen, digit: number): boolean { return this.now.notes[pen][cell]!.get(digit) === false }
  noted(cell: number, pen: NotePen): boolean { return [...this.now.notes[pen][cell]!.values()].includes(false) }
  fill(cell: number, pen: NotePen): void {
    const { n } = this.board.shape, map = this.now.notes[pen][cell]!
    for (const one of ['corner', 'centre'] as const) this.now.notes[one][cell]!.clear()
    for (let digit = 1; digit <= n; digit++)
      if (!this.board.shape.peers[cell]!.some(peer => this.board.givens[peer] === digit)) map.set(digit, this.seen(cell, digit))
  }
  fillAll(keep: boolean): void {
    const cells = [...this.board.givens.keys()], some = (pen: NotePen) => cells.some(cell => this.noted(cell, pen)), pen = some('centre') && !some('corner') ? 'centre' : 'corner'
    for (const cell of cells) if (!this.board.givens[cell] && !(keep && (this.noted(cell, 'corner') || this.noted(cell, 'centre')))) this.fill(cell, pen)
  }
  wrong(): number[] { return [...this.board.givens.keys()].filter(cell => this.digit(cell) && this.digit(cell) !== this.board.solution[cell]) }
  tell(): void { for (const cell of this.wrong()) this.told.add(this.now.cells[cell]!.id) }
  move(from: Plain[], to: Plain[]): boolean {
    const next = from.pop()
    if (next) { to.push(this.now); this.now = next }
    return next !== undefined
  }
}

/** One random act on both; the result says what it was. */
function step(game: Game, model: Model, random: Rng): [Game, string] {
  const { shape: { n, size }, givens } = model.board
  const some = (): number[] => (random() < 0.6 ? [random.int(size)] : Array.from({ length: 2 + random.int(3) }, () => random.int(size)))
  const own = (cells: number[]) => cells.filter(cell => !givens[cell]), empty = (cells: number[]) => own(cells).filter(cell => !model.digit(cell))
  const policy: Policy = random() < 0.15 ? 'instant' : 'conflicts', settle = () => { if (policy === 'instant') model.tell() }
  const cells = some(), digit = 1 + random.int(n), luck = random.int(100)
  if (luck < 34) {
    // Mostly right digits, so that boards fill up
    const value = random() < 0.6 ? model.board.solution[cells[0]!]! : digit
    const all = own(cells).every(cell => model.digit(cell) === value)
    model.act(() => own(cells).forEach(cell => model.set(cell, all ? 0 : value)))
    settle()
    return [write(game, cells, value, policy), 'write']
  }
  if (luck < 56) {
    const pen: NotePen = random() < 0.5 ? 'corner' : 'centre', all = empty(cells).every(cell => model.shown(cell, pen, digit))
    model.act(() => empty(cells).forEach(cell => { const map = model.now.notes[pen][cell]!; if (all) map.delete(digit); else if (map.get(digit) !== false) map.set(digit, false) }))
    return [note(game, cells, digit, pen), 'note']
  }
  if (luck < 60) {
    const colour = 1 + random.int(4), all = cells.every(cell => model.now.colours[cell]!.has(colour))
    model.act(() => cells.forEach(cell => { if (all) model.now.colours[cell]!.delete(colour); else model.now.colours[cell]!.add(colour) }))
    return [paint(game, cells, colour), 'paint']
  }
  if (luck < 68) {
    const pen = PENS[random.int(4)]!
    const has = (pens: NotePen[]) => empty(cells).some(cell => pens.some(p => [...model.now.notes[p][cell]!.values()].includes(false)))
    const notes = (pens: NotePen[]) => model.act(() => empty(cells).forEach(cell => pens.forEach(p => model.now.notes[p][cell]!.clear())))
    const colours = () => model.act(() => cells.forEach(cell => model.now.colours[cell]!.clear()))
    if (pen === 'colour' && cells.some(cell => model.now.colours[cell]!.size)) colours()
    else if ((pen === 'corner' || pen === 'centre') && has([pen])) notes([pen])
    else if (own(cells).some(cell => model.digit(cell))) model.act(() => own(cells).forEach(cell => model.set(cell, 0)))
    else if (has(['corner', 'centre'])) notes(['corner', 'centre'])
    else colours()
    return [erase(game, cells, pen), 'erase']
  }
  if (luck < 70) { const keep = random() < 0.5; model.act(() => model.fillAll(keep)); return [fillNotes(game, keep), 'fill'] }
  if (luck < 71) { const on = random() < 0.5; model.act(() => { if (model.now.auto !== on) { model.now.auto = on; if (on) model.fillAll(true) } }); return [setAuto(game, on), 'auto'] }
  if (luck < 72) { model.act(() => model.wrong().forEach(cell => model.set(cell, 0))); return [dropWrong(game), 'drop'] }
  if (luck < 88) { if (model.move(model.past, model.future)) settle(); return [undo(game, policy), 'undo'] }
  if (luck < 96) { if (model.move(model.future, model.past)) settle(); return [redo(game, policy), 'redo'] }
  model.tell()
  return [tell(game), 'tell']
}
function compare(game: Game, model: Model): void {
  const { shape: { size } } = model.board, cells = Array.from({ length: size }, (_, cell) => cell)
  expect([...game.digits]).toEqual(cells.map(cell => model.digit(cell)))
  for (const [pen, lost] of [['corner', 'cornerLost'], ['centre', 'centreLost']] as const) {
    const set = (struck: boolean) => model.now.notes[pen].map(map => [...map].reduce((mask, [digit, is]) => (is === struck ? mask | bit(digit) : mask), 0))
    expect([...game[pen]]).toEqual(set(false))
    expect([...game[lost]]).toEqual(set(true))
  }
  expect([...game.colours]).toEqual(model.now.colours.map(set => [...set].reduce((mask, colour) => mask | bit(colour), 0)))
  expect([...toldCells(game)]).toEqual(cells.filter(cell => model.told.has(model.now.cells[cell]?.id ?? 0)))
  expect([game.mistakes, game.auto, game.past.length, game.future.length]).toEqual([model.told.size, model.now.auto, model.past.length, model.future.length])
}

describe('random play', () => {
  it.each(keys)('does the same as the plain model, %s', key => {
    for (let round = 0; round < 6; round++) {
      const board = boardOf(key, `model-${key}-${round}`), random = rng(`play-${key}-${round}`), model = new Model(board)
      let game = newGame(board)
      for (let i = 0; i < 150; i++) {
        const before = game, [next, what] = step(game, model, random)
        game = next
        try { compare(game, model) } catch (error) { throw new Error(`${key}, round ${round}, act ${i} (${what}): ${String(error)}`) }
        expect(before.digits.every((digit, cell) => !board.givens[cell] || digit === board.givens[cell])).toBe(true)
      }
      const end = game
      while (game.past.length) game = undo(game)
      expect(layersOf(game)).toEqual(layersOf(newGame(board)))
      while (game.future.length) game = redo(game)
      const tip = end.future.length ? Array.from(end.future).reduce(now => redo(now), end) : end
      expect(layersOf(game)).toEqual(layersOf(tip))
      expect(game.past).toEqual(tip.past)
    }
  })
  it('never changes a game that was given away', () => {
    const board = boardOf('9', 'frozen'), random = rng('frozen'), model = new Model(board)
    let game = newGame(board)
    const seen: [Game, string][] = []
    for (let i = 0; i < 300; i++) { seen.push([game, JSON.stringify([layersOf(game), game.past, game.future])]); game = step(game, model, random)[0] }
    for (const [old, text] of seen) expect(JSON.stringify([layersOf(old), old.past, old.future])).toBe(text)
  })
  it('knows every pen', () => {
    const game = newGame(EMPTY), pens: Pen[] = ['digit', 'corner', 'centre', 'colour']
    expect(PENS).toEqual(pens)
    expect(pens.map(pen => LAYERS.find(layer => use(game, pen, [40], 3)[layer][40]))).toEqual(['digits', 'corner', 'centre', 'colours'])
  })
})
