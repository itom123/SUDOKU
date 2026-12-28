/**
 * The answer to a finger, for the whole interface. From the first frame on the control under it carries data-pressed, and the
 * touched point stands in --press-x, --press-y and --press-r, the way to its farthest corner. motion.css says which controls are
 * flooded from there; any other part can go by data-pressed as well.
 */
export const CONTROL = 'button, a[href], label, .ink-press'
/** So far, in px, a finger rolls while it presses, and it is still a press: a phone counts in the same way. What can be dragged as well moves only behind that, whatever it is. */
export const ROLL = 10
/** A short tap is seen for so long. In a list that scrolls, the finger may be about to pull it: there the answer waits a moment. */
const LEAST = 90, PULL = 70

const timers = new WeakMap<HTMLElement, number>()
const rolls = (at: Element): boolean => {
  for (let part = at.parentElement; part && part !== document.body; part = part.parentElement)
    if (part.scrollHeight > part.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(part).overflowY)) return true
  return document.documentElement.scrollHeight > innerHeight + 1
}
interface Press { at: HTMLElement; since: number; timer: number }
export function startPress(): void {
  const presses = new Map<number, Press>()
  const show = (press: Press) => { press.timer = 0; press.since = performance.now(); clearTimeout(timers.get(press.at)); press.at.dataset.pressed = '' }
  function down(event: PointerEvent) {
    const at = event.button ? null : (event.target as Element | null)?.closest?.<HTMLElement>(CONTROL)
    if (!at || at.matches(':disabled, [aria-disabled=true]')) return
    const box = at.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top
    for (const [name, value] of [['x', x], ['y', y], ['r', Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y))]] as const) at.style.setProperty(`--press-${name}`, `${value.toFixed(1)}px`)
    const press: Press = { at, since: 0, timer: 0 }
    presses.set(event.pointerId, press)
    if (event.pointerType === 'touch' && rolls(at)) press.timer = window.setTimeout(show, PULL, press); else show(press)
  }
  function up(event: PointerEvent) {
    const press = presses.get(event.pointerId)
    if (!press) return
    // A mouse that is still on the control goes on holding it
    if (event.type === 'pointerout' && (event.pointerType === 'touch' || press.at.contains(event.relatedTarget as Node | null))) return
    presses.delete(event.pointerId)
    if (press.timer) { clearTimeout(press.timer); if (event.type !== 'pointerup') return; show(press) }
    timers.set(press.at, window.setTimeout(() => delete press.at.dataset.pressed, Math.max(0, LEAST - performance.now() + press.since)))
  }
  document.addEventListener('pointerdown', down, { capture: true, passive: true })
  for (const end of ['pointerup', 'pointercancel', 'pointerout'] as const) document.addEventListener(end, up, { capture: true, passive: true })
  // Without a listener for touches Safari on a phone shows no :active.
  document.addEventListener('touchstart', () => { /* nothing to do */ }, { passive: true })
}
