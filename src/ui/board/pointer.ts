import type { Shape } from '../../engine/shape.ts'
import { ROLL } from '../motion/press.ts'
import { cellAt, passed, type Plan, type Point } from './geometry.ts'

/**
 * What the mouse and the fingers do on a board (docs/DESIGN.md, Input, and docs/research/07-ergonomics-a11y.md, 5.2).
 *
 * Mouse and pen: a press chooses at once, a drag gathers cells, Shift, Ctrl or Cmd adds or takes away. With the mouse a second press on
 * the only chosen cell lets it go, and a double one asks for all cells of the kind.
 * One finger, by the way the board lies:
 *   gather  a press chooses at once, and a drag gathers cells.
 *   aim     small cells: row and column follow the finger, the cell is chosen when it lifts, sliding off the board cancels.
 *   pan     the browser moves the close view, and a tap chooses.
 *   page    the browser moves the page, and a tap chooses.
 * In the last three a finger that rests gathers cells from then on. Two fingers that spread open the close view where there
 * is one; elsewhere they do nothing, unless the player has asked for the zoom of the browser (docs/PHONE.md).
 * A cell that a finger has met is chosen, and it alone: also when the finger rests on it, comes back to make sure, taps twice, or rolls over
 * a line while it lifts. What is pressed next goes into this cell, and into no other.
 * Two hands: a second finger on the board chooses when it lifts and has not moved, because the first one may only hold the phone. And
 * when a finger comes down beside the board, as on a key, the cell under the one on the board is chosen at that moment.
 */
export type Gesture = 'gather' | 'aim' | 'pan' | 'page'
export interface Board {
  shape(): Shape
  plan(): Plan | null
  gesture(): Gesture
  /** Two fingers may open the close view. */
  opens(): boolean
  chosen(): readonly number[]
  /** A place in the window as a place on the board; null where the board does not reach. */
  place(event: { clientX: number; clientY: number }): Point | null
  /** The whole new choice; the last cell has the focus. */
  choose(cells: number[], how: 'one' | 'add' | 'drag'): void
  press(cell: number): void
  /** All cells of this kind are asked for. */
  hold(cell: number): void
  /** The cell under a finger that looks for its place; -1 when there is none. */
  aim(cell: number): void
  open(cell: number): void
}
const DOUBLE_MS = 400, REST_MS = 400, SPREAD = 1.2

/** Calls back when a finger comes down anywhere but on this part, before anything else hears of it. Returns the way to stop. */
export function onBeside(part: () => Element | null, then: () => void): () => void {
  const hear = ({ pointerType, target }: PointerEvent): void => { if (pointerType === 'touch' && !part()?.contains(target as Node)) then() }
  addEventListener('pointerdown', hear, true)
  return () => removeEventListener('pointerdown', hear, true)
}

interface Stroke {
  id: number; touch: boolean; mouse: boolean; from: Point; last: Point
  /** The finger chooses when it lifts, and it may look for its cell first. */
  waits: boolean; aims: boolean
  /** The cells touched so far, in order. */
  cells: number[]
  /** The cell under a finger that aims, and the one that was chosen for it before it lifted, because of another finger; else -1. */
  under: number; early: number
  /** What was chosen before; the stroke adds to it, or takes away when it began on one of these cells. */
  before: readonly number[]; add: boolean; take: boolean
  mode: 'wait' | 'moved' | 'gather'; rest?: ReturnType<typeof setTimeout>
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function pointerOn(board: Board) {
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform)
  const fingers = new Map<number, Point>()
  let stroke: Stroke | null = null, apart = 0, tapped = { cell: -1, at: 0 }, acted = -Infinity

  const cellOf = (at: Point | null) => { const plan = board.plan(); return plan && at ? cellAt(board.shape(), plan, at.x, at.y) : -1 }
  const pair = () => [...fingers.values()] as [Point, Point]
  function gathered({ cells, before, add, take }: Stroke): number[] {
    const others = add ? before.filter(cell => !cells.includes(cell)) : []
    return take ? others : [...others, ...cells]
  }
  function end() {
    if (stroke) clearTimeout(stroke.rest)
    if (stroke?.aims) board.aim(-1)
    stroke = null
  }
  function tap(cell: number, { mouse, before, mode }: Stroke) {
    const now = performance.now(), twice = mouse && tapped.cell === cell && now - tapped.at < DOUBLE_MS
    tapped = { cell: twice ? -1 : cell, at: now }
    if (twice) { board.hold(cell); return }
    if (mouse && before.length === 1 && before[0] === cell) board.choose([], 'one')
    else if (mode !== 'gather') board.choose([cell], 'one')
    board.press(cell)
  }

