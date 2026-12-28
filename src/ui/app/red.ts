/** So close in time, in ms, and in place, in px, two presses are a pair. */
const PAIR = 500, FAR = 16
/**
 * What cannot be undone is a red button, and its question comes up from below, over the line that has asked for it. So the second of two
 * quick taps, or of a double click, would say yes before anybody has read a word. It presses no such button. Keys have no place, and count.
 */
export function guardRed(): void {
  let x = 0, y = 0, time = -Infinity
  document.addEventListener('click', event => {
    if (!event.detail) return
    const pair = event.timeStamp - time < PAIR && Math.hypot(event.clientX - x, event.clientY - y) < FAR
    x = event.clientX; y = event.clientY; time = event.timeStamp
    if (pair && event.target instanceof Element && event.target.closest('[data-crit]')) { event.preventDefault(); event.stopImmediatePropagation() }
  }, true)
}
