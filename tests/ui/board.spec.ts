import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { SHAPES, bit, digitsOf, type Shape, type ShapeKey } from '../../src/engine/shape.ts'
import { boardLabel, cellLabel } from '../../src/ui/board/labels.ts'
import { boxesOf } from '../../src/ui/board/boxes.ts'
import type { BoardMarks } from '../../src/ui/board/contract.ts'
import Picture from '../../src/ui/board/Picture.vue'
import {
  barsOf, block, boxSpot, cellAt, contour, dotsOf, figureOf, fitCell, frameOf, halftone, knotOf, layNotes, linesOf, linkPath, noteSize, passed, planOf, roomOf, rulesAt, share, signSize, stopFor, stopsOf, viewsIn, windowOf, type Plan,
} from '../../src/ui/board/geometry.ts'

const KEYS = Object.keys(SHAPES) as ShapeKey[]
const room = (width: number, height = 2000, dpr = 1) => ({ width, height, dpr })
const plan = (shape: Shape, width: number, close = false, dpr = 1, height = width + 20) => planOf(shape, room(width, height, dpr), close ? 'close' : 'whole')!
const pieces = (path: string) => [...path.matchAll(/M(\S+) (\S+)h(\S+)v(\S+)h/g)].map(m => m.slice(1, 5).map(Number) as [number, number, number, number])
const area = (path: string) => pieces(path).reduce((sum, [, , w, h]) => sum + w * h, 0)

describe('the size of a cell', () => {
  it('follows the table of the report, with 16px margins', () => {
    const table: Record<number, number[]> = { 320: [30, 27, 22, 17], 360: [34, 31, 25, 20], 390: [38, 34, 28, 22], 430: [42, 38, 31, 25] }
    for (const [width, cells] of Object.entries(table)) expect(KEYS.map(key => fitCell(SHAPES[key], room(+width - 32))), width).toEqual(cells)
  })
  it('opens the close view where cells or notes are too small', () => {
    const needs = (width: number) => KEYS.filter(key => viewsIn(SHAPES[key], room(width - 32)).needsClose)
    expect(needs(320)).toEqual(['12', '15'])
    expect(needs(360)).toEqual(['15'])
    expect(needs(390)).toEqual(['15'])
    expect(needs(430)).toEqual(['15'])
    expect(needs(768)).toEqual([])
  })
  it('keeps 10 x 10 whole down to the smallest phone, where its notes are dots', () => {
    const { cell, needsClose } = viewsIn(SHAPES['10'], room(304, 304))
    expect([cell, noteSize(SHAPES['10'], cell), needsClose]).toEqual([28, 0, false])
    expect(viewsIn(SHAPES['10'], room(271, 271)).needsClose).toBe(false)
    expect(viewsIn(SHAPES['10'], room(250, 250)).needsClose).toBe(true)
  })
  it('offers the close view on the large boards only, and on small ones where they need it', () => {
    const offers = (width: number) => KEYS.filter(key => viewsIn(SHAPES[key], room(width)).offersClose)
    expect(offers(374)).toEqual(['12', '15'])
    expect(offers(288)).toEqual(['12', '15'])
    expect(offers(240)).toEqual(['10', '12', '15'])
    expect(offers(736)).toEqual([])
  })
  it('gives the close view the cells of the report, and the strip what is left', () => {
    for (const [width, cell, strip] of [[360, 31, 29], [390, 34, 32], [430, 38, 41]] as const) {
      const whole = plan(SHAPES['15'], width - 32), high = whole.height + 2 * whole.thick
      const close = planOf(SHAPES['15'], room(width - 32, high), 'close')!
      expect([close.cell, close.strip, close.across, close.down], String(width)).toEqual([cell, strip, 10, 9])
      expect(close.seenHeight + 2 * close.thick + close.strip).toBe(high)
    }
    expect([360, 390, 430].map(width => plan(SHAPES['12'], width - 32, true).cell)).toEqual([39, 43, 48])
  })
  it('lets the lens show one box, as large as its room allows', () => {
    const p = planOf(SHAPES['15'], room(374, 136), 'box')!
    expect([p.across, p.down, p.cell, p.strip]).toEqual([5, 3, 43, 0])
    expect(planOf(SHAPES['12'], room(374, 136), 'box')!.across).toBe(4)
  })
  it('never grows over 820px and never over its room', () => {
    for (const key of KEYS) for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) for (const width of [300, 361.5, 512, 1100]) {
      const { width: w, height: h, thick } = planOf(SHAPES[key], room(width, width, dpr), 'whole')!
      expect(Math.max(w, h) + 2 * thick).toBeLessThanOrEqual(Math.min(width, 820) + 1e-6)
    }
  })
})

