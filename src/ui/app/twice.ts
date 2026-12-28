/** So close in time, in ms, and in place, in px, two presses are a pair. And for so long, in ms, a new page is too new to have been meant. */
const PAIR = 500, FAR = 16, NEW = 300
type Place = Pick<MouseEvent, 'clientX' | 'clientY'>
const near = (a: Place, b: Place): boolean => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) < FAR
/**
 * What a press meets in this place: a control, or whatever else stands there. A control that the next page has again in the same place, as
 * the way to the next level, has a name for that, data-same, so that one can go on with it as fast as one likes. One that becomes another act
 * by the press, as the hub of a card, gets such a name with it.
 */
function standsAt({ clientX, clientY }: Place): unknown {
  const hit = document.elementFromPoint(clientX, clientY), at = hit?.closest<HTMLElement>('a, button, label') ?? hit
  return (at instanceof HTMLElement && at.dataset.same) || at
}
let came = -Infinity
/** Another page stands there. On a slow line that is long after the press which has asked for it, and the next impatient one may be on its way. */
export function pageCame(): void { came = performance.now() }

/**
 * A press can bring up something else under the finger: another page, a sheet, the keys that the pause has covered. The second of two quick
 * taps, or of a double click, would press that before anybody has seen it, and write a digit or switch something off. So for a moment a place
 * that was pressed takes presses only as long as the same thing stands there. Whoever has missed a button by a little can press again at once.
 * What cannot be undone is a red button, and that is never pressed by the second of a pair. Keys have no place, and count.
 *
 * Nobody hears of such a finger, from the moment it comes down: no key lights up, and on a board no cell is chosen.
 */
export function guardTwice(): void {
  /** The last press that counted, with what stood there then, and the place where the last one has come down that does not count. */
  let last: Place & { time: number; stood: unknown } | null = null, early: Place | null = null
  function isEarly(event: MouseEvent): boolean {
    if (!last || !near(event, last)) return false
    const { timeStamp: now } = event, { time, stood } = last
    return (now - time < PAIR || (came > time && now - came < NEW)) && (standsAt(last) !== stood || (event.target instanceof Element && event.target.closest('[data-crit]') !== null))
  }
  document.addEventListener('pointerdown', event => {
    const { clientX, clientY } = event
    if (early && near(event, early)) early = null
    if (!isEarly(event)) return
    early = { clientX, clientY }
    event.stopImmediatePropagation()
  }, true)
  document.addEventListener('click', event => {
    if (!event.detail) return
    const { clientX, clientY, timeStamp: time } = event
    if ((early && near(event, early)) || isEarly(event)) { early = null; event.preventDefault(); event.stopImmediatePropagation(); return }
    last = { clientX, clientY, time, stood: standsAt(event) }
  }, true)
}
