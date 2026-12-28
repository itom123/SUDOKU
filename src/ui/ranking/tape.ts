/**
 * How a tape is drawn: 144 marks, one for each board in the order of the ring. What its signs mean stands in
 * worker/src/ranking-wire.ts, where the server writes them.
 */
import { readTape } from '../../../worker/src/ranking-wire.ts'
import { LEVEL_COUNT, STAGE_COUNT } from '../../game/campaign.ts'
import type { Mode } from '../../game/score.ts'

export const BOARDS = LEVEL_COUNT * STAGE_COUNT
export const STRONGEST = 9
export const EMPTY = '0'.repeat(BOARDS)

/**
 * Where the marks stand, in pixels of the screen and not of the page. So every edge falls on a pixel and the tape is sharp on
 * every screen: the marks are all of one width and one distance, and what is left over goes between the levels.
 */
export interface Grid {
  /** Pixels of the screen for one of the page. */
  dpr: number
  /** Width of the tape, from one mark to the next, and of a mark. */
  width: number
  pitch: number
  bar: number
  /** The left edge of each mark. */
  at: readonly number[]
  /** How wide the dot of a board is that is not done, and how wide in the levels that nobody has reached. */
  dot: number
  far: number
  /** So many levels have been reached. */
  reached: number
}
/** In the levels that somebody has reached the marks stand at most so many times further apart than in those behind, and never more than so many pixels of the page. */
const WIDER = 2.5, WIDEST = 14
/**
 * `width` in pixels of the page. In the first weeks of a ranking all marks stand in the first levels. The levels behind the last
 * one that anybody has `reached` hold nothing but dots, so they move together and leave room to the others. With each level
 * that is reached they spread again, until all 144 stand alike. The gaps between the levels are all of one width, whatever stands
 * beside them.
 */
export function gridFor(width: number, dpr: number, reached = LEVEL_COUNT): Grid {
  const all = Math.max(BOARDS * 2, Math.floor(width * dpr + 0.01)), beyond = LEVEL_COUNT - reached, raster = rasterOf({ dpr })
  function lay(pitch: number, rest: number) {
    const bar = pitch - Math.max(1, Math.round(pitch * 0.3)), dot = Math.min(bar, raster), far = beyond ? Math.min(dot, Math.max(1, Math.floor(rest * 0.6))) : dot
    const wide = (STAGE_COUNT - 1) * pitch + bar, narrow = (STAGE_COUNT - 1) * rest + far
    return { pitch, rest, bar, dot, far, wide, narrow, gap: (all - reached * wide - beyond * narrow) / (LEVEL_COUNT - 1) }
  }
  // A level takes the room of its marks and of one more, which is the gap behind it.
  const even = Math.max(2, Math.floor(all / (BOARDS + LEVEL_COUNT - 1)))
  let best = lay(even, even)
  for (let pitch = beyond ? Math.min(Math.floor(even * WIDER), Math.round(WIDEST * dpr)) : 0, found = false; pitch > even && !found; pitch--)
    for (let rest = even; rest >= Math.max(2, pitch / WIDER) && !found; rest--) { const one = lay(pitch, rest); if (one.gap >= pitch) { best = one; found = true } }
  let x = 0
  const at = Array.from({ length: LEVEL_COUNT }, (_, level) => {
    const from = Math.round(x), step = level < reached ? best.pitch : best.rest
    x += (level < reached ? best.wide : best.narrow) + best.gap
    return Array.from({ length: STAGE_COUNT }, (_, i) => from + i * step)
  }).flat()
  return { dpr, width: all, pitch: best.pitch, bar: best.bar, at, dot: best.dot, far: best.far, reached }
}
/** The last level in which one of these tapes has a mark; at least the first. */
export const reachedBy = (tapes: readonly string[]): number => Math.max(1, ...tapes.map(tape => Math.floor(readTape(tape).findLastIndex(mark => mark !== null) / STAGE_COUNT) + 1))

/** The room over a tape, for rank, name and score. They stand 16 under the tape of the row above and 4 over the highest mark of their own, so that the eye takes them for the head of what lies below them. */
export const WORDS = 40
/** Heights in pixels of the page: of a row, of its tape, and of the leader's tape, which is twice as high. All end on a pixel of the screen. */
export interface Fit { row: number; tape: number; lead: number }
/**
 * The heights with which a list so high ends after a whole row, so that no name is cut by its edge: near the usual one, and where
 * there are only so few rows that they would leave the list half empty, higher, so that they fill it.
 */
