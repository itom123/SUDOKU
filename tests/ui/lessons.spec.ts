import { describe, expect, it, vi } from 'vitest'
import { ORDER, patternOf, positionsOf, type Position } from '../../src/data/lessons.ts'
import { bit, digitsOf } from '../../src/engine/shape.ts'
import { stateOf } from '../../src/engine/logic/state.ts'
import { keepLesson, lastLesson } from '../../src/ui/learn/place.ts'
import { chainOf, strokesOf } from '../../src/ui/learn/trace.ts'

const SINGLES = ['hidden-single-box', 'hidden-single-line', 'naked-single'] as const

/** The digits that the rules leave for each cell, from what stands on the board and nothing else. */
const left = ({ shape, grid }: Position) => stateOf(shape, grid).cand

describe('the lessons', () => {
  it('have an example and three boards for the player, for every technique', async () => {
    for (const id of ORDER) {
      const positions = await positionsOf(id)
      expect(positions, id).toHaveLength(4)
      expect(new Set(positions.map(({ grid }) => grid.join())).size, id).toBe(4)
      for (const position of positions) expect(patternOf(position).size, id).toBeGreaterThan(0)
    }
  })
  it('ask for singles on open boards, where something is to be found', async () => {
    for (const id of SINGLES) for (const { grid, step } of await positionsOf(id)) {
      expect(grid.filter(digit => !digit).length, id).toBeGreaterThanOrEqual(40)
      expect([step.place.length, step.drop.length]).toEqual([1, 0])
    }
  })
  it('show singles that can be seen from the digits on the board alone, and only one in the unit that is marked', async () => {
    for (const id of SINGLES) for (const position of await positionsOf(id)) {
      const { shape, step } = position, cand = left(position), { cell, digit } = step.place[0]!, unit = shape.units[step.units[0]!]!
      expect(Array.from(position.cand), id).toEqual(Array.from(cand))
      if (id === 'naked-single') expect(digitsOf(cand[cell]!), id).toEqual([digit])
      else expect(unit.filter(other => cand[other]! & bit(digit)), id).toEqual([cell])
      // Another cell of the unit that is solved too would be refused: so there is none, by any single.
      const solved = (other: number) => digitsOf(cand[other]!).length === 1 || digitsOf(cand[other]!).some(one => shape.units.some(all => all.includes(other) && all.filter(place => cand[place]! & bit(one)).length === 1))
      expect(unit.filter(solved), id).toEqual([cell])
    }
  })
  it('point at the digits that take the other places away', async () => {
    for (const id of SINGLES.slice(0, 2)) for (const position of await positionsOf(id)) {
      const { shape, grid, step } = position, { cell, digit } = step.place[0]!, pattern = patternOf(position)
      expect(pattern.size, id).toBeGreaterThanOrEqual(3)
      for (const other of pattern) expect(grid[other], id).toBe(digit)
      for (const other of shape.units[step.units[0]!]!) if (!grid[other] && other !== cell) expect(shape.peers[other]!.some(peer => pattern.has(peer)), id).toBe(true)
    }
  })
  it('draw their links in the order of the chain, whichever of the two paths they lie in', async () => {
    const path = (d: string) => ({ getAttribute: () => d }) as unknown as Element, links = [true, false, true, false, true].map(strong => ({ strong }))
    expect(strokesOf(path('M1 1Q2 2 3 3M4 4Q5 5 6 6'))).toEqual(['M1 1Q2 2 3 3', 'M4 4Q5 5 6 6'])
    expect(strokesOf(path(''))).toEqual([]); expect(strokesOf(null)).toEqual([])
    expect(chainOf(links, ['a', 'c', 'e'], ['b', 'd'])).toEqual(['a', 'b', 'c', 'd', 'e'])
    // A link without a line leaves the order open: then the strong ones come first, and none is lost.
    expect(chainOf(links, ['a', 'e'], ['b', 'd'])).toEqual(['a', 'e', 'b', 'd'])
    // Every chain in the lessons begins with a strong link and goes on in turns.
    for (const id of ['xy-chain', 'x-chain', 'aic'] as const) for (const { step } of await positionsOf(id)) step.links!.forEach(({ strong }, i) => expect(strong, id).toBe(i % 2 === 0))
  })
  it('remember which one was looked at last, also where the browser keeps nothing', () => {
    vi.stubGlobal('sessionStorage', { getItem() { throw new Error('forbidden') }, setItem() { throw new Error('forbidden') } })
    expect(lastLesson()).toBeNull()
    keepLesson(7); expect(lastLesson()).toBe(7)
    vi.unstubAllGlobals()
  })
})