describe('sharp lines', () => {
  it('puts every edge on a whole device pixel and keeps all cells equal', () => {
    for (const key of KEYS) for (const dpr of [1, 1.1, 1.25, 1.5, 1.75, 2, 2.625, 3]) for (const sight of ['whole', 'close', 'box'] as const) {
      const shape = SHAPES[key], p = planOf(shape, room(373.3, 390, dpr), sight)!
      for (const at of [...p.x, ...p.y, p.cell, p.thin, p.thick, p.width, p.height]) expect(Math.abs(at * dpr - Math.round(at * dpr))).toBeLessThan(1e-6)
      for (let i = 1; i < shape.n; i++) {
        expect(p.x[i]! - p.x[i - 1]! - p.cell).toBeCloseTo(i % shape.c ? p.thin : p.thick, 6)
        expect(p.y[i]! - p.y[i - 1]! - p.cell).toBeCloseTo(i % shape.r ? p.thin : p.thick, 6)
      }
    }
  })
  it('draws thin lines of one device pixel and thick ones of two on a plain screen', () => {
    expect(rulesAt(1)).toEqual({ thin: 1, thick: 2 })
    expect(rulesAt(2)).toEqual({ thin: 1, thick: 2 })
    expect(rulesAt(1.5)).toEqual({ thin: 1 / 1.5, thick: 2 })
    expect(rulesAt(0.5).thin).toBe(2)
  })
  it('fills the ground with cells and lines and leaves nothing out', () => {
    for (const key of KEYS) {
      const shape = SHAPES[key], p = plan(shape, 400), { thin, thick } = linesOf(shape, p), hit = new Set<string>()
      for (const [x, y, w, h] of pieces(thin + thick)) for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) hit.add(`${i} ${j}`)
      expect(hit.size + shape.size * p.cell ** 2).toBe(p.width * p.height)
      expect(pieces(thick)).toHaveLength(shape.n / shape.c + shape.n / shape.r - 2)
      expect(pieces(thin + thick)).toHaveLength(2 * (shape.n - 1))
    }
  })
})

describe('the close view', () => {
  it('stands at every box and never cuts one', () => {
    expect(stopsOf(SHAPES['15'])).toEqual({ across: [0, 5], down: [0, 3, 6] })
    expect(stopsOf(SHAPES['12'])).toEqual({ across: [0, 4], down: [0, 3, 6] })
    expect(stopsOf(SHAPES['10'])).toEqual({ across: [0, 5], down: [0, 2, 4, 6] })
    expect(stopsOf(SHAPES['9'])).toEqual({ across: [0, 3], down: [0, 3] })
  })
  it('shows the last cell at the last stop', () => {
    for (const key of KEYS) {
      const shape = SHAPES[key], p = plan(shape, 358, true), { across, down } = stopsOf(shape)
      expect(p.x[across.at(-1)!]! + p.seenWidth).toBeCloseTo(p.width, 6)
      expect(p.y[down.at(-1)!]! + p.seenHeight).toBeCloseTo(p.height, 6)
      for (const stop of across) expect(p.x[stop + p.across - 1]! + p.cell - p.x[stop]!).toBeCloseTo(p.seenWidth, 6)
    }
  })
  it('has its stops on whole CSS pixels wherever the screen allows it', () => {
    for (const key of KEYS) for (const dpr of [1, 2, 3]) for (const width of [328, 341.3, 358, 398]) {
      const shape = SHAPES[key], p = plan(shape, width, true, dpr), { across, down } = stopsOf(shape)
      for (const at of [...across.map(col => p.x[col]!), ...down.map(row => p.y[row]!)]) expect(Number.isInteger(at)).toBe(true)
    }
  })
  it('moves no further than it must to show a cell', () => {
    const { across, down } = stopsOf(SHAPES['15']), { across: wide, down: high } = windowOf(SHAPES['15'])
    expect(stopFor(across, wide, 0, 7)).toBe(0)
    expect(stopFor(across, wide, 0, 10)).toBe(5)
    expect(stopFor(across, wide, 5, 5)).toBe(5)
    expect(stopFor(across, wide, 5, 4)).toBe(0)
    expect(stopFor(down, high, 0, 14)).toBe(6)
    expect(stopFor(down, high, 0, 9)).toBe(3)
    expect(stopFor(down, high, 6, 5)).toBe(3)
    expect(stopFor(down, high, 6, 99)).toBe(6)
  })
})

