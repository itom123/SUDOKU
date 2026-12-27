/**
 * The boards of the days: twelve for each day, one for each rung (docs/DAILY.md). tools/daily.ts makes the files in daily/, and the
 * build writes them to /daily/. Browser, server and tools read them with this file, so that all of them mean the same board.
 */
import { decode } from '../engine/codec.ts'
import type { ShapeKey } from '../engine/shape.ts'
import type { BoardFile } from './boards.ts'

// The rungs -------------------------------------------------------------------------------------------------------------------

/** Two numbers with all between them. */
export type Span = readonly [low: number, high: number]
export interface Rung {
  rung: number
  shape: ShapeKey
  /** Of the hardest technique. */
  tier: number
  givens: Span
  effort: Span
}
/**
 * What the board of each rung is: that of the level with the same number in docs/LEVEL-PLAN.md, in the middle half of its range of
 * effort. Only the first rung stands lower, where its level begins: it is the first board of somebody who has just learned the rules.
 * No two rungs share an effort, so the twelve rise within every day.
 */
export const RUNGS: readonly Rung[] = [
  { rung: 1, shape: '9', tier: 1, givens: [30, 34], effort: [47, 57] },
  { rung: 2, shape: '9', tier: 2, givens: [25, 30], effort: [75, 85] },
  { rung: 3, shape: '9', tier: 3, givens: [25, 30], effort: [87, 95] },
  { rung: 4, shape: '9', tier: 4, givens: [25, 30], effort: [97, 107] },
  { rung: 5, shape: '9', tier: 5, givens: [25, 30], effort: [109, 121] },
  { rung: 6, shape: '9', tier: 6, givens: [25, 30], effort: [123, 141] },
  { rung: 7, shape: '9', tier: 7, givens: [25, 30], effort: [145, 188] },
  { rung: 8, shape: '9', tier: 8, givens: [25, 30], effort: [290, 400] },
  { rung: 9, shape: '9', tier: 9, givens: [24, 30], effort: [610, 760] },
  { rung: 10, shape: '10', tier: 8, givens: [36, 44], effort: [770, 920] },
  { rung: 11, shape: '12', tier: 8, givens: [54, 64], effort: [960, 1250] },
  { rung: 12, shape: '15', tier: 8, givens: [92, 108], effort: [1350, 2300] },
]

// The calendar ----------------------------------------------------------------------------------------------------------------

const HOUR = 3_600_000, DAY = 24 * HOUR
/** The first day with boards, a Monday. */
export const FIRST_DAY = '2026-12-21'
const midnight = (date: string): number => Date.parse(`${date}T00:00:00Z`)
/** The day so many days after the first one, as YYYY-MM-DD. */
export const dateAt = (number: number): string => new Date(midnight(FIRST_DAY) + number * DAY).toISOString().slice(0, 10)
/** How many days lie between the first day and this one; NaN for a day that does not exist. */
export function dayNumber(date: string): number {
  const number = (midnight(date) - midnight(FIRST_DAY)) / DAY
  return Number.isInteger(number) && dateAt(number) === date ? number : NaN
}
/** A day begins for each player at his own midnight, and first of all in the time zone UTC+14. From this moment on its boards never change. */
export const beginOf = (date: string): number => midnight(date) - 14 * HOUR
export const hasBegun = (date: string, now = Date.now()): boolean => now >= beginOf(date)
/**
 * Whether a run that comes in now counts for the ranking of a day: from the beginning of the day in the first time zone to its end
 * in the last one, UTC-12, and an hour more on either side for clocks that are wrong. After that the day is part of the archive.
 */
export const isOpen = (date: string, now = Date.now()): boolean => now >= beginOf(date) - HOUR && now < midnight(date) + DAY + 13 * HOUR

// The files -------------------------------------------------------------------------------------------------------------------

