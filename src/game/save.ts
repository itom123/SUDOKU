/**
 * A game as text: a "1" for the version, the game as a row of bits in base64url signs of six bits each, and six signs of
 * checksum. The undo steps stand at the end, the newest first, so a game that grows too long loses its oldest steps and
 * nothing else. The time is not in it: it travels beside the text, and the same position is the same text on every device.
 */
import { SHAPES, type ShapeKey } from '../engine/shape.ts'
import { AUTO, LAYERS, bitsOf, cellOf, layerOf, signOf, type Board, type Change, type Game, type Layer } from './game.ts'

const VERSION = '1'
/** The server takes 16 kB; this stays below it however a kB is counted. */
export const LONGEST = 16_000
const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const SHAPE_KEYS: readonly ShapeKey[] = ['9', '10', '12', '15']
const NOTES = ['corner', 'cornerLost', 'centre', 'centreLost'] as const satisfies readonly Layer[]

/** What a text holds. The board it belongs to, with the solution, and the time come from outside. */
export type Saved = Omit<Game, 'stage' | 'solution' | 'elapsed'>

// Bits and signs

type Row = number[]
function put(row: Row, value: number, width: number): void {
  while (width--) row.push(value >>> width & 1)
}
/** Any whole number from 0 up, in groups of six bits. */
function putCount(row: Row, value: number): void {
  for (;;) {
    const rest = Math.floor(value / 64)
    put(row, rest ? 1 : 0, 1)
    put(row, value % 64, 6)
    if (!rest) return
    value = rest
  }
}
function toSigns(row: Row): string {
  let text = ''
  for (let at = 0; at < row.length; at += 6) {
    let sign = 0
    for (let i = 0; i < 6; i++) sign = sign * 2 + (row[at + i] ?? 0)
    text += SIGNS[sign]
  }
  return text
}
function toRow(text: string): Row {
  const row: Row = []
  for (const sign of text) put(row, SIGNS.indexOf(sign), 6)
  return row
}
/** Reads what `put` wrote. It throws at the end of the row; `peek` turns that into null. */
function reader(row: Row) {
  let at = 0
  const take = (width: number): number => {
    if (at + width > row.length) throw new RangeError('The text ends too early')
    let value = 0
    while (width--) value = value * 2 + row[at++]!
    return value
  }
  const takeCount = (): number => {
    for (let value = 0, unit = 1; ; unit *= 64) {
      const more = take(1)
      value += take(6) * unit
      if (!Number.isSafeInteger(value)) throw new RangeError('The number is too large')
      if (!more) return value
    }
  }
  return { take, takeCount }
}
type Reader = ReturnType<typeof reader>

/** FNV-1a in 32 bits. A single wrong sign always changes it. */
function checksum(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  const row: Row = []
  put(row, 0, 4)
  put(row, hash >>> 0, 32)
  return toSigns(row)
}

// Steps: runs of signs that turned the same bits over in one layer. Most steps are one or two short runs.

const isNotes = (layer: Layer): boolean => (NOTES as readonly Layer[]).includes(layer)
function putBits(row: Row, layer: Layer, bits: number, n: number): void {
  if (!isNotes(layer)) { if (layer !== 'told') put(row, bits, 4); return }
  const single = !(bits & (bits - 1))
  put(row, single ? 1 : 0, 1)
  if (single) put(row, 31 - Math.clz32(bits), 4)
  else put(row, bits, n)
}
function takeBits({ take }: Reader, layer: Layer, n: number): number {
  if (!isNotes(layer)) return layer === 'told' ? 1 : take(4)
  return take(1) ? 1 << take(4) : take(n)
}
function runsOf(change: Change): number[][] {
  const runs: number[][] = []
  for (const sign of change) {
    const run = runs.at(-1)
    if (run && run[0]! >> 8 === sign >> 8) run.push(sign)
    else runs.push([sign])
  }
  return runs
}
function putChange(row: Row, change: Change, n: number): void {
  let before = ''
  const runs = runsOf(change)
  runs.forEach((run, i) => {
    const layer = layerOf(run[0]!), cells = run.map(cellOf), same = cells.join() === before
    put(row, LAYERS.indexOf(layer), 3)
    putBits(row, layer, bitsOf(run[0]!), n)
    // A digit moves notes from one layer to the next in the same cells, so these are written once
    if (i) put(row, same ? 1 : 0, 1)
    if (!same) cells.forEach((cell, at) => { put(row, cell, 8); put(row, at < cells.length - 1 ? 1 : 0, 1) })
    put(row, i < runs.length - 1 ? 1 : 0, 1)
    before = cells.join()
  })
}
function takeChange(from: Reader, n: number): Change {
  const { take } = from, change: number[] = []
  let cells: number[] = [], first = true
  do {
    const layer = LAYERS[take(3)]
    if (!layer) throw new RangeError('There is no such layer')
    const bits = takeBits(from, layer, n)
    if (first || !take(1)) {
      cells = []
      do cells.push(take(8)); while (take(1))
    }
    first = false
    for (const cell of cells) change.push(signOf(cell, layer, bits))
  } while (take(1))
  return change
}
/** Writes steps from the last one backwards, as many as there is room for. */
function putSteps(row: Row, steps: readonly Change[], n: number, room: number): void {
  for (let i = steps.length - 1; i >= 0; i--) {
    const before = row.length
    put(row, 1, 1)
    putChange(row, steps[i]!, n)
    if (row.length > room) { row.length = before; break }
  }
  put(row, 0, 1)
}
function takeSteps(from: Reader, n: number): Change[] {
  const steps: Change[] = []
  while (from.take(1)) steps.push(takeChange(from, n))
  return steps.reverse()
}

