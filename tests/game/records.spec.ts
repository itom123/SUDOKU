import { describe, expect, it } from 'vitest'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { dailyId, dayId, stageId } from '../../src/game/campaign.ts'
import {
  addFinish, dateHere, dayAfter, daysInTime, daysPlayed, levelTotals, mergeRecord, mergeRecords, sameRecord, streakOf, totalsOf, type Records, type StageRecord,
} from '../../src/game/records.ts'

const HOUR = 3_600_000, DAY = 24 * HOUR
const record = (stage: string, more: Partial<StageRecord> = {}): StageRecord => ({ stage, first: 1_000, best: 60_000, clean: false, plays: 1, ...more })
const mapOf = (...list: StageRecord[]): Records => new Map(list.map(r => [r.stage, r]))
/** Few different values, so that equal ones meet often. */
const random = (next: Rng, stage: string): StageRecord => record(stage, { first: next.int(5) * 1_000, best: next.int(5) * 1_000, clean: next() < 0.4, plays: next.int(4), ...(next() < 0.6 && { hints: next.int(3) }) })
const some = (next: Rng): Records => mapOf(...Array.from({ length: next.int(8) }, () => random(next, stageId(1, 1 + next.int(5)))))
const plain = (records: Records) => Object.fromEntries([...records].sort(([a], [b]) => (a < b ? -1 : 1)))

describe('merging', () => {
  it('takes the first finish, the best time, the clean one and the most plays', () => {
    expect(mergeRecord(record('1-1', { first: 5, best: 9, plays: 3 }), record('1-1', { first: 7, best: 4, clean: true, plays: 2 })))
      .toEqual({ stage: '1-1', first: 5, best: 4, clean: true, plays: 3 })
  })
  it('takes the fewest hints that anybody knows of', () => {
    const hintsOf = (a?: number, b?: number) => mergeRecord(record('1-1', a === undefined ? {} : { hints: a }), record('1-1', b === undefined ? {} : { hints: b })).hints
    expect([hintsOf(4, 2), hintsOf(0, 7), hintsOf(3), hintsOf(undefined, 3), hintsOf()]).toEqual([2, 0, 3, 3, undefined])
    expect(sameRecord(record('1-1', { hints: 1 }), record('1-1'))).toBe(false)
    // JSON knows no undefined, so the field is not there at all
    expect(Object.keys(mergeRecord(record('1-1'), record('1-1')))).not.toContain('hints')
  })
  it('of one board may be done in any order, in any grouping and any number of times', () => {
    const next = rng('merge one')
    for (let i = 0; i < 20_000; i++) {
      const [a, b, c] = [random(next, '1-1'), random(next, '1-1'), random(next, '1-1')]
      expect(sameRecord(mergeRecord(a, b), mergeRecord(b, a))).toBe(true)
      expect(sameRecord(mergeRecord(mergeRecord(a, b), c), mergeRecord(a, mergeRecord(b, c)))).toBe(true)
      expect(sameRecord(mergeRecord(a, a), a)).toBe(true)
      expect(sameRecord(mergeRecord(mergeRecord(a, b), b), mergeRecord(a, b))).toBe(true)
    }
  })
  it('of whole collections as well', () => {
    const next = rng('merge all')
    for (let i = 0; i < 2_000; i++) {
      const [a, b, c] = [some(next), some(next), some(next)], join = (x: Records, y: Records) => mergeRecords(x, y.values())
      expect(plain(join(a, b))).toEqual(plain(join(b, a)))
      expect(plain(join(join(a, b), c))).toEqual(plain(join(a, join(b, c))))
      expect(join(a, a)).toBe(a)
      const both = join(a, b)
      expect(join(both, b)).toBe(both)
      expect(join(both, a)).toBe(both)
    }
  })
  it('leaves what it was given alone', () => {
    const mine = mapOf(record('1-1')), text = JSON.stringify([...mine])
    mergeRecords(mine, [record('1-1', { best: 1 }), record('1-2')])
    expect(JSON.stringify([...mine])).toBe(text)
  })
})

describe('a finished board', () => {
  it('is new, better or neither, and opens what it opens', () => {
    const one = addFinish(new Map(), { stage: '1-1', elapsed: 90_000.4, clean: false }, 5_000)
    expect([one.record, one.firstTime, one.best, one.opened]).toEqual([record('1-1', { first: 5_000, best: 90_000 }), true, true, []])
    const slow = addFinish(one.records, { stage: '1-1', elapsed: 95_000, clean: true }, 9_000)
    expect([slow.record, slow.firstTime, slow.best]).toEqual([record('1-1', { first: 5_000, best: 90_000, clean: true, plays: 2 }), false, false])
    const fast = addFinish(slow.records, { stage: '1-1', elapsed: 80_000, clean: false }, 12_000)
    expect([fast.record, fast.best]).toEqual([record('1-1', { first: 5_000, best: 80_000, clean: true, plays: 3 }), true])
    expect(addFinish(fast.records, { stage: '1-1', elapsed: 80_000, clean: false }, 13_000).best).toBe(false) // as fast as before is no new best
    expect(one.records.get('1-1')!.plays).toBe(1)
  })
  it('remembers how many hints there were, if that is known', () => {
    const one = addFinish(new Map(), { stage: '1-1', elapsed: 9, clean: false, hints: 3 }, 5), two = addFinish(one.records, { stage: '1-1', elapsed: 9, clean: false }, 6), three = addFinish(two.records, { stage: '1-1', elapsed: 9, clean: false, hints: 1 }, 7)
    expect([one, two, three].map(({ record }) => record.hints)).toEqual([3, 3, 1])
  })
  it('names the levels it has opened', () => {
    const five = mapOf(...[1, 2, 3, 4, 5].map(stage => record(stageId(1, stage))))
    expect(addFinish(five, { stage: '1-9', elapsed: 1, clean: true }, 1).opened).toEqual([2])
    expect(addFinish(five, { stage: '8-1', elapsed: 1, clean: true }, 1).opened).toEqual([8])
    expect(addFinish(five, { stage: '1-5', elapsed: 1, clean: true }, 1).opened).toEqual([])
    expect(addFinish(five, { stage: 'd-2026-12-27', elapsed: 1, clean: true }, 1).opened).toEqual([])
  })
})

