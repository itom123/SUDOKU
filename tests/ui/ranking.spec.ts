import { readFileSync } from 'node:fs'
import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGES, stageOf } from '../../src/data/boards.ts'
import { RUNGS, pathOf, readDay } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { dayId, dayOf } from '../../src/game/campaign.ts'
import { newGame, undo, write } from '../../src/game/game.ts'
import { GRACE, follow, newRun, packRun, slipsIn, type Run } from '../../src/game/run.ts'
import { MODES, parTime, scoreOf, type Mode } from '../../src/game/score.ts'
import type { Shelf } from '../../src/game/store.ts'
import { account } from '../../src/i18n/words/account.ts'
import { campaign } from '../../src/i18n/words/campaign.ts'
import { common } from '../../src/i18n/words/common.ts'
import { hints } from '../../src/i18n/words/hints.ts'
import { learn } from '../../src/i18n/words/learn.ts'
import { play } from '../../src/i18n/words/play.ts'
import { ranking } from '../../src/i18n/words/ranking.ts'
import type { SentAnswer } from '../../src/net/ranking.ts'
import { drawMarks as drawRing, placed } from '../../src/ui/instrument/ring.ts'
import { finishGame, fitFor, session } from '../../src/ui/app/session.ts'
import { heightsFor, ROW, shareOf } from '../../src/ui/ranking/bar.ts'
import { bendTape } from '../../src/ui/ranking/bend.ts'
import { UNKNOWN, askedOn, fetchBoards, knows } from '../../src/ui/ranking/boards.ts'
import { deviceRow, emptyDevice, keepOnDevice, traceOf, weekOf } from '../../src/ui/ranking/device.ts'
import { LENGTHS, drawInk, drawLevels, drawPace, layInk } from '../../src/ui/ranking/field.ts'
import Modes from '../../src/ui/ranking/Modes.vue'
import { MOST, createOutbox, lineOfLate } from '../../src/ui/ranking/outbox.ts'
import { innerRing, lead, ringOf } from '../../src/ui/ranking/ring.ts'
import Row from '../../src/ui/ranking/Row.vue'
import { clock } from '../../src/ui/app/format.ts'
import { sampleCard, sampleRanking } from '../../src/ui/ranking/sample.ts'
import Scale from '../../src/ui/ranking/Scale.vue'
import { BOARDS, EMPTY, WORDS, drawMarks, fitRows, gridFor, inHeight, isChecked, layTape, modesOf, reachedBy, type Grid } from '../../src/ui/ranking/tape.ts'
import { drawTrace } from '../../src/ui/ranking/trace.ts'
import { apart, endOf, zoneOfBoard } from '../../src/ui/ranking/words.ts'
import { readRunRequest, strengthOf, tapeSign } from '../../worker/src/ranking-wire.ts'
import { judge } from '../../worker/src/ranking.ts'
import { boardOf as judgedBy } from '../../worker/test/world.ts'

/** As if the calibration had moved for a while: then nobody can forget which kind of board it is whose par he takes. */
vi.mock('../../src/data/calibration.json', () => ({ default: { day: '2027-01-20', factors: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(tier => [`9-${tier}`, 1 + tier / 10]).concat([['10-8', 0.7], ['12-8', 0.6], ['15-8', 0.5]])) } }))

const WIDTHS = [320, 360, 375, 390, 412, 430, 599.5, 768, 1024, 1382.4], DENSITIES = [1, 1.1, 1.25, 1.5, 1.75, 2, 2.625, 3, 4]

const tapeOf = (marks: Record<number, [Mode, number]>) => Array.from(EMPTY, (sign, i) => (marks[i] ? tapeSign(...marks[i]) : sign)).join('')

describe('the grid of a tape', () => {
  it('puts 144 marks on whole pixels of every screen, all of one width and one distance', () => {
    for (const width of WIDTHS) for (const dpr of DENSITIES) {
      const { at, bar, pitch, width: all } = gridFor(width, dpr), name = `${width} at ${dpr}`
      expect(at, name).toHaveLength(BOARDS)
      expect([...at, bar, pitch, all].every(Number.isInteger), name).toBe(true)
      expect(bar, name).toBeGreaterThanOrEqual(1); expect(bar, name).toBeLessThan(pitch)
      at.forEach((x, i) => { if (i % 12) expect(x - at[i - 1]!, name).toBe(pitch) })
      // From edge to edge, with a clear gap between the levels, and all gaps alike.
      expect(at[0], name).toBe(0); expect(at.at(-1)! + bar, name).toBe(all); expect(all, name).toBeLessThanOrEqual(width * dpr + 0.01); expect(all, name).toBeGreaterThan(width * dpr - 1)
      const gaps = Array.from({ length: 11 }, (_, i) => at[i * 12 + 12]! - at[i * 12 + 11]! - pitch)
      expect(Math.min(...gaps), name).toBeGreaterThanOrEqual(pitch); expect(Math.max(...gaps) - Math.min(...gaps), name).toBeLessThanOrEqual(1)
    }
  })
  it('gives the levels that somebody has reached the room that the others can spare', () => {
    for (const width of WIDTHS) for (const dpr of DENSITIES) {
      let last = Infinity
      for (let reached = 1; reached <= 12; reached++) {
        const { at, bar, pitch, dot, far, width: all, reached: up } = gridFor(width, dpr, reached), name = `${width} at ${dpr}, level ${reached}`, rest = at[143]! - at[142]!
        expect(up, name).toBe(reached); expect([...at, bar, pitch, dot, far].every(Number.isInteger), name).toBe(true); expect(at[0], name).toBe(0)
        expect(at[143]! + (reached < 12 ? far : bar), name).toBe(all)
        at.forEach((x, i) => { if (i % 12) expect(x - at[i - 1]!, name).toBe(i < reached * 12 ? pitch : rest); else if (i) expect(x - at[i - 1]!, name).toBeGreaterThan(i < reached * 12 ? pitch : rest) })
        // Marks never overlap, dots stay apart, and the further the players come, the closer the marks stand.
        expect(bar, name).toBeLessThan(pitch); expect(far, name).toBeLessThan(rest); expect(rest, name).toBeLessThanOrEqual(pitch); expect(pitch, name).toBeLessThanOrEqual(Math.max(last, 2)); expect(pitch / dpr, name).toBeLessThanOrEqual(14.5)
        last = pitch
      }
      expect(gridFor(width, dpr, 12)).toEqual(gridFor(width, dpr))
    }
    expect(gridFor(390, 3, 2).pitch).toBeGreaterThan(1.5 * gridFor(390, 3).pitch)
  })
  it('opens these levels without tearing the scale: none is three times as wide as another, and all gaps between them are alike', () => {
    for (const width of WIDTHS) for (const dpr of DENSITIES) for (let reached = 1; reached <= 12; reached++) {
      const { at, bar, far } = gridFor(width, dpr, reached), name = `${width} at ${dpr}, level ${reached}`
      const ends = Array.from({ length: 12 }, (_, i) => [at[12 * i]!, at[12 * i + 11]! + (i < reached ? bar : far)] as const), wide = ends.map(([from, to]) => to - from), gaps = ends.slice(1).map(([from], i) => from - ends[i]![1])
      expect(Math.max(...wide) / Math.min(...wide), name).toBeLessThan(3); expect(Math.max(...gaps) - Math.min(...gaps), name).toBeLessThanOrEqual(1)
    }
  })
  it('knows the furthest level of a list', () => {
    expect(reachedBy([])).toBe(1); expect(reachedBy([EMPTY, ''])).toBe(1); expect(reachedBy([tapeOf({ 11: ['strict', 1] }), tapeOf({ 0: ['guided', 1] })])).toBe(1)
    expect(reachedBy([tapeOf({ 12: ['strict', 1] })])).toBe(2); expect(reachedBy([EMPTY, tapeOf({ 143: ['classic', 9] })])).toBe(12)
  })
  it('gives each mark about 2.4 pixels on a phone, and more on a wide screen', () => {
    for (const dpr of [2, 3]) expect(gridFor(390, dpr).pitch / dpr).toBeCloseTo(2.4, 0)
    expect(gridFor(1024, 1).pitch).toBeGreaterThanOrEqual(6)
  })
})

