import { describe, expect, it } from 'vitest'
import { SHAPES, digitsOf, type ShapeKey } from '../../src/engine/shape.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { fillNotes, newGame, note, paint, write, type Board, type Game, type NotePen } from '../../src/game/game.ts'
import {
  EMPTY_HAND, LETTER_KEYS, PEN_KEYS, alike, arm, choose, commandOf, holdPen, letGo, letterOf, lift, moveCursor, nextEmpty, nextPen, obey, pressSign, releasePen, stroke, takePen,
  towards, type Command, type KeyPress, type Play, type Way,
} from '../../src/game/input.ts'

function open(text: string): Board {
  const { shape, grid } = decode(text)!
  return { stage: '1-1', shape, givens: grid, solution: solverFor(shape)(grid, { limit: 1 }).solution! }
}
const EMPTY = open('.'.repeat(81)), LARGE = open('.'.repeat(144))
const KNOWN = open('53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79')
const at = (row: number, col: number, n = 9): number => (row - 1) * n + col - 1
const start = (game: Game, hand = {}): Play => ({ game, hand: { ...EMPTY_HAND, ...hand } })
const notesOf = (play: Play, cell: number, pen: NotePen = 'corner'): number[] => digitsOf(play.game[pen][cell]!)

describe('cell first', () => {
  const play = stroke(start(newGame(EMPTY)), [at(3, 3)])
  it('writes a digit in the chosen cell and keeps it chosen', () => {
    const next = pressSign(play, 7)
    expect([next.game.digits[at(3, 3)], next.hand.cells, next.hand.armed]).toEqual([7, [at(3, 3)], 0])
    expect(pressSign(next, 7).game.digits[at(3, 3)]).toBe(0)
  })
  it('a drag over a row takes corner notes, the same digit once more removes them', () => {
    const row = [1, 2, 3, 4, 5].map(col => at(6, col))
    let next = pressSign(stroke(play, row), 4)
    expect(row.map(cell => [next.game.digits[cell], ...notesOf(next, cell)])).toEqual(row.map(() => [0, 4]))
    next = pressSign(next, 4)
    expect(row.every(cell => !notesOf(next, cell).length)).toBe(true)
  })
  it('two cells that do not see each other both take the digit', () => {
    const next = pressSign(stroke(play, [at(8, 8)], { add: true }), 4)
    expect([next.game.digits[at(3, 3)], next.game.digits[at(8, 8)]]).toEqual([4, 4])
  })
  it('uses the pen in the hand, or another one for once', () => {
    const centre = { ...play, hand: takePen(play.hand, 'centre') }
    expect(notesOf(pressSign(centre, 2), at(3, 3), 'centre')).toEqual([2])
    const once = pressSign(centre, 2, undefined, 'corner')
    expect([notesOf(once, at(3, 3)), notesOf(once, at(3, 3), 'centre'), once.hand.pen]).toEqual([[2], [], 'centre'])
  })
})