describe('points and cells', () => {
  it('finds every cell from its centre and from its corners', () => {
    for (const key of KEYS) {
      const shape = SHAPES[key], p = plan(shape, 360)
      for (let cell = 0; cell < shape.size; cell++) {
        const x = p.x[shape.colOf[cell]!]!, y = p.y[shape.rowOf[cell]!]!
        for (const [i, j] of [[0.5, 0.5], [0.01, 0.01], [0.99, 0.99]] as const) expect(cellAt(shape, p, x + i * p.cell, y + j * p.cell)).toBe(cell)
      }
    }
  })
  it('takes the frame for the nearest cell and the page for none', () => {
    const shape = SHAPES['9'], p = plan(shape, 360)
    expect(cellAt(shape, p, -1, -1)).toBe(0)
    expect(cellAt(shape, p, p.width + 1, p.height + 1)).toBe(80)
    expect(cellAt(shape, p, -3, 50)).toBe(-1)
    expect(cellAt(shape, p, 50, p.height + 3)).toBe(-1)
  })
  it('fills the gaps of a fast drag and keeps a slanting one clean', () => {
    const shape = SHAPES['9'], p = plan(shape, 360), centre = (cell: number) => ({ x: p.x[shape.colOf[cell]!]! + p.cell / 2, y: p.y[shape.rowOf[cell]!]! + p.cell / 2 })
    expect(passed(shape, p, centre(0), centre(8))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(passed(shape, p, centre(0), centre(80))).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80])
    expect(passed(shape, p, centre(8), { x: p.width + 50, y: -50 })).toEqual([8])
  })
})

