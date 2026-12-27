/**
 * One game: a board and what the player has done to it. A game is never changed. Every act gives a new one, or the same
 * object when nothing happened. In Vue it belongs in a shallowRef.
 */
import { bit, conflictsOf, type Shape } from '../engine/shape.ts'
import type { Mark } from '../engine/logic/types.ts'

type Bytes = Readonly<Uint8Array>
type Masks = Readonly<Uint16Array>

/** A board as it ships: what is given, and its one solution. */
export interface Board { readonly stage: string; readonly shape: Shape; readonly givens: Bytes; readonly solution: Bytes }

/** What the game says unasked: nothing, broken rules, or every wrong digit at once. */
export type Policy = 'off' | 'conflicts' | 'instant'
export type NotePen = 'corner' | 'centre'
export type Pen = 'digit' | NotePen | 'colour'
export const PENS: readonly Pen[] = ['digit', 'corner', 'centre', 'colour']
export const COLOURS = 4

/**
 * What one act did. Each sign holds a cell (8 bits), a layer (3 bits) and the bits that were turned over there.
 * Turning them over once more leads back, so the same list serves undo and redo.
 */
export type Change = readonly number[]
/** Their order is part of the save format. */
export const LAYERS = ['digits', 'told', 'corner', 'cornerLost', 'centre', 'centreLost', 'colours'] as const
export type Layer = typeof LAYERS[number]
export const signOf = (cell: number, layer: Layer, bits: number): number => cell | LAYERS.indexOf(layer) << 8 | bits << 11
export const cellOf = (sign: number): number => sign & 255
export const layerOf = (sign: number): Layer => LAYERS[sign >> 8 & 7]!
export const bitsOf = (sign: number): number => sign >> 11
/** Automatic notes went on or off. No board has a cell 255. */
export const AUTO = signOf(255, 'digits', 1)
/** A step that nobody sees while the notes are switched off. */
export const isNotesOnly = (change: Change): boolean => change.every(sign => sign === AUTO || /^(corner|centre)/.test(layerOf(sign)))
/** Where a step took place: the cells whose digit changed, else all that it touched. */
export function cellsOf(change: Change): number[] {
  const signs = change.filter(sign => sign !== AUTO), written = signs.filter(sign => layerOf(sign) === 'digits')
  return [...new Set((written.length ? written : signs).map(cellOf))]
}

export interface Game extends Board {
  /** The whole board as it stands, givens included. */
  readonly digits: Bytes
  /** 1 where the player has been told that the digit is wrong. */
  readonly told: Bytes
  /** Notes, a set of digits for each cell. They stay beneath a digit and show again when it is cleared. */
  readonly corner: Masks
  readonly centre: Masks
  /** Notes that a digit nearby has taken away. Each comes back as soon as no digit rules it out any more. */
  readonly cornerLost: Masks
  readonly centreLost: Masks
  /** A set of colours for each cell, colour c at bit c - 1. Givens can be coloured too. */
  readonly colours: Bytes
  /** Automatic notes: every candidate was filled in, and is again when the board is started anew. */
  readonly auto: boolean
  /** Whole milliseconds on the clock. */
  readonly elapsed: number
  readonly hints: number
  readonly mistakes: number
  /** What undo takes back and what redo brings again; the next one stands last. */
  readonly past: readonly Change[]
  readonly future: readonly Change[]
}

// Reading a game

/** The player has done something here, so it is worth keeping. */
export const isStarted = (game: Game): boolean => game.past.length + game.future.length + game.hints > 0
export const isFull = (game: Game): boolean => !game.digits.includes(0)
export const isFinished = (game: Game): boolean => game.digits.every((digit, cell) => digit === game.solution[cell])
/** Finished, and the game has told the player nothing on the way. */
export const isClean = (game: Game): boolean => isFinished(game) && !game.hints && !game.mistakes
/** The cells whose digit is not that of the solution. When the player is to hear of them, use `tell`: it marks and counts them. */
export const check = (game: Game): Set<number> => cellsWhere(game, cell => game.digits[cell]! > 0 && game.digits[cell] !== game.solution[cell])
/** The cells of every digit that stands twice in a row, a column or a box. The solution plays no part. */
export const conflicts = (game: Game): Set<number> => conflictsOf(game.shape, game.digits)
/** The wrong digits that the player has been told of. */
export const toldCells = (game: Game): Set<number> => cellsWhere(game, cell => game.told[cell]! > 0)
/** How many of each digit are still to be written. Index 0 counts the empty cells. */
export function remaining({ shape, digits }: Pick<Game, 'shape' | 'digits'>): number[] {
  const left = Array.from({ length: shape.n + 1 }, (_, digit) => (digit ? shape.n : 0))
  for (const digit of digits) left[digit]! += digit ? -1 : 1
  return left.map(count => Math.max(0, count))
}
/** The digits that count as placed: all but those of the player that stand in red, because they break a rule (`clashes`) or he was told. */
export function standing(game: Game, clashes: ReadonlySet<number> = new Set()): Bytes {
  const { digits, givens, told } = game
  return clashes.size || told.includes(1) ? digits.map((digit, cell) => (!givens[cell] && (clashes.has(cell) || told[cell]) ? 0 : digit)) : digits
}
/** The digits that a unit still lacks, as a set. */
export const missingIn = ({ shape, digits }: Game, unit: number): number =>
  shape.units[unit]!.reduce((left, cell) => (digits[cell] ? left & ~bit(digits[cell]!) : left), shape.full)
