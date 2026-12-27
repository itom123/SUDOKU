import { describe, expect, it } from 'vitest'
import { SHAPES, bit, type ShapeKey } from '../../src/engine/shape.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import {
  LAYERS, PENS, countHint, erase, fillNotes, follow, isStarted, newGame, note, paint, redo, setAuto, signOf, tell, undo, use, wipe, withTime, write,
  type Board, type Change, type Game,
} from '../../src/game/game.ts'
import { LONGEST, pack, peek, unpack } from '../../src/game/save.ts'
import { LIMITS, isState } from '../../worker/src/wire.ts'

const keys = Object.keys(SHAPES) as ShapeKey[]
const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
function boardOf(key: ShapeKey, seed: string): Board {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '3-4', shape, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * 0.42)), solution }
}
/** Acts of every kind in random order. */
function play(game: Game, random: Rng, acts: number): Game {
  const { n, size } = game.shape
  for (let i = 0; i < acts; i++) {
    const cells = Array.from({ length: 1 + random.int(3) }, () => random.int(size)), digit = 1 + random.int(n), luck = random.int(40)
    game = luck < 24 ? use(game, PENS[random.int(4)]!, cells, random() < 0.5 ? game.solution[cells[0]!]! : digit, random() < 0.1 ? 'instant' : 'conflicts')
      : luck < 27 ? erase(game, cells) : luck < 33 ? undo(game) : luck < 35 ? redo(game) : luck < 36 ? tell(game) : luck < 37 ? countHint(game)
      : luck < 38 ? fillNotes(game, random() < 0.5) : luck < 39 ? setAuto(game, !game.auto) : i % 50 ? follow(game, { drop: [{ cell: cells[0]!, digit }] }) : wipe(game)
  }
  return game
}
const positionOf = (game: Game) => ({ ...game, past: [], future: [] })
/** A text with the checksum that belongs to it (FNV-1a, 32 bits): what a stranger can write as well as we can. */
function sealed(text: string): string {
  let hash = 0x811c9dc5
  for (const sign of text) hash = Math.imul(hash ^ sign.charCodeAt(0), 0x01000193)
  return text + (hash >>> 0).toString(2).padStart(36, '0').match(/.{6}/g)!.map(six => SIGNS[parseInt(six, 2)]).join('')
}

describe('a packed game', () => {
  it.each(keys)('comes back as it was, %s', key => {
    for (let round = 0; round < 8; round++) {
      const board = boardOf(key, `pack-${key}-${round}`)
      const game = withTime(play(newGame(board, round % 2 > 0), rng(`acts-${key}-${round}`), round * 40), round * 77_777)
      const text = pack(game), back = unpack(text, board, game.elapsed)
      expect(back).toEqual(game)
      expect(pack(back!)).toBe(text)
      expect(isState(text)).toBe(true)
      expect(text).toMatch(/^1[\w-]+$/)
    }
  })
  it('goes on exactly like the one that was never packed', () => {
    const board = boardOf('9', 'on')
    let one = play(newGame(board), rng('on'), 200), two = unpack(pack(one), board)!
    const [a, b] = [rng('further'), rng('further')]
    for (let i = 0; i < 20; i++) { one = play(one, a, 10); two = unpack(pack(play(two, b, 10)), board)!; expect(two).toEqual(one) }
  })
  it('is the same text while only the clock goes on', () => {
    const game = play(newGame(boardOf('9', 'clock')), rng('clock'), 50)
    expect(pack(withTime(game, 9_000_000))).toBe(pack(game))
    expect(unpack(pack(game), boardOf('9', 'clock'))!.elapsed).toBe(0)
  })
  it('holds the largest counts and an untouched board', () => {
    const board = boardOf('15', 'counts'), game = { ...newGame(board), hints: 123_456, mistakes: Number.MAX_SAFE_INTEGER }
    expect(unpack(pack(game), board)).toEqual(game)
    expect(isStarted(unpack(pack(newGame(board)), board)!)).toBe(false)
  })
  it('can be looked at without its board', () => {
    const board = boardOf('12', 'peek'), game = play(newGame(board), rng('peek'), 60), saved = peek(pack(game))!
    expect(saved.shape).toBe(board.shape)
    expect([saved.givens, saved.digits, saved.hints, saved.mistakes]).toEqual([board.givens, game.digits, game.hints, game.mistakes])
  })
})

