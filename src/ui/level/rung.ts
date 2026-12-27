/** Which of the twelve boards of a day stands on the page, how that is said to the player, and which days he has played. */
import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { RUNGS } from '../../data/days.ts'
import { dayId, dayOf } from '../../game/campaign.ts'
import { isRung } from '../../game/daily.ts'
import { dayAfter } from '../../game/records.ts'
import type { Key } from '../../i18n/index.ts'
import { changeRung, rungFor, session, stateOf, type Archive, type StageState } from '../app/session.ts'
import { land } from '../motion/feel.ts'
import { today } from './days.ts'

/** A board of a day as the page shows it. `why`: the words behind its level. */
export interface Shown { id: string; rung: number; why: Key }
/** The days that can be played, and the last one of them. By a clock that stands before the first day that is the first day. */
export const isOpenDay = (date: string): boolean => date >= session.archive.first && date <= session.archive.last

/**
 * A day on which he has a board already stays with that one (rungFor). When he looks at another board of such a day, the day shows it here
 * alone, until he leaves the page; on all other days it is his choice, and the session keeps it for this visit.
 */
export function useRungs() {
  const looked = shallowRef<ReadonlyMap<string, number>>(new Map())
  function shownOn(date: string): Shown {
    const { rung: offered, why } = rungFor(date), rung = why === 'started' || why === 'finished' ? looked.value.get(date) ?? offered : offered, id = dayId(date, rung), state = stateOf(id)
    if (state === 'started') return { id, rung, why: 'days.begun' }
    if (state === 'done' || state === 'clean') return { id, rung, why: 'days.done' }
    const { daily } = session.settings
    if (rung !== (daily || session.fit.rung)) return { id, rung, why: 'days.chosen' }
    return { id, rung, why: daily ? 'days.fixed' : session.fit.start ? 'days.start' : 'days.fits' }
  }
  function turn(date: string, by: 1 | -1): void {
    const { why } = rungFor(date), from = shownOn(date).rung, rung = from + by
    if (!isRung(rung)) return
    land()
    if (why === 'started' || why === 'finished') looked.value = new Map(looked.value).set(date, rung)
    changeRung(date, by, from)
  }
  return { shownOn, turn }
}

/** How a day stands on the ring: played as soon as one of its boards is finished. */
export function stateOfDay(date: string): StageState {
  const states = RUNGS.map(({ rung }) => stateOf(dayId(date, rung)))
  return (['clean', 'done', 'started'] as const).find(state => states.includes(state)) ?? 'open'
}
/** The last day before this one that he has not played; null when there is none. */
export function leftBefore(date: string, { first, played }: Pick<Archive, 'first' | 'played'> = session.archive): string | null {
  for (let day = dayAfter(date, -1); day >= first; day = dayAfter(day, -1)) if (!played.has(day)) return day
  return null
}

/** The day that the player looked at last, or that he plays now. On the way back the needle stands on it again. */
export const lastSeen = { day: '' }

/** Goes with the player: the session removes it when he signs out or deletes his data. */
const TOLD = 'ag-sudoku:told'
const inPlace = <T>(work: (place: Storage) => T): T | null => { try { return work(localStorage) } catch { return null } }
/** The rung of the board of a day that he had last, finished or left; 0 before the first one. */
function lastRung(): number {
  const all = [...Array.from(session.records.values(), ({ stage, first }) => ({ stage, at: first })), ...session.underWay.values()].filter(({ stage }) => dayOf(stage))
  return all.length ? dayOf(all.reduce((last, one) => (one.at > last.at ? one : last)).stage)!.rung : 0
}
/**
 * By how many rungs the offer of today has gone up since his last day, below 0 down. It is said on one visit of the page, and never again
 * of the same rung, however many days he only looks: `seen` says that he sees it now. It also has to be true of the board that he had last:
 * after a harder one that he had chosen himself nothing has gone up.
 */
export function useMoved(seen: () => boolean): ComputedRef<number> {
  const lastTold = () => Number(inPlace(place => place.getItem(TOLD))), told = ref(lastTold())
  watch(today, () => { told.value = lastTold() })
  const moved = computed(() => {
    const { rung, why, moved } = rungFor(today.value)
    return why === 'fits' && moved && rung !== told.value && Math.sign(rung - lastRung()) === Math.sign(moved) ? moved : 0
  })
  watch(() => (moved.value && seen() ? rungFor(today.value).rung : 0), rung => { if (rung) inPlace(place => place.setItem(TOLD, String(rung))) }, { immediate: true })
  return moved
}