/** The units that hold every digit. This follows from the rules alone, so it can be celebrated without giving the solution away. */
export const completeUnits = (game: Game): number[] => game.shape.units.flatMap((_, unit) => (missingIn(game, unit) ? [] : [unit]))

function cellsWhere(game: Game, holds: (cell: number) => boolean): Set<number> {
  const out = new Set<number>()
  for (let cell = 0; cell < game.shape.size; cell++) if (holds(cell)) out.add(cell)
  return out
}
/** The digits that no peer of the cell holds, whether or not the cell itself is empty. */
function openAt(shape: Shape, digits: Bytes, cell: number): number {
  let open = shape.full
  for (const peer of shape.peers[cell]!) if (digits[peer]) open &= ~bit(digits[peer]!)
  return open
}

// How an act is made: it changes a copy, and what differs afterwards is the step for undo.

const draftOf = (game: Game) => ({
  ...game, digits: game.digits.slice(), told: game.told.slice(), corner: game.corner.slice(), cornerLost: game.cornerLost.slice(),
  centre: game.centre.slice(), centreLost: game.centreLost.slice(), colours: game.colours.slice(),
})
type Draft = ReturnType<typeof draftOf>

function changeBetween(before: Game, after: Draft): Change {
  const signs = before.auto === after.auto ? [] : [AUTO]
  for (const layer of LAYERS)
    for (let cell = 0; cell < before.shape.size; cell++) {
      const turned = before[layer][cell]! ^ after[layer][cell]!
      if (turned) signs.push(signOf(cell, layer, turned))
    }
  return signs
}
function act(game: Game, edit: (draft: Draft) => void): Game {
  const draft = draftOf(game)
  edit(draft)
  const change = changeBetween(game, draft)
  return change.length ? { ...draft, past: [...game.past, change], future: [] } : game
}
function turn(game: Game, change: Change): Draft {
  const draft = draftOf(game)
  for (const sign of change)
    if (sign === AUTO) draft.auto = !draft.auto
    else draft[layerOf(sign)][cellOf(sign)]! ^= bitsOf(sign)
  return draft
}

const NOTE_PENS = ['corner', 'centre'] as const
const LOST = { corner: 'cornerLost', centre: 'centreLost' } as const
type NoteLayer = NotePen | typeof LOST[NotePen]

function move(draft: Draft, cell: number, from: NoteLayer, to: NoteLayer, marks: number): void {
  const moved = draft[from][cell]! & marks
  draft[from][cell]! ^= moved
  draft[to][cell]! |= moved
}
/** Writes a digit, or empties the cell with 0. The new digit takes its notes from all peers, the old one gives them back. */
function put(draft: Draft, cell: number, digit: number): void {
  const old = draft.digits[cell]!
  if (old === digit) return
  draft.digits[cell] = digit
  draft.told[cell] = 0
  for (const peer of draft.shape.peers[cell]!)
    for (const pen of NOTE_PENS) {
      if (digit) move(draft, peer, pen, LOST[pen], bit(digit))
      if (old) move(draft, peer, LOST[pen], pen, bit(old) & openAt(draft.shape, draft.digits, peer))
    }
}
/**
 * The pen that the player notes with, as the board shows it: corner, unless there are centre notes only. What the game itself
 * notes goes there, so that no board gets a second kind of notes.
 */
