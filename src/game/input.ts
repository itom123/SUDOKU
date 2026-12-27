/**
 * What the player holds, and what a touch or a key means, after section 7 of docs/research/06-apps.md and the decisions in
 * docs/DESIGN.md. There are two ways of entry and nothing to switch. Cell first: cells are chosen, a digit goes into them.
 * Digit first: with no cell chosen a digit is armed, and each tapped cell takes it. Chosen cells and an armed digit never
 * stand together.
 */
import { bit, type Shape } from '../engine/shape.ts'
import { COLOURS, PENS, cellsOf, erase, penFor, redo, undo, use, type Change, type Game, type NotePen, type Pen, type Policy } from './game.ts'

export interface Hand {
  readonly pen: Pen
  /** The chosen cells in the order of choice. The last one is the cursor. */
  readonly cells: readonly number[]
  /** What the next tapped cell takes: a digit, or a colour with the colour pen; 0 when nothing is armed. */
  readonly armed: number
  /** The last cursor. The keyboard goes on from here after the cells were let go. */
  readonly cursor: number
  /** While the key of a pen is down: the pen to go back to, and whether the held one has written or erased. */
  readonly held: { readonly before: Pen; readonly used: boolean } | null
}
export interface Play { readonly game: Game; readonly hand: Hand }
export const EMPTY_HAND: Hand = { pen: 'digit', cells: [], armed: 0, cursor: 0, held: null }

export const choose = (hand: Hand, cells: readonly number[]): Hand => ({ ...hand, cells, armed: 0, cursor: cells.at(-1) ?? hand.cursor })
export const letGo = (hand: Hand): Hand => choose(hand, [])
/** A long press on the pad: the digit is armed and nothing is written. */
export const arm = (hand: Hand, value: number): Hand => ({ ...hand, cells: [], armed: value })

// Pens

export const takePen = (hand: Hand, pen: Pen): Hand =>
  ({ ...hand, pen, armed: (pen === 'colour') === (hand.pen === 'colour') ? hand.armed : 0 })
export const nextPen = (hand: Hand, by: 1 | -1 = 1): Hand => takePen(hand, PENS[(PENS.indexOf(hand.pen) + by + PENS.length) % PENS.length]!)
/** The key of a pen goes down and up. A short press chooses the pen; if it was used in between, the pen before comes back. */
export const holdPen = (hand: Hand, pen: Pen): Hand => ({ ...takePen(hand, pen), held: hand.held ?? { before: hand.pen, used: false } })
const used = (hand: Hand): Hand => (hand.held ? { ...hand, held: { ...hand.held, used: true } } : hand)
export const releasePen = (hand: Hand): Hand => ({ ...(hand.held?.used ? takePen(hand, hand.held.before) : hand), held: null })

// Signs and cells

/** A sign on the pad or the keyboard: it goes into the chosen cells, or it is armed; the armed one is put away. `once` is a pen for this sign alone. */
export function pressSign({ game, hand }: Play, value: number, policy?: Policy, once?: Pen): Play {
  const pen = once ?? hand.pen
  if (hand.cells.length) return { game: use(game, pen, hand.cells, value, policy), hand: used(hand) }
  if (value < 1 || value > (hand.pen === 'colour' ? COLOURS : game.shape.n)) return { game, hand }
  return { game, hand: arm(hand, hand.armed === value ? 0 : value) }
}

/**
 * One movement of the pointer, worked out from the moment it went down: `start` is the play at that moment, `touched` the
 * cells so far in order, one cell for a tap. Call it again from the same start with every further cell, and the whole
 * movement stays one step for undo. `add` keeps the cells chosen before; a movement that begins on one of them takes away.
 */