describe('digit first', () => {
  const armed = pressSign(start(newGame(KNOWN)), 4)
  it('arms a digit when no cell is chosen, and puts it away at the second press', () => {
    expect([armed.hand.armed, armed.game]).toEqual([4, newGame(KNOWN)])
    expect(pressSign(armed, 4).hand.armed).toBe(0)
    expect(pressSign(armed, 6).hand.armed).toBe(6)
    for (const value of [0, 10, 15]) expect(pressSign(start(newGame(KNOWN)), value).hand.armed).toBe(0)
    expect(pressSign(start(newGame(LARGE)), 12).hand.armed).toBe(12)
  })
  it('every tapped cell takes it, and gives it back at the second tap', () => {
    const next = stroke(stroke(armed, [2]), [at(9, 9)])
    expect([next.game.digits[2], next.hand.armed, next.hand.cells]).toEqual([4, 9, []]) // the last tap met a 9 and picked it up
    const more = stroke(armed, [2])
    expect([more.hand.armed, stroke(more, [2]).game.digits[2]]).toEqual([4, 0])
  })
  it('a tap on another digit picks that one up and writes nothing', () => {
    const next = stroke(armed, [0])
    expect([next.hand.armed, next.game === armed.game]).toEqual([5, true])
    const own = stroke(arm5(stroke(armed, [2])), [2])
    expect([own.hand.armed, own.game.digits[2]]).toEqual([4, 4])
  })
  const arm5 = (play: Play): Play => ({ ...play, hand: arm(play.hand, 5) })
  it('a sweep with a note pen is one step', () => {
    const cells = [at(1, 3), at(1, 4), at(2, 3)], begun = { ...armed, hand: takePen(armed.hand, 'corner') }
    let now = begun
    for (let i = 1; i <= cells.length; i++) now = stroke(begun, cells.slice(0, i))
    expect(cells.map(cell => notesOf(now, cell))).toEqual([[4], [4], [4]])
    expect([now.game.past.length, now.hand.armed]).toEqual([1, 4])
  })
  it('the first cell of a sweep decides whether it writes or takes away', () => {
    const [a, b, c] = [at(1, 3), at(1, 4), at(2, 3)], hand = takePen(armed.hand, 'corner')
    const some = { game: note(armed.game, [a, c], 4, 'corner'), hand }
    expect([a, b, c].map(cell => notesOf(stroke(some, [a, b, c]), cell))).toEqual([[], [], []])
    expect([a, b, c].map(cell => notesOf(stroke(some, [b, a, c]), cell))).toEqual([[4], [4], [4]])
  })
  it('a sweep with the digit pen makes corner notes, for the cells see each other', () => {
    const [a, b] = [at(1, 3), at(1, 4)], next = stroke(armed, [a, b])
    expect([next.game.digits[a], notesOf(next, a), notesOf(next, b), next.game.past.length]).toEqual([0, [4], [4], 1])
    const taken = stroke(next, [a, b])
    expect([notesOf(taken, a), notesOf(taken, b)]).toEqual([[], []])
    const one = { ...armed, game: note(armed.game, [a], 4, 'corner') }, less = stroke(one, [a, b])
    expect([less.game.digits[a], notesOf(less, a), notesOf(less, b)]).toEqual([0, [], []])
  })
  it('a colour is armed in the same way and goes on every cell', () => {
    const colour = pressSign(start(newGame(KNOWN), { pen: 'colour' }), 2)
    expect([colour.hand.armed, pressSign(start(newGame(KNOWN), { pen: 'colour' }), 5).hand.armed]).toEqual([2, 0])
    expect(stroke(colour, [0, 1, 2]).game.colours.slice(0, 4)).toEqual(Uint8Array.of(2, 2, 2, 0))
    expect(takePen(colour.hand, 'digit').armed).toBe(0)
    expect(takePen(armed.hand, 'centre').armed).toBe(4)
  })
  it('a long press on the pad arms the digit, lets the cells go and writes nothing', () => {
    const chosen = stroke(start(newGame(KNOWN)), [2]), hand = arm(chosen.hand, 7)
    expect([hand.armed, hand.cells, choose(hand, [3]).armed]).toEqual([7, [], 0])
  })
})

