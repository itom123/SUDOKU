import { onBeforeUnmount, onMounted, shallowRef, type Ref } from 'vue'
import { roundTo, type Plan, type Room } from './geometry.ts'

/** The space of a part, and where it stands in the window. `small`: a phone. `scrolls`: the page, or the part of it round the board, is longer than its window. */
export interface Place extends Room { readonly left: number; readonly top: number; readonly small: boolean; readonly scrolls: boolean }
const page = (): HTMLElement => document.documentElement
function scrollsRound(part: HTMLElement): boolean {
  for (let at = part.parentElement; at; at = at.parentElement)
    if (at.scrollHeight > at.clientHeight + 1 && (at === page() || /auto|scroll/.test(getComputedStyle(at).overflowY))) return true
  return false
}

/** Measures an element before the first paint and whenever its size or the scale of the screen changes. */
export function useRoom(root: Ref<HTMLElement | null>) {
  const room = shallowRef<Place>({ width: 0, height: 0, dpr: 1, left: 0, top: 0, small: false, scrolls: false })
  function measure() {
    if (!root.value) return
    // The computed size knows parts of a pixel and nothing of a dialog that is just sliding in
    const style = getComputedStyle(root.value), box = root.value.getBoundingClientRect()
    room.value = {
      width: parseFloat(style.width) || 0, height: parseFloat(style.height) || 0, dpr: devicePixelRatio || 1, left: box.left, top: box.top,
      small: Math.min(innerWidth, innerHeight) < 600, scrolls: scrollsRound(root.value),
    }
  }
  const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
  onMounted(() => { measure(); eye?.observe(root.value!); addEventListener('resize', measure) })
  onBeforeUnmount(() => { eye?.disconnect(); removeEventListener('resize', measure) })
  /** Where the inner corner of the frame stands: on the axis of the room, on whole device pixels of the window. */
  function seatOf({ seenWidth, seenHeight, strip }: Plan) {
    const { width, height, left, top, dpr } = room.value, on = (start: number, free: number) => roundTo(start + free / 2, dpr) - start
    return { left: on(left, width - seenWidth), top: on(top, height - seenHeight - strip) }
  }
  return { room, measure, seatOf }
}
