/** A run beside its game at the limits: of the room in a saved game, of the time, and of what trying is worth. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { newGame, note, paint, undo, withTime, write, type Board, type Game } from '../../src/game/game.ts'
import { GRACE, follow, joinRun, newRun, packRun, replay, slipsIn, slipsOf, splitRun, unpackRun, type Entry, type Run } from '../../src/game/run.ts'
import { LONGEST as ROOM, pack, unpack } from '../../src/game/save.ts'
import { parTime, scoreOf, type Mode, type RunFacts } from '../../src/game/score.ts'
import { isState } from '../../worker/src/wire.ts'

const ID = '00000000-1111-4222-8333-444444444444'
function boardOf(key: ShapeKey, seed: string): Board {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '12-12', shape, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * 0.42)), solution }
}
const positionOf = ({ digits, corner, cornerLost, centre, centreLost, colours, told, hints, mistakes, auto }: Game) => ({ digits, corner, cornerLost, centre, centreLost, colours, told, hints, mistakes, auto })
/** A log of so many digits, each some seconds after the one before. */
const runOf = (board: Board, digits: number): Run => {
  const cells = [...board.givens.keys()].filter(cell => !board.givens[cell]), random = rng('log')
  let at = 0
  return { ...newRun('classic', ID), log: Array.from({ length: digits }, (): Entry => ({ at: at += 200 + random.int(9_000), cell: cells[random.int(cells.length)]!, digit: random.int(board.shape.n + 1) })) }
}

describe('game and run in one text', () => {
  /** Every cell of the largest board full of notes and colours, and a history that is longer than any save. */
  const board = boardOf('15', 'full'), all = Array.from({ length: 225 }, (_, cell) => cell)
  let full = newGame(board)
  for (const pen of ['corner', 'centre'] as const) for (let digit = 1; digit <= 15; digit++) full = note(full, all, digit, pen)
  for (let colour = 1; colour <= 4; colour++) full = paint(full, all, colour)
  const random = rng('long')
  for (let i = 0; i < 900; i++) full = note(full, all.filter(() => random() < 0.3), 1 + random.int(15), i % 2 ? 'corner' : 'centre')

  it('always find room in a saved game: the oldest undo steps go first, then the run, never the position', () => {
    const alone = unpack(pack(full), board)!
    let steps = alone.past.length
    for (const digits of [0, 1, 100, 800, 1_500, 2_000, 2_500, 3_000]) {
      const run = runOf(board, digits), text = joinRun(pack(full), run), { game, run: back } = splitRun(text), after = unpack(game, board)!
      expect([isState(text), text.length <= ROOM]).toEqual([true, true])
      expect(positionOf(after)).toEqual(positionOf(full))
      expect(after.past).toEqual(full.past.slice(full.past.length - after.past.length))
      if (back) { expect(back).toEqual(run); expect(after.past.length).toBeLessThanOrEqual(steps); steps = after.past.length }
      // Without its run a game keeps all the steps that it had room for
      else { expect(packRun(run).length).toBeGreaterThan(ROOM - pack({ ...full, past: [] }).length - 2); expect(after).toEqual(alone) }
      // What was read is written again as the same text, so no move is seen where there was none
      expect(joinRun(pack(after), back)).toBe(text)
    }
    expect(splitRun(joinRun(pack(full), runOf(board, 1_500))).run).not.toBeNull()
    expect(splitRun(joinRun(pack(full), runOf(board, 3_000))).run).toBeNull()
  })
  it('lose nothing while there is room, to the last sign', () => {
    let exact = 0
    for (let digits = 300; digits < 340; digits++) {
      const run = runOf(board, digits), tail = `~${packRun(run)}`
      for (const over of [0, 1]) {
        const game = pack(full, ROOM - tail.length + over), text = joinRun(game, run), whole = game.length + tail.length
        expect(text.length).toBeLessThanOrEqual(ROOM)
        expect(text === game + tail).toBe(whole <= ROOM)
        exact += Number(whole === ROOM)
      }
    }
    expect(exact).toBeGreaterThan(0)
    expect(joinRun('1abc-_', null)).toBe('1abc-_')
  })
  it('are kept through hours of play on the largest board', () => {
    const cells = all.filter(cell => !board.givens[cell]), next = rng('hours')
    let game = newGame(board), run = newRun('classic', ID), clock = 0
    for (let i = 0; i < 3_000; i++) {
      const cell = cells[next.int(cells.length)]!, luck = next(), before = game
      clock += next.int(6_000)
      game = withTime(luck < 0.4 ? write(game, [cell], next() < 0.8 ? board.solution[cell]! : 1 + next.int(15)) : luck < 0.8 ? note(game, [cell], 1 + next.int(15), 'corner') : undo(game), clock)
      run = follow(run, before, game)
      if (i % 100 === 99) {
        const text = joinRun(pack(game), run), back = splitRun(text)
        expect(isState(text)).toBe(true)
        expect(positionOf(unpack(back.game, board)!)).toEqual(positionOf(game))
        expect(back.run).toEqual(run)
      }
    }
  })
})

