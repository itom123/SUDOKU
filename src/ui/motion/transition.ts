import type { Route } from '../app/pages.ts'
import { still } from './still.ts'

/** Behind which edge the new page is uncovered: `deeper` from right to left, `back` from left to right, `open` out of the circle of a hub. */
export type Way = 'deeper' | 'back' | 'open'
/**
 * What two pages can have in common. It goes from its place on the old page to its place on the new one instead of being cut by the
 * edge. The element carries data-part, and the file of the page says defineOptions({ parts: ['number'] }), because the old page
 * has to know it before the new one is drawn. Where a page has several figures, the one that was pressed is meant.
 */
export type Part = 'marks' | 'number' | 'name' | 'figure'
/** What a page has to give and to take. A function where it depends on the other page: the figure of another board does not turn into its own. */
export type Parts = readonly Part[] | ((other: Route) => readonly Part[])
declare module 'vue' { interface ComponentCustomOptions { parts?: Parts } }
export interface Passage {
  way: Way
  /** For `open`: the round button that was pressed. Its ink is the rim in which the new page opens. */
  hub?: Element | null
  parts?: readonly Part[]
  /** The link that was pressed, and on the way back the address of the page that is left: the part inside such a link comes first. */
  pressed?: Element | null
  left?: string
}

interface Moving { readonly view: ViewTransition; clean(): void }
let moving: Moving | undefined, changing = false
/** The page is being exchanged at this moment. What goes with it needs no movement of its own. */
export const pageChanges = (): boolean => changing
/** Once the new page stands and nothing of its change moves any more; at once where nothing does. What takes long to draw waits for it, because it would hold the edge up in the middle of its way. */
export const pageStands = async (): Promise<void> => { await moving?.view.finished.catch(() => { /* it never came */ }) }
/**
 * WebKit, and with it every browser on an iPhone, crashes when it changes whether the window can scroll while a transition runs or has
 * only just ended: a longer page comes, or a sheet locks the window (seen in build 2413, December 2026). So there the window can scroll
 * at all times (data-brittle in motion.css), a long page comes and goes at once, and whatever has ended a transition, the next page
 * waits until a frame was drawn without it. A change here needs thousands of hasty changes of page as a test: one crash in a thousand
 * is easily missed.
 */
export const BRITTLE = typeof navigator !== 'undefined' && /AppleWebKit\/(?!537\.36)/.test(navigator.userAgent)
if (BRITTLE) document.documentElement.dataset.brittle = ''
/** A frame has really been drawn. Where nobody looks none is, and then nothing has to be waited for. */
const frame = (): Promise<void> => new Promise(done => {
  if (document.hidden) { done(); return }
  requestAnimationFrame(() => setTimeout(done))
  setTimeout(done, 1000) // the tab is hidden just now
})
/** One that is cut off early still calls its exchange, later. So first it has to be over, and then the frame counts. */
let drawn = Promise.resolve()
/** The movement ends at once and leaves nothing behind. */
function end(): void {
  if (!moving) return
  const { view, clean } = moving
  moving = undefined
  view.skipTransition()
  clean()
  if (BRITTLE) drawn = view.finished.then(frame, frame)
}

/** Where the window opens: the middle and the radius of a hub, and how far it is from there to the farthest corner. For the keyframes ink-open and ink-rim. */
export function circleOf(hub: Element): Record<string, string> {
  const { left, top, width, height } = hub.getBoundingClientRect(), x = left + width / 2, y = top + height / 2
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  return Object.fromEntries(Object.entries({ x, y, from: Math.min(width, height) / 2, to: far }).map(([name, value]) => [`--open-${name}`, `${value}px`]))
}
/** Whether something stands on the page. checkVisibility() would say it as well, but Safari has it since 17.4 only, and there no hub opened a board before. */
export const stands = (element: Element): boolean => element.getClientRects().length > 0
type Named = Partial<Record<Part | 'hub', HTMLElement>>
/** Gives the parts their names for the browser. A name may stand only once on a page, so it never stands in a style sheet. */
function nameParts(parts: readonly Part[], first: Element | null | undefined): Named {
  const named: Named = {}
  for (const part of parts) {
    const which = `[data-part='${part}']`, found = [...(first?.querySelectorAll<HTMLElement>(which) ?? []), ...document.querySelectorAll<HTMLElement>(which)].find(stands)
    if (!found) continue
    found.style.setProperty('view-transition-name', `ink-${part}`)
    named[part] = found
  }
  return named
}
const unname = (named: Named): void => Object.values(named).forEach(element => element.style.removeProperty('view-transition-name'))
const highOf = ({ figure }: Named): number => figure?.getBoundingClientRect().height ?? 0

