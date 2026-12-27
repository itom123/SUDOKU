import { computed, getCurrentScope, onScopeDispose, shallowRef } from 'vue'
import type { Game } from '../../game/game.ts'
import type { Barred } from '../board/contract.ts'
import { has } from './news.ts'

/** Long enough to look from the note to the digit that rules it out. It is no movement, so it is the same when the player asks for none. */
export const BARRED_MS = 1600

/**
 * Notes that break a rule, as long as the board shows them as that. The game never refuses such a note: it is struck for a moment,
 * and then it stands like any other.
 */
export function useBarred(game: () => Game) {
  const shown = shallowRef<readonly Barred[]>([]), timers = new Set<ReturnType<typeof setTimeout>>()
  if (getCurrentScope()) onScopeDispose(() => { for (const timer of timers) clearTimeout(timer) })
  return {
    /** Only what still holds: the note is there, and so is a digit that rules it out. */
    barred: computed((): readonly Barred[] => {
      if (!shown.value.length) return shown.value
      const { digits, corner, centre } = game()
      return shown.value.map(mark => ({ ...mark, by: mark.by.filter(cell => digits[cell] === mark.digit) }))
        .filter(({ cell, digit, by }) => by.length > 0 && !digits[cell] && has(corner[cell]! | centre[cell]!, digit))
    }),
    bar(marks: readonly Barred[]): void {
      if (!marks.length) return
      shown.value = [...shown.value.filter(old => !marks.some(({ cell, digit }) => old.cell === cell && old.digit === digit)), ...marks]
      const timer = setTimeout(() => { timers.delete(timer); shown.value = shown.value.filter(mark => !marks.includes(mark)) }, BARRED_MS)
      timers.add(timer)
    },
  }
}
