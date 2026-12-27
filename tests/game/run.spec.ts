import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { dig } from '../../src/engine/dig.ts'
import { note, newGame, undo, write } from '../../src/game/game.ts'
import { FASTEST, GRACE, LONGEST, follow, joinRun, newRun, packRun, replay, slipsIn, splitRun, stepDown, unpackRun, withHint, type Run } from '../../src/game/run.ts'
import { MODE_FACTOR, boardWorth, parTime, scoreOf, slipFactor, tempoFactor, type RunFacts } from '../../src/game/score.ts'

const ID = '00000000-1111-4222-8333-444444444444'
function board(key: ShapeKey, seed: string) {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '1-1', shape, solution, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * 0.45)), effort: 100 }
}
/** Plays a board to its end, `pace` ms for each digit. */
function played(b: ReturnType<typeof board>, pace = 3000, slips: { at: number; back: number }[] = []) {
  let game = newGame(b), run: Run = newRun('classic', ID), clock = 0, done = 0
  const act = (next: typeof game) => { const timed = { ...next, elapsed: clock }; run = follow(run, game, timed); game = timed }
  for (let cell = 0; cell < b.shape.size; cell++) {
    if (b.givens[cell]) continue
    clock += pace
    const nth = done++, slip = slips.find(s => s.at === nth)
    if (slip) { act(write(game, [cell], b.solution[cell]! % b.shape.n + 1, 'off')); clock += slip.back; act(undo(game)); clock += 100 }
    act(write(game, [cell], b.solution[cell]!, 'off'))
  }
  return { run, elapsed: clock }
}

describe.each(['9', '10', '12', '15'] as const)('a run on board %s', key => {
  const b = board(key, `run-${key}`)
  it('is played through by the server to the same facts', () => {
    const { run, elapsed } = played(b, 3000, [{ at: 3, back: GRACE + 1 }, { at: 9, back: GRACE - 1 }])
    expect(replay(b, run, elapsed, false)).toEqual({ effort: 100, elapsed, slips: 1, hints: 0, mode: 'classic', bare: true, again: false })
  })
  it('comes back whole from its text, behind a packed game', () => {
    const { run } = played(b, 777)
    expect(unpackRun(packRun(run))).toEqual(run)
    expect(splitRun(joinRun('1abc-_', run))).toEqual({ game: '1abc-_', run })
    expect(packRun(run).length).toBeLessThan(2200)
  })
  it('does not count when it is false', () => {
    const { run, elapsed } = played(b), given = b.givens.findIndex(Boolean)
    expect(replay(b, { ...run, log: run.log.slice(0, -1) }, elapsed, false)).toBe('unsolved')
    expect(replay(b, { ...run, log: [{ at: 0, cell: given, digit: 1 }, ...run.log] }, elapsed, false)).toBe('givens')
    expect(replay(b, { ...run, log: [...run.log].reverse() }, elapsed, false)).toBe('order')
    expect(replay(b, run, elapsed - 1, false)).toBe('order')
    expect(replay(b, { ...run, log: [{ at: 0, cell: b.shape.size, digit: 1 }, ...run.log] }, elapsed, false)).toBe('log')
    const quick = played(b, FASTEST - 10)
    expect(replay(b, quick.run, quick.elapsed, false)).toBe('fast')
    expect(replay(b, { ...run, log: Array.from({ length: LONGEST + 1 }, () => run.log[0]!) }, elapsed, false)).toBe('long')
  })
})

describe('slips', () => {
  const solution = [1, 2, 3, 4]
  it('count each wrong digit of a cell once', () => {
    expect(slipsIn([{ at: 0, cell: 0, digit: 2 }, { at: 9000, cell: 0, digit: 0 }, { at: 9100, cell: 0, digit: 2 }, { at: 20000, cell: 0, digit: 3 }, { at: 30000, cell: 0, digit: 1 }], solution)).toBe(2)
  })
  it('leave out what the finger took back and what a hint wrote', () => {
    expect(slipsIn([{ at: 0, cell: 1, digit: 4 }, { at: GRACE, cell: 1, digit: 2 }], solution)).toBe(0)
    expect(slipsIn([{ at: 0, cell: 1, digit: 4, hint: true }], solution)).toBe(0)
  })
  it('count a wrong digit that still stands', () => { expect(slipsIn([{ at: 5, cell: 3, digit: 1 }], solution)).toBe(1) })
})

describe('the mode of a run', () => {
  it('steps down and never up', () => {
    expect(stepDown(newRun('strict', ID), 'classic').mode).toBe('classic')
    expect(stepDown(newRun('guided', ID), 'strict').mode).toBe('guided')
    expect(withHint(newRun('strict', ID))).toMatchObject({ mode: 'guided', hints: 1 })
  })
  it('knows whether a note was written', () => {
    const b = board('9', 'notes'), game = newGame(b), empty = b.givens.indexOf(0)
    expect(follow(newRun('classic', ID), game, note(game, [empty], 5, 'corner')).noted).toBe(true)
    expect(follow(newRun('classic', ID), game, game).noted).toBe(false)
  })
  it('refuses damaged text', () => { for (const text of ['', '1', 'x', `1${'0'.repeat(32)}.`, `1${'0'.repeat(32)}.AwAB`, packRun(newRun('strict', ID)).slice(0, 20)]) expect(unpackRun(text)).toBeNull() })
})

