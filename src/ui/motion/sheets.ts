/**
 * The movements of the sheets. A sheet is a room as large as the window with a paper that stands on its floor. The paper rises from
 * below; when it is taken away the page is free at once, and a picture of the paper sinks. A sheet that takes the place of another one,
 * and another page of the same sheet, push the old contents aside while the edge of the paper moves to its new height. Each movement
 * begins where the one before has come to.
 */
import { curveOf, still, timeOf } from './still.ts'
import { pageChanges } from './transition.ts'

/** `down`: how far below its place the paper stood. `scrolled`: how far its contents had been pulled up. */
interface Picture { element: HTMLElement; high: number; down: number; scrolled: number }
/** The picture of a paper that is on its way down. `fresh`: it has been taken away in this moment, and another one may be about to take its place. */
interface Sinking extends Picture { fresh: boolean; end(): void }
let sinking: Sinking | null = null
/** A page has been chosen while it sinks. It goes with the old page and does not sink on over the new one. */
export const drown = (): void => sinking?.end()

const placeOf = (element: Element): DOMMatrixReadOnly => new DOMMatrixReadOnly(getComputedStyle(element).transform)
/** How far below its place a paper stands at this moment, in px. */
export const lowered = (paper: Element): number => placeOf(paper).m42
/** It keeps the place that it has come to. */
export function halt(paper: HTMLElement): void {
  const down = lowered(paper)
  for (const running of paper.getAnimations()) running.cancel()
  paper.style.transform = down ? `translateY(${down}px)` : ''
}

/** `still`: as it stands in this frame, with everything in it that is on its way. Else only what it holds now, at its place. */
function pictureOf(paper: HTMLElement, still = false): Picture {
  const element = paper.cloneNode(true) as HTMLElement
  element.inert = true
  element.setAttribute('aria-hidden', 'true')
  if (still) [...paper.children].forEach((part, i) => { const { transform } = getComputedStyle(part); if (transform !== 'none') (element.children[i] as HTMLElement).style.transform = transform })
  else for (const part of element.querySelectorAll('[data-picture]')) part.remove()
  // What would be loaded anew, and what may stand only once.
  for (const part of element.querySelectorAll('iframe')) part.remove()
  for (const part of element.querySelectorAll('[id], [autofocus]')) for (const name of ['id', 'autofocus']) part.removeAttribute(name)
  return { element, high: paper.offsetHeight, down: lowered(paper), scrolled: bodyOf(paper)?.scrollTop ?? 0 }
}
const bodyOf = (paper: Element) => paper.querySelector(':scope > .sheet-body')
/** A copy begins at its top. Once it is in the page it can stand where the original stood. */
function scrollLike({ element, scrolled }: Picture): void { const body = bodyOf(element); if (body) body.scrollTop = scrolled }

/** To be called before a paper is taken out of the page. `speed` in px/ms, when a finger has thrown it. */
export function sink(paper: HTMLElement, speed = 0): void {
  sinking?.end()
  // With a page that changes the sheet goes as it stands, behind the edge of the new page.
  if (still() || pageChanges() || !paper.offsetHeight || !HTMLElement.prototype.showPopover) return
  const picture = pictureOf(paper, true), { element, high, down } = picture, room = document.createElement('div'), zone = paper.closest<HTMLElement>('[data-zone]')?.dataset.zone
  room.className = 'sheet-room'
  room.popover = 'manual'
  if (zone) room.dataset.zone = zone
  element.style.transform = `translateY(${down}px)`
  room.append(element)
  const own: Sinking = { ...picture, fresh: true, end() { if (sinking === own) sinking = null; room.remove() } }
  sinking = own
  queueMicrotask(() => {
    if (sinking !== own) return
    own.fresh = false
    document.body.append(room)
    room.showPopover()
    scrollLike(picture)
    // Thrown faster than it would go by itself, it keeps its speed.
    const whole = timeOf('leave'), thrown = (high - down) / speed, quick = thrown < whole
    element.animate({ transform: [`translateY(${down}px)`, 'translateY(100%)'] }, { duration: quick ? thrown : whole, easing: quick ? 'linear' : curveOf('ease-out'), fill: 'forwards' }).finished.then(own.end, own.end)
  })
}

/** To be called when a paper stands in the page: it comes from below, goes on from where the one before has come to, or takes its place. */
export function rise(paper: HTMLElement): void {
  const before = sinking, edge = before ? before.high - (before.fresh ? before.down : lowered(before.element)) : 0
  before?.end()
  if (still()) return
  const high = paper.offsetHeight
  if (before?.fresh) { pushIn(paper, before, 1, high - edge); return }
  const from = Math.max(0, high - edge)
  paper.animate({ transform: [`translateY(${from}px)`, 'none'] }, { duration: timeOf('shut'), easing: curveOf('ease-in') })
}

/** To be called before the contents of a paper change. What it gives back is to be called when the new ones stand: they come from the right when the player goes deeper, else from the left. */
export function push(paper: HTMLElement): (deeper: boolean) => void {
  if (still() || !paper.offsetHeight) return () => { /* nothing moves */ }
  const before = pictureOf(paper), edge = before.high - before.down, aside = placeOf(paper.firstElementChild!).m41
  return deeper => { pushIn(paper, before, deeper ? 1 : -1, paper.offsetHeight - edge, aside) }
}
function pushIn(paper: HTMLElement, before: Picture, side: 1 | -1, lift: number, aside = 0): void {
  for (const old of paper.querySelectorAll('[data-picture]')) old.remove()
  for (const running of paper.getAnimations({ subtree: true })) if (!(running instanceof CSSTransition || running instanceof CSSAnimation)) running.cancel()
  const wide = paper.clientWidth * side, timing = { duration: timeOf('slide'), easing: curveOf('ease') }, now = [...paper.children]
  before.element.removeAttribute('style')
  before.element.dataset.picture = ''
  paper.append(before.element)
  scrollLike(before)
  const end = () => before.element.remove()
  before.element.animate({ transform: [`translateX(${aside}px)`, `translateX(${-wide}px)`] }, { ...timing, fill: 'forwards' }).finished.then(end, end)
  for (const part of now) part.animate({ transform: [`translateX(${aside + wide}px)`, 'none'] }, timing)
  if (lift) paper.animate({ transform: [`translateY(${lift}px)`, 'none'] }, timing)
}

/** After a finger has let go of a paper that is to stay. */
export function settle(paper: HTMLElement): void {
  const down = lowered(paper)
  paper.style.transform = ''
  if (down && !still()) paper.animate({ transform: [`translateY(${down}px)`, 'none'] }, { duration: timeOf('slide'), easing: curveOf('ease') })
}
