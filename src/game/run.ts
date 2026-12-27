/**
 * A run: how a board was played, from the first digit to the last. It is kept beside the game, so that the game stays what it
 * is, and it is sent to the server at the end, which plays it through again and works out the score by itself.
 */
import type { Shape } from '../engine/shape.ts'
import { LONGEST as ROOM, pack, peek } from './save.ts'
import { MODES, type Mode, type RunFacts } from './score.ts'

/** One digit written (or 0: cleared) by the player at a time on the clock. `hint`: the game wrote it. */
export interface Entry { readonly at: number; readonly cell: number; readonly digit: number; readonly hint?: boolean }
export interface Run {
  /** Made by the browser, so that a run which is sent twice counts once. */
  readonly id: string
  readonly mode: Mode
  readonly hints: number
  /** There were notes at some time, written or filled in. */
  readonly noted: boolean
  readonly log: readonly Entry[]
}
/** Longer runs stay playable but are no longer written down, and do not count in the ranking. */
export const LONGEST = 3000

const idOf = (hex: string): string => hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
/** crypto.randomUUID exists only on pages that came over https. */
const randomId = (): string => idOf(Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''))
export function newRun(mode: Mode, id: string = randomId()): Run { return { id, mode, hints: 0, noted: false, log: [] } }

interface Position { readonly digits: ArrayLike<number>; readonly corner: ArrayLike<number>; readonly centre: ArrayLike<number>; readonly elapsed: number }
/** Writes down what an act has changed. Undo and redo change digits too, so they are written down like any other act. */
export function follow(run: Run, before: Position, after: Position, by: 'player' | 'hint' = 'player'): Run {
  const log: Entry[] = []
  let noted = run.noted
  for (let cell = 0; cell < after.digits.length; cell++) {
    if (before.digits[cell] !== after.digits[cell]) log.push({ at: after.elapsed, cell, digit: after.digits[cell]!, ...(by === 'hint' ? { hint: true } : {}) })
    noted ||= after.corner[cell] !== 0 || after.centre[cell] !== 0
  }
  if (!log.length && noted === run.noted) return run
  return { ...run, noted, log: run.log.length + log.length > LONGEST ? [...run.log, ...log].slice(0, LONGEST + 1) : [...run.log, ...log] }
}
/** A run can step down to a mode with more help, never up again. A hint takes it to guided. */
export const stepDown = (run: Run, mode: Mode): Run => (MODES.indexOf(mode) > MODES.indexOf(run.mode) ? { ...run, mode } : run)
export const withHint = (run: Run): Run => ({ ...stepDown(run, 'guided'), hints: run.hints + 1 })

/** A wrong digit that is taken back within this time on the clock was a slip of the finger, not of the mind. */
export const GRACE = 2000
/**
 * The mis-attempts: each wrong digit in each cell counts once, unless the player took it back at once. In guided mode the game may
 * have said at once that the digit is wrong, and a board could be filled by trying; so there every wrong digit counts.
 */
export function slipsOf(log: readonly Entry[], solution: ArrayLike<number>, mode: Mode = 'classic'): Entry[] {
  const counted = new Map<number, Entry>()
  log.forEach((entry, i) => {
    const { at, cell, digit, hint } = entry, key = cell * 16 + digit
    if (!digit || hint || digit === solution[cell] || counted.has(key)) return
    const next = log.slice(i + 1).find(later => later.cell === cell)
    if (mode === 'guided' || !next || next.at - at > GRACE) counted.set(key, entry)
  })
  return [...counted.values()]
}
export const slipsIn = (log: readonly Entry[], solution: ArrayLike<number>, mode?: Mode): number => slipsOf(log, solution, mode).length