describe('the frame round chosen cells', () => {
  const shape = SHAPES['9'], p = plan(shape, 360), s = p.cell
  const covered = (path: string) => { const hit = new Set<string>(); for (const [x, y, w, h] of pieces(path)) for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) hit.add(`${i} ${j}`); return hit }
  /** How thick the ink is from a point inside a cell in one direction. */
  const thickness = (hit: Set<string>, x: number, y: number, dx: number, dy: number) => { let i = 0; while (!hit.has(`${x + i * dx} ${y + i * dy}`)) i++; const from = i; while (hit.has(`${x + i * dx} ${y + i * dy}`)) i++; return i - from }
  const middle = (cell: number) => [p.x[shape.colOf[cell]!]! + Math.floor(s / 2), p.y[shape.rowOf[cell]!]! + Math.floor(s / 2)] as const
  it('is 4px wide on every side of every cell, box line or not', () => {
    for (const cell of [0, 1, 2, 3, 30, 40, 78, 80]) {
      const hit = covered(contour(shape, p, [cell], cell)), [x, y] = middle(cell)
      expect([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => thickness(hit, x, y, dx!, dy!)), String(cell)).toEqual([4, 4, 4, 4])
    }
  })
  it('takes two pixels of the cell and closes at its corners', () => {
    const hit = covered(contour(shape, p, [40], 40)), xs = [...hit].map(k => Number(k.split(' ')[0])), ys = [...hit].map(k => Number(k.split(' ')[1]))
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    expect(hit.size).toBe((x2 - x1 + 1) * (y2 - y1 + 1) - (s - 4) ** 2)
    expect(x2 - x1 + 1).toBe(s + 4)
  })
  it('runs round a group without inner walls, and over the lines', () => {
    const hit = covered(contour(shape, p, [0, 1, 9, 10], -1)), side = 2 * s + 1
    for (let i = 2; i < side - 2; i++) for (let j = 2; j < side - 2; j++) expect(hit.has(`${i} ${j}`), `${i} ${j}`).toBe(false)
    for (let i = 0; i < side; i++) { expect(hit.has(`${i} 0`)).toBe(true); expect(hit.has(`0 ${i}`)).toBe(true); expect(hit.has(`${side - 1} ${i}`)).toBe(true) }
  })
  it('turns inner corners without a gap', () => {
    // An L of the cells 0, 1 and 9: the empty cell 10 lies in its bend
    const hit = covered(contour(shape, p, [0, 1, 9], -1)), x = p.x[1]!, y = p.y[1]!
    for (const [i, j] of [[-1, -1], [-2, -2], [-3, -3], [0, -2], [-2, 0], [0, -1], [-1, 0], [0, 0], [5, 0], [0, 5]]) expect(hit.has(`${x + i!} ${y + j!}`), `${i} ${j}`).toBe(true)
    expect(hit.has(`${x + 1} ${y + 1}`)).toBe(false)
    expect(hit.has(`${x - 4} ${y - 4}`)).toBe(false)
  })
  it('gives the cell with the focus its own frame', () => {
    const between = `${p.x[1]! - 1} ${p.y[0]! + 10}`
    expect(covered(contour(shape, p, [0, 1], -1)).has(between)).toBe(false)
    expect(covered(contour(shape, p, [0, 1], 1)).has(between)).toBe(true)
  })
})

describe('the bars of finished rows and columns', () => {
  const shape = SHAPES['12'], digits = new Uint8Array(shape.size)
  shape.units[4]!.forEach((cell, i) => { digits[cell] = i + 1 })
  shape.units[12 + 7]!.forEach((cell, i) => { digits[cell] = (i + digits[4 * 12 + 7]! - 5 + 12) % 12 + 1 })
  it('stand on both ends of a row and of a column, outside the frame', () => {
    const p = plan(shape, 374), bars = pieces(barsOf(shape, digits, p))
    expect(bars).toHaveLength(4)
    expect(bars.map(([x, y, w, h]) => [x, y, w, h])).toEqual([[-6, p.y[4], 4, p.cell], [p.width + 2, p.y[4], 4, p.cell], [p.x[7], -6, p.cell, 4], [p.x[7], p.height + 2, p.cell, 4]])
  })
  it('are not there for a row that repeats a digit', () => {
    const twice = digits.slice(); twice[4 * 12] = twice[4 * 12 + 1]!
    expect(pieces(barsOf(shape, twice, plan(shape, 374)))).toHaveLength(2)
  })
  it('follow the window of the close view', () => {
    const p = plan(shape, 374, true)
    expect(pieces(barsOf(shape, digits, p, { col: 0, row: 0 }))).toHaveLength(3)
    expect(pieces(barsOf(shape, digits, p, { col: 4, row: 6 })).map(([x]) => x)).toEqual([p.x[7]! - p.x[4]!])
  })
  it('lie on a frame of 2px round the window', () => {
    for (const close of [false, true]) { const p = plan(shape, 374, close), hit = pieces(frameOf(p)); expect(hit).toHaveLength(4); expect(Math.min(...hit.map(([x]) => x))).toBe(-2) }
  })
})

