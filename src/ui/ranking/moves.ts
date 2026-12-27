/** How the drawings of the ranking come, and how one goes over into another. The times and the curve are those of motion.css. */
import { onBeforeUnmount, onMounted, readonly, ref, shallowRef, watch, type Ref } from 'vue'
import { curveOf, still, timeOf, type Time } from '../motion/still.ts'

/** What comes with the page is printed along the scale. What takes the place of another drawing rises from its line. Anything else stands at once. */
export type Coming = 'ticks' | 'flood' | undefined
type ComingClass = 'ink-ticks' | 'ink-flood'
/** The rows of a list are printed one after the other (their --wait), but what rises does so in all of them together. */
export const turnOf = (coming: ComingClass): { '--wait'?: number } => (coming === 'ink-flood' ? { '--wait': 0 } : {})
/**
 * The class of a drawing that comes, together with data-arrive, from its first frame until it stands. Then both are taken off: a page
 * that was hidden meanwhile would begin anew.
 */
export function useComing(how: Coming): Readonly<Ref<ComingClass | undefined>> {
  const coming = ref<ComingClass | undefined>(how && !still() ? `ink-${how}` : undefined)
  let frame = 0, timer = 0
  const time = (): number => (how === 'ticks' ? timeOf('grow') + timeOf('spread') : timeOf('shut'))
  onMounted(() => { if (coming.value) frame = requestAnimationFrame(() => { timer = window.setTimeout(() => { coming.value = undefined }, time()) }) })
  onBeforeUnmount(() => { cancelAnimationFrame(frame); clearTimeout(timer) })
  return readonly(coming)
}

/**
 * Something that a script draws in every frame of one movement, from 0 to 1. The clock is an animation of the browser on the drawing: so the curve is
 * that of the style sheet, and whoever holds or slows the movements of the page has this one among them. What it gives back ends it early.
 */
export function follow(host: Element, time: Time, draw: (way: number) => void, done: () => void = () => {}): () => void {
  const clock = host.animate([], { duration: timeOf(time), easing: curveOf('ease') }), timing = clock.effect!
  let frame = 0
  const stop = () => { cancelAnimationFrame(frame); clock.cancel() }
  const next = () => {
    const { progress } = timing.getComputedTiming()
    if (typeof progress !== 'number') { stop(); done(); return }
    draw(progress)
    frame = requestAnimationFrame(next)
  }
  next()
  return stop
}
/** Numbers that go to their new places in one movement, from wherever they are now. `stiff` says that they shall stand there at once. */
export function useGlide(at: () => Element | null, goal: () => readonly number[], stiff: () => boolean): Readonly<Ref<readonly number[]>> {
  const now = shallowRef(goal())
  let stop = () => {}
  watch(goal, to => {
    stop()
    const from = now.value, drawing = at()
    if (still() || !drawing || stiff() || from.length !== to.length || from.every((one, i) => one === to[i])) { now.value = to; return }
    stop = follow(drawing, 'shut', way => { now.value = from.map((one, i) => one + (to[i]! - one) * way) }, () => { now.value = to })
  })
  onBeforeUnmount(() => stop())
  return now
}
/** Whether any of it can be seen. */
export function inSight(at: Element): boolean { const { top, bottom } = at.getBoundingClientRect(); return bottom > 0 && top < innerHeight && bottom > top }
