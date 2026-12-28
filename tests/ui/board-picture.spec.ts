import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { SHAPES } from '../../src/engine/shape.ts'
import type { BoardMarks, BoardView } from '../../src/ui/board/contract.ts'
import { planOf } from '../../src/ui/board/geometry.ts'
import Picture from '../../src/ui/board/Picture.vue'

const shape = SHAPES['9'], plan = planOf(shape, { width: 374, height: 374, dpr: 1 }, 'whole')!
/** What the picture of a board holds. A 6 stands in the first cell of row 4, and the cell in row 1, column 4 is chosen. */
async function draw(marks?: BoardMarks, { chosen = [3], active = 0, aimed = -1 } = {}) {
  const digits = new Uint8Array(81)
  digits[27] = 6
  const view: BoardView = { shape, givens: digits, digits }
  const html = await renderToString(createSSRApp(Picture, { view, plan, marks, chosen, active, aimed, peers: true, covered: false, large: false, play: true }))
  const lines = (part: string) => new RegExp(`class="${part}"[^>]* d="([^"]*)"`).exec(html)?.[1] ?? ''
  return { frame: lines('board-chosen'), dots: lines('board-halftone'), unit: lines('board-unit'), corners: lines('board-corner'), rings: lines('board-next'), same: lines('board-same') }
}

describe('a hint on the board', () => {
  const box = { units: [18] }, answer = { cells: [11], place: [{ cell: 11, digit: 6 }] }
  it('is the only one that draws a frame while its words are read', async () => {
    const before = await draw()
    expect([before.frame, before.dots]).toEqual([expect.stringMatching(/^M/), expect.stringMatching(/^M/)])
    const read = await draw({ ...box, alone: true, aside: false })
    expect([read.frame, read.dots, read.unit]).toEqual(['', '', expect.stringMatching(/^M/)])
    // Afterwards the player's own cell shows as always. The lessons, where a press on a cell is the answer, never hide it.
    const after = await draw({ ...box, alone: false, aside: true })
    expect(after).toMatchObject({ frame: before.frame, dots: before.dots })
    // And no second frame meets it: what the hint has marked is a line now, as thick as that of a box, also where a row has thinner ones.
    const thickest = (path: string) => Math.max(...[...path.matchAll(/h([\d.]+)v([\d.]+)/g)].map(([, wide, high]) => Math.min(Number(wide), Number(high))))
    expect([thickest(read.unit), thickest(after.unit), thickest((await draw({ units: [4], aside: true })).unit)]).toEqual([2 * plan.thick, plan.thick, plan.thick])
    expect((await draw(box))).toMatchObject({ frame: before.frame, dots: '' })
  })
  it('inverts all its digits, also the one in the cell that was chosen, and gives way to a finger that aims', async () => {
    const all = await draw(undefined, { chosen: [], active: 6 })
    expect(all.same).toMatch(/^M/)
    expect((await draw({ ...box, alone: true }, { chosen: [27], active: 6 })).same).toBe(all.same)
    expect((await draw(undefined, { chosen: [27], active: 6 })).same).toBe('')
    expect((await draw({ ...box, alone: true }, { aimed: 40 })).frame).toMatch(/^M/)
  })
  it('marks a cell of its pattern with a square, and the one that takes the digit with a frame alone', async () => {
    const seen = await draw({ cells: [11, 12], alone: true }), done = await draw({ ...answer, cells: [11, 12], alone: true })
    expect(seen.corners.match(/M/g)).toHaveLength(2)
    expect(done.corners.match(/M/g)).toHaveLength(1)
    expect(done.rings).toMatch(/^M/)
  })
})
