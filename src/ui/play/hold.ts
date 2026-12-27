import { onBeforeUnmount } from 'vue'

/** Tells a long press from a press. Whoever moves away from the place wants neither. */
export function useHold(ms = 400) {
  let timer: ReturnType<typeof setTimeout> | undefined, held = false, x = 0, y = 0
  const rest = () => clearTimeout(timer)
  onBeforeUnmount(rest)
  return {
    down(event: PointerEvent, then: () => void) {
      rest()
      held = false
      if (event.button) return
      x = event.clientX; y = event.clientY
      timer = setTimeout(() => { held = true; then() }, ms)
    },
    move(event: PointerEvent) { if (Math.hypot(event.clientX - x, event.clientY - y) > 10) rest() },
    rest,
    /** The click at the end of a long press is none. To be called while the event is on its way down. */
    click(event: MouseEvent) { if (held && event.detail) event.stopImmediatePropagation(); held = false },
  }
}
