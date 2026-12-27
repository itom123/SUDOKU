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
  const at = (cell: number, pointerType = 'touch') => ({ pointerId: 1, pointerType, button: 0, clientX: plan.x[shape.colOf[cell]!]! + plan.cell / 2, clientY: plan.y[shape.rowOf[cell]!]! + plan.cell / 2, currentTarget: { setPointerCapture() {} } }) as unknown as PointerEvent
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
