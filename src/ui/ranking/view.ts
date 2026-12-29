/**
 * What the ranking page can show, and what it remembers of the last visit: the view that was looked at. That is the player's, and goes
 * with his data. `reached` is not written any more, but an older version has left it in many browsers, and it has to go as well.
 */
import { watch } from 'vue'
import { dayNumber } from '../../data/days.ts'
import { dayOf } from '../../game/campaign.ts'
import { dayAfter } from '../../game/records.ts'
import { nameOf } from '../../game/store.ts'
import type { Span } from '../../net/ranking.ts'
import { session } from '../app/session.ts'
import { today } from '../level/days.ts'

/** Yesterday is a day like today: where the clocks are behind ours, it is still being played. */
export type View = 'yesterday' | Span
export const VIEWS: readonly View[] = ['yesterday', 'day', 'week', 'all']
/** The date of a view that shows a day, by the player's own calendar; '' for the others. */
export const dateIn = (view: View): string => (view === 'day' ? today.value : view === 'yesterday' ? dayAfter(today.value, -1) : '')
/** Where a run on this board counts. Nowhere, when its day is neither today nor yesterday. */
export function viewOf(stage: string): View | undefined {
  const day = dayOf(stage)
  return day ? VIEWS.find(view => dateIn(view) === day.date) : 'all'
}

const KEYS = { span: 'ag-sudoku:span', reached: 'ag-sudoku:reached' } as const
/** Storage may be off, and then nothing is remembered. */
function inPlace<T>(work: (place: Storage) => T): T | null { try { return work(localStorage) } catch { return null } }
export const recall = (what: keyof typeof KEYS): string | null => inPlace(place => place.getItem(KEYS[what]))
export function remember(what: keyof typeof KEYS, value: string): void { inPlace(place => place.setItem(KEYS[what], value)) }
function forgetView(): void { inPlace(place => Object.values(KEYS).forEach(key => place.removeItem(key))) }

/** Yesterday is remembered by its date, because by tomorrow it is another day. */
const signOf = (view: View): string => (view === 'yesterday' ? dateIn(view) : view)
export const keepView = (view: View): void => remember('span', signOf(view))
/** The view of the last visit; at first the whole time. A day that is no longer yesterday has made way for today. */
export function lastView(): View {
  const kept = recall('span') ?? ''
  return VIEWS.find(view => signOf(view) === kept) ?? (dayNumber(kept) >= 0 ? 'day' : 'all')
}

/**
 * Whoever signs out or deletes his data leaves nothing behind. Then nobody is signed in, and the entry of the guest in the store is gone.
 * At once, because the next page that is drawn may write a new one.
 */
export function followLeaving(): void {
  watch(() => session.records, () => { if (!session.player && inPlace(place => place.getItem(nameOf(null)) === null)) forgetView() }, { flush: 'sync' })
}
