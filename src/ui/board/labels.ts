import { symbol } from '../../engine/codec.ts'
import { bit, digitsOf, type Shape } from '../../engine/shape.ts'
import { locale, type Locale } from '../../i18n/index.ts'
import type { BoardView } from './contract.ts'
import { say } from './words.ts'

/** The four colours in the order of their bits: 1 teal, 2 orange, 4 purple, 8 coral. */
export const COLOUR_NAMES = ['colourTeal', 'colourOrange', 'colourPurple', 'colourCoral'] as const

const COMMA: Readonly<Record<Locale, string>> = { en: ', ', zh: '，', ko: ', ' }
/** Between the members of a list: Chinese has a sign of its own for that. */
const AND: Readonly<Record<Locale, string>> = { en: ', ', zh: '、', ko: ', ' }

/** The name of a whole board: "Sudoku board, 15 by 15, boxes of 3 rows by 5 columns". */
export const boardLabel = ({ n, r, c }: Shape, tongue: Locale = locale.value): string => say('boardLabel', { n, r, c }, tongue)

/** What the board shows about a cell besides its content. `brief`: without its place, for players whose screen reader says it anyway. */
export interface CellSigns { readonly conflicts?: ReadonlySet<number>; readonly wrong?: ReadonlySet<number>; readonly marked?: ReadonlySet<number>; readonly brief?: boolean }
/** The name of a cell: value, state, notes, place. What changes comes first, so that a player can move on without hearing the place. */
export function cellLabel(view: BoardView, cell: number, { conflicts, wrong, marked, brief }: CellSigns = {}, tongue: Locale = locale.value): string {
  const { shape } = view, digit = view.digits[cell]!, corner = digit ? 0 : view.corner?.[cell] ?? 0, centre = digit ? 0 : view.centre?.[cell] ?? 0
  const list = (mask: number) => digitsOf(mask).map(symbol).join(AND[tongue])
  const colours = COLOUR_NAMES.filter((_, i) => (view.colours?.[cell] ?? 0) & bit(i + 1))
  return [
    digit ? symbol(digit) : say('cellEmpty', {}, tongue),
    view.givens[cell] ? say('cellGiven', {}, tongue) : '',
    conflicts?.has(cell) ? say('cellClash', {}, tongue) : '',
    wrong?.has(cell) ? say('cellWrong', {}, tongue) : '',
    marked?.has(cell) ? say('cellMarked', {}, tongue) : '',
    // One kind of notes needs no name of its own
    ...(corner && centre ? [say('cellCorner', { list: list(corner) }, tongue), say('cellCentre', { list: list(centre) }, tongue)]
      : corner || centre ? [say('cellNotes', { list: list(corner || centre) }, tongue)] : []),
    ...colours.map(name => say(name, {}, tongue)),
    brief ? '' : say('cellPlace', { row: shape.rowOf[cell]! + 1, col: shape.colOf[cell]! + 1 }, tongue),
  ].filter(Boolean).join(COMMA[tongue])
}
