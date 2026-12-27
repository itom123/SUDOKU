import { describe, expect, it } from 'vitest'
import { rng } from '../../src/engine/rng.ts'
import { GAP, clockFrom, isRunning, setPaused, setVisible, tick, timeText, type Clock } from '../../src/game/clock.ts'

/** Lets time pass with a tick every `every` ms. */
const run = (clock: Clock, ms: number, every = 1_000): Clock => {
  const end = clock.at + ms
  while (clock.at < end) clock = tick(clock, Math.min(end, clock.at + every))
  return clock
}

describe('the clock', () => {
  it('goes on from the saved time', () => {
    expect(run(clockFrom(60_000, 5_000), 90_000).elapsed).toBe(150_000)
    expect(run(clockFrom(-5, 0), 10).elapsed).toBe(10)
  })
  it('counts the same whatever the rhythm of the ticks', () => {
    for (const every of [16, 250, 999, 1_000, GAP]) expect(run(clockFrom(0, 0), 100_000, every).elapsed).toBe(100_000)
  })
  it('stands while the board is covered or out of sight', () => {
    let clock = run(clockFrom(0, 0), 10_000)
    clock = run(setPaused(clock, true, clock.at + 400), 60_000)
    expect([clock.elapsed, isRunning(clock)]).toEqual([10_400, false])
    clock = run(setVisible(clock, false, clock.at), 60_000)
    clock = run(setPaused(clock, false, clock.at), 60_000)
    expect([clock.elapsed, isRunning(clock)]).toEqual([10_400, false]) // no longer paused, but still out of sight
    clock = run(setVisible(clock, true, clock.at + 3_000), 5_000)
    expect([clock.elapsed, isRunning(clock)]).toEqual([15_400, true])
    expect(run(clockFrom(0, 0, false), 5_000).elapsed).toBe(0)
  })
  it('does not count a sleep, on whichever event it ends', () => {
    const clock = run(clockFrom(0, 0), 10_000), night = clock.at + 8 * 3_600_000
    expect(tick(clock, night).elapsed).toBe(10_000)
    expect(setPaused(clock, true, night).elapsed).toBe(10_000)
    expect(setVisible(clock, false, night).elapsed).toBe(10_000)
    expect(run(tick(clock, night), 7_000).elapsed).toBe(17_000)
    expect([tick(clock, clock.at + GAP).elapsed, tick(clock, clock.at + GAP + 1).elapsed]).toEqual([15_000, 10_000])
  })
  it('does not run backwards when the time is set back', () => {
    const clock = run(clockFrom(0, 100_000), 10_000), back = tick(clock, 20_000)
    expect(back.elapsed).toBe(10_000)
    expect(run(back, 5_000).elapsed).toBe(15_000)
  })
  it('counts exactly the time in sight and not paused, over random events', () => {
    const random = rng('clock')
    let clock = clockFrom(0, 0), sum = 0
    for (let i = 0; i < 5_000; i++) {
      const gap = random() < 0.05 ? 5_001 + random.int(1e6) : random.int(5_001), now = clock.at + gap
      if (isRunning(clock) && gap <= GAP) sum += gap
      const luck = random()
      clock = luck < 0.1 ? setPaused(clock, !clock.paused, now) : luck < 0.2 ? setVisible(clock, !clock.visible, now) : tick(clock, now)
      expect(clock.elapsed).toBe(sum)
    }
  })
  it('is written as people read it', () => {
    expect([0, 999, 1_000, 75_000, 600_000, 3_599_999, 3_600_000, 3_675_000, 36_000_000, -5].map(timeText)).toEqual(['0:00', '0:00', '0:01', '1:15', '10:00', '59:59', '1:00:00', '1:01:15', '10:00:00', '0:00'])
  })
})