describe('the halftone', () => {
  const dotsIn = (path: string, step: number) => [...path.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)/g)].flatMap(m => Array.from({ length: Math.round((Number(m[3]) - 1) / step) + 1 }, (_, i) => [Number(m[1]) + i * step, Number(m[2]) - 0.5] as const))
  it('is a grid of dots 4px apart that keeps a pixel of air at the lines', () => {
    for (const cell of [22, 25, 34, 40, 41, 75]) {
      const dots = dotsIn(dotsOf({ cell, dpr: 1 }, 0, 0, []), 4), side = Math.sqrt(dots.length)
      expect(Number.isInteger(side)).toBe(true)
      expect(side).toBe(Math.floor((cell - 3) / 4) + 1)
      for (const [x, y] of dots) { expect(x).toBeGreaterThanOrEqual(1); expect(y).toBeGreaterThanOrEqual(1); expect(x + 1).toBeLessThanOrEqual(cell - 1); expect(y + 1).toBeLessThanOrEqual(cell - 1) }
    }
  })
  it('leaves room for signs and notes', () => {
    const cell = 40, clear = [roomOf(signSize(cell), { x: 20, y: 20 })], [room] = clear
    const dots = dotsIn(dotsOf({ cell, dpr: 1 }, 0, 0, clear), 4)
    expect(dots.length).toBeGreaterThan(30)
    for (const [x, y] of dots) expect(x + 1 > 20 - room!.w && x < 20 + room!.w && y + 1 > 20 - room!.h && y < 20 + room!.h).toBe(false)
  })
  it('is equally grey on every screen', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) { const { step, dot } = halftone(dpr), share = (dot / step) ** 2; expect(share, String(dpr)).toBeGreaterThan(0.039); expect(share, String(dpr)).toBeLessThan(0.078) }
  })
  it('stands on whole device pixels', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) for (const strong of [false, true]) {
      const { step, dot } = halftone(dpr, strong)
      expect(Math.abs(step * dpr - Math.round(step * dpr))).toBeLessThan(1e-6)
      expect(Math.abs(dot * dpr - Math.round(dot * dpr))).toBeLessThan(1e-6)
      expect(step).toBeGreaterThan(dot)
    }
  })
})

describe('the maps on the keys', () => {
  it('say which boxes hold a digit', () => {
    const shape = SHAPES['9'], digits = new Uint8Array(81)
    digits[0] = 5; digits[4] = 5; digits[80] = 5; digits[1] = 9
    const boxes = boxesOf(shape, digits)
    expect(boxes).toHaveLength(10)
    expect(digitsOf(boxes[5]!)).toEqual([1, 2, 9])
    expect(digitsOf(boxes[9]!)).toEqual([1])
    expect(boxes[1]).toBe(0)
  })
})