describe('a long game', () => {
  /** Every act turns notes over in many cells, so that the steps are large. */
  function long(board: Board, acts: number): Game {
    const { n, size } = board.shape, random = rng('long'), all = Array.from({ length: size }, (_, cell) => cell)
    let game = newGame(board)
    for (let i = 0; i < acts; i++) {
      const cells = all.filter(() => random() < 0.3), pen = i % 2 ? 'corner' : 'centre'
      game = i % 5 ? note(game, cells, 1 + random.int(n), pen) : erase(game, cells, pen)
    }
    return game
  }
  it.each(keys)('loses its oldest steps, never the position, %s', key => {
    const board = boardOf(key, `long-${key}`), game = long(board, 900), text = pack(game), back = unpack(text, board)!
    expect(text.length).toBeLessThanOrEqual(LONGEST)
    expect(text.length).toBeGreaterThan(LONGEST - 200)
    expect(positionOf(back)).toEqual(positionOf(game))
    expect(back.past.length).toBeGreaterThan(20)
    expect(back.past.length).toBeLessThan(game.past.length)
    expect(back.past).toEqual(game.past.slice(-back.past.length))
    let [one, two] = [game, back]
    while (two.past.length) { one = undo(one); two = undo(two) }
    expect(LAYERS.map(layer => two[layer])).toEqual(LAYERS.map(layer => one[layer]))
  })
  it('keeps what can be redone before what can be undone', () => {
    const board = boardOf('9', 'redo')
    let game = long(board, 400)
    for (let i = 0; i < 100; i++) game = undo(game)
    const back = unpack(pack(game, 6_000), board)!
    expect(pack(game, 6_000).length).toBeLessThanOrEqual(6_000)
    expect(back.future).toEqual(game.future)
    expect(back.past).toEqual(game.past.slice(-back.past.length))
    // So long that not even all of redo has room: then the steps that lie farthest ahead go
    for (let i = 0; i < 300; i++) game = undo(game)
    const less = unpack(pack(game, 6_000), board)!
    expect(positionOf(less)).toEqual(positionOf(game))
    expect(less.future.length).toBeGreaterThan(0)
    expect(less.future).toEqual(game.future.slice(-less.future.length))
  })
  it('fills the room to the last sign and not beyond, with steps to undo or to redo', () => {
    const board = boardOf('9', 'room')
    for (let acts = 20; acts < 60; acts++) {
      const game = long(board, acts)
      let ahead = game
      while (ahead.past.length) ahead = undo(ahead)
      for (const one of [game, ahead]) {
        const whole = pack(one, 1e6)
        for (let longest = whole.length - 12; longest <= whole.length + 1; longest++) {
          const text = pack(one, longest)
          expect(text.length).toBeLessThanOrEqual(longest)
          expect(text === whole).toBe(longest >= whole.length)
        }
        expect(unpack(whole, board)).toEqual(one)
      }
    }
  })
  it('stays below the limit of the server even with notes and colours in every cell of the largest board', () => {
    const board = boardOf('15', 'worst'), all = Array.from({ length: 225 }, (_, cell) => cell)
    let game = newGame(board)
    for (const pen of ['corner', 'centre'] as const) for (let digit = 1; digit <= 15; digit++) game = note(game, all, digit, pen)
    for (let colour = 1; colour <= 4; colour++) game = paint(game, all, colour)
    const bare = pack({ ...game, past: [] })
    expect(bare.length).toBeLessThan(2_000)
    expect(pack(game).length).toBeLessThanOrEqual(LONGEST)
    expect(LONGEST).toBeLessThanOrEqual(Math.min(16_000, LIMITS.state))
  })
})

