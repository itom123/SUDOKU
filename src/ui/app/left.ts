/**
 * A game with an icon of its own begins where it was left, as an app does: a phone ends it whenever it needs the room. Here the place is
 * kept, and public/theme.js goes there before the first picture.
 */
import { INSTALLED } from './device.ts'
import { route } from './router.ts'
import { session } from './session.ts'

const KEY = 'ag-sudoku:left'
function keep(): void {
  const { value: here } = route, path = location.pathname + location.hash
  // A board that is done would begin anew there. The dial takes its place, because it stands on the next one.
  const done = here.page === 'play' && session.records.has(here.stage) && !session.games.has(here.stage)
  try { if (done || path === '/') localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ path, y: Math.round(scrollY), at: Date.now() })) } catch { /* storage is off */ }
}
export function startLeft(): void {
  if (!INSTALLED) return
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep() })
  addEventListener('pagehide', keep)
}
