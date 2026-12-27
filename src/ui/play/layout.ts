/**
 * How the parts of the game lie in the window.
 *   stack  phones and upright tablets: top line, board, tools, keys
 *   wide   the board on the axis, its reading and the tools on the left, the keys on the right
 *   low    a phone on its side, and any small window without much height: the same three columns, close together
 */
import { onBeforeUnmount, readonly, shallowRef } from 'vue'
import { SHAPES, type Shape } from '../../engine/shape.ts'

export interface Layout {
  readonly name: 'stack' | 'wide' | 'low'
  /** A phone whose height has room for the lens beside board, tools and keys. */
  readonly lens: boolean
  /** Narrower or lower than a tablet. */
  readonly phone: boolean
  /** So narrow that the notes of a 10 x 10 board are dots. */
  readonly narrow: boolean
}
const LENS = 780, NARROW = 336
/** Beside large numbers, pens and keys a narrower window leaves no board that is worth it. */
const WIDE = 960
type Pad = Pick<Shape, 'n' | 'r' | 'c'>
/** The side of the board as GameTable.vue draws it: between the two columns, and over the tools and the keys. */
const between = (width: number, height: number, { c }: Pad): number => { const tall = height - 20, free = width - 56; return Math.max(Math.min(tall, free - c * 88), Math.min(tall, free - c * 68, 300)) }
const above = (width: number, height: number, { n, r }: Pad): number => Math.min(width - 48, height - 166 - r * 44 - (n > 10 ? 24 : 0))

export function layoutFor(width: number, height: number, insets = 0, pad: Pad = SHAPES['9']): Layout {
  const phone = Math.min(width, height) < 600, lies = width >= 560 && width > height
  // Between a phone on its side and a desktop the larger board decides
  const low = lies && (height < 500 || (height < 800 && width < WIDE && between(width, height, pad) > above(width, height, pad)))
  const name = low ? 'low' : width >= WIDE && width >= height * 1.15 ? 'wide' : 'stack'
  return { name, phone, lens: name === 'stack' && phone && height - insets >= LENS, narrow: width < NARROW }
}

export function useLayout(pad: Pad) {
  /** What the notch and the lower edge of a phone take away. */
  const insets = () => { const style = getComputedStyle(document.documentElement); return ['top', 'bottom'].reduce((sum, side) => sum + (parseFloat(style.getPropertyValue(`--play-inset-${side}`)) || 0), 0) }
  const read = () => layoutFor(innerWidth, innerHeight, insets(), pad), layout = shallowRef(read())
  const follow = () => { const next = read(), now = layout.value; if ((Object.keys(next) as (keyof Layout)[]).some(key => next[key] !== now[key])) layout.value = next }
  addEventListener('resize', follow)
  onBeforeUnmount(() => removeEventListener('resize', follow))
  return readonly(layout)
}
