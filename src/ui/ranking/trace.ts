/** How the run of a day is drawn, in pixels of the screen. */
import type { Trace } from '../../net/ranking.ts'
import { block } from './tape.ts'

/** The line of a day is two pars long, with par in the middle. What came later has run off the paper. */
export const PARS = 2
/** So many dots of the ground stand for one par. */
const DOTS = 100
/** The last digit stands so high; the rest is left to the slips. */
export const HIGH = 0.75

export interface TraceDrawing {
  /** Ticks as blocks, and the same ticks as lines, for the lighter tones. */
  bars: string
  lines: string
  slips: string
  /** The time that is left, in hundredths of par, and the height of par itself. */
  ground: string
  par: string
  /** The same run as one shape: what had been written at each moment. */
  under: string
}
/** `bar`: the width of a tick, `raster`: of a dot. `tall` is what a slip is high. */
export function drawTrace(trace: Trace, par: number, width: number, tall: number, bar: number, raster: number): TraceDrawing {
  const out: TraceDrawing = { bars: '', lines: '', slips: '', ground: '', par: '', under: '' }, count = Math.max(1, trace.filter(([, kind]) => !kind).length)
  const at = (seconds: number) => Math.round(seconds / (par * PARS) * width)
  let done = 0, reached = 0
  for (const [seconds, kind] of trace) {
    const x = at(seconds)
    if (!kind) done++
    if (x + bar > width) continue
    if (kind) { out.slips += block(x, 0, bar, tall); continue }
    // The ticks rise with the board: the first digit is the lowest, the last the highest.
    const high = Math.max(raster, Math.round(tall * HIGH * done / count))
    out.bars += block(x, tall - high, bar, high)
    out.lines += `M${x + bar / 2} ${tall}V${tall - raster * (2 * Math.round((high / raster - 1) / 2) + 1)}`
    out.under += `${out.under ? 'H' : 'M'}${x}${out.under ? '' : ` ${tall}`}V${tall - high}`
    reached = x + bar
  }
  if (out.under) out.under += `H${reached}V${tall}z`
  const end = at(trace.at(-1)?.[0] ?? 0)
  for (let i = 0; i < DOTS * PARS; i++) { const x = Math.round(i / (DOTS * PARS) * width); if (x > end + bar || !trace.length) out.ground += block(x, tall - raster, raster, raster) }
  for (let y = tall - raster; y >= 0; y -= 4 * raster) out.par += block(Math.round(width / PARS), y, raster, raster)
  return out
}