export type Fault = 'log' | 'givens' | 'order' | 'unsolved' | 'long' | 'fast'
/** Nobody fills a board faster than this for each empty cell. The best in the world need two to three times as long. */
export const FASTEST = 450
/** Plays a run through from the givens. The answer is what the score needs, or why the run cannot count. Without the tier of the board its time at par is that of the formula. */
export function replay(board: { shape: Shape; givens: ArrayLike<number>; solution: ArrayLike<number>; effort: number; tier?: number }, run: Run, elapsed: number, again: boolean): RunFacts | Fault {
  const { shape, givens, solution, effort, tier } = board
  if (run.log.length > LONGEST) return 'long'
  const digits = Uint8Array.from(givens)
  let last = 0, byHint = 0
  for (const { at, cell, digit, hint } of run.log) {
    if (!Number.isInteger(at) || !Number.isInteger(cell) || cell < 0 || cell >= shape.size || !Number.isInteger(digit) || digit < 0 || digit > shape.n) return 'log'
    if (givens[cell]) return 'givens'
    if (at < last || at > elapsed) return 'order'
    last = at
    digits[cell] = digit
    if (hint && digit) byHint++
  }
  if (digits.some((digit, cell) => digit !== solution[cell])) return 'unsolved'
  const empty = Array.from({ length: shape.size }, (_, cell) => givens[cell]).filter(given => !given).length
  if (elapsed < FASTEST * (empty - byHint)) return 'fast'
  const hints = Math.max(run.hints, byHint), mode = hints ? 'guided' : run.mode
  return { effort, ...(tier !== undefined && { size: shape.n, tier }), elapsed, slips: slipsIn(run.log, solution, mode), hints, mode, bare: !run.noted, again }
}

// A run as text: a sign for the version, then base64url. It stands behind the packed game, after a tilde.

const push = (out: number[], value: number): void => { while (value > 127) { out.push(value & 127 | 128); value = Math.floor(value / 128) } out.push(value) }
const FORM = '1'
export function packRun(run: Run): string {
  const out: number[] = [MODES.indexOf(run.mode) | (run.noted ? 4 : 0)]
  push(out, run.hints)
  let last = 0
  for (const { at, cell, digit, hint } of run.log) { push(out, Math.max(0, at - last)); out.push(cell, digit | (hint ? 16 : 0)); last = Math.max(last, at) }
  let text = ''
  for (const byte of out) text += String.fromCharCode(byte)
  return `${FORM}${run.id.replaceAll('-', '')}.${btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`
}
export function unpackRun(text: string): Run | null {
  const [, hex, body] = /^1([0-9a-f]{32})\.([\w-]+)$/.exec(text) ?? []
  if (!hex || !body) return null
  try {
    const bytes = Uint8Array.from(atob(body.replaceAll('-', '+').replaceAll('_', '/')), sign => sign.charCodeAt(0))
    let i = 0
    const pull = (): number => {
      let value = 0, scale = 1
      for (;;) { const byte = bytes[i++]; if (byte === undefined || scale > 2 ** 42) throw new Error('short'); value += (byte & 127) * scale; if (byte < 128) return value; scale *= 128 }
    }
    const head = bytes[i++]!, mode = MODES[head & 3]
    if (!mode) return null
    const hints = pull(), log: Entry[] = []
    let at = 0
    while (i < bytes.length) {
      at += pull()
      const cell = bytes[i++], sign = bytes[i++]
      if (cell === undefined || sign === undefined || log.length > LONGEST) return null
      log.push({ at, cell, digit: sign & 15, ...(sign & 16 ? { hint: true } : {}) })
    }
    return { id: idOf(hex), mode, hints, noted: Boolean(head & 4), log }
  } catch { return null }
}
/**
 * Game and run in one text, as long as a saved game may be. Where there is no room for all, the oldest undo steps go first, then the
 * run, never the position. A save without a run can be finished but not ranked.
 */
export function joinRun(game: string, run: Run | null): string {
  if (!run) return game
  const tail = `~${packRun(run)}`, room = ROOM - tail.length, saved = game.length > room ? peek(game) : null, short = saved ? pack(saved, room) : game
  return short.length > room ? game : short + tail
}
export function splitRun(text: string): { game: string; run: Run | null } {
  const at = text.indexOf('~')
  return at < 0 ? { game: text, run: null } : { game: text.slice(0, at), run: unpackRun(text.slice(at + 1)) }
}