// Games

export function pack(game: Saved, longest = LONGEST): string {
  const { shape, givens, digits, told, colours, auto } = game, { n, size } = shape, row: Row = []
  put(row, SHAPE_KEYS.indexOf(shape.key), 2)
  put(row, auto ? 1 : 0, 1)
  putCount(row, game.hints)
  putCount(row, game.mistakes)
  for (let cell = 0; cell < size; cell++) {
    put(row, givens[cell] ? 1 : 0, 1)
    put(row, digits[cell]!, 4)
    if (!givens[cell]) {
      put(row, told[cell]!, 1)
      for (const layer of NOTES) { put(row, game[layer][cell] ? 1 : 0, 1); if (game[layer][cell]) put(row, game[layer][cell]!, n) }
    }
    put(row, colours[cell] ? 1 : 0, 1)
    if (colours[cell]) put(row, colours[cell]!, 4)
  }
  // Each list ends with one more bit
  const room = (longest - VERSION.length - 6) * 6
  putSteps(row, game.future, n, room - 2)
  putSteps(row, game.past, n, room - 1)
  const text = VERSION + toSigns(row)
  return text + checksum(text)
}

/** Everything a text holds; null when it is damaged or from another version. */
export function peek(text: string): Saved | null {
  if (typeof text !== 'string' || !/^1[\w-]{7,}$/.test(text)) return null
  const body = text.slice(0, -6)
  if (checksum(body) !== text.slice(-6)) return null
  try {
    const from = reader(toRow(body.slice(1))), { take, takeCount } = from
    const shape = SHAPES[SHAPE_KEYS[take(2)]!], { n, size } = shape
    const auto = take(1) === 1, hints = takeCount(), mistakes = takeCount()
    const bytes = () => new Uint8Array(size), masks = () => new Uint16Array(size)
    const givens = bytes(), digits = bytes(), told = bytes(), colours = bytes()
    const notes = { corner: masks(), cornerLost: masks(), centre: masks(), centreLost: masks() }
    for (let cell = 0; cell < size; cell++) {
      const given = take(1)
      digits[cell] = take(4)
      if (given) givens[cell] = digits[cell]!
      else {
        told[cell] = take(1)
        for (const layer of NOTES) if (take(1)) notes[layer][cell] = take(n)
      }
      if (take(1)) colours[cell] = take(4)
    }
    const future = takeSteps(from, n), past = takeSteps(from, n)
    const saved: Saved = { shape, givens, digits, told, ...notes, colours, auto, hints, mistakes, past, future }
    return isSound(saved) ? saved : null
  } catch { return null }
}
/** The game as it was left, `elapsed` ms on its clock; null when the text is damaged, from another version or of another board. */
export function unpack(text: string, board: Board, elapsed = 0): Game | null {
  const saved = peek(text)
  if (!saved || saved.shape !== board.shape || saved.givens.some((digit, cell) => digit !== board.givens[cell])) return null
  return { ...saved, stage: board.stage, givens: board.givens, solution: board.solution, elapsed }
}
/** Every position that undo and redo can reach is one that a player can make. */
function isSound(saved: Saved): boolean {
  const { shape: { size }, givens, past, future } = saved
  const fits = (steps: readonly Change[]): boolean => {
    const now = { givens, shape: saved.shape, ...Object.fromEntries(LAYERS.map(layer => [layer, saved[layer].slice()])) } as Position
    return [...steps].reverse().every(change => {
      const signs = change.filter(sign => sign !== AUTO)
      for (const sign of signs) (now[layerOf(sign)] as Uint16Array)[cellOf(sign)]! ^= bitsOf(sign)
      return signs.every(sign => cellOf(sign) < size && isReal(now, cellOf(sign)))
    })
  }
  return givens.every((_, cell) => isReal(saved, cell)) && fits(past) && fits(future)
}
type Position = Pick<Saved, Layer | 'givens' | 'shape'>
/** A given stands alone. Digits and notes are those of this board, no note is both there and struck out, and only a digit can be told to be wrong. */
function isReal({ shape: { n, full }, givens, digits, told, corner, cornerLost, centre, centreLost }: Position, cell: number): boolean {
  const digit = digits[cell]!, notes = corner[cell]! | cornerLost[cell]! | centre[cell]! | centreLost[cell]!
  if (givens[cell]) return digit === givens[cell] && !notes && !told[cell]
  return digit <= n && !(notes & ~full) && !(corner[cell]! & cornerLost[cell]!) && !(centre[cell]! & centreLost[cell]!) && (digit > 0 || !told[cell])
}