/** A tape at rest. */
const drawTape = (tape: string, grid: Grid, height: number) => drawMarks(layTape(tape, grid, height), modesOf(tape), grid)
/** The blocks of a path, as [x, y, width, height]. */
const blocks = (d: string) => Array.from(d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g), m => m.slice(1).map(Number) as [number, number, number, number])

describe('a tape', () => {
  it('draws a mark as tall as the run was strong, in the density of its mode, and a dot where nothing is done', () => {
    const grid = gridFor(390, 3), drawn = drawTape(tapeOf({ 0: ['strict', 9], 5: ['strict', 3], 20: ['classic', 6], 143: ['guided', 1] }), grid, 40)
    expect(blocks(drawn.strict)).toEqual([[grid.at[0], 0, grid.bar, 120], [grid.at[5], 80, grid.bar, 40]])
    expect(drawn.classic).toMatch(new RegExp(`^M${grid.at[20]! + grid.bar / 2} 120V\\d+$`))
    expect(drawn.guided.startsWith(`M${grid.at[143]} 107h${grid.bar}`)).toBe(true)
    expect(blocks(drawn.none)).toHaveLength(140)
  })
  it('has one path for each density, however many boards are done', () => {
    for (const mode of ['strict', 'classic', 'guided'] as const) {
      const all = drawTape(tapeOf(Object.fromEntries(STAGES.map((_, i) => [i, [mode, i % 9 + 1]]))), gridFor(1024, 1), 52)
      expect(Object.entries(all).filter(([, d]) => d).map(([name]) => name)).toEqual([mode])
    }
  })
  it('stays on whole pixels and inside its height, for every strength, mode and screen', () => {
    for (const width of [320, 390, 768, 1024]) for (const dpr of DENSITIES) for (const height of [36, 40, 52, 104]) for (const reached of [2, 7, 12]) {
      const grid = gridFor(width, dpr, reached), all = Math.round(height * dpr), drawn = drawTape(Array.from({ length: BOARDS }, (_, i) => (i % 28).toString(36)).join(''), grid, height)
      const parts = [drawn.strict, drawn.guided, drawn.none, ...(isChecked(grid) ? [drawn.classic] : [])]
      for (const part of parts) for (const [x, y, w, high] of blocks(part)) { expect(y).toBeGreaterThanOrEqual(0); expect(y + high).toBeLessThanOrEqual(all); expect(x + w).toBeLessThanOrEqual(grid.width); expect(high * w).toBeGreaterThan(0) }
      if (!isChecked(grid)) for (const [, top] of drawn.classic.matchAll(/V(-?\d+)/g)) { expect(Number(top)).toBeGreaterThanOrEqual(-Math.round(dpr)); expect(Number(top)).toBeLessThan(all) }
      expect(Object.values(drawn).join('')).not.toMatch(/NaN|undefined|\d\.\d*[1-46-9]/)
    }
  })
  it('goes over into another tape by its numbers alone, on whole pixels all the way', () => {
    const grid = gridFor(390, 3, 4), wider = gridFor(390, 3, 2), [from, to] = [layTape(tapeOf({ 0: ['strict', 9], 5: ['classic', 3] }), grid, 40), layTape(tapeOf({ 5: ['classic', 9], 30: ['guided', 4] }), wider, 80)]
    expect(from).toHaveLength(3 * BOARDS + 1); expect(from.at(-1)).toBe(120); expect(to.at(-1)).toBe(240)
    for (const way of [0, 0.21, 0.5, 0.83, 1]) {
      const drawn = drawMarks(from.map((one, i) => one + (to[i]! - one) * way), modesOf(tapeOf({ 0: ['strict', 9], 5: ['strict', 3], 30: ['guided', 4] })), wider)
      expect(Object.values(drawn).join('')).not.toMatch(/NaN|undefined|\d\.\d*[1-46-9]/)
    }
    const tape = tapeOf({ 5: ['classic', 9], 30: ['guided', 4] }); expect(drawMarks(to, modesOf(tape), wider)).toEqual(drawTape(tape, wider, 80))
  })
  it('rises out of the dots of a tape on which nothing is done', () => {
    for (const dpr of DENSITIES) for (const reached of [2, 12]) {
      const grid = gridFor(390, dpr, reached), tape = tapeOf({ 0: ['strict', 9], 5: ['classic', 3], 20: ['guided', 6] }), first = drawMarks(layTape(EMPTY, grid, 34), modesOf(tape), grid), all = Math.round(34 * dpr), dot = Math.max(1, Math.round(dpr))
      // Every mark is there in the first frame already, as a dot on the line, and nothing reaches higher.
      for (const part of [first.strict, first.guided]) { expect(blocks(part).length).toBeGreaterThan(0); for (const [, y, , high] of blocks(part)) { expect(y).toBeGreaterThanOrEqual(all - dot); expect(high).toBeGreaterThan(0) } }
    }
  })
  it('stands on its new line at once when its row becomes lower or higher, and no mark reaches over it', () => {
    const grid = gridFor(390, 3), high = layTape(tapeOf({ 0: ['strict', 9], 5: ['classic', 3] }), grid, 70), low = inHeight(high, 105)
    expect(low.at(-1)).toBe(105); expect([low[2], low[17]]).toEqual([105, 35]); expect([low[0], low[1], low[15]]).toEqual([high[0], high[1], high[15]])
    expect(inHeight(high, 210)).toBe(high)
  })
  it('takes a damaged or missing tape for an empty one', () => {
    const grid = gridFor(390, 2), empty = drawTape(EMPTY, grid, 40)
    for (const tape of ['', '000', '?'.repeat(BOARDS), 'z'.repeat(BOARDS), 'ü'.repeat(200)]) expect(drawTape(tape, grid, 40)).toEqual(empty)
  })
})

