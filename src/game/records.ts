/** Finished boards: how they are merged, and what can be read from them. */
import type { StageRecord } from '../../worker/src/wire.ts'
import { STAGE_COUNT, dateOf, isLevelOpen, openLevels, placeOf } from './campaign.ts'

export type { StageRecord } from '../../worker/src/wire.ts'
export type Records = ReadonlyMap<string, StageRecord>

/** Two records of one board. The order and the number of merges make no difference, so no device can lose a result. */
export function mergeRecord(a: StageRecord, b: StageRecord): StageRecord {
  const hints = Math.min(a.hints ?? Infinity, b.hints ?? Infinity)
  return { stage: a.stage, first: Math.min(a.first, b.first), best: Math.min(a.best, b.best), clean: a.clean || b.clean, plays: Math.max(a.plays, b.plays), ...(hints < Infinity && { hints }) }
}
export const sameRecord = (a: StageRecord, b: StageRecord): boolean =>
  a.stage === b.stage && a.first === b.first && a.best === b.best && a.clean === b.clean && a.plays === b.plays && a.hints === b.hints
/** Takes other records in. The same map comes back when they add nothing. */
export function mergeRecords(records: Records, others: Iterable<StageRecord>): Records {
  const out = new Map(records)
  let news = false
  for (const other of others) {
    const mine = out.get(other.stage), both = mine ? mergeRecord(mine, other) : other
    if (mine && sameRecord(mine, both)) continue
    out.set(other.stage, both)
    news = true
  }
  return news ? out : records
}

/** `hints`: how many there were, if anybody knows. */
export interface Finish { stage: string; elapsed: number; clean: boolean; hints?: number }
export interface Finished {
  records: Records
  record: StageRecord
  /** The board was never finished before. */
  firstTime: boolean
  /** A new best time; true at the first time. */
  best: boolean
  /** Levels that this board has opened. */
  opened: number[]
}
export function addFinish(records: Records, { stage, elapsed, clean, hints }: Finish, now: number): Finished {
  const before = records.get(stage), time = Math.max(0, Math.round(elapsed))
  const fresh: StageRecord = { stage, first: now, best: time, clean, plays: (before?.plays ?? 0) + 1, ...(hints !== undefined && { hints }) }
  const record = before ? mergeRecord(before, fresh) : fresh
  const after = new Map(records).set(stage, record)
  const opened = [...openLevels(after)].filter(level => !isLevelOpen(records, level))
  return { records: after, record, firstTime: !before, best: !before || time < before.best, opened }
}

export interface Totals {
  /** Boards of the campaign, and how many of them clean. */
  done: number
  clean: number
  /** Days of which a board was finished, on any rung. */
  daily: number
  /** Milliseconds: the best times of all finished boards and the clocks of those under way. */
  time: number
  /** Days on which a board was finished for the first time. A number that only grows. */
  days: number
}
export function totalsOf(records: Records, underWay: Iterable<{ elapsed: number }> = []): Totals {
  const all = [...records.values()], campaign = all.filter(record => placeOf(record.stage))
  return {
    done: campaign.length, clean: campaign.filter(record => record.clean).length, daily: daysPlayed(records).size,
    time: sum([...all.map(record => record.best), ...Array.from(underWay, game => game.elapsed)]),
    days: new Set(all.map(record => dateHere(record.first))).size,
  }
}
export interface LevelTotals { done: number; clean: number; complete: boolean; best: number | null; average: number | null }
/** Best and average of the best times in a level; null as long as nothing is finished there. */
export function levelTotals(records: Records, level: number): LevelTotals {
  const all = [...records.values()].filter(record => placeOf(record.stage)?.level === level), times = all.map(record => record.best)
  return {
    done: all.length, clean: all.filter(record => record.clean).length, complete: all.length === STAGE_COUNT,
    best: times.length ? Math.min(...times) : null, average: times.length ? Math.round(sum(times) / times.length) : null,
  }
}
const sum = (numbers: number[]): number => numbers.reduce((all, one) => all + one, 0)

// Days

const HOUR = 3_600_000
/** The date where the player is, as YYYY-MM-DD. */
export function dateHere(at: number | Date): string {
  const day = new Date(at), two = (n: number) => String(n).padStart(2, '0')
  return `${String(day.getFullYear()).padStart(4, '0')}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
}
export const dayAfter = (date: string, days = 1): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * HOUR).toISOString().slice(0, 10)
/** The days of which a board was finished, whenever that was. One finished rung makes the day played. */
export const daysPlayed = (records: Records): Set<string> => new Set(Array.from(records.keys(), dateOf).filter(date => date !== null))
/**
 * Days whose board was finished in its own time. That lasts until the date has ended everywhere on Earth (at noon UTC of the
 * next day): so a journey across time zones breaks nothing when the day that the date line skipped is made up for by then, and a
 * board from the archive mends nothing.
 */
export function daysInTime(records: Records): Set<string> {
  const days = new Set<string>()
  for (const { stage, first } of records.values()) {
    const date = dateOf(stage)
    if (date && first < Date.parse(`${date}T00:00:00Z`) + 36 * HOUR) days.add(date)
  }
  return days
}
/** `now` counts back from today, or from yesterday as long as today's board is still open. */
export interface Streak { now: number; longest: number; today: boolean }
export function streakOf(records: Records, today: string): Streak {
  const days = daysInTime(records)
  const back = (from: string): number => { let count = 0; while (days.has(dayAfter(from, -count))) count++; return count }
  const ends = [...days].filter(date => !days.has(dayAfter(date)))
  return { now: back(days.has(today) ? today : dayAfter(today, -1)), longest: Math.max(0, ...ends.map(back)), today: days.has(today) }
}