describe('choosing', () => {
  const play = start(newGame(KNOWN))
  it('a sweep adds each cell once, and the last one is the cursor', () => {
    const { hand } = stroke(play, [10, 11, 12, 11, 20])
    expect([hand.cells, hand.cursor]).toEqual([[10, 12, 11, 20], 20])
    expect(stroke(play, []).hand).toBe(play.hand)
  })
  it('with add it joins the others, or takes away when it begins on a chosen one', () => {
    const three = stroke(play, [1, 2, 3])
    expect(stroke(three, [9, 2], { add: true }).hand.cells).toEqual([1, 3, 9, 2])
    expect(stroke(three, [2, 3, 4], { add: true }).hand.cells).toEqual([1])
    expect(stroke(three, [40]).hand.cells).toEqual([40])
  })
  it('a second tap on the only chosen cell lets it go', () => {
    const one = stroke(play, [40])
    expect(lift(play, one, [40]).hand.cells).toEqual([40])
    expect(lift(one, stroke(one, [40]), [40]).hand.cells).toEqual([])
    expect(lift(one, stroke(one, [40, 41]), [40, 41]).hand.cells).toEqual([40, 41])
    expect(lift(one, stroke(one, [41]), [41]).hand.cells).toEqual([41])
    const two = stroke(play, [40, 41])
    expect(lift(two, stroke(two, [40]), [40]).hand.cells).toEqual([40])
  })
  it('finds the cells that are like one', () => {
    let game = write(newGame(KNOWN), [2], 5)
    expect(alike(game, 0)).toEqual([2, 14, 71, 0])
    game = note(note(note(note(newGame(EMPTY), [1, 2, 3], 7, 'centre'), [2, 3], 8, 'centre'), [4, 5], 1, 'corner'), [5, 6], 2, 'corner')
    game = paint(paint(game, [10, 11, 12], 1), [12], 2)
    expect(alike(game, 1)).toEqual([2, 3, 1])
    expect(alike(game, 2)).toEqual([3, 2])
    expect(alike(game, 4)).toEqual([5, 4])
    expect(alike(game, 5)).toEqual([4, 6, 5])
    expect(alike(game, 10)).toEqual([11, 10])
    expect(alike(game, 50)).toEqual([50])
  })
})

describe('the cursor', () => {
  it.each(Object.keys(SHAPES) as ShapeKey[])('goes one step and stops at the edge, %s', key => {
    const shape = SHAPES[key], { n, r } = shape
    const back: Partial<Record<Way, Way>> = { left: 'right', right: 'left', up: 'down', down: 'up' }
    for (let cell = 0; cell < shape.size; cell++) {
      const row = Math.floor(cell / n), col = cell % n
      expect(towards(shape, cell, 'left')).toBe(col ? cell - 1 : cell)
      expect(towards(shape, cell, 'down')).toBe(row < n - 1 ? cell + n : cell)
      expect(towards(shape, cell, 'box-down')).toBe(Math.min(n - 1, row + r) * n + col)
      expect(towards(shape, cell, 'box-up')).toBe(Math.max(0, row - r) * n + col)
      expect([towards(shape, cell, 'row-start'), towards(shape, cell, 'row-end')]).toEqual([row * n, row * n + n - 1])
      expect([towards(shape, cell, 'start'), towards(shape, cell, 'end')]).toEqual([0, shape.size - 1])
      for (const way of ['left', 'right', 'up', 'down'] as const) { const next = towards(shape, cell, way); if (next !== cell) expect(towards(shape, next, back[way]!)).toBe(cell) }
    }
  })
  it('chooses where it goes, or adds, and remembers its place', () => {
    let play = moveCursor(stroke(start(newGame(EMPTY)), [40]), 'right')
    expect(play.hand.cells).toEqual([41])
    play = moveCursor(moveCursor(play, 'down', true), 'down', true)
    expect([play.hand.cells, play.hand.cursor]).toEqual([[41, 50, 59], 59])
    expect(moveCursor(play, 'up', true).hand.cells).toEqual([41, 59, 50])
    expect(moveCursor({ ...play, hand: letGo(play.hand) }, 'up').hand.cells).toEqual([50])
  })
  it('jumps to the next empty cell, round the end', () => {
    const game = newGame(KNOWN), empty = [...game.digits.keys()].filter(cell => !game.digits[cell])
    let cell = 80
    const seen = empty.map(() => (cell = nextEmpty(game, cell)!))
    expect(seen).toEqual(empty)
    expect(empty.map(() => (cell = nextEmpty(game, cell, true)!))).toEqual([...empty].reverse().slice(1).concat(empty.at(-1)!))
    expect(nextEmpty({ ...game, digits: game.solution }, 5)).toBeNull()
  })
})

