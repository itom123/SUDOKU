/**
 * The squares of the history, as the sources give them (docs/research/01-history-early.md, section 5; every one was recomputed).
 * Where no square has come down to us, the plate shows what the chapter speaks of. A point is an empty cell.
 */
/** `tell`: the cells that the text speaks of, inverted. */
export interface Plate { rows: string[][]; box?: [number, number]; tell?: readonly number[] }
const grid = (text: string, box?: [number, number], tell?: readonly number[]): Plate => ({ rows: text.split('/').map(row => row.trim().split(/\s+/)), ...(box ? { box } : {}), ...(tell ? { tell } : {}) })
const signs = (text: string, box?: [number, number], tell?: readonly number[]): Plate => ({ rows: text.split(' ').map(row => Array.from(row)), ...(box ? { box } : {}), ...(tell ? { tell } : {}) })

export const PLATES: readonly Plate[] = [
  grid('4 9 2 / 3 5 7 / 8 1 6', undefined, [3, 4, 5]),
  grid('2 3 5 8 / 5 8 2 3 / 4 1 7 6 / 7 6 4 1', undefined, [0, 1, 2, 3]),
  // The Arabic name of these squares, a letter in each cell; the first row is the harmony.
  signs('wafq al-a ‘dād', undefined, [0, 1, 2, 3]),
  grid('31 76 13 36 81 18 29 74 11 / 22 40 58 27 45 63 20 38 56 / 67 4 49 72 9 54 65 2 47 / 30 75 12 32 77 14 34 79 16 / 21 39 57 23 41 59 25 43 61 / 66 3 48 68 5 50 70 7 52 / 35 80 17 28 73 10 33 78 15 / 26 44 62 19 37 55 24 42 60 / 71 8 53 64 1 46 69 6 51', [3, 3]),
  grid('16 3 2 13 / 5 10 11 8 / 9 6 7 12 / 4 15 14 1', undefined, [13, 14]),
  grid('51 63 42 87 99 78 24 36 15 / 43 52 61 79 88 97 16 25 34 / 62 41 53 98 77 89 35 14 26 / 27 39 18 54 66 45 81 93 72 / 19 28 37 46 55 64 73 82 91 / 38 17 29 65 44 56 92 71 83 / 84 96 75 21 33 12 57 69 48 / 76 85 94 13 22 31 49 58 67 / 95 74 86 32 11 23 68 47 59', [3, 3]),
  // Six regiments and six ranks: the square that nobody can fill.
  signs(Array(6).fill('......').join(' ')),
  signs('789123456 3...4...8 5...9...1 8...3...4 123456789 6...7...2 9...1...5 2...6...7 456789123'),
  // The boxes are drawn for the first time, and each cell is a place for a number.
  signs(Array(9).fill('.........').join(' '), [3, 3]),
  // The boxes of the three large boards. Ten is written A, the twelfth of the eleventh stands in the last two cells, and F is fifteen.
  signs('12345 6789A', undefined, [9]),
  signs('1234 5678 9ABC', undefined, [10, 11]),
  signs('12345 6789A BCDEF', undefined, [14]),
]
