import { ref } from 'vue'
import { glitchNow } from '../brand/glitchClock.ts'

const KEY = 'theme'
export const dark = ref(typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))
let ink = false
/** The status bar of a phone and the bars of a browser take the colour of the page: that of the root, or where they ask for it that of the head. */
function paint(): void {
  document.documentElement.toggleAttribute('data-ink', ink)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark.value === ink ? '#ffffff' : '#000000')
}
/** The page is ink up to its upper edge, as a finished board is. Then the bar over it is ink too, and there is no strip of paper between them. */
export function inkOnTop(on: boolean): void { ink = on; paint() }
/** The class is set before the first paint by /theme.js; this follows the switch and the system. */
export function setDark(next: boolean, keep = true): void {
  dark.value = next
  document.documentElement.classList.toggle('dark', next)
  paint()
  if (keep) try { localStorage.setItem(KEY, next ? 'dark' : 'light') } catch { /* storage is off */ }
  glitchNow()
}
export function followSystem(): void {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
    try { if (localStorage.getItem(KEY)) return } catch { /* storage is off */ }
    setDark(event.matches, false)
  })
}