describe('the rows of the list', () => {
  it('end with a whole one at the lower edge, whatever the height of the window', () => {
    for (const dpr of DENSITIES) for (const usual of [32, 44]) for (let room = 170; room < 1400; room += 7) {
      const { row, tape, lead: first } = fitRows(room, usual, dpr), leader = row - tape + first, rows = (room - leader) / row, name = `${room} at ${dpr}, usually ${usual}`
      expect(Math.abs(rows - Math.round(rows)) * row, name).toBeLessThanOrEqual(1 / dpr + 1e-6)
      expect(tape, name).toBeGreaterThanOrEqual(usual * 2 / 3); expect(tape, name).toBeLessThanOrEqual(usual * 4 / 3); expect(row - tape, name).toBeCloseTo(WORDS, 0)
      expect(first / tape, name).toBeGreaterThanOrEqual(2); expect(first / tape, name).toBeLessThan(2.6)
      for (const height of [row, tape, first]) expect(height * dpr, name).toBeCloseTo(Math.round(height * dpr), 6)
    }
  })
  it('share the whole list when there are only a few, and the leader has twice as much as the others', () => {
    for (const dpr of DENSITIES) for (const room of [250, 520, 586, 766, 1400]) for (let count = 1; count <= 30; count++) {
      const { row, tape, lead } = fitRows(room, 40, dpr, count), all = row - tape + lead + (count - 1) * row, name = `${count} in ${room} at ${dpr}`
      if (count * WORDS + (count + 1) * 40 > room) { expect(fitRows(room, 40, dpr, count), name).toEqual(fitRows(room, 40, dpr)); continue }
      expect(Math.abs(room - all), name).toBeLessThanOrEqual(1 / dpr + 1e-6); expect(tape, name).toBeGreaterThanOrEqual(40 - 1 / dpr); expect(row - tape, name).toBeCloseTo(WORDS, 0)
      if (count > 1) { expect(lead / tape, name).toBeGreaterThanOrEqual(2 - 1e-9); expect(lead - 2 * tape, name).toBeLessThanOrEqual((2 * count + 1) / dpr) }
    }
  })
  it('keep their usual height in a window that is too low for one', () => { expect(fitRows(10, 32, 1)).toEqual({ row: 72, tape: 32, lead: 64 }) })
})

describe('the trace of a day', () => {
  const trace: [number, 0 | 1][] = [[0, 0], [10, 0], [20, 1], [30, 0], [60, 0], [190, 0]]
  it('has a tick for each digit, rising with the board, and a stroke as high as the row for each slip', () => {
    const drawn = drawTrace(trace, 100, 400, 80, 2, 1), ticks = blocks(drawn.bars)
    expect(ticks.map(([x]) => x)).toEqual([0, 20, 60, 120, 380])
    expect(ticks.map(([, , , high]) => high)).toEqual([12, 24, 36, 48, 60])
    expect(blocks(drawn.slips)).toEqual([[40, 0, 2, 80]])
    expect(drawn.lines.match(/M/g)).toHaveLength(5)
  })
  it('runs off the paper after two pars, and never over its edge', () => {
    for (const width of [320, 780, 1170]) { const drawn = drawTrace([...trace, [201, 0], [5000, 1]], 100, width, 80, 3, 2); for (const [x, , w] of [...blocks(drawn.bars), ...blocks(drawn.slips), ...blocks(drawn.ground)]) expect(x + w).toBeLessThanOrEqual(width) }
  })
  it('begins as a line of dots before it rises', () => {
    const { bars, slips, ground, par } = drawTrace(trace, 100, 400, 0, 2, 1)
    expect(bars.match(/M\d+ -1h2v1h-2z/g)).toHaveLength(5); expect(ground).toMatch(/^(?:M\d+ -1h1v1h-1z)+$/); expect(slips).toMatch(/v0/); expect(par).toBe('')
  })
  it('is only its ground when there is no run', () => { const drawn = drawTrace([], 100, 400, 80, 2, 1); expect([drawn.bars, drawn.lines, drawn.slips]).toEqual(['', '', '']); expect(blocks(drawn.ground)).toHaveLength(200) })
})

/** The corners of the shapes of a path. */
const corners = (d: string) => d.split('Z').filter(Boolean).map(shape => Array.from(shape.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g), ([, x, y]) => [Number(x), Number(y)] as [number, number]))

describe('the picture of a ranking without anybody', () => {
  const grid = gridFor(390, 3), tall = 1200
  it('is the ring laid out flat: twelve vessels, in which every board is as long as it is hard', () => {
    expect(LENGTHS).toHaveLength(BOARDS); expect(Math.max(...LENGTHS)).toBe(1); expect(Math.min(...LENGTHS)).toBeGreaterThan(0.1)
    STAGES.forEach((stage, i) => { const next = STAGES[i + 1]; if (next && stage.effort < next.effort) expect(LENGTHS[i]).toBeLessThan(LENGTHS[i + 1]!) })
    const { dots, edge } = drawLevels(grid, tall, 3)
    for (const d of [dots, edge]) { expect(d.match(/z/g)).toHaveLength(12); expect(d).not.toMatch(/NaN|undefined/) }
    // Every shape begins at the first mark of its level and ends with the last one.
    expect(Array.from(dots.matchAll(/M(\d+) /g), m => Number(m[1]))).toEqual(Array.from({ length: 12 }, (_, i) => grid.at[12 * i])); expect(dots).toContain(`H${grid.width}V${tall}z`)
  })
  it('is filled from below, by how strong each run was', () => {
    const ink = layInk(tapeOf({ 0: ['strict', 9], 1: ['classic', 3], 143: ['guided', 9] }))
    expect([ink[0], ink[1], ink[2], ink[143]]).toEqual([LENGTHS[0], LENGTHS[1]! / 3, 0, 1])
    expect(drawInk(ink, grid, tall).match(/M/g)).toHaveLength(3); expect(drawInk(layInk(EMPTY), grid, tall)).toBe(''); expect(drawInk(layInk(''), grid, tall)).toBe('')
  })
  it('shows for a day the run at par, which has written its last digit in the middle of the line', () => {
    for (const count of [40, 55, 140]) { const { dots, edge } = drawPace(count, 1170, tall, 3); expect(dots.match(/V/g)).toHaveLength(count + 1); expect(dots).toMatch(new RegExp(`V${tall - 900}H585V${tall}z$`)); expect(edge).toMatch(/z$/) }
    expect(drawPace(0, 1170, tall, 3).dots).not.toMatch(/NaN/)
  })
  it('draws a run of the day as one shape under its ticks', () => {
    const { under } = drawTrace([[10, 0], [20, 1], [30, 0]], 100, 400, 80, 2, 1)
    expect(under).toBe('M20 80V50H60V20H62V80z'); expect(drawTrace([], 100, 400, 80, 2, 1).under).toBe('')
  })
})