describe('damaged text', () => {
  const board = boardOf('9', 'damage'), game = play(newGame(board), rng('damage'), 80), text = pack(game)
  it('gives null when one sign is wrong, wherever it stands', () => {
    for (let i = 0; i < text.length; i++) for (const sign of [SIGNS[(SIGNS.indexOf(text[i]!) + 1 + i % 63) % 64]!, ' ', '.', 'é'])
      if (sign !== text[i]) expect(peek(text.slice(0, i) + sign + text.slice(i + 1))).toBeNull()
  })
  it('gives null when signs are missing, doubled or swapped', () => {
    for (let i = 0; i < text.length; i++) {
      expect(peek(text.slice(0, i))).toBeNull()
      expect(peek(text.slice(0, i) + text.slice(i + 1)) === null || text[i] === text[i + 1]).toBe(true)
      expect(peek(text.slice(0, i) + text[i] + text.slice(i))).toBeNull()
      if (i && text[i] !== text[i - 1]) expect(peek(text.slice(0, i - 1) + text[i] + text[i - 1] + text.slice(i + 1))).toBeNull()
    }
  })
  it('gives null for anything that is no game', () => {
    const random = rng('noise'), noise = (length: number) => Array.from({ length }, () => SIGNS[random.int(64)]).join('')
    for (const other of ['', '1', '11111111', 'null', '{}', '[]', 'ag', `2${text.slice(1)}`, `${text}\n`, ` ${text}`, text.toLowerCase()]) expect(peek(other)).toBeNull()
    for (const other of [null, undefined, 7, {}, [text]]) expect(peek(other as unknown as string)).toBeNull()
    for (let i = 0; i < 2_000; i++) expect(peek(`1${noise(random.int(300))}`)).toBeNull()
  })
  it('gives null for another board, also one of the same shape', () => {
    expect(unpack(text, board)).not.toBeNull()
    expect(unpack(text, boardOf('9', 'other'))).toBeNull()
    expect(unpack(text, boardOf('10', 'other'))).toBeNull()
    const blank = (key: ShapeKey): Board => ({ ...boardOf(key, 'blank'), givens: new Uint8Array(SHAPES[key].size) })
    expect(unpack(pack(newGame(blank('9'))), blank('9'))).not.toBeNull()
    expect(unpack(pack(newGame(blank('9'))), blank('10'))).toBeNull()
  })
  it('gives null for a position that no game can have, even with the right checksum', () => {
    const given = board.givens.findIndex(digit => digit > 0), empty = board.givens.indexOf(0), fresh = newGame(board)
    const withStep = (change: Change): Game => ({ ...fresh, past: [change] })
    const digits = fresh.digits.slice()
    digits[empty] = 12
    expect(peek(pack(fresh))).not.toBeNull()
    expect(peek(pack({ ...fresh, digits }))).toBeNull()
    expect(peek(pack(withStep([signOf(empty, 'digits', 9)])))).not.toBeNull()
    expect(peek(pack(withStep([signOf(empty, 'digits', 10)])))).toBeNull()
    expect(peek(pack(withStep([signOf(given, 'digits', 1)])))).toBeNull()
    expect(peek(pack(withStep([signOf(given, 'corner', bit(3))])))).toBeNull()
    expect(peek(pack(withStep([signOf(given, 'colours', 3)])))).not.toBeNull()
    expect(peek(pack(withStep([signOf(81, 'colours', 3)])))).toBeNull()
    expect(peek(pack({ ...fresh, future: [[signOf(empty, 'digits', 4)], [signOf(empty, 'digits', 9)]] }))).toBeNull()
    // A note for a digit that the board does not have, now or after an undo; a note both there and struck out; an empty cell that is told to be wrong
    const with3 = (pen: 'corner' | 'centre', lost: 'cornerLost' | 'centreLost'): Game => ({ ...note(fresh, [empty], 3, pen), [lost]: fresh[lost].map((_, cell) => (cell === empty ? bit(3) : 0)) })
    expect([with3('corner', 'cornerLost'), with3('centre', 'centreLost')].map(game => peek(pack(game)))).toEqual([null, null])
    expect([with3('corner', 'centreLost'), with3('centre', 'cornerLost')].map(game => peek(pack(game)) !== null)).toEqual([true, true])
    expect(peek(pack(withStep([signOf(empty, 'centre', bit(10))])))).toBeNull()
    expect(peek(pack(withStep([signOf(empty, 'told', 1)])))).toBeNull()
    expect(peek(pack({ ...fresh, told: fresh.told.map((_, cell) => Number(cell === empty)) }))).toBeNull()
  })
  it('gives null for a step in a layer that does not exist, even with the right checksum', () => {
    // The last step, as bits: one more step, three bits for the layer, four for what was turned over, the cell, no further cell, no further run, no further step
    const fresh = newGame(board), empty = board.givens.indexOf(0), bits = [...pack(fresh).slice(1, -6)].map(sign => SIGNS.indexOf(sign).toString(2).padStart(6, '0')).join('')
    const texts = [6, 7].flatMap(layer => Array.from({ length: 7 }, (_, cut) => {
      const body = `${bits.slice(0, bits.length - cut)}1${layer.toString(2)}0001${empty.toString(2).padStart(8, '0')}000`
      return sealed(`1${body.padEnd(Math.ceil(body.length / 6) * 6, '0').match(/.{6}/g)!.map(six => SIGNS[parseInt(six, 2)]).join('')}`)
    }))
    const taken = texts.filter(one => peek(one)?.past.length)
    expect(taken.length).toBeGreaterThan(0) // layer 6, the colours
    for (const one of taken) expect(undo(unpack(one, board)!).colours[empty]).toBe(1)
  })
})

describe('size', () => {
  it('of a digit that strikes a note from all twenty peers is some 36 signs of history', () => {
    const board: Board = { ...boardOf('9', 'strike'), givens: new Uint8Array(81) }, game = write(fillNotes(newGame(board)), [40], 5)
    expect(game.past[1]).toHaveLength(41)
    expect(pack(game).length - pack({ ...game, past: game.past.slice(0, 1) }).length).toBeLessThan(40)
  })
  it('is small for an ordinary game', () => {
    for (const [key, most] of [['9', 1_800], ['10', 2_600], ['12', 4_200], ['15', 8_000]] as const) {
      const board = boardOf(key, `size-${key}`), random = rng(`size-${key}`)
      let game = fillNotes(newGame(board))
      for (const cell of random.shuffle(Array.from(board.givens.keys()).filter(cell => !board.givens[cell]))) {
        game = follow(game, { drop: [{ cell, digit: board.solution[cell]! % board.shape.n + 1 }] })
        game = write(game, [cell], board.solution[cell]!)
      }
      expect(pack(game).length).toBeLessThan(most)
    }
  })
})
