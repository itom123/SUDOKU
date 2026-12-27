/** The campaign: twelve levels of twelve stages, the ids of all boards, and which of them are open. */
import { dayNumber } from '../data/days.ts'
import type { ShapeKey } from '../engine/shape.ts'
import { isStage } from '../../worker/src/wire.ts'

export const LEVEL_COUNT = 12
export const STAGE_COUNT = 12
/** In an open level the first so many unfinished stages can be chosen from. */
export const CHOICE = 3
/** So many finished stages of a level open the next one. */
export const ENOUGH = 6

/** `locked`: not yet. `started`: a game is under way. `done`: finished with help. `clean`: finished without. */
export type StageState = 'locked' | 'open' | 'started' | 'done' | 'clean'
/** Anything that knows whether it holds a board id: a set, or a map of records or games. */
export interface Ids { has(id: string): boolean }

const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1)
const STAGE_NUMBERS = upTo(STAGE_COUNT)

export const stageId = (level: number, stage: number): string => `${level}-${stage}`
/** Level and stage of a campaign id; null for anything else, a daily board too. */
export function placeOf(id: string): { level: number; stage: number } | null {
  if (!isStage(id) || id.startsWith('d')) return null
  const [level, stage] = id.split('-').map(Number)
  return { level: level!, stage: stage! }
}
/** A board of a day: the date as YYYY-MM-DD, and its rung from 1 to 12 (docs/DAILY.md, "Ids"). */
export const dayId = (date: string, rung: number): string => `d-${date}-${rung}`
/** The day and the rung of such an id; null for anything else, a day that does not exist too. */
export function dayOf(id: string): { date: string; rung: number } | null {
  const [, date = '', rung] = /^d-(20\d\d-\d\d-\d\d)-([1-9]|1[0-2])$/.exec(id) ?? []
  return Number.isNaN(dayNumber(date)) ? null : { date, rung: Number(rung) }
}
/** The old form of the id, from the time when a day had one board. It goes with src/data/boards/daily.json. */
export const dailyId = (date: string): string => `d-${date}`
/** The day of a board of a day as YYYY-MM-DD, whatever its rung; null for anything else, a day that does not exist too. */
export const dateOf = (id: string): string | null => dayOf(id)?.date ?? (id.startsWith('d-') && id.length === 12 && isStage(id) ? id.slice(2) : null)
export const shapeOfLevel = (level: number): ShapeKey => (level < 10 ? '9' : level === 10 ? '10' : level === 11 ? '12' : '15')

export const finishedIn = (done: Ids, level: number): number => STAGE_NUMBERS.filter(stage => done.has(stageId(level, stage))).length
/** A level opens with enough stages of the one before, or with its own first stage: whoever solves that has shown to be ready. */
export const isLevelOpen = (done: Ids, level: number): boolean =>
  level === 1 || done.has(stageId(level, 1)) || finishedIn(done, level - 1) >= ENOUGH
export const openLevels = (done: Ids): Set<number> => new Set(upTo(LEVEL_COUNT).filter(level => isLevelOpen(done, level)))
/** The unfinished stages of a level that can be played now. In a closed level that is the first one, its entrance examination. */
export function openStages(done: Ids, level: number): number[] {
  return isLevelOpen(done, level) ? STAGE_NUMBERS.filter(stage => !done.has(stageId(level, stage))).slice(0, CHOICE) : [1]
}

/** The state of all 144 stages by id, level by level. What was once started can always be finished, so it is never locked. */
export function stageStates(records: ReadonlyMap<string, { clean: boolean }>, games: Ids): Map<string, StageState> {
  return new Map(upTo(LEVEL_COUNT).flatMap(level => {
    const open = openStages(records, level)
    return STAGE_NUMBERS.map((stage): [string, StageState] => {
      const id = stageId(level, stage), record = records.get(id)
      return [id, record ? (record.clean ? 'clean' : 'done') : games.has(id) ? 'started' : open.includes(stage) ? 'open' : 'locked']
    })
  }))
}
/** How many stages stand in each state, in one level or in all. */
export function countStates(states: ReadonlyMap<string, StageState>, level?: number): Record<StageState, number> {
  const counts: Record<StageState, number> = { locked: 0, open: 0, started: 0, done: 0, clean: 0 }
  for (const [id, state] of states) if (level === undefined || placeOf(id)?.level === level) counts[state]++
  return counts
}

/** The stage to offer after this one: the next open one of its level, then of the levels above, then what was left below. Null when all are finished. */
export function nextStage(done: Ids, from: string): string | null {
  const { level, stage } = placeOf(from) ?? { level: 1, stage: 0 }
  const order = upTo(LEVEL_COUNT).map((_, i) => (level - 1 + i) % LEVEL_COUNT + 1)
  for (const at of order) {
    const open = openStages(done, at)
    const next = (at === level ? open.find(other => other > stage) : undefined) ?? open[0]
    if (next) return stageId(at, next)
  }
  return null
}
/** The stage for the front page: the game that was left last, else the one after the last finished board. Null when all are finished. */
export function playNext(records: ReadonlyMap<string, { stage: string; first: number }>, games: ReadonlyMap<string, { stage: string; at: number }>): string | null {
  const left = [...games.values()].filter(game => placeOf(game.stage)).sort((a, b) => b.at - a.at)[0]
  if (left) return left.stage
  const last = [...records.values()].filter(record => placeOf(record.stage)).sort((a, b) => b.first - a.first)[0]
  return nextStage(records, last?.stage ?? '')
}
