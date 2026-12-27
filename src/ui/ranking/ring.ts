/** A tape bent into the ring of the instrument: the marks of one player outside, those of another inside. */
import { STAGES } from '../../data/boards.ts'
import { BASE, type MarkState, type RingMark } from '../instrument/ring.ts'
import { readTape } from '../../../worker/src/ranking-wire.ts'
import { STRONGEST } from './tape.ts'

/** The instrument knows no modes. Its solid mark stands for strict, its outline for guided, and the one in colour is given the half tone here. */
const STATES = { strict: 'done', classic: 'started', guided: 'open' } as const satisfies Record<string, MarkState>
export function ringOf(tape: string): RingMark[] {
  const marks = readTape(tape)
  return STAGES.map(({ id, level }, i) => { const mark = marks[i]; return { id, group: level, length: mark ? mark.strength / STRONGEST : 0, state: mark ? STATES[mark.mode] : 'locked' } })
}

/** The inner ring stands on the base line of the outer one and is drawn at the same scale, towards the hub. So the hub must end at 158. */
const FOOT = BASE - 13, LEAST = 6, MOST = 74
const round = (v: number) => Math.round(v * 100) / 100
const point = (r: number, at: number) => `${round(Math.sin(at * Math.PI / 180) * r)} ${round(-Math.cos(at * Math.PI / 180) * r)}`
export function innerRing(tape: string, step: number): Record<MarkState, string> {
  const out: Record<MarkState, string> = { locked: '', open: '', started: '', done: '', clean: '' }, half = step * 0.32
  ringOf(tape).forEach(({ length, state }, i) => {
    const at = i * step, end = FOOT - LEAST - (MOST - LEAST) * length
    out[state] += `M${point(FOOT, at - half)}L${point(end, at - half)}L${point(end, at + half)}L${point(FOOT, at + half)}Z`
  })
  return out
}

/** On how many boards each of two players stands above the other. A board that only one has finished is his. */
export function lead(mine: string, theirs: string): { mine: number; theirs: number } {
  const a = readTape(mine), b = readTape(theirs), out = { mine: 0, theirs: 0 }
  STAGES.forEach((_, i) => { const by = (a[i]?.strength ?? 0) - (b[i]?.strength ?? 0); if (by > 0) out.mine++; else if (by < 0) out.theirs++ })
  return out
}
