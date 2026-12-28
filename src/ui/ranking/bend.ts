/** A tape that bends into the ring of the instrument. Lengths are those of the ring, from its middle. */
import { BASE, LONG, SHORT, halfOf, type MarkState, type RingMark } from '../instrument/ring.ts'
import { BOARDS, type Marks } from './tape.ts'

/** The marks, and the strip of paper on which they are printed. It is as high as the highest of them, and covers what the tape passes, as every row of the list does. */
export type Bent = Record<MarkState | 'paper', string>
const RIGHT = Math.PI / 180, RIM = 2
const round = (v: number) => Math.round(v * 100) / 100
/**
 * `flat`: the tape as it stands in the list, `at`: the mark that comes under the needle, `way`: how far it has come, 0 to 1. The line on which
 * the marks stand is a circle whose radius comes from infinity: so it bends, and does not only change its place.
 */
export function bendTape(flat: Marks, marks: readonly RingMark[], at: number, step: number, way: number): Bent {
  const out: Bent = { locked: '', open: '', started: '', done: '', clean: '', paper: '' }, half = Math.sin(halfOf(step) * RIGHT)
  const go = (from: number, to: number) => from + (to - from) * way, middle = (i: number) => flat[3 * i]! + flat[3 * i + 1]! / 2
  const needle = middle(at), x0 = go(needle, 0), y0 = go(flat[3 * BOARDS]!, -BASE), bent = way / BASE
  const top = go(flat.reduce((most, one, i) => (i % 3 === 2 && one > most ? one : most), 0), LONG) + RIM, lower: string[] = [], upper: string[] = []
  marks.forEach(({ length, state }, i) => {
    const along = go(middle(i) - needle, (i - at) * step * RIGHT * BASE), turn = along * bent, sin = Math.sin(turn), cos = Math.cos(turn)
    const x = x0 + (bent ? sin / bent : along), y = y0 + (bent ? (1 - cos) / bent : 0)
    const long = SHORT + (LONG - SHORT) * length, high = go(flat[3 * i + 2]!, long), foot = go(flat[3 * i + 1]! / 2, BASE * half), head = go(flat[3 * i + 1]! / 2, (BASE + long) * half)
    const corner = (side: number, up: number) => `${round(x + side * cos + up * sin)} ${round(y + side * sin - up * cos)}`
    out[state] += `M${corner(-foot, 0)}L${corner(-head, high)}L${corner(head, high)}L${corner(foot, 0)}Z`
    const side = i ? foot : -foot
    lower.push(corner(side, 0)); upper.push(corner(side, top))
  })
  out.paper = `M${lower.join('L')}L${upper.reverse().join('L')}Z`
  return out
}
/** The marks of a tape in a drawing, as pixels of the window. */
export function marksIn(drawing: Element, marks: Marks, dpr: number): Marks {
  const { left, top } = drawing.getBoundingClientRect()
  return marks.map((one, i) => one / dpr + (i === 3 * BOARDS ? top : i % 3 ? 0 : left))
}
