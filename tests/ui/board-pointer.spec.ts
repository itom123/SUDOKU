import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { planOf } from '../../src/ui/board/geometry.ts'
import { pointerOn, type Gesture } from '../../src/ui/board/pointer.ts'

/** A board without a page: what the hand on it chooses, holds and aims at. */
function hands(key: ShapeKey, gesture: Gesture) {
  const shape = SHAPES[key], plan = planOf(shape, { width: 374, height: 374, dpr: 1 }, 'whole')!, heard: [what: string, about: number | number[]][] = []
  let chosen: readonly number[] = []
  const hand = pointerOn({
    shape: () => shape, plan: () => plan, gesture: () => gesture, opens: () => false, chosen: () => chosen, place: ({ clientX: x, clientY: y }) => ({ x, y }),
    choose(cells, how) { chosen = cells; heard.push([how, cells]) }, press: cell => heard.push(['press', cell]), hold: cell => heard.push(['hold', cell]), aim: cell => heard.push(['aim', cell]), open: cell => heard.push(['open', cell]),
  })
  /** The finger on the middle of a cell. */
  const at = (cell: number, pointerId = 1) => ({ pointerId, pointerType: 'touch', button: 0, clientX: plan.x[shape.colOf[cell]!]! + plan.cell / 2, clientY: plan.y[shape.rowOf[cell]!]! + plan.cell / 2, currentTarget: { setPointerCapture() {} } }) as unknown as PointerEvent
  return { hand, at, heard, chosen: () => chosen }
}
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('a finger that rests on a small board', () => {
  it('asks for all cells of the kind, and gathers cells as soon as it slides on', () => {
    const { hand, at, heard, chosen } = hands('9', 'gather')
    hand.down(at(20))
    vi.advanceTimersByTime(700)
    expect(heard).toEqual([['one', [20]], ['hold', 20]])
    hand.move(at(21)); hand.move(at(22))
    expect(chosen()).toEqual([20, 21, 22])
    hand.up(at(22))
    expect(heard.at(-1)).toEqual(['drag', [20, 21, 22]])
  })
  it('keeps what it has asked for when it only trembles', () => {
    const { hand, at, heard } = hands('9', 'gather'), tremble = { ...at(20), clientX: at(20).clientX + 6 } as PointerEvent
    hand.down(at(20))
    vi.advanceTimersByTime(700)
    hand.move(tremble); hand.up(tremble)
    expect(heard).toEqual([['one', [20]], ['hold', 20]])
  })
  it('drags at once when it does not rest', () => {
    const { hand, at, chosen, heard } = hands('10', 'gather')
    hand.down(at(3)); hand.move(at(5)); hand.up(at(5))
    expect(chosen()).toEqual([3, 4, 5])
    vi.advanceTimersByTime(700)
    expect(heard.map(([what]) => what)).not.toContain('hold')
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
  it('a finger beside the board settles the cell under the one on it, which is not let go when that one lifts', () => {
    const { hand, at, heard, chosen } = hands('9', 'gather')
    hand.down(at(20)); hand.up(at(20))
    // The same cell once more, and then a key: without the key this second tap would let the cell go.
    vi.advanceTimersByTime(1000)
    hand.down(at(20)); hand.beside(); hand.up(at(20))
    expect(chosen()).toEqual([20])
    vi.advanceTimersByTime(1000)
    hand.down(at(20)); hand.up(at(20))
    expect(chosen()).toEqual([])
    // A finger that stays there while the other hand writes asks for nothing.
    hand.down(at(21)); hand.beside()
    vi.advanceTimersByTime(1000)
    hand.up(at(21))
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
})
