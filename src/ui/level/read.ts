/** Reads a board that a person has typed, pasted or been sent, and says what is wrong with it. */
import { digitOf, encode } from '../../engine/codec.ts'
import { SHAPES, type Shape, type ShapeKey } from '../../engine/shape.ts'
import { OWN, boardFrom } from '../../game/share.ts'

export type Finding =
  | { kind: 'empty' }
  /** Too few or too many signs for a board. */
  | { kind: 'count' }
  /** A sign that this board does not have. */
  | { kind: 'sign'; sign: string }
  /** A digit stands twice in a unit, as numbered in Shape. */
  | { kind: 'twice'; digit: number; unit: number }
  /** So many solutions; `hard`: the search was cut short, so nothing is proved; `full`: nothing is left to solve. */
  | { kind: 'none' | 'many' | 'hard' | 'full' }
  | { kind: 'good'; givens: number }
export interface Reading { shape: Shape; grid: Uint8Array; /** How many signs were typed. */ signs: number; finding: Finding }

const SIDES = [9, 10, 12, 15]
const isSide = (n: number) => SIDES.includes(n)
const isBoard = (signs: readonly string[]) => isSide(Math.sqrt(signs.length))
/** Signs that people use for an empty cell. A dash is one only where it draws no lines. */
const BLANK = /^[.0_*?xX×·•□○-]$/
const RULERS = /[\s|+=,;:'"/\\[\](){}\u2500-\u257f]/gu

/** One reading after the other, from the usual to the rare; the first that gives a whole board is right. */
const READINGS: ((text: string) => string[] | null)[] = [
  // Every number a word of its own: 10 is one sign.
  text => { const words = text.split(/[\s,;|"'[\](){}]+/).filter(word => /\w|[.*?·•□]/.test(word)); return words.some(word => /^1[0-5]$/.test(word)) ? words.map(word => (/^1[0-5]$/.test(word) ? 'ABCDEF'[Number(word) - 10]! : word)) : null },
  text => Array.from(text.replace(RULERS, '').replaceAll('-', '')),
  text => Array.from(text.replace(RULERS, '')),
  // From a table: empty cells hold nothing between two tabs, commas or semicolons.
  text => { const rows = linesOf(text).map(line => line.split(/\t|;|,/).map(sign => sign.trim() || '.')); return rows.every(row => row.length === rows.length) ? rows.flat() : null },
  // Empty cells as spaces, the end of a line often missing.
  text => { const rows = linesOf(text).map(line => line.replaceAll('|', '').trimEnd()); return rows.every(row => row.length <= rows.length) ? rows.flatMap(row => Array.from(row.padEnd(rows.length).replaceAll(' ', '.'))) : null },
]
const linesOf = (text: string) => text.replace(/^\s*\n|\n\s*$/g, '').split('\n').filter(line => !/^[\s|+=-]*[+=-]{2}[\s|+=-]*$/.test(line))

function signsOf(typed: string): string[] {
  // NFKC turns the wide digits and letters of East Asian keyboards into plain ones.
  let text = typed.normalize('NFKC').replace(/\r\n?/g, '\n')
  if (/^\s*\w+:\/\//.test(text)) text = /[\da-f._-]{81,225}/i.exec(text)?.[0] ?? text
  for (const read of READINGS) { const signs = read(text); if (signs && isBoard(signs)) return signs }
  return READINGS[1]!(text)!
}

/** Every keystroke comes here; a search of so many steps takes a fraction of a second on a phone. */
const DEEPEST = 20_000

/** `known`: the side of the board, where it is known already; else it is read from the number of signs and the length of the lines. */
export function readBoard(typed: string, known = 0): Reading {
  const signs = signsOf(typed), row = Math.max(...typed.split('\n').map(line => Array.from(line.replace(RULERS, '')).length))
  // Whoever types a large board line by line passes 81, 100 and 144 signs on the way.
  const whole = isBoard(signs) && (known ? known * known === signs.length : !(isSide(row) && row * row > signs.length))
  const side = known || (SIDES.find(n => n * n >= signs.length && (whole || !isSide(row) || n >= row)) ?? 15)
  const shape = SHAPES[String(side) as ShapeKey]
  // Some 10 x 10 boards are written with 0 to 9 and a dot for the empty cell.
  const tenIsZero = side === 10 && signs.includes('0') && signs.some(sign => sign !== '0' && BLANK.test(sign)) && !signs.some(sign => /a/i.test(sign))
  const digits = signs.map(sign => (tenIsZero && sign === '0' ? 10 : BLANK.test(sign) ? 0 : digitOf(sign)))
  const grid = new Uint8Array(shape.size), rows = whole ? [digits.length] : typed.split('\n').map(line => Array.from(line.replace(RULERS, '')).length)
  // While it is typed, a board stands as it was typed: a new line begins a new row.
  let from = 0, row0 = 0
  for (const length of rows) {
    for (let i = 0; i < length; i++) { const digit = digits[from + i] ?? 0, cell = row0 * side + i; if (cell < shape.size && digit > 0 && digit <= side) grid[cell] = digit }
    from += length; row0 += Math.max(1, Math.ceil(length / side))
  }
  return { shape, grid, signs: signs.length, finding: find() }

  function find(): Finding {
    if (!signs.length) return { kind: 'empty' }
    const strange = digits.findIndex(digit => digit < 0 || digit > side)
    if (strange >= 0) return { kind: 'sign', sign: signs[strange]!.toUpperCase() }
    if (!whole) return { kind: 'count' }
    const twice = twiceIn(shape, grid)
    if (twice) return { kind: 'twice', ...twice }
    const board = boardFrom(encode(grid), OWN, DEEPEST), givens = grid.filter(Boolean).length
    if ('problem' in board) return { kind: board.problem as 'none' | 'many' | 'hard' }
    return givens === shape.size ? { kind: 'full' } : { kind: 'good', givens }
  }
}
/** The first unit in which a digit stands twice. */
function twiceIn({ units }: Shape, grid: Uint8Array): { unit: number; digit: number } | null {
  for (const [unit, cells] of units.entries()) {
    const digits = cells.map(cell => grid[cell]!).filter(Boolean), digit = digits.find((one, i) => digits.indexOf(one) < i)
    if (digit) return { unit, digit }
  }
  return null
}

/*
 * ----- Typing. The signs stand in the cells of a board, so they are a list and no text: a sign that is typed in the middle takes the
 * place of the one that stood there, and what is taken away leaves an empty cell. No sign ever slides into another cell.
 */
export interface Typed { signs: string[]; /** Where the next sign goes. */ at: number }
/** The signs of a text, without spaces, line ends and rulers. */
export const signsIn = (text: string): string[] => Array.from(text.normalize('NFKC').replace(RULERS, ''))
/** Puts `fresh` in the place of the signs from one place to another. Cells that were passed over are empty. */
export function typeInto(signs: readonly string[], from: number, to: number, fresh: readonly string[]): Typed {
  const out = signs.map((sign, i) => (i >= from && i < to ? '.' : sign)), at = from + fresh.length
  if (fresh.length) while (out.length < from) out.push('.')
  fresh.forEach((sign, i) => { out[from + i] = sign })
  return { signs: to >= signs.length ? out.slice(0, at) : out, at }
}
/**
 * The side of the board that is being typed: 9, until there are more signs than cells or letters that a smaller board does not
 * have. One or two wrong letters are a slip; with the third it is a larger board.
 */
export function sideOf(signs: readonly string[], least = 9): number {
  const digits = signs.map(digitOf)
  return SIDES.find(n => n >= least && n * n >= signs.length && digits.filter(digit => digit > n).length < 3) ?? SIDES.at(-1)!
}
/** The signs in lines of `side`. After a full line the next one has begun, so that the place of the next sign can be seen. */
export function inRows(signs: readonly string[], side: number): string {
  const rows = Array.from({ length: Math.ceil(signs.length / side) }, (_, row) => signs.slice(row * side, (row + 1) * side).join(''))
  return rows.join('\n') + (signs.length && signs.length % side === 0 && signs.length < side * side ? '\n' : '')
}

/** A board as people like to read it: one line for each row. */
export const inLines = (shape: Shape, grid: ArrayLike<number>): string => encode(grid).replace(new RegExp(`.{${shape.n}}(?=.)`, 'g'), '$&\n')