export const notePenOf = ({ corner, centre }: Pick<Game, NotePen>): NotePen => (centre.some(Boolean) && !corner.some(Boolean) ? 'centre' : 'corner')
/** Notes all that is possible in a cell, in place of what was there, and lets the rest come back when a digit of the player goes. */
function fillCell(draft: Draft, cell: number, pen: NotePen): void {
  for (const one of NOTE_PENS) draft[one][cell] = draft[LOST[one]][cell] = 0
  draft[pen][cell] = openAt(draft.shape, draft.digits, cell)
  draft[LOST[pen]][cell] = openAt(draft.shape, draft.givens, cell) & ~draft[pen][cell]!
}
/** Cells under a digit of the player get their notes too, so that they are there when it is cleared. */
function fillIn(draft: Draft, keep: boolean): void {
  const pen = notePenOf(draft)
  for (let cell = 0; cell < draft.shape.size; cell++)
    if (!draft.givens[cell] && !(keep && (draft.corner[cell]! | draft.centre[cell]!))) fillCell(draft, cell, pen)
}

const own = (game: Game, cells: readonly number[]): number[] => cells.filter(cell => game.givens[cell] === 0)
const isDigit = (game: Game, digit: number): boolean => Number.isInteger(digit) && digit >= 1 && digit <= game.shape.n
const settle = (game: Game, policy: Policy): Game => (policy === 'instant' ? tell(game) : game)

// Acts

export function newGame({ stage, shape, givens, solution }: Board, auto = false): Game {
  const game: Game = {
    stage, shape, givens, solution, digits: givens.slice(), told: new Uint8Array(shape.size), corner: new Uint16Array(shape.size),
    cornerLost: new Uint16Array(shape.size), centre: new Uint16Array(shape.size), centreLost: new Uint16Array(shape.size),
    colours: new Uint8Array(shape.size), auto: false, elapsed: 0, hints: 0, mistakes: 0, past: [], future: [],
  }
  return auto ? { ...setAuto(game, true), past: [] } : game
}

/** Writes a digit in the cells and takes it out of the notes of all their peers. When all of them hold it already, they are cleared. */
export function write(game: Game, cells: readonly number[], digit: number, policy: Policy = 'conflicts'): Game {
  if (!isDigit(game, digit)) return game
  const at = own(game, cells)
  const all = at.every(cell => game.digits[cell] === digit)
  return settle(act(game, draft => at.forEach(cell => put(draft, cell, all ? 0 : digit))), policy)
}
/** Sets a note in all the cells, or removes it when all have it. Cells with a digit are left out: their notes are out of sight. */
export function note(game: Game, cells: readonly number[], digit: number, pen: NotePen): Game {
  if (!isDigit(game, digit)) return game
  const at = own(game, cells).filter(cell => !game.digits[cell]), mark = bit(digit)
  const all = at.every(cell => game[pen][cell]! & mark)
  return act(game, draft => at.forEach(cell => {
    if (all) draft[pen][cell]! &= ~mark
    else { draft[pen][cell]! |= mark; draft[LOST[pen]][cell]! &= ~mark }
  }))
}
/** Gives all the cells a colour from 1 to 4, or takes it away when all have it. */
export function paint(game: Game, cells: readonly number[], colour: number): Game {
  if (!Number.isInteger(colour) || colour < 1 || colour > COLOURS) return game
  const at = cells.filter(cell => cell in game.colours), mark = bit(colour)
  const all = at.every(cell => game.colours[cell]! & mark)
  return act(game, draft => at.forEach(cell => { draft.colours[cell] = all ? draft.colours[cell]! & ~mark : draft.colours[cell]! | mark }))
}
/**
 * The pen that will write in these cells. Among cells that see each other a digit cannot be right in all of them, so the digit
 * pen makes corner notes there.
 */
export function penFor(game: Game, pen: Pen, cells: readonly number[]): Pen {
  const at = new Set(own(game, cells))
  return pen === 'digit' && at.size > 1 && game.shape.units.some(unit => unit.filter(cell => at.has(cell)).length > 1) ? 'corner' : pen
}
/** Uses a pen on the chosen cells: `value` is a digit, or a colour from 1 to 4. */
export function use(game: Game, pen: Pen, cells: readonly number[], value: number, policy?: Policy): Game {
  const now = penFor(game, pen, cells)
  return now === 'digit' ? write(game, cells, value, policy) : now === 'colour' ? paint(game, cells, value) : note(game, cells, value, now)
}

