import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { planOf } from '../../src/ui/board/geometry.ts'
import { pointerOn, type Gesture } from '../../src/ui/board/pointer.ts'

/** A board without a page: what the hand on it chooses, holds and aims at. */
function hands(key: ShapeKey, gesture: Gesture, opens = false) {
  const shape = SHAPES[key], plan = planOf(shape, { width: 374, height: 374, dpr: 1 }, 'whole')!, heard: [what: string, about: number | number[]][] = []
  let chosen: readonly number[] = []
  const hand = pointerOn({
    shape: () => shape, plan: () => plan, gesture: () => gesture, opens: () => opens, chosen: () => chosen, place: ({ clientX: x, clientY: y }) => ({ x, y }),
    choose(cells, how) { chosen = cells; heard.push([how, cells]) }, press: cell => heard.push(['press', cell]), hold: cell => heard.push(['hold', cell]), aim: cell => heard.push(['aim', cell]), open: cell => heard.push(['open', cell]),
  })
  /** The finger on the middle of a cell, or a mouse. */
  const at = (cell: number, pointerId = 1, pointerType = 'touch') => ({ pointerId, pointerType, button: 0, clientX: plan.x[shape.colOf[cell]!]! + plan.cell / 2, clientY: plan.y[shape.rowOf[cell]!]! + plan.cell / 2, currentTarget: { setPointerCapture() {} } }) as unknown as PointerEvent
  /** The same so many px beside it. */
  const beside = (event: PointerEvent, x: number, y = 0): PointerEvent => ({ ...event, clientX: event.clientX + x, clientY: event.clientY + y })
  const tap = (cell: number, pointerType?: string) => { hand.down(at(cell, 1, pointerType)); hand.up(at(cell, 1, pointerType)) }
  return { hand, at, beside, tap, heard, plan, chosen: () => chosen }
}
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('a finger chooses the one cell that it has met', () => {
  it('when it comes back to make sure, however late or quickly', () => {
    const { tap, heard, chosen } = hands('9', 'gather')
    for (const pause of [900, 120, 120, 300]) { tap(20); expect(chosen()).toEqual([20]); vi.advanceTimersByTime(pause) }
    expect(heard.map(([what]) => what)).toEqual(['one', 'press', 'one', 'press', 'one', 'press', 'one', 'press'])
  })
  it('when it rests there, and it gathers cells as soon as it slides on', () => {
    const { hand, at, heard, chosen } = hands('9', 'gather')
    hand.down(at(20))
    vi.advanceTimersByTime(700)
    expect(heard).toEqual([['one', [20]]])
    hand.move(at(21)); hand.move(at(22))
    expect(chosen()).toEqual([20, 21, 22])
    hand.up(at(22))
    expect(heard.at(-1)).toEqual(['drag', [20, 21, 22]])
  })
  it.each(['aim', 'pan', 'page'] as const)('also where it chooses only when it lifts: %s', gesture => {
    const { hand, at, tap, heard, chosen } = hands('15', gesture)
    for (const pause of [120, 900]) { tap(31); expect(chosen()).toEqual([31]); vi.advanceTimersByTime(pause) }
    hand.down(at(112))
    vi.advanceTimersByTime(700)
    hand.up(at(112))
    expect([chosen(), heard.at(-1)]).toEqual([[112], ['press', 112]])
    expect(heard.map(([what]) => what)).not.toContain('hold')
  })
  it('when it rolls over a line while it lifts, as thumbs do; further than that it drags, and leaves out no cell on its way', () => {
    const { hand, at, beside, chosen, plan } = hands('9', 'gather'), edge = beside(at(20), plan.cell / 2 - 2)
    for (const [x, y] of [[5, 0], [9, 0], [6, 7], [0, 9.9]] as const) {
      hand.down(edge); hand.move(beside(edge, x / 2, y / 2)); hand.move(beside(edge, x, y)); hand.up(beside(edge, x, y))
      expect(chosen(), `${x}, ${y}`).toEqual([20])
      vi.advanceTimersByTime(1000)
    }
    hand.down(edge); hand.move(beside(edge, 5)); hand.move(beside(edge, 60)); hand.up(beside(edge, 60))
    expect(chosen()).toEqual([20, 21, 22])
  })
  it('drags at once when it does not rest', () => {
    const { hand, at, chosen, heard } = hands('10', 'gather')
    hand.down(at(3)); hand.move(at(5)); hand.up(at(5))
    expect(chosen()).toEqual([3, 4, 5])
    vi.advanceTimersByTime(700)
    expect(heard.map(([what]) => what)).not.toContain('hold')
  })
})

describe('the mouse, which is exact', () => {
  it('lets the only chosen cell go with a second press, and asks for all cells of the kind with a double one', () => {
    const { tap, heard, chosen } = hands('9', 'gather')
    tap(20, 'mouse')
    vi.advanceTimersByTime(1000)
    tap(20, 'mouse')
    expect(chosen()).toEqual([])
    vi.advanceTimersByTime(1000)
    tap(21, 'mouse'); vi.advanceTimersByTime(150); tap(21, 'mouse')
    expect([chosen(), heard.at(-1)]).toEqual([[21], ['hold', 21]])
  })
  it('rests as long as it likes', () => {
    const { hand, at, heard } = hands('9', 'gather')
    hand.down(at(20, 1, 'mouse'))
    vi.advanceTimersByTime(2000)
    hand.up(at(20, 1, 'mouse'))
    expect(heard).toEqual([['one', [20]], ['press', 20]])
  })
})