describe('notes', () => {
  const at = (cell: number, dpr = 1): Pick<Plan, 'cell' | 'dpr'> => ({ cell, dpr })
  it('have the sizes of the report, and are dots under 9px', () => {
    expect(noteSize(SHAPES['15'], 20)).toBe(0)
    expect(noteSize(SHAPES['15'], 22)).toBe(0)
    expect(noteSize(SHAPES['12'], 25)).toBe(9)
    expect(noteSize(SHAPES['12'], 24)).toBe(0)
    expect(noteSize(SHAPES['10'], 29)).toBe(9)
    expect(noteSize(SHAPES['10'], 28)).toBe(0)
    expect(noteSize(SHAPES['15'], 34)).toBeCloseTo(10.2)
    expect(noteSize(SHAPES['9'], 75)).toBeCloseTo(22.5)
  })
  it('stand in the places of the box', () => {
    for (const key of KEYS) {
      const shape = SHAPES[key], { corner } = layNotes(shape, at(44), shape.full, 0)
      expect(corner.map(s => s.digit)).toEqual(digitsOf(shape.full))
      for (const spot of corner) {
        const [col, row] = [(spot.digit - 1) % shape.c, Math.floor((spot.digit - 1) / shape.c)]
        expect(Math.floor(spot.x / 44 * shape.c)).toBe(col)
        expect(Math.floor(spot.y / 44 * shape.r)).toBe(row)
        expect(boxSpot(shape, at(44), spot.digit)).toEqual(spot)
      }
    }
  })
  /** The ink of each sign, half a pixel of air included. */
  const overlaps = (cell: number, notes: ReturnType<typeof layNotes>) => {
    const all = [...notes.corner, ...notes.centre], w = 0.5 * notes.size / 2, h = 0.73 * notes.size / 2
    for (const s of all) if (s.x - w < 0 || s.x + w > cell || s.y - h < 0 || s.y + h > cell) return `${s.digit} leaves the cell`
    for (const a of all) for (const b of all) if (a !== b && Math.abs(a.x - b.x) < 2 * w + 0.2 && Math.abs(a.y - b.y) < 2 * h + 0.2) return `${a.digit} meets ${b.digit}`
    return ''
  }
  it('never touch each other or leave the cell, in any mixture', () => {
    for (const key of KEYS) for (const dpr of [1, 2, 3]) for (const cell of [25, 28, 31, 34, 38, 44, 56, 75]) {
      const shape = SHAPES[key]
      if (!noteSize(shape, cell)) continue
      for (let i = 0; i < 160; i++) {
        const corner = (i * 7919) & shape.full & (i % 3 ? -1 : 0), centre = (i * 104729 >> 3) & shape.full & (i % 4 ? -1 : 0)
        const notes = layNotes(shape, at(cell, dpr), corner, centre)
        expect(notes.size).toBeGreaterThanOrEqual(9)
        expect(overlaps(cell, notes), `${key} at ${cell}: corner ${digitsOf(corner)}, centre ${digitsOf(centre)}`).toBe('')
        expect(new Set([...notes.corner, ...notes.centre].map(s => s.digit))).toEqual(new Set(digitsOf(corner | centre)))
      }
    }
  })
  it('write centre notes in one line, then in two', () => {
    const lines = (count: number, cell: number) => new Set(layNotes(SHAPES['9'], at(cell), 0, (1 << count) - 1).centre.map(s => s.y)).size
    expect([1, 3, 5].map(count => lines(count, 38))).toEqual([1, 1, 1])
    expect([6, 9].map(count => lines(count, 38))).toEqual([2, 2])
  })
  it('give centre notes the places of the box on the larger boards, until there are corner notes', () => {
    for (const key of ['10', '12', '15'] as const) {
      const shape = SHAPES[key], mask = bit(1) | bit(7) | bit(10)
      expect(layNotes(shape, at(44), 0, mask).centre).toEqual(layNotes(shape, at(44), mask, 0).corner)
      expect(new Set(layNotes(shape, at(44), bit(2), mask).centre.map(s => s.y)).size).toBe(1)
    }
  })
  it('go to the places of the box when they do not fit in two lines', () => {
    const shape = SHAPES['15'], many = (1 << 11) - 1
    expect(layNotes(shape, at(34), bit(12), many).centre).toEqual(layNotes(shape, at(34), many, 0).corner)
  })
  it('have room for a frame of their own that does not touch the next note', () => {
    for (const key of KEYS) for (const cell of [34, 44, 75]) for (const [corner, centre] of [[7, 0], [0, 7], [1, 6]] as const) {
      const notes = layNotes(SHAPES[key], at(cell), corner, centre)
      for (const list of [notes.corner, notes.centre]) list.forEach((spot, i) => {
        const next = list[i + 1], knot = knotOf(notes, spot)
        expect(knot.w).toBeGreaterThan(notes.size * 0.25)
        if (next && next.y === spot.y) expect(spot.x + knot.w).toBeLessThanOrEqual(next.x - notes.size * 0.25 + 1e-6)
      })
    }
  })
  it('leave the corner notes in their columns when centre notes come in between', () => {
    const shape = SHAPES['9'], alone = layNotes(shape, at(75), bit(1) | bit(9), 0), both = layNotes(shape, at(75), bit(1) | bit(9), bit(2) | bit(5))
    expect(both.corner.map(s => s.x)).toEqual(alone.corner.map(s => s.x))
    expect(both.centre.every(s => s.y === 37.5)).toBe(true)
  })
})

describe('colours in one cell', () => {
  const size = (points: [number, number][]) => Math.abs(points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]!; return sum + x * v - u * y }, 0)) / 2
  it('share the cell without rest, each on its own side', () => {
    for (let mask = 1; mask < 16; mask++) {
      const own = [1, 2, 3, 4].filter(colour => mask & bit(colour))
      expect(own.reduce((sum, colour) => sum + size(share(mask, colour)), 0)).toBeCloseTo(1)
    }
    expect(share(0b0001, 1)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]])
    expect(share(0b0101, 1).every(([x]) => x <= 0.5)).toBe(true)
    expect(share(0b1010, 4).every(([, y]) => y >= 0.5)).toBe(true)
  })
})

