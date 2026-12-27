import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGES, dailyBoard, stageOf } from '../../src/data/boards.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { newGame, undo, write } from '../../src/game/game.ts'
import { GRACE, follow, newRun, replay, slipsIn, type Run } from '../../src/game/run.ts'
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
import { finishGame, session } from '../../src/ui/app/session.ts'
import { bendTape } from '../../src/ui/ranking/bend.ts'
import { deviceRow, emptyDevice, keepOnDevice, traceOf, weekOf } from '../../src/ui/ranking/device.ts'
import { LENGTHS, drawInk, drawLevels, drawPace, layInk } from '../../src/ui/ranking/field.ts'
import Modes from '../../src/ui/ranking/Modes.vue'
import { MOST, createOutbox } from '../../src/ui/ranking/outbox.ts'
import { innerRing, lead, ringOf } from '../../src/ui/ranking/ring.ts'
import Row from '../../src/ui/ranking/Row.vue'
import { sampleCard, sampleRanking } from '../../src/ui/ranking/sample.ts'
import { BOARDS, EMPTY, WORDS, drawMarks, fitRows, gridFor, isChecked, layTape, modesOf, reachedBy, type Grid } from '../../src/ui/ranking/tape.ts'
import { drawTrace } from '../../src/ui/ranking/trace.ts'
import { readRunRequest, strengthOf, tapeSign } from '../../worker/src/ranking-wire.ts'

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
  it('takes a damaged or missing tape for an empty one', () => {
    const grid = gridFor(390, 2), empty = drawTape(EMPTY, grid, 40)
    for (const tape of ['', '000', '?'.repeat(BOARDS), 'z'.repeat(BOARDS), 'ü'.repeat(200)]) expect(drawTape(tape, grid, 40)).toEqual(empty)
  })
})

