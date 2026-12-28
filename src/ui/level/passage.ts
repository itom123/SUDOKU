/** What of the page of a level goes along when the page changes (docs/MOTION.md, "Page changes"). */
import { ref, watch, type Ref } from 'vue'
import { placeOf } from '../../game/campaign.ts'
import { route, type Route } from '../app/router.ts'
import { session } from '../app/session.ts'
import type { Part } from '../motion/transition.ts'

/** The board whose figure the dial shows. Its page writes it down; until then it is the one that is next. */
export const onDial = ref<string | null>(null)
let next: string | null = null
watch(onDial, () => { next = session.next }, { flush: 'sync' })
/** The board that the dial will show when the player comes back to it: where he left the ring, unless another board is next by now. */
export const dialShows = (): string | null => (onDial.value !== null && next === session.next ? onDial.value : session.next)

export interface Passage {
  /** The board on this wall that is also seen on the other page: the one that is played there, or that stands there under the needle. Its figure goes from place to place. */
  figure: string | null
  /** The other page is a level too. Then the name keeps its place, however long the other one is. */
  beside: boolean
}
export function passageWith(other: Route | null, level: number): Passage {
  const id = other?.page === 'play' ? other.stage : other?.page === 'home' ? dialShows() : null
  return { figure: id !== null && placeOf(id)?.level === level ? id : null, beside: other?.page === 'level' }
}

/**
 * The parts that the page of a level has in common with the one before or after it. The shell reads the list when the page changes, and
 * the figure is in it only when that board hangs on this wall: a part that one of the two pages has not would hang in the air. So the
 * list is written anew as soon as the route has changed.
 */
export const LEVEL_PARTS: Part[] = ['number', 'name']
let left: Route | null = null
watch(route, (to, from) => {
  left = from
  const [here, other] = to.page === 'level' ? [to, from] : [from, to], figure = here.page === 'level' && passageWith(other, here.level).figure !== null
  LEVEL_PARTS.splice(0, LEVEL_PARTS.length, 'number', 'name', ...(figure ? ['figure' as const] : []))
}, { flush: 'sync' })

/** First the passage from the page before, and as soon as the player leaves, the one to the page where he goes. */
export function usePassage(level: number): Ref<Passage> {
  const passage = ref(passageWith(left, level))
  watch(route, next => { passage.value = passageWith(next, level) }, { flush: 'sync' })
  return passage
}
