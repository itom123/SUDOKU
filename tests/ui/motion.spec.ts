import { describe, expect, it } from 'vitest'
import { parse, wayOf } from '../../src/ui/app/router.ts'
import { inOrder, scatter } from '../../src/ui/motion/scatter.ts'
import { msOf } from '../../src/ui/motion/still.ts'
import { bearings } from '../../src/ui/parts/bearing.ts'
import { iconPaths, inkOf, type IconName } from '../../src/ui/parts/iconPaths.ts'

describe('the way from one page to another', () => {
  const way = (from: string, to: string) => wayOf(parse(from), parse(to))
  it('leads deeper from the marks to a level and to its board, and back again', () => {
    expect([way('/', '/level/3'), way('/level/3', '/play/3-6'), way('/', '/play/3-6'), way('/about', '/history')]).toEqual(['deeper', 'deeper', 'deeper', 'deeper'])
    expect([way('/play/3-6', '/level/3'), way('/level/3', '/'), way('/history', '/level/4'), way('/record', '/ranking')]).toEqual(['back', 'back', 'back', 'back'])
  })
  it('goes by the order of the marks between two pages that have one', () => {
    expect([way('/daily', '/lessons'), way('/lessons', '/'), way('/', '/ranking')]).toEqual(['deeper', 'deeper', 'deeper'])
    expect([way('/ranking', '/'), way('/', '/daily'), way('/ranking', '/lessons')]).toEqual(['back', 'back', 'back'])
  })
  it('goes round the twelve levels the short way', () => {
    expect([way('/level/3', '/level/4'), way('/level/12', '/level/1')]).toEqual(['deeper', 'deeper'])
    expect([way('/level/4', '/level/3'), way('/level/1', '/level/12')]).toEqual(['back', 'back'])
  })
  it('has no edge between two boards and two months: there the ring moves', () => {
    expect([way('/play/3-6', '/play/3-7'), way('/daily', '/daily/2026-11')]).toEqual([null, null])
  })
})

describe('the order of many parts', () => {
  it('is scattered over a figure, the same every time, and never two cells at once', () => {
    const order = Array.from({ length: 225 }, (_, cell) => scatter(cell))
    expect(order).toEqual(Array.from({ length: 225 }, (_, cell) => scatter(cell)))
    expect(Math.min(...order)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...order)).toBeLessThan(1)
    expect(new Set(order).size).toBe(225)
    // Every quarter of the time has its share of the cells, and neighbours do not follow each other.
    for (const quarter of [0, 1, 2, 3]) expect(order.filter(v => Math.floor(v * 4) === quarter).length).toBeGreaterThan(225 / 8)
    expect(order.filter((v, cell) => cell > 0 && Math.abs(v - order[cell - 1]!) < 0.02).length).toBeLessThan(20)
  })
  it('runs from the first to the last, or from the middle to both sides', () => {
    expect([0, 1, 2, 3, 4].map(i => inOrder(i, 5))).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect([0, 1, 2, 3, 4].map(i => inOrder(i, 5, 2))).toEqual([1, 0.5, 0, 0.5, 1])
    expect([0, 1, 2, 3].map(i => inOrder(i, 4, 3))).toEqual([1, 2 / 3, 1 / 3, 0])
    expect(inOrder(0, 1)).toBe(0)
  })
  it('reads a time in seconds and in milliseconds', () => {
    expect(['240ms', '0.24s', '0s', ''].map(msOf)).toEqual([240, 240, 0, 0])
  })
})

describe('signs that stand where they are meant to', () => {
  it('gives back what is empty before the first digit and after the last', () => {
    expect(bearings('144')).toEqual({ '--before': 0.085, '--after': 0.089 })
    expect(bearings('7-3')).toEqual({ '--before': 0.065, '--after': 0.077 })
    expect(bearings('')).toEqual({ '--before': 0, '--after': 0 })
  })
  it('knows how far the ink of every icon reaches', () => {
    expect(inkOf('chevronRight')).toEqual([8, 16.5])
    expect(inkOf('x')).toEqual([4.5, 19.5])
    // Their arcs bulge beyond their ends: two half circles round (16, 8) and (8, 16), and most of one round (12, 12).
    const round = (name: IconName) => inkOf(name).map(at => at.toFixed(2))
    expect([round('link'), round('refresh')]).toEqual([['3.01', '20.99'], ['4.75', '19.50']])
    for (const name of Object.keys(iconPaths) as IconName[]) {
      const [left, right] = inkOf(name)
      expect(left, name).toBeGreaterThanOrEqual(2)
      expect(right, name).toBeLessThanOrEqual(22)
      expect(right - left, name).toBeGreaterThan(5)
    }
  })
})