describe('trying', () => {
  const factsOf = (board: Board, effort: number, run: Run, elapsed: number): RunFacts => { const facts = replay({ ...board, effort }, run, elapsed, false); if (typeof facts === 'string') throw new Error(facts); return facts }
  /** Every digit in turn in every cell, until the right one stands. */
  function tried(board: Board, mode: Mode, pace: number): { run: Run; elapsed: number; wrong: number } {
    let game = newGame(board), run = newRun(mode, ID), elapsed = 0, wrong = 0
    for (let cell = 0; cell < board.shape.size; cell++) for (let digit = 1; game.digits[cell] !== board.solution[cell]; digit++) {
      const before = game
      elapsed += pace
      game = withTime(write(game, [cell], digit, 'instant'), elapsed)
      run = follow(run, before, game)
      wrong += Number(digit !== board.solution[cell])
    }
    return { run, elapsed, wrong }
  }
  it.each<ShapeKey>(['9', '15'])('is no way up the ranking where wrong digits are marked at once, %s', key => {
    const board = boardOf(key, `tried-${key}`), effort = 1_000, { run, elapsed, wrong } = tried(board, 'guided', 700), facts = factsOf(board, effort, run, elapsed)
    expect([facts.mode, facts.slips]).toEqual(['guided', wrong])
    const honest = scoreOf({ effort, elapsed: 3 * parTime(effort), slips: 3, hints: 3, mode: 'guided', bare: false, again: false })
    expect(scoreOf(facts).total).toBeLessThan(honest.total)
  })
  it('costs a slip in guided mode even when it is taken back at once; elsewhere the finger may slip', () => {
    const solution = [1, 2, 3, 4], log: Entry[] = [{ at: 0, cell: 0, digit: 2 }, { at: 0, cell: 0, digit: 1 }, { at: 9_000, cell: 1, digit: 3 }, { at: 9_000 + GRACE, cell: 1, digit: 2 }]
    expect([slipsIn(log, solution), slipsIn(log, solution, 'strict'), slipsIn(log, solution, 'guided')]).toEqual([0, 0, 2])
  })
  it('stands in the run where it was made first', () => {
    const wrong = (at: number): Entry[] => [{ at, cell: 0, digit: 2 }, { at: at + GRACE + 1, cell: 0, digit: 0 }], log = [...wrong(0), ...wrong(50_000), { at: 90_000, cell: 1, digit: 4 }]
    expect(slipsOf(log, [1, 2])).toEqual([log[0], log[4]])
  })
  it('a hint in the run makes it guided for the whole count', () => {
    const board = boardOf('9', 'hinted'), { run, elapsed } = tried(board, 'classic', 1_000), at = run.log.findLastIndex(({ cell, digit }) => digit === board.solution[cell])
    const hinted = { ...run, hints: 1, log: run.log.map((entry, i) => (i === at ? { ...entry, hint: true } : entry)) }
    const helped = factsOf(board, 100, hinted, elapsed)
    expect(factsOf(board, 100, run, elapsed).slips).toBe(0)
    expect([helped.mode, helped.hints, helped.slips > 0]).toEqual(['guided', 1, true])
  })
})

describe('a run', () => {
  it('is not one without notes when the game began with all of them', () => {
    const board = boardOf('9', 'noted'), cells = [...board.givens.keys()].filter(cell => !board.givens[cell])
    const played = (auto: boolean) => cells.reduce(({ game, run }, cell) => { const next = write(game, [cell], board.solution[cell]!); return { game: next, run: follow(run, game, next) } }, { game: newGame(board, auto), run: newRun('classic', ID) }).run
    expect([played(false).noted, played(true).noted]).toEqual([false, true])
  })
  afterEach(() => { vi.unstubAllGlobals() })
  it('has an id of its own, also on a page that did not come over https', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const ids = Array.from({ length: 200 }, () => newRun('strict').id)
    expect(new Set(ids).size).toBe(200)
    for (const id of ids) { expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); expect(unpackRun(packRun(newRun('strict', id)))!.id).toBe(id) }
  })
  it('comes back whole whatever times and digits it holds', () => {
    const steps = [0, 1, 127, 128, 16_383, 16_384, 2_097_151, 2_097_152, 86_400_000, 2 ** 31, 2 ** 33], random = rng('times')
    for (let round = 0; round < 200; round++) {
      let at = 0
      const log = Array.from({ length: random.int(40) }, (): Entry => ({ at: at += steps[random.int(steps.length)]!, cell: random.int(225), digit: random.int(16), ...(random() < 0.2 && { hint: true }) }))
      const run: Run = { id: ID, mode: (['strict', 'classic', 'guided'] as const)[random.int(3)]!, hints: random.int(5) ? random.int(4) : random.int(1e6), noted: random() < 0.5, log }
      expect(unpackRun(packRun(run))).toEqual(run)
      const text = packRun(run), cut = random.int(text.length)
      expect(() => unpackRun(text.slice(0, cut) + '_-x9'[random.int(4)] + text.slice(cut + 1))).not.toThrow()
    }
  })
})
