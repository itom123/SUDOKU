import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'
import { cameBack, howCome } from '../app/router.ts'
import { still, timeOf, type Time } from './still.ts'

/** The player has just opened the game, with this page. Every other page comes behind an edge, and what is uncovered there stands: the edge is the movement. */
const opens = (): boolean => !still() && howCome().how === 'first'
/**
 * The movement on arrival. True from the first frame of the page until `time` is over (with the spread of its parts, unless `whole`),
 * for data-arrive on the page or on a part of it. It runs once, when the game is opened: not on the pages after the first one, not when
 * data arrive again, and not when nothing shall move.
 */
export function useOnce(time: Time = 'grow', { whole = false } = {}): Readonly<Ref<boolean>> {
  const arriving = ref(typeof document !== 'undefined' && opens())
  let frame = 0, timer = 0
  // The clock starts with the first frame that is drawn: while a page changes there is none.
  onMounted(() => { if (arriving.value) frame = requestAnimationFrame(() => { timer = window.setTimeout(() => { arriving.value = false }, timeOf(time) + (whole ? 0 : timeOf('spread'))) }) })
  onBeforeUnmount(() => { cancelAnimationFrame(frame); clearTimeout(timer) })
  return readonly(arriving)
}

/**
 * v-sight on a part of a long page: its movement on arrival waits until the part comes into view for the first time. What is in view when
 * the page itself comes stands, unless the game opens with it, and on the way back all of it does.
 */
const eyes = new WeakMap<HTMLElement, IntersectionObserver>()
const isSeen = (at: HTMLElement): boolean => { const { top, bottom } = at.getBoundingClientRect(); return top < innerHeight && bottom > 0 }
export const vSight = {
  mounted(at: HTMLElement) {
    if (still() || cameBack()) return
    at.dataset.wait = ''
    const eye = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      eye.disconnect()
      delete at.dataset.wait
      at.dataset.arrive = ''
      setTimeout(() => delete at.dataset.arrive, timeOf('grow') + timeOf('spread'))
    }, { threshold: 0.2 })
    eyes.set(at, eye)
    // Where the page begins is known with its first frame: until then it may go to the part that its address names.
    requestAnimationFrame(() => { if (!opens() && isSeen(at)) delete at.dataset.wait; else eye.observe(at) })
  },
  beforeUnmount(at: HTMLElement) { eyes.get(at)?.disconnect() },
}
