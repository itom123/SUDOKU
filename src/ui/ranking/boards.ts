/** What the boards of a day ask for. The players of a day have different ones, so each run is drawn on the scale of its own. */
import { shallowReactive } from 'vue'
import { RUNGS } from '../../data/days.ts'
import { dayId } from '../../game/campaign.ts'
import { boardOf } from '../../game/daily.ts'
import { parTime } from '../../game/score.ts'
import { pageStands } from '../motion/transition.ts'

/** `par` in seconds, 0 as long as nobody knows it; and so many digits to write. */
export interface Asked { par: number; digits: number }
/** A board whose file has not come. Its picture is that of most boards. */
export const UNKNOWN: Asked = { par: 0, digits: 50 }

/** By date and then by rung, the first one first. Nothing at a date: it has not been asked for yet. An empty list: it could not be had. */
const days = shallowReactive(new Map<string, readonly Asked[]>())
export const knows = (date: string): boolean => days.has(date)
export const askedOn = (date: string, rung: number | undefined): Asked => days.get(date)?.[(rung ?? 0) - 1] ?? UNKNOWN
/** All twelve lie in one file. What could not be had is asked for again the next time. */
export async function fetchBoards(date: string): Promise<void> {
  if (days.get(date)?.length) return
  const boards = await Promise.all(RUNGS.map(({ rung }) => boardOf(dayId(date, rung)))).catch(() => [])
  // The list of a day is drawn when they are here, and not while the edge of its page still passes.
  await pageStands()
  days.set(date, boards.flatMap(board => (board ? { par: parTime(board.effort, { size: Number(board.shape), tier: board.tier }) / 1000, digits: board.givens.split('.').length - 1 } : [])))
}