/** Clears one thing in all the cells: what the pen writes, if any of it shows there; else digits, then notes, then colours. */
export function erase(game: Game, cells: readonly number[], pen: Pen = 'digit'): Game {
  const at = own(game, cells), noted = at.filter(cell => !game.digits[cell])
  const colours = () => act(game, draft => cells.forEach(cell => { draft.colours[cell] = 0 }))
  const notes = (pens: readonly NotePen[]) => (noted.some(cell => pens.some(p => game[p][cell])) ? act(game, draft => {
    for (const p of pens) for (const cell of noted) draft[p][cell] = draft[LOST[p]][cell] = 0
  }) : null)
  if (pen === 'colour' && cells.some(cell => game.colours[cell])) return colours()
  if (pen === 'corner' || pen === 'centre') { const next = notes([pen]); if (next) return next }
  if (noted.length < at.length) return act(game, draft => at.forEach(cell => put(draft, cell, 0)))
  return notes(NOTE_PENS) ?? colours()
}
/** Notes every candidate that the rules leave open, in place of the player's own notes, or with `keep` only where there are none. */
export const fillNotes = (game: Game, keep = false): Game => act(game, draft => fillIn(draft, keep))
/** Switches the automatic notes. All candidates are filled in around the player's own notes; from then on they follow the digits like any note. */
export const setAuto = (game: Game, auto: boolean): Game =>
  auto === game.auto ? game : act(game, draft => { draft.auto = auto; if (auto) fillIn(draft, true) })
/** Empties the board in one act that can be undone. The clock and the counts go on; a fresh start is `newGame`. */
export const wipe = (game: Game): Game => act(game, draft => {
  for (const layer of LAYERS) draft[layer].fill(0)
  draft.digits.set(draft.givens)
  if (draft.auto) fillIn(draft, false)
})

export function undo(game: Game, policy: Policy = 'conflicts'): Game {
  const change = game.past.at(-1)
  return change ? settle({ ...turn(game, change), past: game.past.slice(0, -1), future: [...game.future, change] }, policy) : game
}
export function redo(game: Game, policy: Policy = 'conflicts'): Game {
  const change = game.future.at(-1)
  return change ? settle({ ...turn(game, change), past: [...game.past, change], future: game.future.slice(0, -1) }, policy) : game
}

/** The player asks which digits are wrong: they are marked, and each wrong entry counts as a mistake once. Undo does not take that back. */
export function tell(game: Game): Game {
  const fresh = [...check(game)].filter(cell => !game.told[cell])
  if (!fresh.length) return game
  const told = game.told.slice()
  for (const cell of fresh) told[cell] = 1
  return { ...game, told, mistakes: game.mistakes + fresh.length, past: retell(game.past, fresh), future: retell(game.future, fresh) }
}
/**
 * An entry lives from the change that wrote it to the change that takes its place. Both are the nearest ones to touch the cell,
 * and both must learn that the entry is told, so that undo and redo mark it again without counting it again.
 */
function retell(list: readonly Change[], cells: number[]): readonly Change[] {
  const out = [...list]
  for (const cell of cells) {
    const at = out.findLastIndex(change => change.some(sign => cellOf(sign) === cell && layerOf(sign) === 'digits'))
    if (at < 0) continue
    const sign = signOf(cell, 'told', 1), change = out[at]!
    out[at] = change.includes(sign) ? change.filter(other => other !== sign) : [...change, sign]
  }
  return out
}
/** Takes the wrong digits away in one act. */
export const dropWrong = (game: Game): Game => act(game, draft => check(game).forEach(cell => put(draft, cell, 0)))
/**
 * Undoes step by step until no digit is wrong. Redo leads forward again. A long game may have lost the step that made the
 * mistake; then nothing is undone and only the wrong digits go.
 */
export function backToRight(game: Game): Game {
  let now = game
  while (now.past.length && check(now).size) now = undo(now)
  return check(now).size ? dropWrong(game) : now
}

export const countHint = (game: Game): Game => ({ ...game, hints: game.hints + 1 })
/** Does what a hint says, in one act. A cell without any notes gets its candidates first, so that the removal can be seen. */
export function follow(game: Game, { place = [], drop = [] }: { place?: readonly Mark[]; drop?: readonly Mark[] }): Game {
  const drops = drop.filter(({ cell }) => own(game, [cell]).length && !game.digits[cell]), pen = notePenOf(game)
  return act(game, draft => {
    for (const { cell } of drops) if (!(game.corner[cell]! | game.centre[cell]!)) fillCell(draft, cell, pen)
    for (const { cell, digit } of drops) { draft.corner[cell]! &= ~bit(digit); draft.centre[cell]! &= ~bit(digit) }
    for (const { cell, digit } of place) if (!draft.givens[cell]) put(draft, cell, digit)
  })
}
export const withTime = (game: Game, elapsed: number): Game => ({ ...game, elapsed: Math.max(0, Math.round(elapsed)) })
