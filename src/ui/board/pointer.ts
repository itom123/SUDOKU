import type { Shape } from '../../engine/shape.ts'
import { cellAt, passed, type Plan, type Point } from './geometry.ts'

/**
 * What the mouse and the fingers do on a board (docs/DESIGN.md, Input, and docs/research/07-ergonomics-a11y.md, 5.2).
 *
 * Mouse and pen: a press chooses at once, a drag gathers cells, Shift, Ctrl or Cmd adds or takes away.
 * One finger, by the way the board lies:
 *   gather  the same as the mouse; a finger that rests asks for all cells of the kind, and gathers cells as soon as it slides on.
 *   aim     small cells: row and column follow the finger, the cell is chosen when it lifts, sliding off the board cancels.
 *   pan     the browser moves the close view, and a tap chooses.
 *   page    the browser moves the page, and a tap chooses.
 * In the last three a finger that rests gathers cells from then on. Two fingers that spread open the close view where there
 * is one; elsewhere they are the zoom of the browser.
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
  hold(cell: number): void
  /** The cell under a finger that looks for its place; -1 when there is none. */
  aim(cell: number): void
  open(cell: number): void
}
const DOUBLE_MS = 400, REST_MS = 400, HOLD_MS = 500, SLOP = 10, SPREAD = 1.2

interface Stroke {
  id: number; touch: boolean; from: Point; last: Point
  /** The finger chooses when it lifts, and it may look for its cell first. */
  waits: boolean; aims: boolean
  /** The cells touched so far, in order. */
  cells: number[]
  /** What was chosen before; the stroke adds to it, or takes away when it began on one of these cells. */
  before: readonly number[]; add: boolean; take: boolean
  /** `held`: the finger has rested on one cell, and that has been said. */
  mode: 'wait' | 'moved' | 'gather' | 'held'; rest?: ReturnType<typeof setTimeout>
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
  function tap(cell: number, before: readonly number[], chooses: boolean) {
    const now = performance.now(), twice = tapped.cell === cell && now - tapped.at < DOUBLE_MS
    tapped = { cell: twice ? -1 : cell, at: now }
    if (twice) { board.hold(cell); return }
    // A second tap on the only chosen cell lets it go
    if (before.length === 1 && before[0] === cell) board.choose([], 'one')
    else if (chooses) board.choose([cell], 'one')
    board.press(cell)
  }

  function down(event: PointerEvent) {
    const touch = event.pointerType === 'touch', at = board.place(event), gesture = board.gesture()
    if (!at) return
    if (touch) fingers.set(event.pointerId, at)
    if (fingers.size > 1) {
      // The first finger was not meant to choose
      if (stroke?.mode === 'gather' && stroke.cells.length === 1) board.choose([...stroke.before], 'one')
      end()
      apart = fingers.size === 2 && board.opens() ? distance(...pair()) : 0
      return
    }
    if (stroke || (!touch && event.button)) return
    const cell = cellOf(at), add = !touch && (event.shiftKey || event.metaKey || (event.ctrlKey && !mac)), before = board.chosen(), waits = touch && gesture !== 'gather'
    if (cell < 0) return
    stroke = { id: event.pointerId, touch, waits, aims: touch && gesture === 'aim', from: at, last: at, cells: [cell], before, add, take: add && before.includes(cell), mode: waits ? 'wait' : 'gather' }
    if (stroke.aims) board.aim(cell)
    if (waits) stroke.rest = setTimeout(() => { if (stroke) { stroke.mode = 'gather'; board.aim(-1); board.choose([cell], 'one') } }, REST_MS)
    else {
      (event.currentTarget as Element).setPointerCapture(event.pointerId)
      board.choose(gathered(stroke), add ? 'add' : 'one')
      if (touch) stroke.rest = setTimeout(() => { if (stroke?.cells.length === 1) { stroke.mode = 'held'; board.hold(cell) } }, HOLD_MS)
    }
  }
  function move(event: PointerEvent) {
    const at = board.place(event), plan = board.plan()
    if (!at) return
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at)
    if (apart) {
      const [a, b] = pair(), now = distance(a, b)
      if (now > apart * SPREAD && now - apart > 2 * SLOP) { apart = 0; board.open(cellOf({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })) }
      return
    }
    if (!plan || stroke?.id !== event.pointerId) return
    if (stroke.mode === 'gather' || stroke.mode === 'held') {
      const { cells, last } = stroke, fresh = passed(board.shape(), plan, last, at).filter(cell => !cells.includes(cell))
      stroke.last = at
      if (fresh.length) { stroke.mode = 'gather'; cells.push(...fresh); board.choose(gathered(stroke), 'drag') }
      return
    }
    const cell = cellOf(at)
    if (distance(at, stroke.from) > SLOP || (stroke.aims && cell !== stroke.cells[0])) { stroke.mode = 'moved'; clearTimeout(stroke.rest) }
    if (stroke.aims) board.aim(cell)
  }
  function up(event: PointerEvent) {
    fingers.delete(event.pointerId)
    if (fingers.size < 2) apart = 0
    if (stroke?.id !== event.pointerId) return
    const { waits, aims, mode, cells, before, add } = stroke, cell = mode === 'moved' && aims ? cellOf(board.place(event)) : cells[0]!
    end()
    acted = performance.now()
    if (mode === 'gather') {
      if (cells.length > 1 || add) return
      if (waits) board.hold(cell); else tap(cell, before, false)
    } else if (cell >= 0 && (mode === 'wait' || (mode === 'moved' && aims))) tap(cell, before, true)
  }
  return {
    down, move, up,
    cancel(event: PointerEvent) { fingers.delete(event.pointerId); apart = 0; if (stroke?.id === event.pointerId) end() },
    /** A finger that gathers cells must not move the view. */
    hold(event: TouchEvent) { if ((stroke?.mode === 'gather' || stroke?.mode === 'held') && event.cancelable) event.preventDefault() },
    /** Long press on Android would open a menu. */
    menu(event: Event) { if (stroke?.touch) event.preventDefault() },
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
