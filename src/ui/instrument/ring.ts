/** The drawing of the ring. Angles in degrees, clockwise from the top; lengths in units of a phone 390 wide. */
import type { Zone } from '../level/zone.ts'

const round = (v: number) => Math.round(v * 100) / 100
const point = (r: number, at: number): string => { const turn = at * Math.PI / 180; return `${round(Math.sin(turn) * r)} ${round(-Math.cos(turn) * r)}` }
export const ray = (from: number, to: number, at: number): string => `M${point(from, at)}L${point(to, at)}`
const bar = (from: number, to: number, at: number, half: number): string => `M${point(from, at - half)}L${point(to, at - half)}L${point(to, at + half)}L${point(from, at + half)}Z`

export type MarkState = 'locked' | 'open' | 'started' | 'done' | 'clean'
/** One mark of the ring: a board, a day, a lesson. */
export interface RingMark {
  id: string
  /** Marks of one group stand between two long ticks: a level, a week, a family. */
  group: number
  /** 0 to 1: how long the mark is. */
  length: number
  state: MarkState
  /** The colour it has while it is under way: that of its own level, whatever stands under the needle. */
  zone?: Zone
}

export const HUB = 204, BASE = 256, SHORT = 12, LONG = 86
/**
 * How far two marks stand apart. 144 of them close the ring. Fewer stand up to 6 degrees apart on a phone, where only the top is
 * seen, and leave it open; where the `whole` ring is seen, any number closes it.
 */
export const stepFor = (count: number, whole = false): number => (whole ? 360 / Math.max(1, count) : Math.max(2.5, Math.min(6, 360 / Math.max(1, count))))
/** Half the width of a mark. Marks that stand further apart than on a phone do not grow into blocks. */
export const halfOf = (step: number): number => Math.min(1.92, step * 0.32)
export const reach = (mark: RingMark): number => BASE + SHORT + (LONG - SHORT) * mark.length

/** Marks as paths, those of one kind in one path. */
export interface MarkPaths {
  locked: string; open: string; started: string; done: string; caps: string; ticks: string
  /** The marks under way once more, one path for each colour. */
  zones: { zone?: Zone; d: string }[]
}
export interface RingDrawing extends MarkPaths { groups: { group: number; at: number }[] }

/** A mark in its place: its angle, half its width, and before the first one of a group how far away the long tick stands. */
export interface Placed { mark: RingMark; at: number; half: number; lead: number }
export const placed = (marks: readonly RingMark[], step: number): Placed[] =>
  marks.map((mark, i) => ({ mark, at: i * step, half: halfOf(step), lead: mark.group === marks[i - 1]?.group ? 0 : step / 2 }))
/** Marks on their way, by their place in the list: how far each has come out of the ring, and how far its ink has risen since it was in the state `was`; 0 to 1. */
export interface Growth { out?(i: number): number; ink?(i: number): number; was?(i: number): MarkState | undefined }
export function drawMarks(all: readonly Placed[], { out, ink, was }: Growth = {}): MarkPaths {
  const drawn: MarkPaths = { locked: '', open: '', started: '', done: '', caps: '', ticks: '', zones: [] }
  all.forEach(({ mark, at, half, lead }, i) => {
    const grown = out?.(i) ?? 1, risen = ink?.(i) ?? 1
    if (grown <= 0) return
    const end = BASE + (reach(mark) - BASE) * grown, before = risen < 1 ? was?.(i) : undefined, state = before ?? mark.state, body = bar(BASE, end, at, half)
    drawn[state === 'clean' ? 'done' : state] += body
    if (state === 'started') {
      const same = drawn.zones.find(({ zone }) => zone === mark.zone)
      if (same) same.d += body; else drawn.zones.push({ zone: mark.zone, d: body })
    }
    if (before && risen > 0) drawn.done += bar(BASE, BASE + (end - BASE) * risen, at, half)
    if (state === 'clean' && grown >= 1) drawn.caps += `M${point(end + 5, at - half)}L${point(end + 5, at + half)}`
    drawn.ticks += ray(BASE - 10, BASE - 5, at)
    if (lead) drawn.ticks += ray(BASE - 10, BASE - 26, at - lead)
  })
  return drawn
}
/** Each group with the middle of its marks. */
export const groupsOf = (marks: readonly RingMark[], step: number): RingDrawing['groups'] => marks.flatMap(({ group }, i) =>
  (group === marks[i - 1]?.group ? [] : [{ group, at: (i + (marks.filter(mark => mark.group === group).length - 1) / 2) * step }]))
export const drawRing = (marks: readonly RingMark[], step: number): RingDrawing => ({ ...drawMarks(placed(marks, step)), groups: groupsOf(marks, step) })
/** Over an end the ring follows the finger by so much of its way. */
const SLACK = 0.4
const past = (angle: number, end: number, share: number): number => (angle < 0 ? angle * share : angle > end ? end + (angle - end) * share : angle)
/** Where a ring with ends, 0 and `end`, stands when a finger pulls it on from `turn`. The whole pull counts and not its steps, so a slow one leads as far as a quick one. */
export const pullOn = (turn: number, by: number, end: number): number => past(past(turn, end, 1 / SLACK) + by, end, SLACK)
/** The same direction, written so that the ring takes the short way. */
export const shortWay = (from: number, to: number): number => from + ((((to - from) % 360) + 540) % 360) - 180