describe('the score', () => {
  const facts: RunFacts = { effort: 400, elapsed: parTime(400), slips: 0, hints: 0, mode: 'classic', bare: false, again: false }
  const total = (change: Partial<RunFacts>) => scoreOf({ ...facts, ...change }).total
  it('is the worth of the board at par, in classic mode, without a slip', () => { expect(total({})).toBe(boardWorth(400)); expect(boardWorth(400)).toBe(2000) })
  it('falls with time, slips, hints and help', () => {
    expect(total({ elapsed: 0 })).toBe(3000)
    for (const [better, worse] of [[{ elapsed: 1000 }, { elapsed: 900000 }], [{}, { slips: 1 }], [{ slips: 1 }, { slips: 2 }], [{ mode: 'strict' }, {}], [{}, { mode: 'guided' }], [{ mode: 'guided' }, { mode: 'guided', hints: 1 }], [{ bare: true }, {}], [{}, { again: true }]] as const) expect(total(better)).toBeGreaterThan(total(worse))
  })
  it('never falls to nothing, and never by leaps', () => {
    expect(tempoFactor(1e12, 400)).toBe(0.5)
    expect(slipFactor(1000)).toBeGreaterThan(0)
    for (let minutes = 1; minutes < 300; minutes++) expect(tempoFactor(minutes * 6e4, 400) - tempoFactor((minutes + 1) * 6e4, 400)).toBeLessThan(0.06)
  })
  it('lets a hard board outweigh a fast easy one', () => { expect(total({ effort: 2000, elapsed: parTime(2000) * 2 })).toBeGreaterThan(total({ effort: 60, elapsed: 60000, mode: 'strict', bare: true })) })
  it('is a product that can be followed', () => {
    const s = scoreOf({ effort: 812, elapsed: 1234567, slips: 2, hints: 1, mode: 'guided', bare: false, again: true })
    expect(s.total).toBe(Math.round(s.board * s.tempo * s.slips * s.mode * s.hints * s.bare * s.again)); expect([s.mode, s.fit]).toEqual([MODE_FACTOR.guided, 1])
  })
  it('of a board of a day does not ask how much work the board is, only how it was played and how well it fitted', () => {
    expect([total({ fit: 1 }), total({ fit: 1, effort: 60, elapsed: parTime(60) }), total({ fit: 1.25 }), total({ fit: 0.6 })]).toEqual([1000, 1000, 1250, 600])
    expect(scoreOf({ ...facts, slips: 2, again: true, fit: 0.9 })).toMatchObject({ board: 1000, again: 0.7, fit: 0.9, total: Math.round(1000 * slipFactor(2) * 0.7 * 0.9) })
  })
  it('of a board of a day counts slips as on a 9 x 9 board, and pays nobody for leaving out notes that he does not need', () => {
    const of = (more: Partial<RunFacts>) => scoreOf({ ...facts, slips: 5, bare: true, ...more })
    expect([9, 10, 12, 15].map(size => of({ size, tier: 8, fit: 1 }).slips)).toEqual([5, 4.05, 2.8125, 1.8].map(slipFactor))
    expect([1, 2, 3, 9].map(tier => of({ size: 9, tier, fit: 1 }).bare)).toEqual([1, 1, 1.1, 1.1])
    // In the campaign everybody has the same board, and nothing changes. Nor does it where nobody knows what board it was.
    expect([of({ size: 15, tier: 1 }), of({ fit: 1 })]).toMatchObject([{ slips: slipFactor(5), bare: 1.1 }, { slips: slipFactor(5), bare: 1.1 }])
  })
})

describe('the time at par', () => {
  /** The game with other factors than those that stand in src/data/calibration.json today. */
  async function calibrated(factors: object) {
    vi.resetModules()
    vi.doMock('../../src/data/calibration.json', () => ({ default: { day: '2027-01-01', factors } }))
    return { ...await import('../../src/game/score.ts'), ...await import('../../src/game/run.ts') }
  }
  afterEach(() => { vi.doUnmock('../../src/data/calibration.json'); vi.resetModules() })

  it('takes the factor of its size and tier, and no other', async () => {
    const { parTime: par, tempoFactor: tempo, scoreOf: score } = await calibrated({ '9-5': 1.5, '12-8': 0.5 }), plain = par(400), kind = { size: 9, tier: 5 }
    // Par is a whole number of seconds
    for (const [there, factor] of [[par(400, kind), 1.5], [par(400, { size: 12, tier: 8 }), 0.5]] as const) expect(Math.abs(there - factor * plain)).toBeLessThanOrEqual(1000)
    for (const other of [{}, { size: 9 }, { tier: 5 }, { size: 9, tier: 4 }, { size: 10, tier: 5 }]) expect(par(400, other), JSON.stringify(other)).toBe(plain)
    expect(tempo(1.5 * plain, 400, kind)).toBe(1)
    const facts: RunFacts = { effort: 400, elapsed: 1.5 * plain, slips: 0, hints: 0, mode: 'classic', bare: false, again: false }
    expect([score({ ...facts, ...kind }).total, score(facts).total]).toEqual([2000, 2000 * tempoFactor(1.5 * plain, 400)])
  })
  it('comes with the run that is played through, when the tier of the board is known', async () => {
    const { replay: again, scoreOf: score } = await calibrated({ '9-5': 2 }), b = board('9', 'par'), { run, elapsed } = played(b)
    const [known, unknown] = [again({ ...b, tier: 5 }, run, elapsed, false), again(b, run, elapsed, false)] as RunFacts[]
    expect([known, unknown]).toEqual([{ ...unknown, size: 9, tier: 5 }, expect.not.objectContaining({ tier: 5 })])
    expect(score(known!).tempo).toBeGreaterThan(score(unknown!).tempo)
  })
  it('is that of the formula as long as nothing was measured', async () => {
    const { parTime: par } = await calibrated({})
    expect([65, 1000, 8000].map(effort => Math.round(par(effort, { size: 9, tier: 1 }) / 60_000))).toEqual([6, 31, 108])
  })
})