describe('pens', () => {
  it('go round in both directions', () => {
    let hand = EMPTY_HAND
    expect([1, 1, 1, 1].map(() => (hand = nextPen(hand)).pen)).toEqual(['corner', 'centre', 'colour', 'digit'])
    expect(nextPen(hand, -1).pen).toBe('colour')
  })
  it('a held key gives its pen only while it is down; a short press keeps it', () => {
    let play = stroke(start(newGame(LARGE)), [0])
    play = { ...play, hand: holdPen(play.hand, 'centre') }
    play = pressSign(pressSign(play, 10), 11)
    expect([notesOf(play, 0, 'centre'), releasePen(play.hand).pen, releasePen(play.hand).held]).toEqual([[10, 11], 'digit', null])
    expect(releasePen(holdPen(EMPTY_HAND, 'corner')).pen).toBe('corner')
    expect(releasePen(EMPTY_HAND)).toEqual(EMPTY_HAND)
    // Two keys at once: the pen from before the first comes back
    const both = holdPen(holdPen(play.hand, 'corner'), 'colour')
    expect(releasePen(pressSign({ ...play, hand: both }, 1).hand).pen).toBe('digit')
  })
  it('a held key is used just as well by a tap with an armed digit, and by the key that erases', () => {
    const armed = { game: newGame(EMPTY), hand: holdPen(arm(EMPTY_HAND, 4), 'corner') }, tapped = stroke(armed, [0])
    expect([notesOf(tapped, 0), releasePen(tapped.hand)]).toEqual([[4], { ...EMPTY_HAND, armed: 4 }])
    const picked = stroke({ ...armed, game: newGame(KNOWN) }, [0]) // the tap only picked up the 5 that stands there
    expect([releasePen(picked.hand).armed, releasePen(picked.hand).pen]).toEqual([5, 'corner'])
    const noted = { game: note(newGame(EMPTY), [0], 3, 'centre'), hand: holdPen(choose(EMPTY_HAND, [0]), 'centre') }, erased = obey(noted, { do: 'erase' })
    expect([notesOf(erased, 0, 'centre'), releasePen(erased.hand).pen]).toEqual([[], 'digit'])
  })
})

/** A key as a browser reports it. */
const press = (key: string, code = '', more: Partial<KeyPress> & { numLock?: boolean } = {}): KeyPress => ({
  key, code, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, getModifierState: name => name === 'NumLock' && Boolean(more.numLock), ...more,
})
const shift = { shiftKey: true }, ctrl = { ctrlKey: true }, meta = { metaKey: true }

