/** How the drawings of the ranking come, and how one goes over into another. The times and the curve are those of motion.css. */
import { computed, onBeforeUnmount, onMounted, readonly, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { curveOf, still, timeOf, type Time } from '../motion/still.ts'

/** What comes with the page is printed along the scale. What takes the place of another drawing rises from its line. Anything else stands at once. */
export type Coming = 'ticks' | 'rise' | undefined
/**
 * The class of a drawing that is printed, together with data-arrive, from its first frame until it stands. Then both are taken off, or a page that was
 * hidden meanwhile would begin anew. When something else comes the drawing stands at once: a row that goes to another place in the document would be printed
 * from its beginning again.
 */
export function usePrint(comes: () => Coming): Readonly<Ref<'ink-ticks' | undefined>> {
  const prints = ref<'ink-ticks' | undefined>(comes() === 'ticks' && !still() ? 'ink-ticks' : undefined)
  let frame = 0, timer = 0
  const end = () => { cancelAnimationFrame(frame); clearTimeout(timer); prints.value = undefined }
  onMounted(() => { if (prints.value) frame = requestAnimationFrame(() => { timer = window.setTimeout(end, timeOf('grow') + timeOf('spread')) }) })
  watch(comes, how => { if (how === 'rise') end() })
  onBeforeUnmount(end)
  return readonly(prints)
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
type Numbers = readonly number[]
interface Glide {
  /** They shall stand there at once. */
  stiff?: () => boolean
  /** Where a drawing begins that rises. */
  line?: () => Numbers | undefined
  /** How the numbers that stand there look in the frame of the new ones. */
  fit?: (now: Numbers, to: Numbers) => Numbers
}
/** Numbers that go to their new places in one movement, from wherever they are now. Whatever happens to the drawing in the document, they go on. */
export function useGlide(at: () => Element | null, goal: () => Numbers, { stiff = () => false, line, fit = now => now }: Glide = {}): Readonly<Ref<Numbers>> {
  const now = shallowRef((!still() && line?.()) || goal())
  let stop = () => {}
  const go = (to: Numbers): void => {
    stop()
    const from = fit(now.value, to), drawing = at()
    if (still() || !drawing || stiff() || from.length !== to.length || from.every((one, i) => one === to[i])) { now.value = to; return }
    stop = follow(drawing, 'shut', way => { now.value = from.map((one, i) => one + (to[i]! - one) * way) }, () => { now.value = to })
  }
  watch(goal, go)
  onMounted(() => { if (now.value !== goal()) go(goal()) })
  onBeforeUnmount(() => stop())
  return now
}
const WHOLE = [1]
/** How far a drawing has risen from its line, 0 to 1. One that does not take the place of another stands at once. */
export function useRise(at: () => Element | null, rises: boolean, stiff?: () => boolean): ComputedRef<number> {
  const up = useGlide(at, () => WHOLE, { stiff, line: () => (rises ? [0] : undefined) })
  return computed(() => up.value[0]!)
}
/** Something travels to where it stands now, from so many pixels below that place. */
export const travel = (at: Element, from: number): Animation => at.animate({ transform: [`translateY(${from}px)`, 'none'] }, { duration: timeOf('shut'), easing: curveOf('ease') })
/** Whether any of it can be seen. */
export function inSight(at: Element): boolean { const { top, bottom } = at.getBoundingClientRect(); return bottom > 0 && top < innerHeight && bottom > top }