describe('links', () => {
  const board = { width: 300, height: 300 }, numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number) as [number, number, number, number, number, number]
  it('leave each note at its edge', () => {
    const [x1, , , , x2] = numbers(linkPath({ x: 50, y: 100, w: 5, h: 5 }, { x: 150, y: 100, w: 5, h: 5 }, board))
    expect(x1).toBeCloseTo(55)
    expect(x2).toBeCloseTo(145)
  })
  it('draw nothing between notes that touch', () => {
    expect(linkPath({ x: 50, y: 50, w: 5, h: 5 }, { x: 56, y: 50, w: 5, h: 5 }, board)).toBe('')
    expect(linkPath({ x: 53, y: 53, w: 5, h: 5 }, { x: 53, y: 53, w: 5, h: 5 }, board)).toBe('')
  })
  it('bend to the left, and never out of the board', () => {
    const right = numbers(linkPath({ x: 50, y: 150, w: 5, h: 5 }, { x: 250, y: 150, w: 5, h: 5 }, board)), left = numbers(linkPath({ x: 250, y: 150, w: 5, h: 5 }, { x: 50, y: 150, w: 5, h: 5 }, board))
    expect(right[3]).toBeLessThan(150)
    expect(left[3]).toBeGreaterThan(150)
    for (const x of [6, 294]) for (const [from, to] of [[20, 280], [280, 20]] as const) {
      const [x1, , cx, , x2] = numbers(linkPath({ x, y: from, w: 5, h: 5 }, { x, y: to, w: 5, h: 5 }, board)), middle = (x1 + 2 * cx + x2) / 4
      expect(middle).toBeGreaterThan(0)
      expect(middle).toBeLessThan(300)
    }
  })
})

describe('what a screen reader says', () => {
  const shape = SHAPES['15'], empty = new Uint8Array(shape.size)
  const digits = empty.slice(), givens = empty.slice(), corner = new Uint16Array(shape.size), centre = new Uint16Array(shape.size), colours = empty.slice()
  digits[51] = 5; givens[51] = 5; digits[52] = 12
  corner[53] = bit(2) | bit(5) | bit(10); corner[54] = bit(3); centre[54] = bit(11); corner[52] = bit(1)
  colours[54] = 1 | 8
  const view = { shape, givens, digits, corner, centre, colours }
  it('says value, state, notes and place, as in the report', () => {
    expect(cellLabel(view, 51, {}, 'en')).toBe('5, given, row 4, column 7')
    expect(cellLabel(view, 51, {}, 'zh')).toBe('5，已知数，第4行第7列')
    expect(cellLabel(view, 51, {}, 'ko')).toBe('5, 주어진 숫자, 4행 7열')
    expect(cellLabel(view, 52, {}, 'en')).toBe('C, row 4, column 8')
    expect(cellLabel(view, 53, {}, 'en')).toBe('empty, notes 2, 5, A, row 4, column 9')
    expect(cellLabel(view, 53, {}, 'zh')).toBe('空格，候选数 2、5、A，第4行第9列')
    expect(cellLabel(view, 53, {}, 'ko')).toBe('빈칸, 메모 2, 5, A, 4행 9열')
  })
  it('leaves out the place when the player wants short texts, and nothing else', () => {
    expect([51, 52, 53].map(cell => cellLabel(view, cell, { brief: true }, 'en'))).toEqual(['5, given', 'C', 'empty, notes 2, 5, A'])
    expect(cellLabel(view, 52, { brief: true, conflicts: new Set([52]) }, 'zh')).toBe('C，重复')
    expect(cellLabel(view, 0, { brief: true }, 'ko')).toBe('빈칸')
  })
  it('names both kinds of notes only where both are, and the colours', () => {
    expect(cellLabel(view, 54, {}, 'en')).toBe('empty, corner notes 3, centre notes B, Teal, Coral, row 4, column 10')
  })
  it('says what is wrong with a digit', () => {
    expect(cellLabel(view, 52, { conflicts: new Set([52]) }, 'en')).toBe('C, conflict, row 4, column 8')
    expect(cellLabel(view, 52, { wrong: new Set([52]) }, 'ko')).toBe('C, 틀림, 4행 8열')
    expect(cellLabel(view, 0, { marked: new Set([0]) }, 'zh')).toBe('空格，已标出，第1行第1列')
  })
  it('names the board', () => {
    expect(boardLabel(shape, 'en')).toBe('Sudoku board, 15 by 15, boxes of 3 rows by 5 columns')
    expect(boardLabel(SHAPES['10'], 'zh')).toBe('数独盘面，10 乘 10，每宫 2 行 5 列')
    expect(boardLabel(SHAPES['12'], 'ko')).toBe('스도쿠 판, 12 곱하기 12, 박스는 3행 4열')
  })
})