describe('the keyboard', () => {
  const sign = (value: number, once?: NotePen): Command => ({ do: 'sign', value, ...(once && { once }) })
  it('reads digits by their place, whatever is printed there', () => {
    expect(commandOf(press('5', 'Digit5'), 9)).toEqual(sign(5))
    expect(commandOf(press('&', 'Digit1'), 9)).toEqual(sign(1)) // French, without Shift
    expect(commandOf(press('!', 'Digit1', shift), 9)).toEqual(sign(1, 'corner'))
    expect(commandOf(press('5', 'Digit5', ctrl), 9)).toEqual(sign(5, 'centre'))
    expect(commandOf(press('5', 'Digit5', meta), 9)).toEqual(sign(5, 'centre'))
    expect(commandOf(press('7'), 9)).toEqual(sign(7)) // a virtual keyboard
  })
  it('reads the number block, also where Windows hides the Shift', () => {
    expect(commandOf(press('4', 'Numpad4', { numLock: true }), 9)).toEqual(sign(4))
    expect(commandOf(press('4', 'Numpad4'), 9)).toEqual(sign(4)) // a Mac has no NumLock
    expect(commandOf(press('ArrowLeft', 'Numpad4', { numLock: true }), 9)).toEqual(sign(4, 'corner'))
    expect(commandOf(press('Clear', 'Numpad5', { numLock: true }), 9)).toEqual(sign(5, 'corner'))
    expect(commandOf(press('ArrowLeft', 'Numpad4'), 9)).toEqual({ do: 'move', way: 'left', add: false })
    expect(commandOf(press('Home', 'Numpad7'), 9)).toEqual({ do: 'move', way: 'row-start', add: false })
  })
  it('reads A to F as digits where the board has them, and as nothing elsewhere', () => {
    expect(commandOf(press('c', 'KeyC'), 12)).toEqual(sign(12))
    expect(commandOf(press('C', 'KeyC', shift), 12)).toEqual(sign(12, 'corner'))
    expect(commandOf(press('d', 'KeyD'), 12)).toBeNull()
    expect(commandOf(press('f', 'KeyF'), 15)).toEqual(sign(15))
    for (const letter of 'abcdef') expect(commandOf(press(letter, `Key${letter.toUpperCase()}`), 9)).toBeNull()
    expect(Object.keys({ ...LETTER_KEYS, ...PEN_KEYS, j: 1 }).filter(letter => 'abcdef'.includes(letter))).toEqual([])
  })
  it('understands an input method for Korean or Chinese', () => {
    expect(commandOf(press('ㅁ', 'KeyA'), 10)).toEqual(sign(10))
    expect(commandOf(press('Process', 'KeyH'), 9)).toEqual({ do: 'hint' })
    expect([letterOf({ key: 'w', code: 'KeyZ' }), letterOf({ key: 'ㅋ', code: 'KeyZ' }), letterOf({ key: 'Enter', code: 'Enter' })]).toEqual(['w', 'z', ''])
  })
  it('leaves the browser its own keys', () => {
    for (const letter of 'bcdefvtnwl') expect(commandOf(press(letter, `Key${letter.toUpperCase()}`, ctrl), 15)).toBeNull()
    for (const event of [press('0', 'Digit0', ctrl), press('ArrowLeft', 'ArrowLeft', meta), press('ArrowLeft', 'ArrowLeft', { altKey: true }), press('5', 'Digit5', { altKey: true }),
      press('Tab', 'Tab'), press('Enter', 'Enter'), press('F5', 'F5'), press('Shift', 'ShiftLeft', shift), press('i', 'KeyI')]) expect(commandOf(event, 15)).toBeNull()
  })
  it('knows the tools', () => {
    const cases: [KeyPress, Command][] = [
      [press('z', 'KeyZ'), { do: 'pen', pen: 'digit' }], [press('X', 'KeyX', shift), { do: 'pen', pen: 'corner' }], [press('v', 'KeyV'), { do: 'pen', pen: 'centre' }],
      [press('n', 'KeyN'), { do: 'pen', pen: 'colour' }], [press(' ', 'Space'), { do: 'turn', by: 1 }], [press(' ', 'Space', shift), { do: 'turn', by: -1 }],
      [press('z', 'KeyZ', ctrl), { do: 'undo' }], [press('Z', 'KeyZ', { ...ctrl, ...shift }), { do: 'redo' }], [press('y', 'KeyY', ctrl), { do: 'redo' }], [press('z', 'KeyZ', meta), { do: 'undo' }],
      [press('u', 'KeyU'), { do: 'undo' }], [press('y', 'KeyY'), { do: 'redo' }], [press('a', 'KeyA', ctrl), { do: 'all' }], [press('Backspace', 'Backspace'), { do: 'erase' }],
      [press('Delete', 'Delete'), { do: 'erase' }], [press('0', 'Digit0'), { do: 'erase' }], [press('Escape', 'Escape'), { do: 'out' }], [press('?', 'Slash', shift), { do: 'keys' }],
      [press('j', 'KeyJ'), { do: 'empty', back: false }], [press('J', 'KeyJ', shift), { do: 'empty', back: true }], [press('k', 'KeyK'), { do: 'check' }], [press('r', 'KeyR'), { do: 'row' }],
      [press('End', 'End', ctrl), { do: 'move', way: 'end', add: false }], [press('End', 'End'), { do: 'move', way: 'row-end', add: false }], [press('PageUp', 'PageUp'), { do: 'move', way: 'box-up', add: false }],
      [press('ArrowUp', 'ArrowUp', shift), { do: 'move', way: 'up', add: true }], [press('ArrowUp', 'ArrowUp', ctrl), { do: 'move', way: 'up', add: true }],
    ]
    for (const [event, command] of cases) expect([event.key, commandOf(event, 9)]).toEqual([event.key, command])
  })
  it('turns the letters off, but not the digits A to F', () => {
    for (const letter of [...Object.keys(LETTER_KEYS), ...Object.keys(PEN_KEYS), 'j', '?']) expect(commandOf(press(letter), 15, false)).toBeNull()
    expect(commandOf(press('b', 'KeyB'), 15, false)).toEqual(sign(11))
    expect(commandOf(press('z', 'KeyZ', ctrl), 9, false)).toEqual({ do: 'undo' })
  })
  it('repeats arrows, undo and redo only', () => {
    const held = { repeat: true }
    for (const event of [press('5', 'Digit5', held), press(' ', 'Space', held), press('Backspace', 'Backspace', held), press('x', 'KeyX', held), press('h', 'KeyH', held)]) expect(commandOf(event, 9)).toEqual({ do: 'nothing' })
    for (const event of [press('ArrowLeft', 'ArrowLeft', held), press('z', 'KeyZ', { ...held, ...ctrl }), press('y', 'KeyY', held), press('j', 'KeyJ', held)]) expect(commandOf(event, 9)).not.toEqual({ do: 'nothing' })
  })
})

