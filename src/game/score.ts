/**
 * What a finished run is worth. The browser and the server use this one file, so both always reach the same number; what
 * counts in the ranking is the number of the server.
 *
 *   score = board x tempo x slips x mode, and for some runs x hints, x notes, x again
 *
 * In the ranking of a day everybody has another board, so there `board` is the same for all, and x fit is added.
 *
 * Every factor is shown to the player on the finished board, so the sum can be followed.
 */
import calibration from '../data/calibration.json' with { type: 'json' }

export type Mode = 'strict' | 'classic' | 'guided'
export const MODES: readonly Mode[] = ['strict', 'classic', 'guided']
/** Strict: the game says nothing. Classic: broken rules are shown. Guided: hints, checking, filled-in notes and wrong digits marked at once. */
export const MODE_FACTOR: Readonly<Record<Mode, number>> = { strict: 1.25, classic: 1, guided: 0.6 }

/** What kind of board it is: the length of a row, and the tier of its hardest technique. */
export interface Kind { size?: number; tier?: number }
export interface RunFacts extends Kind {
  /** The work the board asks for, from the board file. */
  effort: number
  /** Milliseconds on the clock. */
  elapsed: number
  /** Wrong digits that stood: see slipsIn in run.ts. */
  slips: number
  hints: number
  mode: Mode
  /** No note was written or filled in during the whole run. */
  bare: boolean
  /** The player had finished this board before. */
  again: boolean
  /** Only for a board of a day: how well it fitted the player before this run. See fitOf in worker/src/ranking-wire.ts. */
  fit?: number
}
export interface Score {
  total: number
  /** The worth of the board alone; that of a day is DAY_WORTH. */
  board: number
  /** The factors in the order in which they are shown; those of exactly 1 are kept, so that a clean run can show them. */
  tempo: number
  slips: number
  mode: number
  hints: number
  bare: number
  again: number
  fit: number
}

const two = (value: number): number => Math.round(value * 100) / 100
/** A board that asks four times the work is worth twice as much: 45 gives 670, 1,000 gives 3,160, 8,000 gives 8,940. */
export const boardWorth = (effort: number): number => Math.round(10 * Math.sqrt(effort)) * 10
/** Every board of a day is worth the same: what counts is how well somebody has played his own. */
export const DAY_WORTH = 1000
/** How much longer than the formula says the players really take, by size and tier, as `9-5` (docs/DAILY.md, "Calibration"). */
const factors: { readonly [kind: string]: number | undefined } = calibration.factors
/**
 * The time a practised player takes: 6 minutes for an effort of 65, half an hour for 1,000, 108 minutes for 8,000, and that times
 * the factor of its kind. Whoever does not know the kind gets the time of the formula.
 */
export const parTime = (effort: number, { size, tier }: Kind = {}): number => Math.round(360 * (effort / 65) ** 0.6 * (factors[`${size}-${tier}`] ?? 1)) * 1000
/** 1 at par, 1.5 for no time at all, never under 0.5: slow play loses points but never the board. */
export const tempoFactor = (elapsed: number, effort: number, kind?: Kind): number => { const par = parTime(effort, kind); return two(0.5 + par / (par + Math.max(0, elapsed))) }
/** 1 without a slip, 0.89 with one, 0.74 with three, 0.45 with ten. */
export const slipFactor = (slips: number): number => two(1 / (1 + 0.12 * Math.max(0, slips)))
/** 0.9 for one hint, 0.59 for five, 0.12 for twenty: whoever lets the hints play earns nothing. */
export const hintFactor = (hints: number): number => two(0.9 ** Math.max(0, hints))
export const BARE = 1.1
export const AGAIN = 0.7

/**
 * On a day the runs on different boards are compared, so two factors are made equal for all. Slips count as on a 9 x 9 board, because
 * a larger one has more cells to go wrong in. And up to tier 2 nobody needs notes, so to do without them earns nothing there.
 */
export function scoreOf({ effort, size, tier, elapsed, slips, hints, mode, bare, again, fit }: RunFacts): Score {
  const ofDay = fit !== undefined
  const parts = {
    board: ofDay ? DAY_WORTH : boardWorth(effort), tempo: tempoFactor(elapsed, effort, { size, tier }), slips: slipFactor(ofDay ? slips * (9 / (size ?? 9)) ** 2 : slips), mode: MODE_FACTOR[mode],
    hints: hintFactor(hints), bare: bare && !(ofDay && tier !== undefined && tier <= 2) ? BARE : 1, again: again ? AGAIN : 1, fit: fit ?? 1,
  }
  return { ...parts, total: Math.round(parts.board * parts.tempo * parts.slips * parts.mode * parts.hints * parts.bare * parts.again * parts.fit) }
}
