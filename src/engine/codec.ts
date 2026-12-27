import { SHAPES, type Shape, type ShapeKey } from './shape.ts'

/** Digits as people read them: 1 to 9, then A to F. On the 15 x 15 board these are the hexadecimal digits without 0. */
export const SYMBOLS = '.123456789ABCDEF'
export const symbol = (digit: number): string => (digit > 0 ? SYMBOLS[digit]! : '')
export function digitOf(sign: string): number {
  if (sign === '.' || sign === '0' || sign === '_') return 0
  const at = SYMBOLS.indexOf(sign.toUpperCase())
  return at > 0 ? at : -1
}
export const encode = (grid: ArrayLike<number>): string => Array.from(grid, digit => SYMBOLS[digit]!).join('')

/** Reads a board from text; spaces, line ends and rulers are skipped. Null when it is no board of a known shape. */
export function decode(text: string): { shape: Shape; grid: Uint8Array } | null {
  const signs = text.replace(/[\s|+\-]/g, '')
  const side = Math.sqrt(signs.length)
  const shape = SHAPES[String(side) as ShapeKey]
  if (!shape) return null
  const grid = Uint8Array.from(signs, sign => { const d = digitOf(sign); return d < 0 || d > shape.n ? 255 : d })
  return grid.includes(255) ? null : { shape, grid }
}