describe('commands', () => {
  const type = (play: Play, ...events: KeyPress[]): Play => events.reduce((now, event) => { const command = commandOf(event, now.game.shape.n); return command ? obey(now, command) : now }, play)
  it('play a game', () => {
    let play = type(start(newGame(EMPTY)), press('ArrowRight', 'ArrowRight'), press('5', 'Digit5'), press('ArrowDown', 'ArrowDown'), press('!', 'Digit1', shift), press('@', 'Digit2', shift))
    expect([play.game.digits[1], notesOf(play, 10), play.hand.cells]).toEqual([5, [1, 2], [10]])
    play = type(play, press('u', 'KeyU'), press('u', 'KeyU'), press('u', 'KeyU'))
    expect([play.game.digits[1], notesOf(play, 10), play.hand.cells]).toEqual([0, [], [1]]) // undo shows where it was
    play = type(play, press('y', 'KeyY'), press('Backspace', 'Backspace'))
    expect([play.game.digits[1], play.game.future.length]).toEqual([0, 0])
  })
  it('do not choose the whole board when a step changed all of it', () => {
    const play = { ...start(newGame(EMPTY)), hand: choose(EMPTY_HAND, [7]) }, filled = { ...play, game: fillNotes(play.game) }
    expect(type(filled, press('u', 'KeyU')).hand.cells).toEqual([7])
    const armed = { ...filled, hand: arm(play.hand, 3) }
    expect(type(armed, press('u', 'KeyU')).hand.armed).toBe(3)
    const tapped = stroke({ game: newGame(EMPTY), hand: arm(EMPTY_HAND, 3) }, [5])
    expect(type(tapped, press('u', 'KeyU')).hand).toMatchObject({ armed: 3, cells: [] })
  })
  it('choose all, the next empty cell, and nothing', () => {
    const play = start(newGame(KNOWN))
    expect(type(play, press('a', 'KeyA', ctrl)).hand.cells).toHaveLength(81)
    expect(type(play, press('j', 'KeyJ')).hand.cells).toEqual([2])
    expect(type(play, press('j', 'KeyJ'), press('Escape', 'Escape')).hand.cells).toEqual([])
    expect(obey(play, { do: 'hint' })).toBe(play)
    expect(obey({ ...play, game: { ...play.game, digits: KNOWN.solution } }, { do: 'empty', back: false }).hand).toBe(play.hand)
  })
  it('erase with the pen in the hand', () => {
    const game = note(note(newGame(EMPTY), [0], 1, 'corner'), [0], 2, 'centre')
    const play = type({ game, hand: { ...choose(EMPTY_HAND, [0]), pen: 'centre' } }, press('Delete', 'Delete'))
    expect([notesOf(play, 0), notesOf(play, 0, 'centre')]).toEqual([[1], []])
  })
})
