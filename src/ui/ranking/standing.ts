/**
 * The player's own rank of all time, as it was last heard: from the ranking page or from the answer to a finished run. It is
 * remembered in this browser, so that the mark on top of every page can show it without asking the server.
 */
import { ref, watch, type Ref } from 'vue'
import { session } from '../app/session.ts'

const ROOT = 'ag-sudoku:rank:'
function remembered(): number | null {
  try { return session.player ? Number(localStorage.getItem(ROOT + session.player.id)) || null : null } catch { return null }
}
/** Null: nobody is signed in, or the player has no run that counts. */
export const ownRank: Ref<number | null> = ref(remembered())

export function heardRank(rank: number | null): void {
  if (!session.player) return
  ownRank.value = rank
  try { if (rank) localStorage.setItem(ROOT + session.player.id, String(rank)); else localStorage.removeItem(ROOT + session.player.id) } catch { /* storage is off */ }
}
watch(() => session.player?.id, (_, before) => {
  // Signing out takes the account's data out of this browser.
  if (before && !session.player) try { localStorage.removeItem(ROOT + before) } catch { /* storage is off */ }
  ownRank.value = remembered()
})