describe('figures', () => {
  const noon = new Date(2026, 11, 27, 12).getTime()
  const records = mapOf(
    record('1-1', { best: 60_000, clean: true, first: noon }), record('1-2', { best: 120_001, first: noon + HOUR }), record('4-1', { best: 30_000, clean: true, first: noon + DAY }),
    record('d-2026-12-28', { best: 10_000, first: noon + DAY }),
  )
  it('count the campaign, the daily boards, the time and the days', () => {
    expect(totalsOf(records, [{ elapsed: 5_000 }, { elapsed: 1 }])).toEqual({ done: 3, clean: 2, daily: 1, time: 225_002, days: 2 })
    expect(totalsOf(new Map())).toEqual({ done: 0, clean: 0, daily: 0, time: 0, days: 0 })
  })
  it('count a day once, however many of its boards were finished', () => {
    const more = mergeRecords(records, [record(dayId('2026-12-27', 5)), record(dayId('2026-12-27', 6)), record(dayId('2026-12-21', 12))])
    expect([...daysPlayed(more)].sort()).toEqual(['2026-12-21', '2026-12-27', '2026-12-28'])
    expect(totalsOf(more)).toMatchObject({ done: 3, daily: 3 })
  })
  it('give best and average for a level', () => {
    expect(levelTotals(records, 1)).toEqual({ done: 2, clean: 1, complete: false, best: 60_000, average: 90_001 })
    expect(levelTotals(records, 2)).toEqual({ done: 0, clean: 0, complete: false, best: null, average: null })
    expect(levelTotals(mapOf(...Array.from({ length: 12 }, (_, i) => record(stageId(12, i + 1)))), 12).complete).toBe(true)
  })
})

describe('days', () => {
  it('are those of the player', () => {
    expect(dateHere(new Date(2026, 11, 27, 0, 0))).toBe('2026-12-27')
    expect(dateHere(new Date(2026, 11, 27, 23, 59, 59))).toBe('2026-12-27')
    expect(dateHere(new Date(2027, 0, 1).getTime())).toBe('2027-01-01')
  })
  it('follow each other over months, leap years and changes of the clocks', () => {
    expect([dayAfter('2026-12-31'), dayAfter('2028-02-28'), dayAfter('2027-02-28'), dayAfter('2027-01-01', -1)]).toEqual(['2027-01-01', '2028-02-29', '2027-03-01', '2026-12-31'])
    let day = '2026-12-21'
    const seen = new Set<string>()
    for (let i = 0; i < 1_500; i++) { seen.add(day); day = dayAfter(day) }
    expect([seen.size, day]).toEqual([1_500, '2031-01-29'])
  })
})

describe('the streak', () => {
  /** Daily boards, each finished at noon UTC of its day unless `late` says otherwise. */
  const played = (days: string[], late = 0): Records => mapOf(...days.map(day => record(dailyId(day), { first: Date.parse(`${day}T12:00:00Z`) + late })))
  const today = '2027-01-02'
  it('counts back from today', () => {
    expect(streakOf(played(['2026-12-31', '2027-01-01', '2027-01-02']), today)).toEqual({ now: 3, longest: 3, today: true })
  })
  it('stands as long as today is still open, and ends with a missed day', () => {
    expect(streakOf(played(['2026-12-31', '2027-01-01']), today)).toEqual({ now: 2, longest: 2, today: false })
    expect(streakOf(played(['2026-12-30', '2026-12-31']), today)).toEqual({ now: 0, longest: 2, today: false })
    expect(streakOf(new Map(), today)).toEqual({ now: 0, longest: 0, today: false })
  })
  it('remembers the longest', () => {
    expect(streakOf(played(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2027-01-01', '2027-01-02']), today)).toEqual({ now: 2, longest: 4, today: true })
  })
  it('goes on with any rung', () => {
    const at = (date: string, rung: number) => record(dayId(date, rung), { first: Date.parse(`${date}T12:00:00Z`) })
    expect(streakOf(mapOf(at('2026-12-31', 4), at('2027-01-01', 5), at('2027-01-01', 9), at('2027-01-02', 12)), today)).toEqual({ now: 3, longest: 3, today: true })
  })
  it('does not see the campaign, and a board from the archive mends nothing', () => {
    expect(streakOf(mergeRecords(played(['2027-01-02']), [record('1-1')]), today).now).toBe(1)
    const mended = mergeRecords(played(['2026-12-31', '2027-01-02']), played(['2027-01-01'], 2 * DAY).values())
    expect(streakOf(mended, today)).toEqual({ now: 1, longest: 1, today: true })
  })
  it('survives a journey: a day counts while it is that day anywhere on Earth', () => {
    const day = '2027-01-01', start = Date.parse(`${day}T00:00:00Z`)
    for (const [first, counts] of [[start - 14 * HOUR, true], [start + 36 * HOUR - 1, true], [start + 36 * HOUR, false]] as const)
      expect(daysInTime(mapOf(record(dailyId(day), { first }))).has(day)).toBe(counts)
    // Tomorrow's board was finished in Seoul, then the plane landed in London, where it is still today
    expect(streakOf(played(['2027-01-01', '2027-01-02', '2027-01-03']), today)).toEqual({ now: 2, longest: 3, today: true })
  })
})
