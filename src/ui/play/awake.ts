/** The screen does not go dark while somebody thinks over a board. */
import { onBeforeUnmount, onMounted, watch } from 'vue'

/** Whoever has touched nothing for so long has put the phone away. */
const PATIENCE = 5 * 60_000

/** `plays`: the clock of the board is running. The browser itself takes the lock back when the page is hidden, and it may refuse one, as when the battery is low. */
export function useAwake(plays: () => boolean): void {
  let lock: WakeLockSentinel | null = null, asking = false, last = -Infinity, timer: ReturnType<typeof setTimeout> | undefined
  const wanted = (): boolean => plays() && !document.hidden && performance.now() - last < PATIENCE
  async function look(): Promise<void> {
    clearTimeout(timer)
    if (!wanted()) { void lock?.release(); lock = null; return }
    timer = setTimeout(look, PATIENCE - performance.now() + last)
    if (asking || (lock && !lock.released) || !navigator.wakeLock) return
    asking = true
    lock = await navigator.wakeLock.request('screen').catch(() => null)
    asking = false
    // While it was on its way the player may have paused.
    if (lock && !wanted()) void look()
  }
  const touched = (): void => { last = performance.now(); if (plays()) void look() }
  watch(plays, on => { if (on) touched(); else void look() }, { flush: 'post' })
  const seen = (): void => { if (document.hidden) void look(); else touched() }
  onMounted(() => { document.addEventListener('visibilitychange', seen); addEventListener('pointerdown', touched, true); addEventListener('keydown', touched, true); touched() })
  onBeforeUnmount(() => { document.removeEventListener('visibilitychange', seen); removeEventListener('pointerdown', touched, true); removeEventListener('keydown', touched, true); last = -Infinity; void look() })
}
