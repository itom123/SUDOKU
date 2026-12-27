/** What the live region says, after docs/research/07-ergonomics-a11y.md, 7.5. One message for one act, in the player's language. */
import { symbol } from '../../engine/codec.ts'
import { digitsOf, popcount, unitIndex, unitKind, unitsOf, type Shape } from '../../engine/shape.ts'
import { conflicts, missingIn, remaining, standing, type Game } from '../../game/game.ts'
import { locale, t } from '../../i18n/index.ts'
import type { BoardView } from '../board/contract.ts'
import { COLOUR_NAMES, cellLabel } from '../board/labels.ts'
import { say as board } from '../board/words.ts'
import type { News } from './news.ts'

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
/** Several sentences in one message. Chinese needs no space between them. */
const together = (...sentences: string[]): string => sentences.filter(Boolean).join(locale.value === 'zh' ? '' : ' ')
/** Between the members of a list, and between the cells of a line. */
const listed = (signs: readonly string[]): string => signs.join(locale.value === 'zh' ? '、' : ', ')
const along = (signs: readonly string[]): string => signs.join(locale.value === 'zh' ? '，' : ', ')
const signs = (digits: number): string => listed(digitsOf(digits).map(symbol))
const placeOf = ({ rowOf, colOf }: Shape, cell: number): string => board('cellPlace', { row: rowOf[cell]! + 1, col: colOf[cell]! + 1 })
const KIND = { row: 'say.row', col: 'say.col', box: 'say.box' } as const, UNIT = { row: 'say.unitRow', col: 'say.unitCol', box: 'say.unitBox' } as const
const unitWords = (shape: Shape, unit: number, keys: typeof KIND | typeof UNIT): string => t(keys[unitKind(shape, unit)], { n: unitIndex(shape, unit) + 1 })

/** After an act of the player. `tells`: the game may speak of broken rules. Empty when there is nothing to say. */
export function newsInWords(news: News, game: Game, tells: boolean): string {
  const { came, went, noted, unnoted, painted, unpainted, units, clash, barred: [bar] } = news, { shape } = game, [first] = came
  const complete = units.map(unit => unitWords(shape, unit, KIND))
  if (first) {
    const sign = symbol(first.digit), left = remaining({ shape, digits: standing(game, tells ? conflicts(game) : undefined) })[first.digit]!
    if (came.length > 1) return together(t('say.placedMany', { sign, n: came.length }), ...complete)
    if (tells && clash) return t('say.placedClash', { sign, place: placeOf(shape, clash.other) })
    return together(left ? t('say.placed', { sign, n: left }) : t('say.placedLast', { sign }), ...complete)
  }
  if (went.length) return t('say.erased')
  if (tells && bar) return t('say.noteClash', { sign: symbol(bar.digit), place: placeOf(shape, bar.by[0]!) })
  if (popcount(noted) > 1) return t('fill.done')
  if (noted) return t('say.noteOn', { sign: signs(noted) })
  if (unnoted) return popcount(unnoted) > 1 ? t('say.erased') : t('say.noteOff', { sign: signs(unnoted) })
  const colour = painted || unpainted
  return colour ? t(painted ? 'say.colourOn' : 'say.colourOff', { colour: board(COLOUR_NAMES[digitsOf(colour)[0]! - 1]!) }) : ''
}
/** After undo or redo: where it took place, and what stands there now. */
export function turnInWords(way: 'undo' | 'redo', cells: readonly number[], game: Game): string {
  const [cell] = cells
  if (cell === undefined) return ''
  if (cells.length > 1) return t(way === 'undo' ? 'say.undoneMany' : 'say.redoneMany', { n: cells.length })
  const digit = game.digits[cell]!, notes = digit ? 0 : game.corner[cell]! | game.centre[cell]!
  const what = digit ? symbol(digit) : notes ? board('cellNotes', { list: signs(notes) }) : t('say.empty')
  return t(way === 'undo' ? 'say.undone' : 'say.redone', { place: capital(placeOf(game.shape, cell)), what })
}

export function unitInWords(game: Game, unit: number): string {
  const { shape, digits } = game, missing = missingIn(game, unit), values = { unit: unitWords(shape, unit, UNIT), list: along(shape.units[unit]!.map(cell => symbol(digits[cell]!) || t('say.emptyShort'))), missing: signs(missing) }
  return t(missing ? 'say.readMissing' : 'say.read', values)
}
/** What the row, the column and the box of a cell still lack. */
export const missingInWords = (game: Game, cell: number): string => together(...unitsOf(game.shape, cell).map(unit => {
  const missing = missingIn(game, unit), name = unitWords(game.shape, unit, UNIT)
  return missing ? t('say.missing', { unit: name, missing: signs(missing) }) : t('say.unitFull', { unit: name })
}))
export function whereInWords(game: Game, view: BoardView, cell: number, tells: boolean): string {
  const { shape, digits } = game, clashes = tells ? conflicts(game) : new Set<number>(), stop = locale.value === 'zh' ? '。' : '.'
  return together(
    `${capital(along([cellLabel(view, cell, { conflicts: clashes }), unitWords(shape, 2 * shape.n + shape.boxOf[cell]!, UNIT).toLowerCase()]))}${stop}`,
    t('say.filled', { n: digits.filter(Boolean).length, all: shape.size }), clashes.size ? t('say.clashes', { n: clashes.size }) : '',
  )
}
export const viewInWords = (zoom: 'fit' | 'close', [top, bottom]: readonly number[], [left, right]: readonly number[]): string =>
  zoom === 'fit' ? t('say.fit') : t('say.close', { top: top!, bottom: bottom!, left: left!, right: right! })
