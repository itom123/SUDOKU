/**
 * What there is to win, as vessels full of dots: the picture of a ranking in which nobody else stands. For the campaign it is the ring of
 * the front page laid out flat, with every board as long as it is hard; for a day it is the run at par.
 */
import { STAGES } from '../../data/boards.ts'
import { LEVEL_COUNT, STAGE_COUNT } from '../../game/campaign.ts'
import { LONG, SHORT } from '../instrument/ring.ts'
import { readTape } from '../../../worker/src/ranking-wire.ts'
import { STRONGEST, type Grid } from './tape.ts'
import { HIGH, PARS } from './trace.ts'

/** `edge` is a line of the width of a dot, drawn on the inner side of the shape. */
export interface Vessels { dots: string; edge: string }

const work = STAGES.map(({ effort }) => Math.log(effort)), least = Math.min(...work), most = Math.max(...work)
/** How long each of the 144 marks is, as a share of the longest. */
export const LENGTHS: readonly number[] = work.map(one => (SHORT + (LONG - SHORT) * (one - least) / (most - least || 1)) / LONG)

/** Stairs from left to right that stand on the lower edge: where each step begins, and how high it is. */
function stairs(steps: readonly (readonly [x: number, high: number])[], end: number, base: number, line: number): Vessels {
  const half = line / 2
  let dots = `M${steps[0]![0]} ${base}`, edge = `M${steps[0]![0] + half} ${base - half}`
  steps.forEach(([x, high], i) => {
    dots += `V${base - high}H${steps[i + 1]?.[0] ?? end}`
    // The upright of a step belongs to the higher side.
    const before = steps[i - 1]?.[1]
    if (before !== undefined) edge += `H${high >= before ? x + half : x - half}`
    edge += `V${base - high + half}`
  })
  return { dots: `${dots}V${base}z`, edge: `${edge}H${end - half}V${base - half}z` }
}
const together = (all: readonly Vessels[]): Vessels => ({ dots: all.map(one => one.dots).join(''), edge: all.map(one => one.edge).join('') })

/** Twelve vessels, one for each level. `tall` in pixels of the screen. */
export function drawLevels(grid: Pick<Grid, 'at' | 'bar'>, tall: number, line: number): Vessels {
  return together(Array.from({ length: LEVEL_COUNT }, (_, level) => {
    const first = level * STAGE_COUNT, boards = Array.from({ length: STAGE_COUNT }, (_, i) => first + i)
    return stairs(boards.map(i => [grid.at[i]!, Math.round(tall * LENGTHS[i]!)] as const), grid.at[first + STAGE_COUNT - 1]! + grid.bar, tall, line)
  }))
}
/** How far each board is filled: a share of the longest mark. 0 where nothing is done. */
export const layInk = (tape: string): readonly number[] => { const marks = readTape(tape); return LENGTHS.map((long, i) => long * (marks[i]?.strength ?? 0) / STRONGEST) }
/** The ink in the vessels. The columns of one level stand side by side without a gap, like the ink of any vessel. */
export const drawInk = (ink: readonly number[], grid: Pick<Grid, 'at' | 'bar'>, tall: number): string => ink.map((share, i) => {
  const high = Math.round(tall * share), from = grid.at[i]!
  return high ? `M${from} ${tall}v${-high}H${i % STAGE_COUNT === STAGE_COUNT - 1 ? from + grid.bar : grid.at[i + 1]}V${tall}z` : ''
}).join('')
/** The run at par: every digit in its turn, and with the last one par is reached. */
export function drawPace(count: number, width: number, tall: number, line: number): Vessels {
  const digits = Math.max(1, count), end = Math.round(width / PARS)
  return stairs(Array.from({ length: digits }, (_, i) => [Math.round(end * i / digits), Math.round(tall * HIGH * (i + 1) / digits)] as const), end, tall, line)
}