/**
 * While a page changes the window shows pictures of the two, and a press meets none of the things in them. So the first press ends
 * the movement, and is handed on to what stands in that place. Nobody waits for a page.
 */
function handOn(event: PointerEvent): void {
  if (!moving || !event.isTrusted) return
  end()
  const hit = document.elementFromPoint(event.clientX, event.clientY), root = document.documentElement
  if (event.target !== root || !hit || hit === root) return
  event.stopImmediatePropagation()
  hit.dispatchEvent(new PointerEvent('pointerdown', event))
  try { hit.setPointerCapture(event.pointerId) } catch { /* the finger has gone already */ }
  // A mouse makes its click of the press and the release, and the press has met the root.
  const click = (made: MouseEvent) => {
    if (made.target !== root || !made.isTrusted) return
    made.stopImmediatePropagation()
    if (hit.contains(document.elementFromPoint(made.clientX, made.clientY))) hit.dispatchEvent(new MouseEvent('click', made))
  }
  addEventListener('click', click, { capture: true, once: true })
  setTimeout(() => removeEventListener('click', click, true), 1000)
}

/**
 * Exchanges the page: at once where nothing shall move or the browser has no view transitions, else as `passage` says. It is done as
 * soon as the new page stands; the movement goes on by itself. Another change ends the one before.
 */
export async function changePage(change: () => Promise<void>, passage: Passage | null): Promise<void> {
  const exchange = async () => { changing = true; try { await change() } finally { changing = false } }
  end()
  await drawn
  if (!passage || still() || !('startViewTransition' in document)) return exchange()
  const { way, hub, parts = [], pressed, left } = passage, root = document.documentElement, circle = way === 'open' && hub ? circleOf(hub) : {}
  let named = nameParts(parts, pressed)
  if (hub instanceof HTMLElement) { hub.style.setProperty('view-transition-name', 'ink-hub'); named.hub = hub }
  // For the same reason the root is at rest when it begins, and what the style sheet has to know is said in the exchange.
  void root.offsetHeight
  const view = document.startViewTransition(async () => {
    const before = highOf(named)
    unname(named)
    if (moving === own) {
      root.dataset.way = way
      for (const [name, value] of Object.entries(circle)) root.style.setProperty(name, value)
    }
    await exchange()
    if (moving !== own) return
    named = nameParts(parts, left ? [...document.querySelectorAll(`a[href='${CSS.escape(left)}']`)].find(link => link.querySelector('[data-part]')) : null)
    // Of a figure that shrinks a lot, as from the dial into the wall, the old picture is shown until it has arrived: the new one, drawn so large, would be a blur.
    root.toggleAttribute('data-shrinks', highOf(named) > 0 && before > 1.5 * highOf(named))
  })
  const own: Moving = moving = {
    view,
    clean() {
      unname(named)
      delete root.dataset.way
      delete root.dataset.shrinks
      for (const name of Object.keys(circle)) root.style.removeProperty(name)
      removeEventListener('pointerdown', handOn, true)
    },
  }
  addEventListener('pointerdown', handOn, true)
  const over = () => { if (moving === own) end() }
  view.finished.then(over, over)
  view.ready.catch(() => { /* ended by a press or by another change */ })
  await view.updateCallbackDone
}