export function stroke(start: Play, touched: readonly number[], { add = false, policy }: { add?: boolean; policy?: Policy } = {}): Play {
  const { game, hand } = start, [first] = touched
  if (first === undefined) return start
  const cells = touched.filter((cell, i) => touched.lastIndexOf(cell) === i)
  if (!hand.armed) {
    const others = add ? hand.cells.filter(cell => !cells.includes(cell)) : []
    return { game, hand: choose(hand, add && hand.cells.includes(first) ? others : [...others, ...cells]) }
  }
  const digit = game.digits[first]!
  if (hand.pen !== 'colour' && digit && digit !== hand.armed) return { game, hand: arm(hand, digit) }
  // The first cell decides whether the movement writes or takes away
  const pen = penFor(game, hand.pen, cells), has = (cell: number) => holds(game, pen, cell, hand.armed)
  return { game: use(game, pen, cells.filter(cell => has(cell) === has(first)), hand.armed, policy), hand: { ...used(hand), cursor: cells.at(-1)! } }
}
function holds(game: Game, pen: Pen, cell: number, value: number): boolean {
  if (pen === 'digit') return game.digits[cell] === value
  if (pen === 'colour') return Boolean(game.colours[cell]! & bit(value))
  return !game.digits[cell] && Boolean(game[pen][cell]! & bit(value))
}
/** The pointer went up. A tap on the only chosen cell lets it go. Leave this out at the second tap of a double tap. */
export function lift(start: Play, now: Play, touched: readonly number[]): Play {
  const again = !start.hand.armed && start.hand.cells.length === 1 && touched.length === 1 && start.hand.cells[0] === touched[0]
  return again ? { ...now, hand: letGo(now.hand) } : now
}
/** Double tap or long press: all cells like this one. The same digit; else all its centre notes; else one of its corner notes; else its colours. */
export function alike({ digits, corner, centre, colours, shape }: Game, cell: number): number[] {
  const like = digits[cell] ? (other: number) => digits[other] === digits[cell]
    : centre[cell] ? (other: number) => !digits[other] && (centre[other]! & centre[cell]!) === centre[cell]
    : corner[cell] ? (other: number) => !digits[other] && (corner[other]! & corner[cell]!) > 0
    : colours[cell] ? (other: number) => colours[other] === colours[cell]
    : () => false
  return [...Array.from({ length: shape.size }, (_, other) => other).filter(other => other !== cell && like(other)), cell]
}

// The cursor

export type Way = 'left' | 'right' | 'up' | 'down' | 'box-up' | 'box-down' | 'row-start' | 'row-end' | 'start' | 'end'
/** The next cell in a direction. The cursor stops at the edge, so that a player who cannot see the board does not lose the place. */
export function towards({ n, r, rowOf, colOf }: Shape, cell: number, way: Way): number {
  const row = rowOf[cell]!, col = colOf[cell]!, last = n - 1, within = (at: number) => Math.min(last, Math.max(0, at))
  const [y, x] = {
    left: [row, col - 1], right: [row, col + 1], up: [row - 1, col], down: [row + 1, col], 'box-up': [row - r, col], 'box-down': [row + r, col],
    'row-start': [row, 0], 'row-end': [row, last], start: [0, 0], end: [last, last],
  }[way] as [number, number]
  return within(y) * n + within(x)
}
export function moveCursor({ game, hand }: Play, way: Way, add = false): Play {
  const cell = towards(game.shape, hand.cursor, way)
  return { game, hand: choose(hand, [...(add ? hand.cells.filter(other => other !== cell) : []), cell]) }
}
/** The next empty cell in reading order, round the end to the beginning; null on a full board. */
export function nextEmpty({ digits, shape: { size } }: Game, from: number, back = false): number | null {
  for (let i = 1; i <= size; i++) {
    const cell = (from + (back ? size - i : i)) % size
    if (!digits[cell]) return cell
  }
  return null
}

// The keyboard

/** What we read of a KeyboardEvent. */
export interface KeyPress {
  readonly key: string; readonly code: string; readonly repeat: boolean
  readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean
  getModifierState(name: string): boolean
}
/** Commands that `obey` leaves to the page. `nothing` is a key that repeats and may not: it is ours, but does nothing. */
export type PageCommand = 'hint' | 'check' | 'pause' | 'only' | 'view' | 'where' | 'missing' | 'row' | 'column' | 'box' | 'keys' | 'nothing'
export type Command =
  | { readonly do: 'sign'; readonly value: number; readonly once?: NotePen }
  | { readonly do: 'pen'; readonly pen: Pen }
  | { readonly do: 'turn'; readonly by: 1 | -1 }
  | { readonly do: 'move'; readonly way: Way; readonly add: boolean }
  | { readonly do: 'empty'; readonly back: boolean }
  | { readonly do: 'erase' | 'undo' | 'redo' | 'all' | 'out' | PageCommand }