  function down(event: PointerEvent) {
    const touch = event.pointerType === 'touch', mouse = event.pointerType === 'mouse', at = board.place(event), gesture = board.gesture()
    if (!at) return
    if (touch) fingers.set(event.pointerId, at)
    const cell = cellOf(at)
    if (fingers.size > 1) {
      // The first finger was not meant to choose
      let before = board.chosen()
      if (stroke?.mode === 'gather' && stroke.cells.length === 1) board.choose([...(before = stroke.before)], 'one')
      end()
      apart = fingers.size === 2 && board.opens() ? distance(...pair()) : 0
      if (cell >= 0) stroke = { id: event.pointerId, touch, mouse, waits: true, aims: false, from: at, last: at, cells: [cell], under: cell, early: -1, before, add: false, take: false, mode: 'wait' }
      return
    }
    if (stroke || (!touch && event.button)) return
    const add = !touch && (event.shiftKey || event.metaKey || (event.ctrlKey && !mac)), before = board.chosen(), waits = touch && gesture !== 'gather'
    if (cell < 0) return
    stroke = { id: event.pointerId, touch, mouse, waits, aims: touch && gesture === 'aim', from: at, last: at, cells: [cell], under: cell, early: -1, before, add, take: add && before.includes(cell), mode: waits ? 'wait' : 'gather' }
    if (stroke.aims) board.aim(cell)
    if (waits) stroke.rest = setTimeout(() => { if (stroke) { stroke.mode = 'gather'; board.aim(-1); board.choose([cell], 'one') } }, REST_MS)
    else {
      (event.currentTarget as Element).setPointerCapture(event.pointerId)
      board.choose(gathered(stroke), add ? 'add' : 'one')
    }
  }
  function move(event: PointerEvent) {
    const at = board.place(event), plan = board.plan()
    if (!at) return
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at)
    if (apart) {
      const [a, b] = pair(), now = distance(a, b)
      if (now > apart * SPREAD && now - apart > 2 * ROLL) { apart = 0; end(); board.open(cellOf({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) }
    }
    if (!plan || stroke?.id !== event.pointerId) return
    if (stroke.mode === 'gather') {
      if (stroke.cells.length === 1 && distance(at, stroke.from) <= ROLL) return
      const { cells, last } = stroke, fresh = passed(board.shape(), plan, last, at).filter(cell => !cells.includes(cell))
      stroke.last = at
      if (fresh.length) { cells.push(...fresh); board.choose(gathered(stroke), 'drag') }
      return
    }
    const cell = cellOf(at)
    if (distance(at, stroke.from) > ROLL || (stroke.aims && cell !== stroke.cells[0])) { stroke.mode = 'moved'; clearTimeout(stroke.rest) }
    if (stroke.aims) { stroke.under = cell; board.aim(cell) }
  }
  function up(event: PointerEvent) {
    fingers.delete(event.pointerId)
    if (fingers.size < 2) apart = 0
    if (stroke?.id !== event.pointerId) return
    const was = stroke, { waits, aims, mode, cells, add, early } = was, cell = mode === 'moved' && aims ? cellOf(board.place(event)) : cells[0]!
    end()
    acted = performance.now()
    if (cell < 0 || (mode === 'gather' ? cells.length > 1 || add : mode === 'moved' && !aims)) return
    // It has been chosen already: for another finger, or when this one had come to rest
    if (cell === early || (mode === 'gather' && waits)) board.press(cell)
    else tap(cell, was)
  }
  return {
    down, move, up,
    cancel(event: PointerEvent) { fingers.delete(event.pointerId); apart = 0; if (stroke?.id === event.pointerId) end() },
    /** Another finger comes down beside the board. The cell under the one on the board is chosen now, and stays so when that one lifts. */
    beside() {
      if (!stroke?.touch) return
      const { aims, mode, cells, under } = stroke, cell = aims ? under : cells[0]!
      clearTimeout(stroke.rest)
      if (cell < 0 || (mode === 'moved' && !aims)) return
      stroke.early = cell
      stroke.before = [cell]
      if (mode !== 'gather') board.choose([cell], 'one')
    },
    /** A finger that gathers cells must not move the view. */
    hold(event: TouchEvent) { if (stroke?.mode === 'gather' && event.cancelable) event.preventDefault() },
    /** Screen readers and switches press without a pointer. */
    click(event: MouseEvent) {
      const cell = Number((event.target as HTMLElement).dataset.cell ?? -1)
      if (cell < 0 || performance.now() - acted < 2 * DOUBLE_MS) return
      board.choose([cell], 'one')
      board.press(cell)
    },
    end,
  }
}