describe('the rows of the list', () => {
  it('end with a whole one at the lower edge, whatever the height of the window', () => {
    for (const dpr of DENSITIES) for (let room = 220; room < 1400; room += 7) {
      const { row, tape, lead: first } = fitRows(room, 40, dpr), leader = row - tape + first, rows = (room - leader) / row, name = `${room} at ${dpr}`
      expect(Math.abs(rows - Math.round(rows)) * row, name).toBeLessThanOrEqual(1 / dpr + 1e-6)
      expect(tape, name).toBeGreaterThanOrEqual(30); expect(tape, name).toBeLessThanOrEqual(50)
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
  it('keep their usual height in a window that is too low for one', () => { expect(fitRows(10, 40, 1)).toEqual({ row: 72, tape: 40, lead: 80 }) })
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
    for (const way of [0.1, 0.5, 0.9]) { const all = bendTape(flat, marks, 100, 2.5, way), text = Object.values(all).join(''); expect(text.match(/Z/g)).toHaveLength(BOARDS); expect(text).not.toMatch(/NaN|Infinity/) }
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
  const finish = async (stage: string, givens: string, how?: Parameters<typeof played>[1], at = NOW) => { const game = played(givens, how); finishGame(stage, { elapsed: game.elapsed, clean: true }); await keepOnDevice({ stage, elapsed: game.elapsed, run: game.run }, at); return game }
  it('is reckoned as the server does it', async () => {
    const board = stageOf('1-1')!, { run, elapsed, solution } = await finish('1-1', board.givens, { mode: 'strict', slips: [4] }), { shape, grid } = decode(board.givens)!
    const facts = replay({ shape, givens: grid, solution, effort: board.effort }, run, elapsed, false)
    if (typeof facts === 'string') throw new Error(facts)
    const { total } = scoreOf(facts), row = deviceRow('all', '', 'You', NOW)
    expect(row).toMatchObject({ name: 'You', me: true, rank: 0, score: total, boards: 1, clean: 0, slips: 1, modes: [1, 0, 0], tempo: Math.round(parTime(board.effort) / elapsed * 100) / 100 })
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
  it('shows the first run of a day with its trace, and only in the ranking of that day', async () => {
    const { givens } = (await dailyBoard('2026-12-27'))!, first = await finish('d-2026-12-27', givens, { slips: [2, 9] })
    await finish('d-2026-12-27', givens, { pace: 500 })
    const row = deviceRow('day', '2026-12-27', '', NOW)
    expect(row).toMatchObject({ boards: 1, slips: 2, tape: '' }); expect(row.trace!.at(-1)).toEqual([Math.floor(first.elapsed / 1000), 0])
    expect(row.trace!.filter(([, kind]) => kind)).toHaveLength(2); expect(row.trace!.filter(([, kind]) => !kind)).toHaveLength([...givens].filter(sign => sign === '.').length)
    expect(deviceRow('day', '2026-12-28', '', NOW).boards).toBe(0); expect(deviceRow('all', '', '', NOW).boards).toBe(0)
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
    const sent: { stage: string; player?: string }[] = [], said: string[] = [], counted: [string, number | undefined][] = [], world = { player: 'p1' as string | null }
    const place: Shelf = { getItem: key => shelf.get(key) ?? null, setItem: (key, value) => { if (full) throw new DOMException('full', 'QuotaExceededError'); shelf.set(key, value) }, removeItem: key => { shelf.delete(key) } }
    const box = createOutbox({ shelf: () => place, player: () => world.player, say: line => said.push(line), counted: (stage, rank) => counted.push([stage, rank?.after]), api: { send: async run => { expect(readRunRequest(run)).toEqual(run); sent.push(run); return reply(run.stage, sent.length) } } })
    return { box, sent, said, counted, world, shelf }
  }
  const OFFLINE: SentAnswer = { ok: false, code: 'offline' }
  it('sends a run at once and gives the answer of the server', async () => {
    const { box, sent, counted, shelf } = open(() => good)
    expect(await box.send({ stage: '3-6', elapsed: 841_000.4, run: fresh() })).toEqual(good.ok && good.value)
    expect(sent).toEqual([{ stage: '3-6', elapsed: 841_000, run: expect.any(String), player: 'p1' }])
    expect(counted).toEqual([['3-6', 5]]); expect(box.waiting.value).toBe(0); expect(shelf.size).toBe(0)
  })
  it('writes it down before it is sent, so that a page that closes loses nothing', async () => {
    const { box, shelf } = open(() => new Promise(() => {}))
    void box.send({ stage: '3-6', elapsed: 1000, run: fresh() })
    expect(box.waiting.value).toBe(1)
    const later = open(() => good, { shelf })
    await later.box.flush()
    expect(later.sent.map(run => run.stage)).toEqual(['3-6']); expect(shelf.size).toBe(0)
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
    vi.setSystemTime(Date.UTC(2026, 11, 30, 9)) // the run was made on the 27th and has waited since
    let line = false
    const { box, said } = open(() => (line ? { ok: false, code: 'not_counted', why: 'closed' } : OFFLINE))
    await box.send({ stage: 'd-2026-12-27', elapsed: 1000, run: fresh() })
    line = true; await box.flush()
    expect(said).toEqual([ranking.en['rank.fault.closed']]); expect(box.waiting.value).toBe(0)
  })
  it('names the clock of the device when that alone thinks that the board is open', async () => {
    // By the clock here it is the 28th, and the server has the 27th.
    vi.setSystemTime(Date.UTC(2026, 11, 28, 5))
    const { box } = open(() => ({ ok: false, code: 'not_counted', why: 'closed' }))
    expect(await box.send({ stage: 'd-2026-12-28', elapsed: 1000, run: fresh() })).toMatchObject({ why: 'closed', line: ranking.en['rank.fault.clock'] })
    vi.setSystemTime(Date.UTC(2026, 11, 31, 5))
    expect(await box.send({ stage: 'd-2026-12-28', elapsed: 1000, run: fresh(2) })).toMatchObject({ line: ranking.en['rank.fault.closed'] })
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

describe('a row', () => {
  const html = (props: object) => renderToString(createSSRApp({ render: () => h(Row, { rank: '1', day: false, board: { par: 500, digits: 50 }, grid: gridFor(390, 2), height: 40, ...props } as never) }))
  it('shows a name as text, whatever is in it', async () => {
    const [row] = sampleRanking('all').rows
    expect(await html({ row: { ...row!, name: '<img src=x onerror=alert(1)>' } })).toContain('<bdi class="rank-name">&lt;img src=x onerror=alert(1)&gt;</bdi>')
    // Our own words are drawn with our own fonts, so they do not stand in the element for typed names.
    expect(await html({ row: { ...row!, name: '' } })).toContain(`<span class="rank-name">${ranking.en['rank.nameless']}</span>`)
  })
  it('says which board is played now and how full it is, and only that when it is not known', async () => {
    const [row] = sampleRanking('all').rows
    expect(await html({ row: { ...row!, me: true, now: { stage: '7-3', share: 0.4 } } })).not.toContain('7-3')
    expect(await html({ row: { ...row!, now: { stage: '7-3', share: 0.414 } } })).toMatch(/data-zone="observe"[^>]*><span[^>]*>7-3 41%</)
    expect(await html({ row: { ...row!, now: { stage: 'd-2026-12-27', share: null } } })).toMatch(/data-now=""[^>]*><span[^>]*>Daily</)
  })
  it('stands empty as long as nothing is known, and hides the drawing from a screen reader', async () => {
    for (const day of [true, false]) { const empty = await html({ day }); expect(empty).not.toMatch(/NaN|undefined|null/); expect(empty).toMatch(/<svg[^>]*aria-hidden="true"/) }
  })
  it('draws a run of the day with the time of its last digit', async () => { const row = sampleRanking('day').rows.find(one => !one.slips)!; expect(await html({ row, day: true })).toContain('class="trace"') })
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
