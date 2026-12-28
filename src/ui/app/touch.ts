/**
 * The finger, for the whole game: what styles/touch.css cannot say. main.ts calls startTouch() once, and nobody else stops a menu, a
 * lifted link or a zoom. docs/PHONE.md has the reasons and what each browser does.
 */
import { watch } from 'vue'
import { t } from '../../i18n/index.ts'
import { CONTROL } from '../motion/press.ts'
import { APPLE } from './device.ts'
import { session } from './session.ts'
import { createTeller, type Start } from './spread.ts'
import { notice, toast } from './toast.ts'

const page = (): HTMLElement => document.documentElement
/** The window is enlarged from the start for whoever has asked his phone for larger words (public/theme.js). That is no zoom. */
const atRest = (): number => Number(page().dataset.larger ?? 1)
/** The page is wider than its window, by more than a rounding. Hardly a phone is as narrow as that: the browser itself has enlarged the page. */
const isNarrow = (): boolean => page().scrollWidth > page().clientWidth + 1
/** The page is enlarged, and more of it is out of sight than the empty paper at one of its edges. Then one finger has to move it. */
export const magnified = (): boolean => page().scrollWidth - (visualViewport?.width ?? innerWidth) > 16
/** The page itself has this touch: two fingers that may zoom it, or one that moves what is enlarged. Then nothing on it may take it. */
export const isForPage = (event: TouchEvent): boolean => page().hasAttribute('data-pinch') && (event.touches.length > 1 || magnified())

/** An iPhone takes a finger that comes from the edge as the way back, unless the page refuses its first touch. It begins so far from the edge. */
const EDGE = 24
/** For what is dragged up to the edges of the window. A link or a button there keeps its press, which a refused touch would take away. */
export function guardEdge(event: TouchEvent): void {
  const { clientX: x } = event.touches[0]!
  if (APPLE && event.cancelable && !magnified() && (x < EDGE || x > innerWidth - EDGE) && !(event.target as Element).closest('a, button')) event.preventDefault()
}

/** A finger on the glass, and the control that it has met. `alone`: no other finger was there meanwhile. */
interface Finger extends Start { readonly at: HTMLElement | null; alone: boolean; pressed: boolean }
/** What stays longer, in ms, or goes further, in px, is no press. A browser counts in much the same way. */
const LONG = 500, FAR = 16
/**
 * A browser makes a click of a finger only while it is alone on the glass. But two thumbs play at once, and a hand that holds the phone
 * rests on it. So the click of a finger in company is made here, when the finger goes. The keys and the tools of a board answer as soon
 * as the next finger comes, or a digit would go into the cell that this next finger chooses.
 */
function countFingers(): void {
  const fingers = new Map<number, Finger>(), controlAt = (at: EventTarget | null) => (at instanceof Element ? at.closest<HTMLElement>(CONTROL) : null)
  function press(finger: Finger, now: number): void {
    const { at, x: clientX, y: clientY, since, pressed } = finger
    if (!at || pressed || at.matches(':disabled') || now - since > LONG) return
    finger.pressed = true
    at.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX, clientY }))
  }
  // The pointer of a finger comes before its touch, so all fingers that are known here were there before.
  document.addEventListener('pointerdown', ({ pointerType, timeStamp }) => { if (pointerType === 'touch') for (const finger of fingers.values()) if (finger.at?.closest('.pad, .play-tools')) press(finger, timeStamp) }, true)
  document.addEventListener('touchstart', ({ touches, changedTouches, timeStamp: since }) => {
    // Asked now, because the board has opened its close view already when the page hears that the fingers have moved.
    const there = Array.from(touches, touch => touch.identifier), close = document.querySelector('.board-grid[data-opens], .board-scroll[data-close]') !== null
    for (const id of fingers.keys()) if (!there.includes(id)) fingers.delete(id)
    for (const { identifier, target, clientX: x, clientY: y } of changedTouches) fingers.set(identifier, { at: controlAt(target), x, y, since, close, alone: true, pressed: false })
    if (there.length > 1) for (const finger of fingers.values()) finger.alone = false
  }, { capture: true, passive: true })
  const tell = createTeller({ may: () => !page().hasAttribute('data-pinch') && !notice.value, say: () => toast(t('set.pinchWhere')) })
  document.addEventListener('touchmove', ({ touches }) => {
    const [one, other] = Array.from(touches)
    if (touches.length !== 2 || !one || !other) return
    const a = fingers.get(one.identifier), b = fingers.get(other.identifier)
    if (a && b) tell([a, b], [{ x: one.clientX, y: one.clientY }, { x: other.clientX, y: other.clientY }])
  }, { capture: true, passive: true })
  document.addEventListener('touchend', event => {
    for (const { identifier, clientX: x, clientY: y } of event.changedTouches) {
      const finger = fingers.get(identifier)
      fingers.delete(identifier)
      if (!finger?.at || finger.alone) continue
      if (event.cancelable) event.preventDefault() // a browser that makes a click here all the same would press twice
      if (Math.hypot(x - finger.x, y - finger.y) < FAR && controlAt(document.elementFromPoint(x, y)) === finger.at) press(finger, event.timeStamp)
    }
  }, { passive: false })
  document.addEventListener('touchcancel', ({ changedTouches }) => { for (const { identifier } of changedTouches) fingers.delete(identifier) })
}

export function startTouch(): void {
  const root = page()
  /** A finger or a mouse, whichever was here last: some computers have both. A pen rests like a finger. */
  const by = (kind: string): void => { root.toggleAttribute('data-finger', kind !== 'mouse') }
  by(matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse')
  document.addEventListener('pointerdown', ({ pointerType }) => by(pointerType), { capture: true, passive: true })
  countFingers()

  /** Android opens a menu under a finger that rests, and lifts links and pictures. Where words can be taken along, it may. */
  const calm = (event: Event): void => { if (root.hasAttribute('data-finger') && event.target instanceof Element && getComputedStyle(event.target).getPropertyValue('--marks').trim() !== 'text') event.preventDefault() }
  addEventListener('contextmenu', calm, true)
  addEventListener('dragstart', calm, true)

  // Two fingers zoom when the player wants it, and always where the page is enlarged: nobody shall be locked in there.
  const look = (): void => {
    root.toggleAttribute('data-near', magnified())
    root.toggleAttribute('data-pinch', session.settings.pinch || isNarrow() || (visualViewport?.scale ?? 1) > atRest() * 1.01)
  }
  watch(() => session.settings.pinch, look, { immediate: true })
  visualViewport?.addEventListener('resize', look)
  if (!APPLE) return
  // A second lock for WebKit, which has events of its own for two fingers. On a Mac they are the trackpad, and that stays as it is.
  addEventListener('gesturestart', event => { if (!root.hasAttribute('data-pinch')) event.preventDefault() }, { passive: false })
  // And for two taps on plain words where the window is enlarged from the start (touch.css, at its end).
  let before = -Infinity
  addEventListener('touchend', event => {
    const twice = event.timeStamp - before < 350
    before = event.timeStamp
    if (twice && event.cancelable && atRest() > 1 && !root.hasAttribute('data-pinch') && !(event.target as Element).closest('a, button, label, input, textarea')) event.preventDefault()
  }, { passive: false })
}