describe('a finger that looks for a small cell', () => {
  it('tells where it is all the time, so that the lens can go there, and chooses when it lifts', () => {
    const { hand, at, heard } = hands('15', 'aim')
    hand.down(at(0)); hand.move(at(31)); hand.move(at(112)); hand.up(at(112))
    expect(heard).toEqual([['aim', 0], ['aim', 31], ['aim', 112], ['aim', -1], ['one', [112]], ['press', 112]])
  })
})

describe('two hands', () => {
  it('a finger beside the board settles the cell under the one on it, also when that one stays there while the other hand writes', () => {
    const { hand, at, tap, heard, chosen } = hands('9', 'gather')
    tap(20)
    vi.advanceTimersByTime(1000)
    hand.down(at(20)); hand.beside(); hand.up(at(20))
    expect(chosen()).toEqual([20])
    hand.down(at(21)); hand.beside()
    vi.advanceTimersByTime(1000)
    hand.up(at(21))
    expect(chosen()).toEqual([21])
    expect(heard.map(([what]) => what)).not.toContain('hold')
  })
  it('a small cell is chosen at that moment and not only when its finger lifts, and the finger can still look on', () => {
    const { hand, at, heard, chosen } = hands('15', 'aim')
    hand.down(at(0)); hand.move(at(31)); hand.beside()
    expect(chosen()).toEqual([31])
    hand.up(at(31))
    expect(heard.slice(-2)).toEqual([['aim', -1], ['press', 31]])
    hand.down(at(0)); hand.beside(); hand.move(at(112)); hand.up(at(112))
    expect(chosen()).toEqual([112])
  })
  it('a finger that is about to move the board chooses nothing by that', () => {
    const { hand, at, heard } = hands('15', 'pan'), moved = { ...at(0), clientX: at(0).clientX + 60 } as PointerEvent
    hand.down(at(0)); hand.move(moved); hand.beside(); hand.up(moved)
    expect(heard).toEqual([])
  })
  it('beside a hand that lies on the board the other one chooses by a tap', () => {
    const { hand, at, chosen } = hands('9', 'gather')
    hand.down(at(36))
    vi.advanceTimersByTime(700)
    for (const cell of [3, 40, 41]) { hand.down(at(cell, 2)); hand.up(at(cell, 2)); expect(chosen()).toEqual([cell]); vi.advanceTimersByTime(100) }
    hand.up(at(36))
    expect(chosen()).toEqual([41])
  })
  it('two fingers that move apart choose nothing', () => {
    const { hand, at, chosen } = hands('9', 'gather')
    hand.down(at(12)); hand.up(at(12))
    vi.advanceTimersByTime(1000)
    hand.down(at(39)); hand.down(at(41, 2))
    hand.move(at(36)); hand.move(at(44, 2))
    hand.up(at(36)); hand.up(at(44, 2))
    expect(chosen()).toEqual([12])
  })
  it.each([['9', 'gather'], ['10', 'gather'], ['12', 'aim'], ['15', 'aim'], ['15', 'pan'], ['15', 'page']] as const)('thumbs that take turns choose every cell once, also when each comes before the last has gone: %s, %s', (key, gesture) => {
    const { hand, at, heard } = hands(key, gesture), row = [0, 40, 5, 60, 22, 71], thumb = (i: number) => at(row[i]!, 1 + i % 2)
    for (const i of row.keys()) {
      hand.down(thumb(i))
      vi.advanceTimersByTime(75)
      if (i) hand.up(thumb(i - 1))
      vi.advanceTimersByTime(175)
    }
    hand.up(thumb(row.length - 1))
    // The empty choice of a small board takes the first cell back, which a digit in the hand does not hear (src/ui/play/table.ts).
    expect(heard.flatMap(([what, about]) => (what === 'one' && (about as number[]).length ? [about] : []))).toEqual(row.map(cell => [cell]))
  })
  it('a finger that has looked for its small cell chooses it, also when another one comes before it lifts', () => {
    const { hand, at, chosen } = hands('15', 'aim')
    hand.down(at(0)); hand.move(at(31)); hand.down(at(112, 2)); hand.up(at(31))
    expect(chosen()).toEqual([31])
    hand.up(at(112, 2))
    expect(chosen()).toEqual([112])
  })
  it('a hand that came first and rests chooses nothing when it goes, and neither does one that slides', () => {
    const { hand, at, chosen } = hands('15', 'aim')
    hand.down(at(100)); hand.down(at(3, 2)); hand.up(at(3, 2))
    vi.advanceTimersByTime(700)
    hand.beside()
    expect(chosen()).toEqual([3])
    hand.up(at(100))
    expect(chosen()).toEqual([3])
    hand.down(at(100)); hand.down(at(4, 2)); hand.move(at(103)); hand.up(at(4, 2)); hand.up(at(103))
    expect(chosen()).toEqual([4])
  })
  it('a key settles the cells of both fingers on the board, and the last one stays chosen', () => {
    const { hand, at, heard, chosen } = hands('15', 'aim')
    hand.down(at(0)); hand.down(at(112, 2)); hand.beside()
    expect(heard.filter(([what]) => what === 'one')).toEqual([['one', [0]], ['one', [112]]])
    hand.up(at(0)); hand.up(at(112, 2))
    expect(chosen()).toEqual([112])
  })
  it('two fingers that spread open the close view and choose nothing, also when the first one stands still', () => {
    const { hand, at, heard } = hands('15', 'aim', true)
    hand.down(at(110)); hand.down(at(112, 2)); hand.move(at(116, 2)); hand.up(at(110)); hand.up(at(116, 2))
    expect(heard.map(([what]) => what)).toEqual(['aim', 'aim', 'open'])
  })
})
