/**
 * The game without a network. The service worker (src/sw/worker.ts) keeps every file of a release on the device.
 * main.ts calls startOffline() once; everything else happens by itself.
 */
import { ref } from 'vue'
import { INSTALLED } from './device.ts'

/** The device has no network. The opposite is only a guess: whether the server answers is seen when it is asked. */
export const offline = ref(typeof navigator !== 'undefined' && !navigator.onLine)

const HOUR = 3_600_000
let renewed = false
/**
 * A new release is on the device, and this page is still of the one before. In a browser it comes with the next start. A game with an icon of
 * its own may not be started anew for days, so there the next change of page brings it (router.ts); never in full screen, which a fresh
 * page would end.
 */
export const waitsForPage = (): boolean => renewed && INSTALLED && !document.fullscreenElement

export function startOffline(): void {
  addEventListener('online', () => { offline.value = false })
  addEventListener('offline', () => { offline.value = true })
  addEventListener('vite:preloadError', () => { void startAgain() })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  // The first picture comes first; then the worker loads what is not on the device yet.
  if (document.readyState === 'complete') void register(); else addEventListener('load', () => { void register() })
}

async function register(): Promise<void> {
  // A game on the home screen keeps its boards even when the device is full.
  if (INSTALLED) void navigator.storage?.persist?.()
  const { serviceWorker } = navigator, known = serviceWorker.controller
  // The first worker of all brings no other release.
  let before = known !== null
  serviceWorker.addEventListener('controllerchange', () => { renewed = before; before = true })
  if (known) known.postMessage('fill')
  // On the first visit this page has loaded its fonts before the worker was there. Asked for once more, they are kept too.
  else serviceWorker.addEventListener('controllerchange', async () => {
    const fonts = performance.getEntriesByType('resource').map(({ name }) => name).filter(name => new URL(name).pathname.startsWith('/fonts/'))
    await Promise.all(fonts.map(name => fetch(name).catch(() => null)))
    serviceWorker.controller?.postMessage('fill')
  }, { once: true })
  const registration = await serviceWorker.register('/sw.js').catch(() => null) // private windows may have none
  // Every start looks for a new release, so that it is there at the next one. So does every return to a game that is never closed.
  let asked = known ? 0 : Date.now()
  const look = () => {
    if (document.hidden || Date.now() - asked < HOUR) return
    asked = Date.now()
    void registration?.update().catch(() => {})
  }
  document.addEventListener('visibilitychange', look)
  look()
}

/**
 * A part of the game could not be loaded. When the server has another release by now, the files of this one are gone, so
 * the page starts again with the new one; every move is saved. If that did not help, it forgets what the worker keeps.
 * When the server still has this release, the network has failed for a moment, and the page stays.
 */
async function startAgain(): Promise<void> {
  if (starting) return // several parts are often asked for at once
  starting = true
  const entry = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src
  const page = await fetch('/', { cache: 'no-store' }).then(answer => (answer.ok ? answer.text() : ''), () => '')
  if (!entry || !page || page.includes(new URL(entry).pathname)) { starting = false; return }
  const KEY = 'ag-sudoku:again'
  try {
    const { at = 0, times = 0 } = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as { at?: number; times?: number }
    const before = Date.now() - at < 60_000 ? times : 0
    if (before === 2) return
    if (before === 1) for (const store of await caches.keys()) if (store.startsWith('ag-sudoku ')) await caches.delete(store)
    sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), times: before + 1 }))
  } catch { return } // a page without a memory could start again for ever
  location.reload()
}
let starting = false
