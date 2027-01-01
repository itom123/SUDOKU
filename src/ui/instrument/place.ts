/** The place of everything in the instrument, from the room that a page gives it. Lengths in px; `s` is the scale of the ring, whose own lengths are those of a phone 390 wide. */
import { BASE, HUB, LONG } from './ring.ts'

/** How far the middle of the ring lies under the lower edge of a phone. */
const BELOW = 56
export interface Place {
  w: number; h: number
  /** The whole ring is seen, and the reading stands on both sides of it. */
  wide: boolean
  /** Round a wide ring stand names, if there is height for them. Without them the window is low, as a phone on its side. */
  low: boolean
  /** The middle of the ring, and its scale. */
  cx: number; cy: number; s: number
  /** Over the ring of an upright window: the height that the reading and the figure share. */
  top: number
  /** Beside the ring of a wide window: the margin, and the room between it and the ring. */
  edge: number; side: number
  /** How far to either side of the needle marks are seen, in degrees. */
  sight: number
}
/** `notch`: what a camera takes of both sides; no word and no number stands there. */
export function placeIn(w: number, h: number, notch = 0): Place {
  const wide = w > h * 1.2 && w >= 560, low = wide && h < 520, cx = w / 2
  if (!wide) {
    // The ring takes at most 43 hundredths of the height.
    const s = Math.min(w / 390, h * 0.43 / 300, 1.9), cy = h + BELOW * s
    return { w, h, wide, low, cx, cy, s, top: cy - (BASE + LONG + 18) * s, edge: 16, side: 0, sight: Math.min(Math.asin(Math.min(1, cx / s / BASE)), Math.acos(BELOW / BASE)) * 180 / Math.PI }
  }
  const out = BASE + LONG + (low ? 18 : 56), s = Math.min((h - (low ? 12 : 40)) / (2 * out), w / 1180), cy = h - (low ? 6 : 24) - out * s
  // The margin of every page: --ag-margin in tokens.css is the same sum. It grows with the window, but by the steps of the scale.
  const edge = Math.max(notch, Math.min(96, Math.max(24, Math.floor(w * 0.045 / 16) * 16)))
  return { w, h, wide, low, cx, cy, s, top: 0, edge, side: Math.max(96, cx - (BASE + LONG + (low ? 24 : 64)) * s - edge), sight: 180 }
}
/** What a camera takes of the sides of this page, as far as the page itself does not keep away from it. */
export const notchOf = (page: Element): number => Math.max(0, (Number.parseFloat(getComputedStyle(page).getPropertyValue('--ag-notch')) || 0) - (innerWidth - page.clientWidth) / 2)
const first = (sizes: readonly number[], fits: (size: number) => boolean): number => sizes.find(fits) ?? sizes.at(-1)!
/** The same for the style sheets. The sizes of type are those of tokens.css. `under`: the height of what a low window has to hold under the names. `bar`: what has to stay free under that, as a length of CSS. */
export function styleOf({ h, wide, low, cx, cy, s, top, edge, side }: Place, under = 0, bar = '0px'): Record<string, string | number> {
  const foot = Math.round(cy - (low ? 32 : 66) * s), name = first([28, 20, 16], size => size * 0.58 * 14 <= side)
  return {
    '--s': s, '--cx': `${cx}px`, '--cy': `${cy}px`, '--top': `${top}px`, '--edge': `${edge}px`, '--side': `${side}px`,
    // The box of the large number of an upright window. It is as high as the largest number, however many digits there are, so the small words have one middle with all of them.
    '--high': `${2 * Math.round(Math.max(44, Math.min(top * 0.235, 128) * 0.97) / 2)}px`,
    // The hub: its radius, how much of its height is seen, and its word.
    '--hub': `${HUB * s}px`, '--seen': wide ? '100%' : `${(HUB - BELOW) * s}px`, '--word': `${wide ? (s < 0.6 ? 16 : s < 0.8 ? 20 : 28) : s < 0.8 ? 20 : s < 1.2 ? 28 : 32}px`,
    // The line on which both large numbers of a wide window stand, and the name under them: fourteen signs, the longest ones, take one line.
    '--foot': under ? `max(24px, min(${foot}px, ${h - under - name * 1.25 - 12}px - ${bar}))` : `${foot}px`, '--name': `${name}px`,
  }
}