describe('a tape that bends into the ring', () => {
  const tape = tapeOf({ 0: ['strict', 9], 13: ['classic', 3], 14: ['guided', 1], 100: ['strict', 5] }), marks = ringOf(tape), grid = gridFor(390, 1), flat = layTape(tape, grid, 40)
  it('is the tape at first, and at last the very marks of the ring', () => {
    const first = bendTape(flat, marks, 100, 2.5, 0), at = grid.at[100]! + grid.bar / 2
    expect(corners(first.done)[0]).toEqual([[0, 40], [0, 0], [grid.bar, 0], [grid.bar, 40]].map(([x, y]) => [x, y])); expect(at).toBeGreaterThan(0)
    const last = bendTape(flat, marks, 100, 2.5, 1), ring = drawRing(placed(marks, 2.5)), turn = -100 * 2.5 * Math.PI / 180
    for (const state of ['done', 'started', 'open', 'locked'] as const) {
      const [mine, theirs] = [corners(last[state]), corners(ring[state])]
      expect(mine).toHaveLength(theirs.length)
      theirs.forEach((shape, i) => shape.forEach(([x, y], j) => { expect(mine[i]![j]![0]).toBeCloseTo(x * Math.cos(turn) - y * Math.sin(turn), 0); expect(mine[i]![j]![1]).toBeCloseTo(x * Math.sin(turn) + y * Math.cos(turn), 0) }))
    }
  })
  it('keeps its marks in their order and whole on the way', () => {
    for (const way of [0.1, 0.5, 0.9]) { const { paper, ...all } = bendTape(flat, marks, 100, 2.5, way), text = Object.values(all).join(''); expect(text.match(/Z/g)).toHaveLength(BOARDS); expect(text + paper).not.toMatch(/NaN|Infinity/) }
  })
  it('takes its strip of paper along, from its first mark to the last and as high as the highest', () => {
    const boxOf = (d: string) => { const all = corners(d).flat(), [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
    for (const way of [0, 0.3, 1]) {
      const { paper, ...all } = bendTape(flat, marks, 100, 2.5, way), [sheet, ink] = [boxOf(paper), boxOf(Object.values(all).join(''))]
      expect(paper.match(/Z/g)).toHaveLength(1)
      // No mark reaches over it, and it reaches hardly further than they do.
      expect(sheet[0]).toBeLessThanOrEqual(ink[0]! + 0.01); expect(sheet[1]).toBeLessThanOrEqual(ink[1]! + 0.01); expect(sheet[2]).toBeGreaterThanOrEqual(ink[2]! - 0.01); expect(sheet[3]).toBeGreaterThanOrEqual(ink[3]! - 0.01)
      sheet.forEach((edge, i) => expect(Math.abs(edge - ink[i]!)).toBeLessThan(way ? 90 : 3))
    }
  })
})

describe('the ring of a card', () => {
  it('is the tape bent round: the same boards, lengths and modes', () => {
    const ring = ringOf(tapeOf({ 0: ['strict', 9], 13: ['classic', 3], 14: ['guided', 1] }))
    expect(ring).toHaveLength(BOARDS)
    expect([ring[0], ring[13], ring[14], ring[15]].map(mark => [mark!.id, mark!.group, mark!.state, mark!.length])).toEqual([['1-1', 1, 'done', 1], ['2-2', 2, 'started', 1 / 3], ['2-3', 2, 'open', 1 / 9], ['2-4', 2, 'locked', 0]])
    const inner = innerRing(tapeOf({ 0: ['strict', 9] }), 2.5)
    expect(inner.done.match(/Z/g)).toHaveLength(1); expect(inner.locked.match(/Z/g)).toHaveLength(143)
  })
  it('counts the boards on which each of two players is ahead', () => {
    expect(lead(tapeOf({ 0: ['strict', 9], 1: ['classic', 2], 2: ['guided', 4] }), tapeOf({ 0: ['guided', 8], 1: ['strict', 2], 3: ['strict', 1] }))).toEqual({ mine: 2, theirs: 1 })
    expect(lead('', '')).toEqual({ mine: 0, theirs: 0 })
  })
})

/** The files of the days, as the game finds them on its server. `line`: whether the server can be reached. */
function serveDays(line = () => true): string[] {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (path: string) => {
    asked.push(path)
    if (!line()) throw new TypeError('Failed to fetch')
    const date = /^\/daily\/(\d{4}-\d\d-\d\d)\.json$/.exec(path)?.[1]
    return date ? new Response(readFileSync(new URL(`../../${pathOf(date)}`, import.meta.url))) : new Response(null, { status: 404 })
  })
  return asked
}
const DAY = '2026-12-27', boardsOfDay = readDay(JSON.parse(readFileSync(new URL(`../../${pathOf(DAY)}`, import.meta.url), 'utf8')), DAY).boards
afterEach(() => { vi.unstubAllGlobals() })

/** Plays a board to its end, `pace` ms for each digit, with a wrong digit before every one in `slips`. */
function played(givens: string, { mode = 'classic' as Mode, pace = 3000, slips = [] as number[], back = GRACE + 1 } = {}): { run: Run; elapsed: number; solution: Uint8Array } {
  const { shape, grid } = decode(givens)!, solution = solverFor(shape)(grid, { limit: 1 }).solution!
  let game = newGame({ stage: 'own', shape, givens: grid, solution }), run = newRun(mode), clock = 0, nth = 0
  const act = (next: typeof game) => { const timed = { ...next, elapsed: clock }; run = follow(run, game, timed); game = timed }
  for (let cell = 0; cell < shape.size; cell++) {
    if (grid[cell]) continue
    clock += pace
    if (slips.includes(nth++)) { act(write(game, [cell], solution[cell]! % shape.n + 1, 'off')); clock += back; act(undo(game)); clock += 100 }
    act(write(game, [cell], solution[cell]!, 'off'))
  }
  return { run, elapsed: clock, solution }
}

describe('what a guest has scored on this device', () => {
  const NOW = Date.UTC(2026, 11, 27, 14)
  beforeEach(() => { emptyDevice(); for (const { stage } of [...session.records.values()]) expect(stage).toBeTruthy() })
  const finish = async (stage: string, givens: string, how?: Parameters<typeof played>[1], at = NOW) => { const game = played(givens, how); finishGame(stage, { elapsed: game.elapsed, clean: true, hints: 0 }); await keepOnDevice({ stage, elapsed: game.elapsed, run: game.run }, at); return game }
  /** What the server makes of the same run. */
  function byServer(stage: string, { run, elapsed }: { run: Run; elapsed: number }) {
    const judged = judge({ stage, elapsed, run: packRun(run) }, judgedBy(stage))
    if (typeof judged === 'string') throw new Error(judged)
    return judged
  }
  it('is reckoned as the server does it', async () => {
    const board = stageOf('1-1')!, game = await finish('1-1', board.givens, { mode: 'strict', slips: [4] }), { facts, tempo } = byServer('1-1', game), { total } = scoreOf(facts), row = deviceRow('all', '', 'You', NOW)
    expect(row).toMatchObject({ name: 'You', me: true, rank: 0, score: total, boards: 1, clean: 0, slips: 1, modes: [1, 0, 0], tempo: Math.round(tempo * 100) / 100 }); expect(row.rung).toBeUndefined()
    expect(row.tape).toBe(tapeSign('strict', strengthOf(total, board.effort)) + EMPTY.slice(1))
  })
  it('keeps the best run of each board, and counts a second one less', async () => {
    const board = stageOf('1-2')!
    await finish('1-2', board.givens, { pace: 20_000 })
    const slow = deviceRow('all', '', '', NOW).score
    await finish('1-2', board.givens, { pace: 19_000 })
    expect(deviceRow('all', '', '', NOW).score).toBe(slow)
    await finish('1-2', board.givens, { pace: 600, mode: 'strict' })
    expect(deviceRow('all', '', '', NOW)).toMatchObject({ boards: 1, modes: [1, 0, 0] })
    expect(deviceRow('all', '', '', NOW).score).toBeGreaterThan(slow)
  })
  it('counts a week from Monday 00:00 UTC', async () => {
    expect(new Date(weekOf(NOW)).toISOString()).toBe('2026-12-21T00:00:00.000Z'); expect(weekOf(Date.UTC(2026, 11, 28))).toBe(Date.UTC(2026, 11, 28)); expect(weekOf(Date.UTC(2026, 11, 28) - 1)).toBe(Date.UTC(2026, 11, 21))
    await finish('1-3', stageOf('1-3')!.givens, {}, Date.UTC(2026, 11, 20, 23)); await finish('1-4', stageOf('1-4')!.givens, {}, Date.UTC(2026, 11, 21, 1))
    expect(deviceRow('week', '', '', NOW).boards).toBe(1); expect(deviceRow('all', '', '', NOW).boards).toBe(2)
  })
  it.each([1, 7, 10])('shows a board of a day on level %i as the server would, and only in the ranking of that day', async rung => {
    serveDays()
    const stage = dayId(DAY, rung), { givens } = boardsOfDay[rung - 1]!, game = await finish(stage, givens, { mode: 'strict', slips: [2, 9] }), { facts, tempo } = byServer(stage, game), row = deviceRow('day', DAY, '', NOW)
    expect(row).toMatchObject({ rung, score: scoreOf({ ...facts, fit: fitFor(stage)! }).total, tempo: Math.round(tempo * 100) / 100, boards: 1, slips: 2, tape: '' }); expect(facts).toMatchObject({ size: rung === 10 ? 10 : 9, tier: RUNGS[rung - 1]!.tier })
    expect(row.trace!.at(-1)).toEqual([Math.floor(game.elapsed / 1000), 0]); expect(row.trace!.filter(([, kind]) => kind)).toHaveLength(2); expect(row.trace!.filter(([, kind]) => !kind)).toHaveLength([...givens].filter(sign => sign === '.').length)
    expect(deviceRow('day', '2026-12-28', '', NOW)).toMatchObject({ boards: 0, trace: [] }); expect(deviceRow('day', '2026-12-28', '', NOW).rung).toBeUndefined(); expect(deviceRow('all', '', '', NOW).boards).toBe(0)
  })
  it('counts of a day the board that was finished first, whatever its level and its score', async () => {
    serveDays()
    await finish(dayId(DAY, 3), boardsOfDay[2]!.givens, { pace: 60_000 })
    const { score } = deviceRow('day', DAY, '', NOW)
    await finish(dayId(DAY, 3), boardsOfDay[2]!.givens, { pace: 500 }); await finish(dayId(DAY, 5), boardsOfDay[4]!.givens, { pace: 500, mode: 'strict' }, NOW + 1)
    expect(deviceRow('day', DAY, '', NOW)).toMatchObject({ rung: 3, score, boards: 1 })
  })
  it('counts it as long as somebody on Earth still has this day, and not later', async () => {
    serveDays()
    const noon = Date.UTC(2026, 11, 28, 12)
    await finish(dayId('2026-12-26', 2), readDay(JSON.parse(readFileSync(new URL(`../../${pathOf('2026-12-26')}`, import.meta.url), 'utf8')), '2026-12-26').boards[1]!.givens, {}, noon); await finish(dayId(DAY, 2), boardsOfDay[1]!.givens, {}, noon)
    expect([deviceRow('day', '2026-12-26', '', noon).boards, deviceRow('day', DAY, '', noon).boards]).toEqual([0, 1])
  })
  it('traces the slips that the score counts, in every mode', () => {
    for (const mode of MODES) for (const back of [GRACE + 1, GRACE - 1]) {
      const { run, solution } = played(stageOf('1-1')!.givens, { mode, slips: [1, 5, 30], back }), trace = traceOf(run, solution)
      expect(trace.filter(([, kind]) => kind)).toHaveLength(slipsIn(run.log, solution, mode)); expect(trace.map(([at]) => at)).toEqual(trace.map(([at]) => at).sort((a, b) => a - b))
    }
  })
  it('leaves out what is not finished and what is no board of ours', async () => {
    const { run, elapsed } = played(stageOf('1-5')!.givens)
    await keepOnDevice({ stage: '1-5', elapsed, run: { ...run, log: run.log.slice(1) } }, NOW); await keepOnDevice({ stage: 'own', elapsed, run }, NOW); await keepOnDevice({ stage: '1-5', elapsed: 10, run }, NOW)
    expect(deviceRow('all', '', '', NOW)).toMatchObject({ score: 0, boards: 0, tape: EMPTY })
  })
})

describe('the outbox', () => {
  const score = { total: 100, board: 100, tempo: 1, slips: 1, mode: 1, hints: 1, bare: 1, again: 1, fit: 1 }, good: SentAnswer = { ok: true, value: { score, rank: { before: 7, after: 5, of: 23 }, best: true } }
  const fresh = (i = 0): Run => ({ ...newRun('classic', `00000000-1111-4222-8333-${String(i).padStart(12, '0')}`), log: [{ at: 5, cell: 1, digit: 2 }] })
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  /** An outbox with a server that answers what `reply` says. */
  function open(reply: (stage: string, nth: number) => SentAnswer | Promise<SentAnswer>, { shelf = new Map<string, string>(), full = false } = {}) {
    const sent: { stage: string; player?: string }[] = [], said: string[] = [], counted: [string, number | undefined, boolean][] = [], world = { player: 'p1' as string | null }
    const place: Shelf = { getItem: key => shelf.get(key) ?? null, setItem: (key, value) => { if (full) throw new DOMException('full', 'QuotaExceededError'); shelf.set(key, value) }, removeItem: key => { shelf.delete(key) } }
    const box = createOutbox({ shelf: () => place, player: () => world.player, say: line => said.push(line), counted: (stage, { rank }, shown) => counted.push([stage, rank?.after, shown]), api: { send: async run => { expect(readRunRequest(run)).toEqual(run); sent.push(run); return reply(run.stage, sent.length) } } })
    return { box, sent, said, counted, world, shelf }
  }
  const OFFLINE: SentAnswer = { ok: false, code: 'offline' }
  it('sends a run at once and gives the answer of the server', async () => {
    const { box, sent, counted, shelf } = open(() => good)
    expect(await box.send({ stage: '3-6', elapsed: 841_000.4, run: fresh() })).toEqual(good.ok && good.value)
    expect(sent).toEqual([{ stage: '3-6', elapsed: 841_000, run: expect.any(String), player: 'p1' }])
    expect(counted).toEqual([['3-6', 5, true]]); expect(box.waiting.value).toBe(0); expect(shelf.size).toBe(0)
  })
  it('writes it down before it is sent, so that a page that closes loses nothing', async () => {
    const { box, shelf } = open(() => new Promise(() => {}))
    void box.send({ stage: '3-6', elapsed: 1000, run: fresh() })
    expect(box.waiting.value).toBe(1)
    const later = open(() => good, { shelf })
    await later.box.flush()
    expect(later.sent.map(run => run.stage)).toEqual(['3-6']); expect(shelf.size).toBe(0)
    // No finished board shows this answer any more.
    expect(later.counted).toEqual([['3-6', 5, false]])
  })
  it('says null when there is no connection, and sends the oldest first when it is back', async () => {
    let line = false
    const { box, sent, shelf } = open(() => (line ? good : OFFLINE))
    for (let i = 1; i <= 3; i++) expect(await box.send({ stage: `1-${i}`, elapsed: 1000, run: fresh(i) })).toBeNull()
    expect(box.waiting.value).toBe(3)
    line = true; sent.length = 0
    await box.flush()
    expect(sent.map(run => run.stage)).toEqual(['1-1', '1-2', '1-3']); expect(box.waiting.value).toBe(0); expect(shelf.size).toBe(0)
  })
  it('tries again by itself, with longer and longer pauses', async () => {
    let line = false
    const { box, sent } = open(() => (line ? good : OFFLINE))
    await box.send({ stage: '1-1', elapsed: 1000, run: fresh() })
    await vi.advanceTimersByTimeAsync(29_000); expect(sent).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2_000); expect(sent).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(58_000); expect(sent).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(3_000); expect(sent).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(24 * 3_600_000); expect(sent.length).toBeLessThan(160)
    line = true
    await vi.advanceTimersByTimeAsync(600_000); expect(box.waiting.value).toBe(0)
    const all = sent.length
    await vi.advanceTimersByTimeAsync(3_600_000); expect(sent).toHaveLength(all)
  })
  it('takes a run out that cannot count, and tells the game why in one line', async () => {
    const { box, said } = open(() => ({ ok: false, code: 'not_counted', why: 'fast' }))
    const result = await box.send({ stage: '1-1', elapsed: 1000, run: fresh() })
    expect(result).toMatchObject({ why: 'fast', line: ranking.en['rank.fault.fast'] }); expect(result?.score).toBeUndefined()
    expect(box.waiting.value).toBe(0); expect(said).toEqual([])
  })
  it('says it aloud when no finished board waits for the answer any more', async () => {
    let line = false
    const { box, said } = open(() => (line ? { ok: false, code: 'not_counted', why: 'fast' } : OFFLINE))
    await box.send({ stage: dayId(DAY, 5), elapsed: 1000, run: fresh() })
    line = true; await box.flush()
    expect(said).toEqual([ranking.en['rank.fault.fast']]); expect(box.waiting.value).toBe(0)
  })
  it('names the clock of the device when that alone thinks that the day of a board has begun', async () => {
    // By the clock here it is the 29th, and the server has the 27th.
    vi.setSystemTime(Date.UTC(2026, 11, 29, 5))
    const { box } = open(() => ({ ok: false, code: 'not_counted', why: 'closed' })), stage = dayId('2026-12-29', 5)
    expect(await box.send({ stage, elapsed: 1000, run: fresh() })).toMatchObject({ why: 'closed', line: ranking.en['rank.fault.clock'] })
    // It begins at 10:00 UTC of the day before, where the clocks are furthest ahead. Before that nobody has it, by this clock either.
    vi.setSystemTime(Date.UTC(2026, 11, 28, 9))
    expect(await box.send({ stage, elapsed: 1000, run: fresh(2) })).toMatchObject({ why: 'closed', line: ranking.en['rank.fault.closed'] })
    // Days later the clock may be right or wrong. A day that is over is no reason any more.
    vi.setSystemTime(Date.UTC(2027, 0, 5))
    expect(await box.send({ stage, elapsed: 1000, run: fresh(3) })).toMatchObject({ line: ranking.en['rank.fault.clock'] })
  })
  it('hands on what the server says of a run whose day is over: a score, no rank, and no fault', async () => {
    const late: SentAnswer = { ok: true, value: { score: { ...score, fit: 0.8 }, rank: null, best: false, late: true } }, { box, said, counted } = open(() => late)
    const result = await box.send({ stage: dayId('2026-12-22', 5), elapsed: 1000, run: fresh() })
    expect(result).toEqual(late.ok && late.value); expect(result?.line).toBeUndefined()
    expect(counted).toEqual([[dayId('2026-12-22', 5), undefined, true]]); expect(said).toEqual([]); expect(box.waiting.value).toBe(0)
  })
  it('has a line for a run that was finished in time and has waited too long, and none for a board of the archive', () => {
    const stage = dayId(DAY, 5), line = 'The ranking of 27 December is closed. Your board counts for you alone.'
    for (const finish of [Date.UTC(2026, 11, 26, 10), Date.UTC(2026, 11, 27, 20), Date.UTC(2026, 11, 28, 11, 59)]) expect(lineOfLate(stage, finish)).toBe(line)
    for (const finish of [Date.UTC(2026, 11, 28, 13), Date.UTC(2027, 11, 27), undefined]) expect(lineOfLate(stage, finish)).toBe('')
    expect(lineOfLate('3-6', Date.UTC(2026, 11, 27))).toBe('')
  })
  it('keeps fifty runs and drops the oldest', async () => {
    let line = false
    const { box, sent } = open(() => (line ? good : OFFLINE))
    for (let i = 0; i < MOST + 5; i++) await box.send({ stage: `${i % 12 + 1}-1`, elapsed: i, run: fresh(i) })
    expect(box.waiting.value).toBe(MOST)
    line = true; sent.length = 0; await box.flush()
    expect(sent).toHaveLength(MOST); expect(sent[0]).toMatchObject({ elapsed: 5 })
  })
  it('is not held up by one run that the server stumbles over, and does not hammer a server that is down', async () => {
    const one = open(stage => (stage === '1-1' ? { ok: false, code: 'server_error' } : good))
    expect(await one.box.send({ stage: '1-1', elapsed: 1000, run: fresh(1) })).toBeNull()
    expect(await one.box.send({ stage: '1-2', elapsed: 1000, run: fresh(2) })).toMatchObject({ best: true })
    expect(one.box.waiting.value).toBe(1)
    let down = false
    const all = open(() => (down ? { ok: false, code: 'server_error' } : OFFLINE))
    for (let i = 0; i < 10; i++) await all.box.send({ stage: '1-1', elapsed: 1000, run: fresh(i) })
    down = true; all.sent.length = 0; await all.box.flush()
    expect(all.sent).toHaveLength(2); expect(all.box.waiting.value).toBe(10)
  })
  it('waits for the next sign-in when the session is over', async () => {
    let over = true
    const { box, sent } = open(() => (over ? { ok: false, code: 'signed_out' } : good))
    expect(await box.send({ stage: '1-1', elapsed: 1000, run: fresh(1) })).toBeNull()
    await vi.advanceTimersByTimeAsync(3_600_000); expect(sent).toHaveLength(1); expect(box.waiting.value).toBe(1)
    over = false; await box.flush(); expect(box.waiting.value).toBe(0)
  })
  it('never sends the run of one player for another, and gives it back to the first', async () => {
    let answer = (_: SentAnswer) => {}
    const { box, sent, world, shelf } = open((_, nth) => (nth === 1 ? new Promise(done => { answer = done }) : good))
    const result = box.send({ stage: '1-1', elapsed: 1000, run: fresh(1) })
    world.player = 'p2'; box.look(); answer({ ok: false, code: 'signed_out' })
    expect(await result).toBeNull(); expect(box.waiting.value).toBe(0)
    await box.send({ stage: '1-2', elapsed: 1000, run: fresh(2) }); expect(sent.map(run => run.player)).toEqual(['p1', 'p2'])
    world.player = 'p1'; box.look(); expect(box.waiting.value).toBe(1)
    await box.flush(); expect(sent.at(-1)).toMatchObject({ stage: '1-1', player: 'p1' }); expect(shelf.size).toBe(0)
    world.player = null; expect(await box.send({ stage: '1-3', elapsed: 1, run: fresh(3) })).toBeNull(); expect(shelf.size).toBe(0)
  })
  it('counts a run once when it is finished twice, and takes one off that the server already has', async () => {
    const { box, sent } = open(() => ({ ok: false, code: 'already_sent' }))
    const both = [box.send({ stage: '1-1', elapsed: 1000, run: fresh(1) }), box.send({ stage: '1-1', elapsed: 1000, run: fresh(1) })]
    expect(await Promise.all(both)).toEqual([null, null]); expect(sent).toHaveLength(1); expect(box.waiting.value).toBe(0)
  })
  it('sends a run that is finished while another one is on its way', async () => {
    const { box, sent } = open(async () => { await new Promise(done => setTimeout(done, 500)); return good })
    const first = box.send({ stage: '1-1', elapsed: 1, run: fresh(1) }); await vi.advanceTimersByTimeAsync(499)
    const second = box.send({ stage: '1-2', elapsed: 1, run: fresh(2) }); await vi.advanceTimersByTimeAsync(2_000)
    expect(await first).toMatchObject({ best: true }); expect(await second).toMatchObject({ best: true }); expect(sent).toHaveLength(2)
  })
  it('works without storage as long as the page is open, and forgets a player who has signed out', async () => {
    let line = false
    const { box } = open(() => (line ? good : OFFLINE), { full: true })
    await box.send({ stage: '1-1', elapsed: 1, run: fresh(1) }); expect(box.waiting.value).toBe(1)
    line = true; await box.flush(); expect(box.waiting.value).toBe(0)
    line = false; await box.send({ stage: '1-1', elapsed: 1, run: fresh(2) }); box.clear('p1'); expect(box.waiting.value).toBe(0)
  })
  it('is not disturbed by damaged storage', async () => {
    for (const text of ['', '{', '{}', '[1,null,{"stage":"99-1","elapsed":1,"run":"x"}]']) { const { box } = open(() => good, { shelf: new Map([['ag-sudoku:runs:p1', text]]) }); expect(box.waiting.value).toBe(0); expect(await box.send({ stage: '1-1', elapsed: 1, run: fresh() })).toMatchObject({ best: true }) }
  })
})

