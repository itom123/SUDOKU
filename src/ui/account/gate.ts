/**
 * Nobody plays without an account. Whoever comes without one is asked to sign in at once and may look round instead. A board asks
 * again, and whoever does not sign in there goes home. Somebody who is signed in plays on without a network.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { APPLE } from '../app/device.ts'
import { go } from '../app/router.ts'
import { answered, session, sheet } from '../app/session.ts'

/** The boards on the screen. While one follows another there are two. */
const boards = ref(0)
/** Every board calls it in its setup, also one that was opened by hand. */
export function useGate(): void {
  onMounted(() => { boards.value++ })
  onBeforeUnmount(() => { boards.value-- })
}
/** A board lies there, and nobody is signed in who could play it. */
export const barred = computed(() => boards.value > 0 && (!session.player || session.sync === 'signed-out'))

const ASKED = 'ag-sudoku:asked'
/** Once in each tab, so that a page that is loaded anew does not ask again. */
function isNew(): boolean {
  try {
    const asked = sessionStorage.getItem(ASKED)
    sessionStorage.setItem(ASKED, '1')
    return asked === null
  } catch { return true }
}
/** So long, in ms, the server may take to say who this is. */
const PATIENCE = 1000
/** Call it once, when the sheets are there. */
export function startGate(): void {
  const ask = (): void => { if (!session.player && !sheet.value) sheet.value = 'sign-in' }
  // An iPhone copies the sign-in into an icon of the game and nothing else, and after a week without a visit Safari has deleted all but that
  // (docs/PHONE.md). Then this page does not know the player yet, and the server does.
  if (!session.player && isNew()) { if (APPLE) void Promise.race([answered, new Promise(done => setTimeout(done, PATIENCE))]).then(ask); else ask() }
  // Another page or the end of a sign-out closes every sheet. Over a board this one comes back before anything is drawn.
  watch([barred, sheet], ([now, open], [before]) => {
    if (now) sheet.value = 'sign-in'
    else if (before && open === 'sign-in') sheet.value = null
  }, { immediate: true })
  // The server knew him already, or he has signed in in another tab.
  watch(() => session.player, now => { if (now && sheet.value === 'sign-in') sheet.value = null })
}
/** The player closes the sheet without signing in. Over a board it stays until the board is gone. */
export function turnAway(): void { if (barred.value) go('/'); else sheet.value = null }
