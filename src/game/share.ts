/** Boards as text and as links, and the words about a result that a player can pass on. */
import { digitOf, encode } from '../engine/codec.ts'
import { SHAPES, conflictsOf, type Shape, type ShapeKey } from '../engine/shape.ts'
import { solverFor } from '../engine/solver.ts'
import { dayOf, placeOf } from './campaign.ts'
import { timeText } from './clock.ts'
import { isFinished, type Board, type Game } from './game.ts'

/** The board of a text or a link. It is no board of the campaign or of a day: nothing about it is kept or sent. */
export const OWN = 'own'

/** One sign for each cell, row by row: 1 to 9, A to F, and a point for an empty cell. */
export const toText = (grid: ArrayLike<number>): string => encode(grid)

/** `length`: not 81, 100, 144 or 225 signs. `sign`: a sign that this size does not have; `at` counts the cells from 0. */
export type TextProblem = { problem: 'length'; length: number } | { problem: 'sign'; sign: string; at: number }
type Reading = { shape: Shape; grid: Uint8Array } | TextProblem
/** Reads a board. Spaces, line ends and rulers may stand between the signs, letters may be small, and 0 _ * ? mean empty as well. */
export function fromText(text: string): Reading {
  // A minus belongs to a ruler, or some write it for an empty cell. The first reading that gives a board is right.
  const signs = text.replace(/[*?]/g, '.'), unruled = signs.split('\n').filter(line => !/^[\s|+=-]*$/.test(line)).join('')
  const readings = [unruled.replaceAll('-', '.'), signs.replaceAll('-', '.'), signs.replaceAll('-', '')].map(readSigns)
  return readings.find(one => 'grid' in one) ?? readings.find(one => 'sign' in one) ?? readings[2]!
}
function readSigns(text: string): Reading {
  const signs = [...text.replace(/[\s|+=]/g, '')], shape = SHAPES[String(Math.sqrt(signs.length)) as ShapeKey]
  if (!shape) return { problem: 'length', length: signs.length }
  const grid = signs.map(digitOf), at = grid.findIndex(digit => digit < 0 || digit > shape.n)
  return at < 0 ? { shape, grid: Uint8Array.from(grid) } : { problem: 'sign', sign: signs[at]!, at }
}
/** `conflict`: equal digits in one row, column or box. `none`, `many`: so many solutions. `hard`: not decided in the time we give it. */
export type BoardProblem = TextProblem | { problem: 'conflict'; cells: number[] } | { problem: 'none' | 'many' | 'hard' }
/** The board of a text, ready to be played, when it has exactly one solution. */
export function boardFrom(text: string, stage = OWN, maxNodes = 200_000): Board | BoardProblem {
  const read = fromText(text)
  if ('problem' in read) return read
  const { shape, grid } = read, cells = [...conflictsOf(shape, grid)]
  if (cells.length) return { problem: 'conflict', cells }
  const { count, solution, aborted } = solverFor(shape)(grid, { limit: 2, maxNodes })
  if (count > 1) return { problem: 'many' }
  if (aborted) return { problem: 'hard' }
  return solution ? { stage, shape, givens: grid, solution } : { problem: 'none' }
}

/** A link that opens this board. It stands behind the #, so no server hears of it. */
export const linkTo = (origin: string, givens: ArrayLike<number>): string => `${origin.replace(/\/+$/, '')}/open#${toText(givens)}`
/** The address under which others find a board. That of a day is open to everybody and counts for him; any other opens with its givens. */
export const addressOf = (origin: string, stage: string, givens: ArrayLike<number>): string => (dayOf(stage) ? `${origin.replace(/\/+$/, '')}/play/${stage}` : linkTo(origin, givens))
/** The text of the board in a link, or in the hash alone; null when there is none. */
export function textIn(link: string): string | null {
  const [, hash = ''] = link.split('#')
  try { return decodeURIComponent(hash).trim() || null } catch { return null }
}

/** The words of a result. The page gives them in the player's language. */
export interface ResultWords {
  game: string
  /** What stands between two of them: Chinese has a comma of its own, without a space. */
  comma: string
  stage(level: number, stage: number): string
  /** With the rung, because not everybody has the same board on a day. */
  daily(date: string, rung: number): string
  /** Neither a hint nor a mistake. */
  clean: string
  hints(count: number): string
  mistakes(count: number): string
}
export const ENGLISH: ResultWords = {
  game: 'AG_> Sudoku', comma: ', ', stage: (level, stage) => `level ${level}, stage ${stage}`, daily: (date, rung) => `daily board ${date}, level ${rung}`,
  clean: 'no hints, no mistakes', hints: count => `${count} ${count === 1 ? 'hint' : 'hints'}`, mistakes: count => `${count} ${count === 1 ? 'mistake' : 'mistakes'}`,
}
/** Three short lines: which board, how it went, and the link, if the player wants it. Help is always named. Null before the board is finished. */
export function resultText(game: Game, link: string, words: ResultWords = ENGLISH): string | null {
  if (!isFinished(game)) return null
  const { stage, shape: { n }, hints, mistakes, elapsed } = game, place = placeOf(stage), day = dayOf(stage)
  const name = place ? words.stage(place.level, place.stage) : day ? words.daily(day.date, day.rung) : ''
  const line = (...parts: (string | number)[]) => parts.filter(Boolean).join(words.comma)
  const help = line(hints && words.hints(hints), mistakes && words.mistakes(mistakes))
  return [line(words.game, name), line(`${n} x ${n}`, timeText(elapsed), help || words.clean), link].filter(Boolean).join('\n')
}
