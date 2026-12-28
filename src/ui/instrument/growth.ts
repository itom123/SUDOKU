/** What a script draws itself, because a style sheet cannot: when each mark of a ring has its turn, by which curve, and by which clock. */
import { curveOf } from '../motion/still.ts'

/** How a change goes over the marks that are seen: from the needle to both sides, or round the ring to the right or to the left, as the days go on or back. */
export type Front = 'both' | 'right' | 'left'
/** The turn of a mark, from 0 for the first to 1 for the last. `at`: its angle from the needle. `sight`: how far to either side marks are seen. */
export function turnOf(at: number, sight: number, front: Front): number {
  const from = ((at % 360) + 540) % 360 - 180, way = front === 'both' ? Math.abs(from) / sight : (sight + (front === 'right' ? from : -from)) / (2 * sight)
  return Math.min(1, Math.max(0, way))
}
/** How much is done after `t` ms of something that waits first and then takes `ms`, 0 to 1. */
export const shareOf = (t: number, wait: number, ms: number): number => Math.min(1, Math.max(0, (t - wait) / ms))

type Curve = 'ease' | 'ease-in' | 'ease-out'
const curves = new Map<string, readonly number[]>(), POINTS = 64
/** A curve of tokens.css in numbers. The browser itself reads it, so it is written in one place only. */
export function easeOf(name: Curve): (share: number) => number {
  const written = curveOf(name)
  let points = curves.get(written)
  if (!points) {
    const effect = new KeyframeEffect(null, null, { duration: POINTS, easing: written, fill: 'both' }), clock = new Animation(effect)
    points = Array.from({ length: POINTS + 1 }, (_, i) => { clock.currentTime = i; return effect.getComputedTiming().progress ?? i / POINTS })
    clock.cancel()
    curves.set(written, points)
  }
  const curve = points
  return share => { const at = share * POINTS, i = Math.min(POINTS - 1, Math.floor(at)); return curve[i]! + (curve[i + 1]! - curve[i]!) * (at - i) }
}

/** When something that goes by this curve has come so far: the share of its time, for a share of its way. */
export function whenOf(name: Curve, way: number): number {
  const curve = easeOf(name)
  let from = 0, to = 1
  for (let i = 0; i < 12; i++) { const half = (from + to) / 2; if (curve(half) < way) from = half; else to = half }
  return to
}

/**
 * Draws for `ms`, once in every frame. The time is that of an animation without keyframes: whoever holds, slows or looks at the
 * animations of the page has this one among them. What it gives back ends it early.
 */
export function run(host: Element, ms: number, draw: (t: number) => void, done: () => void): () => void {
  const clock = host.animate(null, { duration: ms })
  let frame = 0
  const stop = () => { cancelAnimationFrame(frame); clock.cancel() }
  const next = () => {
    if (clock.playState === 'finished') { stop(); done(); return }
    // Chromium rounds the time of the page and not the one at which a movement starts. So its first frame can stand a hair before zero.
    draw(Math.max(0, Number(clock.currentTime ?? 0)))
    frame = requestAnimationFrame(next)
  }
  draw(0)
  frame = requestAnimationFrame(next)
  return stop
}
