import { ref } from 'vue'
import { glitchNow } from '../brand/glitchClock.ts'

const KEY = 'theme'
export const dark = ref(typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))
/** The class is set before the first paint by /theme.js; this follows the switch and the system. */
export function setDark(next: boolean, keep = true): void {
  dark.value = next
  document.documentElement.classList.toggle('dark', next)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? '#000000' : '#ffffff')
  if (keep) try { localStorage.setItem(KEY, next ? 'dark' : 'light') } catch { /* storage is off */ }
  glitchNow()
}
export function followSystem(): void {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', event => {
    try { if (localStorage.getItem(KEY)) return } catch { /* storage is off */ }
    setDark(event.matches, false)
  })
}
