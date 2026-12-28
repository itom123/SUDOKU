/** The keys of a page with a ring, beside the arrows, Home, End and Enter, which belong to the ring. */
import { onBeforeUnmount, onMounted } from 'vue'
import { letterOf } from '../../game/input.ts'
import { session } from '../app/session.ts'

type Acts = Readonly<Record<string, () => void>>
/** `keys` by their names. `signs`: small letters and other signs. A setting switches these off, because who dictates to his computer would press them without meaning to. */
export function useRingKeys(keys: Acts, signs: Acts): void {
  function down(event: KeyboardEvent): void {
    const { target, key } = event
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]') || (target instanceof Element && target.closest('input, textarea, select'))) return
    // An enlarged page is longer than its window, and then the named keys scroll it, as anywhere.
    const named = document.documentElement.scrollHeight > innerHeight + 1 ? undefined : keys[key], act = named ?? (session.settings.shortcuts ? signs[key] ?? signs[letterOf(event)] : undefined)
    if (!act) return
    event.preventDefault()
    act()
  }
  onMounted(() => addEventListener('keydown', down))
  onBeforeUnmount(() => removeEventListener('keydown', down))
}