export interface DayBoard extends BoardFile { rung: number; shape: ShapeKey }
export interface DayFile {
  date: string
  /** The number of the recipe in tools/daily.ts. No date: whoever makes this day, and whenever, gets the same file. */
  made: number
  boards: DayBoard[]
}
/** Where the file of a day lies in the project. The browser finds it at /daily/YYYY-MM-DD.json. */
export const pathOf = (date: string): string => `daily/${date.slice(0, 4)}/${date}.json`

const isBoard = (board: Partial<DayBoard> | null, i: number): boolean =>
  board?.rung === i + 1 && typeof board.givens === 'string' && decode(board.givens)?.shape.key === board.shape && Number.isFinite(board.effort) && board.effort! > 0
/** What a file holds. A file that was cut off, that of another day, or the page of a network that wants a sign-in first is an error. */
export function readDay(file: unknown, date: string): DayFile {
  const day = file as Partial<DayFile> | null
  if (day?.date !== date || !Array.isArray(day.boards) || day.boards.length !== RUNGS.length || !day.boards.every(isBoard)) throw new Error(`The file of ${date} does not hold the boards of this day`)
  return day as DayFile
}

/** Which days have a file, as /daily/index.json says it: all from the first to the last one but the gaps. */
export interface DayIndex { first: string; last: string; gaps: string[] }
export function indexOf(dates: readonly string[]): DayIndex {
  const known = new Set(dates), numbers = dates.map(dayNumber), from = Math.min(...numbers), to = Math.max(...numbers)
  return { first: dateAt(from), last: dateAt(to), gaps: Array.from({ length: to - from }, (_, i) => dateAt(from + i)).filter(date => !known.has(date)) }
}
/**
 * The day whose boards are played on a day: the day itself, if it has a file. One that has begun without a file, because nothing ran
 * for two weeks, takes those of an earlier day: the days up to the last file before it are gone through again from the first one on.
 * This never changes later, because files stay, and no day gets one after it has begun.
 */
export function sourceOf(date: string, { first, last, gaps }: DayIndex): string {
  const start = dayNumber(first), end = dayNumber(last) - start, without = new Set(gaps.map(gap => dayNumber(gap) - start)), has = (n: number): boolean => n <= end && !without.has(n)
  let n = dayNumber(date) - start
  while (!has(n)) {
    let before = Math.min(n - 1, end)
    while (!has(before)) before--
    n %= before + 1
  }
  return dateAt(start + n)
}

/** What an index says. Anything else is an error: with it the search above might never end. */
export function readIndex(file: unknown): DayIndex {
  const { first, last, gaps } = (file ?? {}) as DayIndex, from = dayNumber(first), to = dayNumber(last)
  if (!(from >= 0 && to >= from && Array.isArray(gaps) && gaps.every(gap => dayNumber(gap) > from && dayNumber(gap) < to))) throw new Error('The index of the days cannot be read')
  return { first, last, gaps }
}

/** Gets /daily/<name>.json, where the name is a day or `index`: its content, or null when there is no such file. When that cannot be told, it has to throw. */
export type Reader = (name: string) => Promise<unknown>
const fromServer: Reader = async name => {
  const answer = await fetch(`/daily/${name}.json`)
  if (answer.status === 404) return null
  if (!answer.ok) throw new Error(`/daily/${name}.json: ${answer.status}`)
  return answer.json()
}
/**
 * The twelve boards of a day, or null before the first one. Another day steps in only when it is certain that this one has no file. A
 * server that cannot be reached is an error: else the player would get boards that are not those of this day for the server.
 */
export async function boardsOf(date: string, read: Reader = fromServer): Promise<readonly DayBoard[] | null> {
  if (!(dayNumber(date) >= 0)) return null
  const file = await read(date)
  if (file !== null) return readDay(file, date).boards
  const source = sourceOf(date, readIndex(await read('index')))
  if (source === date) throw new Error(`The file of ${date} is not there yet`)
  return readDay(await read(source), source).boards
}
