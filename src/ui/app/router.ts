import { shallowRef } from 'vue'
import { waitsForPage } from './offline.ts'

export type Route =
  | { page: 'home' }
  | { page: 'level'; level: number }
  | { page: 'play'; stage: string }
  | { page: 'daily'; month?: string }
  | { page: 'lessons' } | { page: 'lesson'; id: string }
  | { page: 'history' } | { page: 'ranking' } | { page: 'record' } | { page: 'certificate' } | { page: 'about' }
  | { page: 'open'; board?: string }
  | { page: 'missing' }

/** A damaged address is read as it stands. */
function plain(text: string): string { try { return decodeURIComponent(text) } catch { return text } }
export function parse(path: string, hash = ''): Route {
  const [head = '', tail = '', more = ''] = path.replace(/^\/+|\/+$/g, '').split('/')
  const level = /^([1-9]|1[0-2])$/
  if (!head) return { page: 'home' }
  if (more) return { page: 'missing' }
  if (head === 'level' && level.test(tail)) return { page: 'level', level: Number(tail) }
  if (head === 'play' && (/^([1-9]|1[0-2])-([1-9]|1[0-2])$/.test(tail) || /^d-\d{4}-\d{2}-\d{2}$/.test(tail))) return { page: 'play', stage: tail }
  if (head === 'daily' && (!tail || /^\d{4}-(0[1-9]|1[0-2])$/.test(tail))) return { page: 'daily', ...(tail ? { month: tail } : {}) }
  if (head === 'lessons') return tail ? { page: 'lesson', id: tail } : { page: 'lessons' }
  if (head === 'open' && !tail) return { page: 'open', ...(hash.length > 1 ? { board: plain(hash.slice(1)) } : {}) }
  if (!tail && (head === 'history' || head === 'ranking' || head === 'record' || head === 'certificate' || head === 'about')) return { page: head }
  return { page: 'missing' }
}

/** How far a page lies from the marks on top. Those that have a mark stand side by side, in the order of the marks. */
const DEPTH: Readonly<Record<Route['page'], number>> = { daily: 0, lessons: 0, home: 0, ranking: 0, record: 1, level: 1, lesson: 1, open: 1, about: 1, missing: 1, history: 2, certificate: 2, play: 3 }
const MARKS: readonly Route['page'][] = ['daily', 'lessons', 'home', 'ranking']
/**
 * Whether a page lies deeper than the one before or on the way back. Side by side the place decides: the mark, the number of the level,
 * where 1 follows 12. Null: the same page goes on with something else, a board after a board, a month after a month.
 */
export function wayOf(from: Route, to: Route): 'deeper' | 'back' | null {
  if (from.page === to.page && (to.page === 'play' || to.page === 'daily')) return null
  if (from.page === 'level' && to.page === 'level') return (to.level - from.level + 12) % 12 <= 6 ? 'deeper' : 'back'
  const down = DEPTH[to.page] - DEPTH[from.page] || MARKS.indexOf(to.page) - MARKS.indexOf(from.page)
  return down < 0 ? 'back' : 'deeper'
}

const here = () => parse(location.pathname, location.hash)
export const route = shallowRef<Route>(typeof location === 'undefined' ? { page: 'home' } : here())

/** How the player has come to the page of `route`. */
export interface Coming {
  /** `first`: the tab begins here. `on`: he went on. `back` and `forward`: along what he had seen before. */
  readonly how: 'first' | 'on' | 'back' | 'forward'
  /** Where this page stood when he left it. */
  readonly y: number
  /** The link that he pressed. */
  readonly pressed?: Element | null
  /** The browser has moved the pages itself, as under a finger that swipes back. */
  readonly drawn?: boolean
}
let coming: Coming = { how: 'first', y: 0 }
export const howCome = (): Coming => coming
export const cameBack = (): boolean => coming.how === 'back' || coming.how === 'forward'

/**
 * The number of this page in the history of the tab, and where the others were left. The page changes with a movement, so the browser
 * cannot know when to scroll: we do it. An entry without a state was opened by its address, and has to stay without one: the game goes by that.
 */
let at = 0
const places = new Map<number, number>()
const state = (): { at?: number; y?: number } | null => history.state
function keep(): void {
  places.set(at, scrollY)
  if (state()) history.replaceState({ ...state(), y: Math.round(scrollY) }, '')
}

export function go(path: string, { replace = false, pressed = null as Element | null } = {}): void {
  if (path === location.pathname + location.hash) return
  keep()
  if (!replace) at++
  history[replace ? 'replaceState' : 'pushState']({ at, y: 0 }, '', path)
  // A game that is never closed gets its new release here: between two pages, and so between two boards.
  if (waitsForPage()) { location.reload(); return }
  coming = { how: 'on', y: 0, pressed }
  route.value = here()
}
/** The way back that a page shows itself, because a game with an icon of its own has no button of a browser. `above`: where it leads when nothing of ours was seen before. */
export function back(above: string): void { if (at > 0) history.back(); else go(above, { replace: true }) }
/** Page links stay ordinary links; this catches the plain clicks. */
export function startRouter(): void {
  history.scrollRestoration = 'manual'
  at = state()?.at ?? 0
  coming = { how: 'first', y: state()?.y ?? 0 }
  addEventListener('pagehide', keep)
  addEventListener('popstate', event => {
    places.set(at, scrollY)
    const before = at
    at = state() ? state()!.at ?? before - 1 : 0
    coming = { how: at > before ? 'forward' : 'back', y: places.get(at) ?? state()?.y ?? 0, drawn: (event as PopStateEvent).hasUAVisualTransition }
    route.value = here()
  })
  addEventListener('hashchange', () => { route.value = here() })
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    // By the way of the event and not by the tree: what redraws itself when it is pressed has left the tree by now.
    const link = event.composedPath().find((part): part is HTMLAnchorElement => part instanceof HTMLAnchorElement && part.hasAttribute('href'))
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin || !link.getAttribute('href')!.startsWith('/')) return
    event.preventDefault()
    go(link.pathname + link.hash, { pressed: link })
  })
}
