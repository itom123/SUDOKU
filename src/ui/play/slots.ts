/** Where a board is kept between two visits: a board of the campaign or of a day in the session, one opened by hand in this browser only. */
import { watch } from 'vue'
import { isStage } from '../../../worker/src/wire.ts'
import type { Pen } from '../../game/game.ts'
import { clearGame, finishGame, fitFor, loadGame, onReplaced, saveGame, session } from '../app/session.ts'
import type { Slot } from './table.ts'

const stageSlot = (id: string): Slot => ({
  load: () => loadGame(id),
  save: (state, elapsed) => saveGame(id, state, elapsed),
  finish: result => finishGame(id, result),
  fit: () => fitFor(id),
  clear: () => clearGame(id),
  onReplaced: then => onReplaced(other => { if (other === id) then() }),
})

// These three keys go with the player: the session removes them when he signs out or deletes his data
const OWN = 'ag-sudoku:own', HAND = 'ag-sudoku:hand', VIEW = 'ag-sudoku:view'
/** Such a board is no part of the progress and is never sent. The last one is remembered, so that a reload costs nothing. */
function ownSlot(code: string): Slot {
  /** What we have written stood there when we looked last. If nothing at all stands there now, it was deleted, and we do not write it again. */
  let ours = false
  const look = () => { const kept = read(OWN); ours = kept.board === code; return kept }
  const clear = () => { if (look().board === code) write(OWN, null); ours = false }
  return {
    load() { const { state, elapsed } = look(); return ours && typeof state === 'string' && typeof elapsed === 'number' ? { state, elapsed } : null },
    save(state, elapsed) {
      if (ours && read(OWN).board === undefined) { ours = false; return null }
      write(OWN, { board: code, state, elapsed })
      look()
      return { state, elapsed }
    },
    finish() { clear(); return null },
    clear,
    onReplaced: then => watch(() => session.player, (now, before) => { if (before && !now) then() }, { flush: 'sync' }),
  }
}
export const slotFor = (id: string, code: string): Slot => (isStage(id) ? stageSlot(id) : ownSlot(code))

// What only this device has to know: the pen in the hand, the chosen cells, and the view of the large boards

export interface Remembered { pen: Pen; note: Exclude<Pen, 'digit'>; cells: number[]; cursor: number; armed: number }
const PENS: readonly string[] = ['digit', 'corner', 'centre', 'colour']
export function handFor(id: string, size: number): Remembered | null {
  const { board, pen, note, cells, cursor, armed } = read(HAND), inside = (cell: unknown) => Number.isInteger(cell) && (cell as number) >= 0 && (cell as number) < size
  return board === id && PENS.includes(pen as string) && PENS.slice(1).includes(note as string) && Array.isArray(cells) && cells.every(inside) && inside(cursor) && Number.isInteger(armed)
    ? { pen, note, cells, cursor, armed } as Remembered : null
}
export const keepHand = (id: string, hand: Remembered): void => write(HAND, { board: id, ...hand })
export const viewFor = (n: number): 'fit' | 'close' | undefined => { const view = read(VIEW)[n]; return view === 'fit' || view === 'close' ? view : undefined }
export const keepView = (n: number, view: 'fit' | 'close'): void => write(VIEW, { ...read(VIEW), [n]: view })

function read(key: string): Record<string, unknown> {
  try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}'); return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {} } catch { return {} }
}
function write(key: string, value: object | null): void {
  try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key) } catch { /* storage is off or full */ }
}
