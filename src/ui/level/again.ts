import { onScopeDispose, watch } from 'vue'
import { offline } from '../app/offline.ts'

/**
 * Does something again by itself when the network comes back. A device often says so a moment before anything gets through, so there are
 * some tries, further and further apart. `failed`: there is still something to do.
 */
export function useAgain(failed: () => boolean, work: () => Promise<void>): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  async function attempt(wait: number): Promise<void> {
    if (!failed()) return
    await work()
    if (failed() && !offline.value && wait < 30_000) timer = setTimeout(() => void attempt(3 * wait), wait)
  }
  watch(offline, now => { clearTimeout(timer); if (!now) void attempt(1000) })
  onScopeDispose(() => { clearTimeout(timer) })
}
