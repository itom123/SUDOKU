/**
 * The clock of a board. It counts only while the board can be seen and is not paused. It has no timer of its own: the page
 * calls `tick` about once a second, and every other function with the time of the event.
 */

export interface Clock {
  /** Ms played so far. */
  readonly elapsed: number
  /** The last time the clock was looked at. */
  readonly at: number
  readonly visible: boolean
  readonly paused: boolean
}
/** A longer gap between two ticks is no play: the computer slept, or the page stood still. */
export const GAP = 5_000

export const clockFrom = (elapsed: number, now: number, visible = true): Clock => ({ elapsed: Math.max(0, elapsed), at: now, visible, paused: false })
export const isRunning = (clock: Clock): boolean => clock.visible && !clock.paused
export function tick(clock: Clock, now: number): Clock {
  const gap = now - clock.at
  return { ...clock, at: now, elapsed: clock.elapsed + (isRunning(clock) && gap > 0 && gap <= GAP ? gap : 0) }
}
export const setVisible = (clock: Clock, visible: boolean, now: number): Clock => ({ ...tick(clock, now), visible })
export const setPaused = (clock: Clock, paused: boolean, now: number): Clock => ({ ...tick(clock, now), paused })

/** 75000 -> "1:15", 3675000 -> "1:01:15". */
export function timeText(ms: number): string {
  const all = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(all / 3600), m = Math.floor(all / 60) % 60, s = two(all % 60)
  return h ? `${h}:${two(m)}:${s}` : `${m}:${s}`
}