const render = (is: Component, props: object): Promise<string> => renderToString(createSSRApp({ render: () => h(is, props) }))
describe('the heights of the list and how full a rank stands', () => {
  it('end with a whole row at the lower edge, none lower than a thumb, and the first player has the most', () => {
    for (const wide of [false, true]) for (const dpr of DENSITIES) for (let room = wide ? 150 : 260; room < 1400; room += 7) {
      const { lead, next, row } = heightsFor(room, { dpr, wide }), head = wide ? lead : lead + next, rows = Math.round((room - head) / row), name = `${room} at ${dpr}, ${wide ? 'wide' : 'upright'}`
      for (const high of [lead, next, row]) expect(high * dpr, name).toBeCloseTo(Math.round(high * dpr), 6)
      expect(row, name).toBeGreaterThanOrEqual(44 - 1 / dpr); expect(row, name).toBeLessThanOrEqual(62)
      // Nothing of one more row is seen.
      expect(rows, name).toBeGreaterThanOrEqual(1); expect(Math.abs(room - head - rows * row), name).toBeLessThanOrEqual(2 / dpr + 0.02)
      expect(lead, name).toBeGreaterThan(row); if (wide) expect(next, name).toBe(lead); else expect(next, name).toBeLessThan(lead)
    }
    // A list that has not been measured, or that has no room at all, has rows of the usual height.
    expect(heightsFor(0, { dpr: 1, wide: false }).row).toBe(ROW)
  })
  it('measures a score by that of the first player, also when nobody has one', () => { expect([shareOf(500, 1000), shareOf(1000, 1000), shareOf(0, 0), shareOf(5, 0)]).toEqual([0.5, 1, 0, 0]) })
})
describe('a row', () => {
  const html = (props: object) => render(Row, { rank: '1', share: 0.5, ...props })
  it('shows a name as text, whatever is in it', async () => {
    const [row] = sampleRanking('all').rows
    expect(await html({ row: { ...row!, name: '<img src=x onerror=alert(1)>' } })).toContain('<bdi class="rank-name">&lt;img src=x onerror=alert(1)&gt;</bdi>')
    // Our own words are drawn with our own fonts, so they do not stand in the element for typed names.
    expect(await html({ row: { ...row!, name: '' } })).toContain(`<span class="rank-name" data-nameless>${ranking.en['rank.nameless']}</span>`)
    // One's own row says `You`, and needs no quiet colour.
    expect(await html({ row: { ...row!, name: '', me: true } })).toContain(`<span class="rank-name">${ranking.en['rank.you']}</span>`)
  })
  it('says which board is played now and how full it is, and only that when it is not known', async () => {
    const [row] = sampleRanking('all').rows
    expect(await html({ row: { ...row!, me: true, now: { stage: '7-3', share: 0.4 } } })).not.toContain('7-3')
    expect(await html({ row: { ...row!, now: { stage: '7-3', share: 0.414 } } })).toMatch(/data-zone="observe"[^>]*>7-3 41%</)
    // The board of a day has the colour of its level too.
    expect(await html({ row: { ...row!, now: { stage: dayId(DAY, 5), share: null } } })).toMatch(/data-zone="apps" data-now=""[^>]*>Daily</)
    expect([1, 5, 9, 12].map(rung => zoneOfBoard(dayId(DAY, rung)))).toEqual(['connect', 'apps', 'observe', 'money'])
  })
  it('says on a day how hard the board was and how long it took, and nowhere else', async () => {
    const [row] = sampleRanking('day').rows, small = async (props: object) => Array.from((await html({ row: { ...row!, now: null }, ...props })).replace(/<!--.*?-->/g, '').matchAll(/<small class="rank-aside"[^>]*>(.*?)<\/small>/g), ([, words]) => words!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
    const time = clock(row!.trace!.at(-1)![0] * 1000)
    expect(await small({ day: 'day', rung: 9 })).toEqual([`level 9 ${time}`])
    expect(await small({ day: 'day' })).toEqual([time]) // nobody knows how hard it was
    expect(await small({ rung: 9 })).toEqual(['1 board'])
    // Whoever has not played yet reads which board waits for him.
    expect(await small({ row: { ...row!, me: true, boards: 0, name: 'Kestrel' }, day: 'day', rung: 4, plays: true })).toEqual(['level 4'])
  })
  it('leads to the board that waits with an arrow in the colour of its level', async () => {
    const [row] = sampleRanking('day', { me: 0 }).rows.slice(-1), arrow = async (rung: number) => /<strong class="rank-play" data-zone="(\w+)">Play</.exec(await html({ row, day: 'day', rung, plays: true }))?.[1]
    for (const rung of RUNGS.map(one => one.rung)) expect(await arrow(rung), `level ${rung}`).toBe(zoneOfBoard(dayId(DAY, rung)))
    expect(new Set(await Promise.all([1, 5, 9, 12].map(arrow))).size).toBe(4)
  })
  it('leads to the board of the campaign that waits, and names it', async () => {
    const [row] = sampleRanking('all', { me: 0 }).rows.slice(-1), words = await html({ row, board: '5-2', plays: true })
    expect(words).toMatch(/<small class="rank-aside"[^>]*>5-2</); expect(words).toMatch(/<strong class="rank-play" data-zone="apps">Play</)
  })
  it('has one rank for the eye and for the ear, as full as the score, and none for whoever has no run', async () => {
    const [row] = sampleRanking('all').rows, full = (text: string) => Array.from(text.matchAll(/class="gauge-part ink-gauge" style="--share:\s*([\d.]+)/g), match => Number(match[1]))
    for (const day of ['day', undefined]) {
      const [empty, half, most, whole] = await Promise.all([0, 0.5, 0.99, 1].map(async share => full(await html({ row, day, share }))[0]!))
      // What has begun shows at the foot of the digits, and only the first player reaches their head.
      expect(empty).toBe(0); expect(half).toBeGreaterThan(0.4); expect(half).toBeLessThan(0.6); expect(most).toBeLessThan(0.95); expect(whole).toBe(1)
      expect((await html({ row, rank: '12', day })).match(/>12</g)).toHaveLength(1)
      const none = await html({ row: { ...row!, boards: 0, score: 0 }, rank: '–', day }); expect(full(none)).toEqual([]); expect(none).not.toMatch(/NaN|undefined|null/)
      expect(await html({ day, bare: true })).not.toMatch(/rank-/)
    }
  })
})

describe('what the boards of a day ask for', () => {
  it('is known for each level, with the par that the server has', async () => {
    const asked = serveDays()
    expect([knows(DAY), askedOn(DAY, 5)]).toEqual([false, UNKNOWN])
    await fetchBoards(DAY); await fetchBoards(DAY)
    expect(knows(DAY)).toBe(true); expect(asked.length).toBeLessThanOrEqual(1) // a day that was played above is in memory
    boardsOfDay.forEach(({ rung, effort, tier, shape, givens }) => expect(askedOn(DAY, rung)).toEqual({ par: parTime(effort, { size: Number(shape), tier }) / 1000, digits: [...givens].filter(sign => sign === '.').length }))
    expect([askedOn(DAY, undefined), askedOn(DAY, 13)]).toEqual([UNKNOWN, UNKNOWN])
  })
  it('is asked for again when it could not be had', async () => {
    let line = false
    serveDays(() => line)
    await fetchBoards('2026-12-23'); expect([knows('2026-12-23'), askedOn('2026-12-23', 5)]).toEqual([true, UNKNOWN])
    line = true
    await fetchBoards('2026-12-23'); expect(askedOn('2026-12-23', 5).par).toBeGreaterThan(300)
  })
})

describe('the scale over a day', () => {
  const words = async (par?: number) => Array.from((await render(Scale, { grid: gridFor(390, 2), day: true, par })).matchAll(/<text[^>]*>([^<]*)</g), match => match[1])
  it('says the time of a single board, and of many only where the par of each one lies', async () => {
    expect(await words(885)).toEqual(['0', 'par 14:45', '29:30'])
    for (const par of [undefined, 0]) expect(await words(par)).toEqual(['0', 'par', '2 × par'])
  })
})

describe('the end of a ranking', () => {
  it('belongs to the day that ends with it', () => {
    const { day, time } = endOf(new Date(2026, 11, 28).getTime()), later = endOf(new Date(2026, 11, 28, 9).getTime())
    expect([day, time, later.day, later.time]).toEqual(['Sun', '24:00', 'Mon', '09:00'])
    expect(apart('', 'a b')).toBe('a\u00a0b')
  })
})

describe('the modes of a player', () => {
  const html = (bars: { name: string; modes: [number, number, number] }[]) => renderToString(createSSRApp({ render: () => h(Modes, { bars }) }))
  it('stand in words under one bar, and as two bars with names when two are compared', async () => {
    const one = await html([{ name: 'Ada', modes: [12, 0, 3] }]), two = await html([{ name: 'Ada', modes: [12, 0, 3] }, { name: 'You', modes: [1, 1, 1] }])
    expect(one).toMatch(/>12 strict</); expect(one).not.toContain('Ada'); expect(two).toContain('Ada'); expect(two).toContain('You')
  })
})

describe('the invented ranking', () => {
  it('is like a real one: sorted, with sums that fit, and my own row where I asked for it', () => {
    for (const players of [1, 2, 23, 140]) {
      const all = sampleRanking('all', { players, me: players }), { rows } = all
      expect(all.of).toBe(players); expect(rows).toHaveLength(Math.min(players, 100) + (players > 100 ? 1 : 0)); expect(rows.filter(row => row.me).map(row => row.rank)).toEqual([players])
      rows.forEach((row, i) => { expect(row.tape).toMatch(/^[0-9a-r]{144}$/); expect([...row.tape].filter(sign => sign !== '0')).toHaveLength(row.boards); expect(row.modes[0] + row.modes[1] + row.modes[2]).toBe(row.boards); if (i) expect(row.score).toBeLessThanOrEqual(rows[i - 1]!.score) })
    }
    // I am the same player in every span.
    const [all, week, day] = (['all', 'week', 'day'] as const).map(span => sampleRanking(span, { me: 5 }).rows.filter(row => row.me)); expect(all).toHaveLength(1); expect([week![0]!.id, day![0]!.id]).toEqual([all![0]!.id, all![0]!.id])
    expect(sampleRanking('all', { me: 0 }).rows.at(-1)).toMatchObject({ me: true, boards: 0 }); expect(sampleRanking('all', { me: null }).rows.some(row => row.me)).toBe(false)
    expect(sampleCard('nobody')).toBeNull()
  })
  it('has everybody on a board of his own level, and on another day with another run', () => {
    const [today, before] = [DAY, '2026-12-26'].map(day => sampleRanking('day', { players: 40, day })) as [ReturnType<typeof sampleRanking>, ReturnType<typeof sampleRanking>]
    expect(new Set(today.rows.map(row => row.rung)).size).toBeGreaterThan(8); expect(today.rows.every(({ rung, trace }) => dayOf(dayId(DAY, rung!)) && trace!.length > 30)).toBe(true)
    // The ranks have nothing to do with the levels: the best quarter and the last one have easy boards and hard ones.
    for (const part of [today.rows.slice(0, 10), today.rows.slice(-10)]) { const rungs = part.map(row => row.rung!); expect(Math.max(...rungs) - Math.min(...rungs)).toBeGreaterThan(4) }
    const rowOf = ({ rows }: typeof today, id: string) => rows.find(row => row.id === id)!
    for (const { id, rung, trace } of today.rows) { expect(rowOf(before, id).rung).toBe(rung); expect(rowOf(before, id).trace).not.toEqual(trace) }
    expect(before.until).toBe(Date.UTC(2026, 11, 27, 13)); expect(sampleRanking('day', { players: 40, day: DAY })).toEqual(today)
  })
})

describe('the words of the ranking', () => {
  const others = { common, campaign, play, hints, learn, account }
  it('stand in no other area', () => { for (const [name, area] of Object.entries(others)) for (const key of Object.keys(area.en)) expect(Object.keys(ranking.en), name).not.toContain(key) })
  it('are there in three languages, with the same gaps to fill, without dashes and exclamation marks', () => {
    for (const [key, english] of Object.entries(ranking.en)) for (const language of ['en', 'zh', 'ko'] as const) {
      const text = ranking[language][key as keyof typeof ranking.en]
      expect(text, `${language} ${key}`).toBeTruthy(); expect(text, `${language} ${key}`).not.toMatch(/[—!！]/)
      expect([...new Set(text.match(/\{\w+\}/g) ?? [])].sort(), `${language} ${key}`).toEqual([...new Set(english.match(/\{\w+\}/g) ?? [])].sort())
    }
  })
})