describe('the last step of a hint', () => {
  it('has a frame round the cell that takes the digit, and no square in its corner that shows beside the frame', async () => {
    const shape = SHAPES['9'], digits = new Uint8Array(81), drawn = async (marks: BoardMarks) => {
      const html = await renderToString(createSSRApp(Picture, { view: { shape, givens: digits, digits }, plan: plan(shape, 374), marks, chosen: [], active: 0, aimed: -1, peers: true, covered: false, large: false, play: true }))
      const count = (part: string): number => pieces(new RegExp(`class="${part}"[^>]* d="([^"]*)"`).exec(html)?.[1] ?? '').length
      return { corners: count('board-corner'), frames: count('board-next') }
    }
    // Two cells of the pattern, and then one of them is the answer. A frame has four sides.
    expect(await drawn({ cells: [11, 12] })).toEqual({ corners: 2, frames: 0 })
    expect(await drawn({ cells: [11, 12], place: [{ cell: 11, digit: 6 }] })).toEqual({ corners: 1, frames: 4 })
  })
})

describe('the small figure', () => {
  const givens = (shape: Shape) => Array.from({ length: shape.size }, (_, cell) => (cell % 3 ? '.' : '1')).join('')
  it('is square, fits its room and has equal squares, from 48 to 240px on every screen', () => {
    for (const key of KEYS) for (const dpr of [1, 1.25, 2, 2.625, 3]) for (const width of [48, 84, 108.67, 160, 240]) {
      const shape = SHAPES[key], figure = figureOf(shape, givens(shape), width, dpr)!, squares = pieces(figure.givens + figure.rest)
      expect(figure.side).toBeLessThanOrEqual(width * dpr)
      expect(figure.side).toBeGreaterThan(width * dpr - shape.n - 1)
      expect(squares).toHaveLength(shape.size)
      expect(new Set(squares.flatMap(([, , w, h]) => [w, h])).size).toBe(1)
      for (const [x, y, w] of squares) for (const at of [x, y, w]) expect(Number.isInteger(at)).toBe(true)
      expect(pieces(figure.lines)).toHaveLength(shape.n / shape.c + shape.n / shape.r + 2)
    }
  })
  it('keeps givens and the rest apart, and squares off the walls', () => {
    const shape = SHAPES['9'], figure = figureOf(shape, givens(shape), 160, 1)!, walls = new Set(pieces(figure.lines).filter(([, , w]) => w === 1).map(([x]) => x))
    expect(pieces(figure.givens)).toHaveLength(27)
    expect(pieces(figure.rest)).toHaveLength(54)
    for (const [x, , w] of pieces(figure.givens)) for (let i = x; i < x + w; i++) expect(walls.has(i)).toBe(false)
  })
  it('is not drawn where there is no room for it', () => { expect(figureOf(SHAPES['15'], givens(SHAPES['15']), 16, 1)).toBeNull() })
})

it('writes rectangles as closed pieces', () => {
  expect(block(1, 2, 3, 4)).toBe('M1 2h3v4h-3z')
  expect(area(block(1, 2, 3, 4) + block(0, 0, 2, 2))).toBe(16)
})