export function fitRows(room: number, usual: number, dpr: number, count = Infinity): Fit {
  const words = WORDS * dpr, all = Math.floor(room * dpr + 0.01), wanted = Math.round(usual * dpr)
  const tallest = (rows: number): number => Math.floor((all - rows * words) / (rows + 1))
  const fill = (rows: number, tape: number): Fit => { const row = Math.floor(words + tape); return { row: row / dpr, tape: tape / dpr, lead: (tape + all - rows * row) / dpr } }
  if (count && Number.isFinite(count) && tallest(count) > wanted) return fill(count, tallest(count))
  let best = { row: Math.floor(words + wanted) / dpr, tape: wanted / dpr, lead: 2 * wanted / dpr }
  for (let rows = 1, off = wanted / 3; rows * words < all; rows++) {
    const tape = tallest(rows), by = Math.abs(tape - wanted)
    if (by < off) { off = by; best = fill(rows, tape) }
  }
  return best
}

/**
 * The marks of a tape as numbers, in pixels of the screen: the left edge, the width and the height of each, one after the other, and at the end
 * how far the base line lies under the upper edge. Two tapes differ only in these, so one can go over into the other.
 */
export type Marks = readonly number[]
/** `height` in pixels of the page. The base line is the lower edge of the tape. */
export function layTape(tape: string, grid: Grid, height: number): Marks {
  const { dpr, bar, at, reached, dot, far } = grid, all = Math.round(height * dpr), marks = readTape(tape), out: number[] = []
  at.forEach((x, i) => {
    const mark = marks[i], near = i < reached * STAGE_COUNT
    if (mark) out.push(x, near ? bar : far, Math.max(dot, Math.round(all * mark.strength / STRONGEST))); else out.push(x, near ? dot : far, dot)
  })
  out.push(all)
  return out
}
/** The same marks in a tape that is `all` pixels high: each is the same share of it. So the line stands in its new place at once, and no mark reaches over it into the words. */
export const inHeight = (marks: Marks, all: number): Marks => { const by = all / marks[3 * BOARDS]!; return by === 1 ? marks : marks.map((one, i) => (i === 3 * BOARDS ? all : i % 3 === 2 ? one * by : one)) }
/** The mode of each mark, null where nothing is done. */
export const modesOf = (tape: string): (Mode | null)[] => { const marks = readTape(tape); return Array.from({ length: BOARDS }, (_, i) => marks[i]?.mode ?? null) }

/** One path for each density, and one for the dots of the boards that are not done. */
export interface TapeDrawing { strict: string; classic: string; guided: string; none: string }
/** One dot of the half tone, in pixels of the screen. */
export const rasterOf = ({ dpr }: Pick<Grid, 'dpr'>): number => Math.max(1, Math.round(dpr))
/** Four dots side by side make a half tone of squares. A narrower mark is one column of dots: there `classic` is lines, to be stroked with dashes. */
export const isChecked = (grid: Pick<Grid, 'dpr' | 'bar'>): boolean => grid.bar >= 4 * rasterOf(grid)
export const block = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`

/** What stands between two places of a mark is no whole pixel, but its drawing is. */
export function drawMarks(marks: Marks, modes: readonly (Mode | null)[], grid: Pick<Grid, 'dpr' | 'bar'>): TapeDrawing {
  const raster = rasterOf(grid), checked = isChecked(grid), base = Math.round(marks[3 * BOARDS]!), out: TapeDrawing = { strict: '', classic: '', guided: '', none: '' }
  for (let i = 0; i < BOARDS; i++) {
    const x = Math.round(marks[3 * i]!), wide = Math.round(marks[3 * i + 1]!), tall = Math.round(marks[3 * i + 2]!), mode = modes[i], y = base - tall
    if (!mode) out.none += block(x, y, wide, tall)
    else if (mode === 'strict') out.strict += block(x, y, wide, tall)
    else if (mode === 'guided') out.guided += outline(x, y, wide, tall, raster)
    else if (checked) out.classic += block(x, y, wide, tall)
    // The column stands on the base line and ends with a dot, so that the dots of all marks lie on the same lines.
    else out.classic += `M${x + wide / 2} ${base}V${base - raster * (2 * Math.round((tall / raster - 1) / 2) + 1)}`
  }
  return out
}
/** A mark that is only its edge. A narrow one is a stem under a cap, the narrowest a column of a few dots. */
function outline(x: number, y: number, bar: number, tall: number, raster: number): string {
  if (bar < 2) return Array.from({ length: Math.ceil(tall / 4) }, (_, i) => block(x, y + i * 4, 1, 1)).join('')
  const line = Math.min(raster, Math.max(1, Math.floor(bar / 4)))
  if (bar < 4 || tall <= line) return block(x, y, bar, Math.min(line, tall)) + (tall > line ? block(x + Math.floor((bar - line) / 2), y + line, line, tall - line) : '')
  return `${block(x, y, bar, tall)}M${x + line} ${y + line}v${tall - line}h${bar - 2 * line}v${line - tall}z`
}
