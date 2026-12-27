/**
 * What the page remembers of the last visit: the span that was looked at, and the furthest level that somebody had reached, so that the
 * scale stands still when the ranking comes. It is the player's, and goes with his data.
 */
import { watch } from 'vue'
import { nameOf } from '../../game/store.ts'
import { session } from '../app/session.ts'

const KEYS = { span: 'ag-sudoku:span', reached: 'ag-sudoku:reached' } as const
/** Storage may be off, and then nothing is remembered. */
function inPlace<T>(work: (place: Storage) => T): T | null { try { return work(localStorage) } catch { return null } }
export const recall = (what: keyof typeof KEYS): string | null => inPlace(place => place.getItem(KEYS[what]))
export function remember(what: keyof typeof KEYS, value: string): void { inPlace(place => place.setItem(KEYS[what], value)) }
function forgetView(): void { inPlace(place => Object.values(KEYS).forEach(key => place.removeItem(key))) }

/**
 * Whoever signs out or deletes his data leaves nothing behind. Then nobody is signed in, and the entry of the guest in the store is gone.
 * At once, because the next page that is drawn may write a new one.
 */
export function followLeaving(): void {
  watch(() => session.records, () => { if (!session.player && inPlace(place => place.getItem(nameOf(null)) === null)) forgetView() }, { flush: 'sync' })
}