const NAV: Readonly<Record<string, Way>> =
  { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', PageUp: 'box-up', PageDown: 'box-down', Home: 'row-start', End: 'row-end' }
/** The key of each pen; hold it to use the pen only while it is down. */
export const PEN_KEYS: Readonly<Record<string, Pen>> = { z: 'digit', x: 'corner', v: 'centre', n: 'colour' }
/** A to F are digits of the large boards and never a command, on any board. */
export const LETTER_KEYS: Readonly<Record<string, 'undo' | 'redo' | PageCommand>> =
  { h: 'hint', k: 'check', p: 'pause', g: 'only', q: 'view', w: 'where', m: 'missing', r: 'row', l: 'column', o: 'box', u: 'undo', y: 'redo' }

/** The Latin letter of a key, small. An input method for Korean or Chinese sends its own sign or "Process"; then the place of the key decides. */
export const letterOf = ({ key, code }: Pick<KeyPress, 'key' | 'code'>): string =>
  (/^[a-z]$/i.test(key) ? key : /^Key([A-Z])$/.exec(code)?.[1] ?? '').toLowerCase()

/** A digit by the place of its key, because Shift and the layout change what is printed there. */
function digitIn(event: KeyPress): { value: number; shift: boolean } | null {
  const [, pad, sign] = /^(Digit|Numpad)([0-9])$/.exec(event.code) ?? (/^[0-9]$/.test(event.key) ? ['', '', event.key] : [])
  if (!sign) return null
  // Windows hides a held Shift from the page when NumLock is on, and sends the other meaning of the key instead
  const other = pad === 'Numpad' && !/^[0-9]$/.test(event.key)
  if (other && !event.getModifierState('NumLock')) return null
  return { value: Number(sign), shift: event.shiftKey || other }
}

/** What a key press means on a board of n digits; null when it is not ours. `letters` turns the commands on single keys on. */
export function commandOf(event: KeyPress, n: number, letters = true): Command | null {
  const { key, shiftKey: shift, metaKey: meta, repeat } = event, ctrl = event.ctrlKey || meta
  if (event.altKey) return null
  const single = (command: Command): Command => (repeat ? { do: 'nothing' } : command)
  const letter = letterOf(event), digit = digitIn(event)
  const value = digit?.value ?? (letter && !ctrl ? letter.charCodeAt(0) - 87 : 0)
  if (digit?.value === 0) return ctrl ? null : single({ do: 'erase' })
  if (value > 0 && value <= n) return single({ do: 'sign', value, ...(ctrl ? { once: 'centre' } : digit?.shift || shift ? { once: 'corner' } : {}) })
  if (key === 'Backspace' || key === 'Delete') return ctrl ? null : single({ do: 'erase' })
  const way = NAV[key]
  if (way?.startsWith('row')) return meta ? null : { do: 'move', way: ctrl ? (way === 'row-start' ? 'start' : 'end') : way, add: shift }
  if (way) return meta ? null : { do: 'move', way, add: shift || ctrl }
  if (ctrl) {
    if (letter === 'z') return { do: shift ? 'redo' : 'undo' }
    return letter === 'y' ? { do: 'redo' } : letter === 'a' && !shift ? single({ do: 'all' }) : null
  }
  if (key === ' ') return single({ do: 'turn', by: shift ? -1 : 1 })
  if (key === 'Escape') return single({ do: 'out' })
  if (!letters) return null
  if (key === '?') return single({ do: 'keys' })
  if (letter === 'j') return { do: 'empty', back: shift }
  if (PEN_KEYS[letter]) return single({ do: 'pen', pen: PEN_KEYS[letter] })
  const command = LETTER_KEYS[letter]
  return !command ? null : command === 'undo' || command === 'redo' ? { do: command } : single({ do: command })
}

/** Carries a command out. When the key of a pen goes up, call `releasePen`. */
export function obey(play: Play, command: Command, policy?: Policy): Play {
  const { game, hand } = play
  switch (command.do) {
    case 'sign': return pressSign(play, command.value, policy, command.once)
    case 'pen': return { game, hand: holdPen(hand, command.pen) }
    case 'turn': return { game, hand: nextPen(hand, command.by) }
    case 'move': return moveCursor(play, command.way, command.add)
    case 'empty': { const cell = nextEmpty(game, hand.cursor, command.back); return cell === null ? play : { game, hand: choose(hand, [cell]) } }
    case 'erase': return { game: erase(game, hand.cells, hand.pen), hand: used(hand) }
    case 'undo': return { game: undo(game, policy), hand: showing(play, game.past.at(-1)) }
    case 'redo': return { game: redo(game, policy), hand: showing(play, game.future.at(-1)) }
    case 'all': return { game, hand: choose(hand, Array.from({ length: game.shape.size }, (_, cell) => cell)) }
    case 'out': return { game, hand: letGo(hand) }
    default: return play
  }
}
/** Undo and redo choose the cells where something happened, unless it happened all over the board. */
function showing({ game, hand }: Play, change: Change | undefined): Hand {
  const cells = change ? cellsOf(change) : []
  return hand.armed || !cells.length || cells.length > game.shape.n ? hand : choose(hand, cells)
}
