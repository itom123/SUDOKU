/**
 * The whole screen for the game (docs/PHONE.md). Android and computers give it to a page that asks. An iPhone gives it only to a game
 * with an icon on the home screen, and there the player has to put it himself; IconSheet.vue shows him how.
 */
import { computed, ref, shallowRef } from 'vue'
import { APPLE, isBare, KIND } from './device.ts'

/** The wish of the player on this phone, and that he has been offered the whole screen once. */
const WISH = 'ag-sudoku:full', OFFERED = 'ag-sudoku:offered'
const read = (key: string): boolean => { try { return localStorage.getItem(key) !== null } catch { return false } }
function write(key: string, on: boolean): void { try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key) } catch { /* storage is off */ } }
const byFinger = (): boolean => matchMedia('(pointer: coarse)').matches

/** The question of the browser whether it shall install the game. It is kept until the player asks for it, so that no banner comes by itself. */
interface Question extends Event { prompt(): Promise<unknown> }
const question = shallowRef<Question | null>(null)
/** The browser can ask whether it shall give the game an icon. */
export const canInstall = computed(() => question.value !== null)
/** A question can be asked once. When the player says no, the browser sends another one some day. */
export async function install(): Promise<void> { const asked = question.value; question.value = null; await asked?.prompt() }

/**
 * How this browser can give the game the whole screen. `full`: it does when it is asked. `steps`: the player gives the game an icon, in two steps.
 * `away`: a window inside another app can do neither, so he has to go to a browser first. Null: there is nothing to do, or no way.
 * The iPad could, but a finger that moves down there ends it (MDN), and so do our sheets and our ring.
 */
export function wayToFull(): 'full' | 'steps' | 'away' | null {
  if (isBare()) return null
  if (APPLE) return KIND.within ? 'away' : 'steps'
  return document.fullscreenEnabled ? 'full' : KIND.within ? 'away' : null
}

const full = ref(false), asked = ref<boolean | null>(null)
/** The game has the whole screen, or is about to get it: a switch answers at once, and goes back if the browser refuses. */
export const isFull = computed(() => asked.value ?? full.value)
let wish = false
/** Only a phone remembers it. On a computer nobody expects a window to grow by itself. */
function remember(on: boolean): void { wish = on && byFinger(); write(WISH, wish) }
const ask = (): Promise<void> => document.documentElement.requestFullscreen({ navigationUI: 'hide' })
export async function turnFull(on: boolean): Promise<void> {
  asked.value = on
  remember(on)
  try { await (on ? ask() : document.exitFullscreen()) } catch { remember(false) } finally { full.value = document.fullscreenElement !== null; asked.value = null }
}

/** Whether to offer the whole screen now: once on each phone, and never again. */
export function offersFull(): boolean {
  const way = wayToFull(), offers = byFinger() && (way === 'full' || way === 'steps') && !isFull.value && !read(OFFERED)
  if (offers) write(OFFERED, true)
  return offers
}

/**
 * Calls back when the window has its size. An iPhone lays out a game from the home screen as high as the whole screen at first, and a moment
 * later as high as the page (WebKit 337534). What is drawn before that would jump. theme.js holds the first picture back in the same way.
 */
export function settled(then: () => void): void {
  if ((navigator as { standalone?: boolean }).standalone !== true || innerHeight !== screen.height) { then(); return }
  const go = (): void => { clearTimeout(late); removeEventListener('resize', go); then() }, late = setTimeout(go, 400)
  addEventListener('resize', go)
}

export function startScreen(): void {
  // A computer has no home screen, and its browser shows the way with a sign of its own.
  addEventListener('beforeinstallprompt', event => { if (byFinger()) { event.preventDefault(); question.value = event as Question } })
  addEventListener('appinstalled', () => { question.value = null })
  if (wayToFull() !== 'full') return
  wish = read(WISH)
  let seen = -Infinity
  document.addEventListener('visibilitychange', () => { if (!document.hidden) seen = performance.now() })
  document.addEventListener('fullscreenchange', () => {
    full.value = document.fullscreenElement !== null
    // Chrome ends it by itself when the player goes to another app, and tells us then or when he is back. That was not his wish. Every other end was.
    if (!full.value && asked.value === null && !document.hidden && performance.now() - seen > 1000) remember(false)
  })
  // It has ended without him, or the page is a new one. A browser gives it back only for a press, so the next one brings it. A press counts
  // once, though, and passing something on needs it as well. So what was pressed comes first, and this last.
  addEventListener('click', event => {
    if (wish && event.isTrusted && !document.fullscreenElement && !event.composedPath().some(part => part instanceof Element && part.matches('a[target], input, textarea'))) ask().catch(() => { /* not for this press */ })
  })
}
