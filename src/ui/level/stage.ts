import { CHOICE, ENOUGH, STAGE_COUNT, finishedIn, openStages, placeOf, stageId } from '../../game/campaign.ts'
import { splitRun } from '../../game/run.ts'
import { peek } from '../../game/save.ts'
import { t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import { session, stateOf } from '../app/session.ts'
import type { HubWords } from '../instrument/Instrument.vue'

export interface Place { level: number; stage: number }
export const isDone = (id: string): boolean => session.records.has(id)
/** The best time of a finished board, or the clock of one under way; empty when it was not touched. */
export function timeOf(id: string): string {
  const time = session.records.get(id)?.best ?? session.underWay.get(id)?.elapsed
  return time === undefined ? '' : clock(time)
}
/** What the player has done with a board: the cells he has filled, and which share of all that were empty. */
export function workOn(id: string): { written: Uint8Array | null; share: number } {
  if (isDone(id)) return { written: null, share: 1 }
  const saved = session.underWay.get(id), board = saved && peek(splitRun(saved.state).game)
  if (!board) return { written: null, share: 0 }
  const written = board.digits.map((digit, cell) => (digit && !board.givens[cell] ? 1 : 0)) as Uint8Array
  return { written, share: written.reduce((sum, one) => sum + one, 0) / board.givens.reduce((sum, given) => sum + (given ? 0 : 1), 0) }
}
export const levelShare = (level: number): number => finishedIn(session.records, level) / STAGE_COUNT

/** The level in which the last board was finished; null before the first one. */
export function lastLevel(): number | null {
  const last = [...session.records.values()].filter(({ stage }) => placeOf(stage)).sort((a, b) => b.first - a.first)[0]
  return last ? placeOf(last.stage)!.level : null
}

/** The board to go on with in one level: the last one left under way, else the first open one. Null when all twelve are done. */
export function nextIn(level: number): string | null {
  const left = [...session.underWay.values()].filter(game => placeOf(game.stage)?.level === level && !isDone(game.stage)).sort((a, b) => b.at - a.at)[0]
  const open = openStages(session.records, level)[0]
  return left?.stage ?? (open ? stageId(level, open) : null)
}
/** How a closed board is opened, in words, and the board that leads there. */
export function wayTo({ level, stage }: Place): { words: string; first: string } {
  if (!session.openLevels.has(level)) return { words: t('hub.level', { n: ENOUGH - finishedIn(session.records, level - 1), before: level - 1, first: stageId(level, 1) }), first: stageId(level, 1) }
  const before = Array.from({ length: stage - 1 }, (_, i) => stageId(level, i + 1)).filter(id => !isDone(id)).length
  return { words: t('hub.stage', { n: before - CHOICE + 1 }), first: nextIn(level) ?? stageId(level, 1) }
}
/** What the hub says about a board of the campaign or of a day. A closed board of the campaign leads to the one that opens the way. */
export function hubFor(id: string): HubWords {
  const state = stateOf(id), place = placeOf(id)
  if (state === 'locked') return { word: t('hub.closed'), line: place ? wayTo(place).words : '', shut: true }
  if (state === 'started') return { word: t('hub.continue'), line: timeOf(id) }
  if (state === 'open') return { word: t('hub.play'), line: t('hub.new') }
  return { word: t('hub.again'), line: t('hub.best', { time: timeOf(id) }) }
}
/** The levels stand in a round, as on the ring: 12 is the neighbour of 1. */
export const levelBeside = (level: number, by: 1 | -1): number => (level - 1 + by + 12) % 12 + 1
