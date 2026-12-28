import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { stageOf } from '../../src/data/boards.ts'
import { decode } from '../../src/engine/codec.ts'
import { bit, digitsOf } from '../../src/engine/shape.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { splitRun } from '../../src/game/run.ts'
import { parTime } from '../../src/game/score.ts'
import { DEFAULTS, type Settings } from '../../src/ui/app/session.ts'
import { askedOn } from '../../src/ui/play/asked.ts'
import type { Brain } from '../../src/ui/play/brain.ts'
import { openTable, type Act, type Slot, type World } from '../../src/ui/play/table.ts'
import { think } from '../../src/ui/play/think.ts'

/** A shelf for one board, as the session keeps it. */
function openSlot() {
  const kept: { copy: { state: string; elapsed: number } | null; records: number; replaced: () => void; saves: number } = { copy: null, records: 0, replaced: () => {}, saves: 0 }
  const slot: Slot = {
    load: () => kept.copy,
    save(state, elapsed) { kept.saves++; return kept.copy = { state, elapsed } },
    finish({ elapsed, clean }) { kept.copy = null; const firstTime = !kept.records++; return { record: { stage: '1-1', first: 0, best: elapsed, clean, plays: kept.records }, firstTime, best: firstTime, opened: [] } },
    clear() { kept.copy = null },
    onReplaced(then) { kept.replaced = then; return () => { kept.replaced = () => {} } },
  }
  return { slot, kept }
}
const quick: Brain = { ask: async (ask, question) => think(ask, question) }
let time = 0
const scopes: ReturnType<typeof effectScope>[] = []

async function sit(stage = '1-1', { settings = {}, shelf = openSlot(), brain = quick, effort = 60, tier, ready = true, world = {} }: { settings?: Partial<Settings>; shelf?: ReturnType<typeof openSlot>; brain?: Brain; effort?: number; tier?: number; ready?: boolean; world?: Partial<World> } = {}) {
  const { shape, grid: givens } = decode(stageOf(stage)!.givens)!, solution = solverFor(shape)(givens).solution!
  const own = reactive({ ...DEFAULTS, ...settings }) as Settings, acts: Act[] = [], notices: string[] = []
  const scope = effectScope()
  scopes.push(scope)
  const table = scope.run(() => openTable({ stage, shape, givens, effort, tier }, {
    slot: shelf.slot, brain, settings: () => own, remember: mode => { (own as { mode: string }).mode = mode }, heard: act => acts.push(act), notice: what => notices.push(what), now: () => time, ...world,
  }))!
  if (ready) await table.ready
  const empty = Array.from(givens.keys()).filter(cell => !givens[cell])
  /** One cell is chosen and gets a sign, a second later than the one before. */
  const write = (cell: number, digit = solution[cell]!) => { time += 1000; table.touch([cell], 'one', false); table.sign(digit) }
  return { table, shape, givens, solution, empty, write, settings: own as { -readonly [K in keyof Settings]: Settings[K] }, acts, notices, shelf, scope }
}
beforeEach(() => { time = 1000; vi.useFakeTimers() })
afterEach(() => { for (const scope of scopes.splice(0)) scope.stop(); vi.useRealTimers() })

describe('entry, after the acceptance tests of docs/research/06-apps.md, 7.12', () => {
  it('writes notes instead of a digit into cells that see each other, and takes them out again', async () => {
    const { table, empty, shape } = await sit(), row = empty.filter(cell => shape.rowOf[cell] === shape.rowOf[empty[0]!]).slice(0, 4)
    table.touch(row, 'drag', false)
    expect(table.pen.value).toBe('corner')
    table.sign(4)
    expect(row.map(cell => table.game.value.corner[cell])).toEqual(row.map(() => bit(4)))
    expect(row.map(cell => table.game.value.digits[cell])).toEqual(row.map(() => 0))
    table.sign(4)
    expect(row.map(cell => table.game.value.corner[cell])).toEqual(row.map(() => 0))
  })
  it('holds a digit that is asked for alone and writes nothing; then every tap takes it, and a drag is one step', async () => {
    const { table, empty, shape } = await sit()
    table.touch([empty[0]!], 'one', false)
    table.lock(3)
    expect(table.hand.value).toMatchObject({ armed: 3, cells: [] })
    expect(table.game.value.past).toHaveLength(0)
    table.command({ do: 'pen', pen: 'corner' }); table.release()
    const three = empty.filter(cell => shape.rowOf[cell] === 0).slice(0, 3)
    table.touch(three.slice(0, 1), 'one', false); table.touch(three.slice(0, 2), 'drag', false); table.touch(three, 'drag', false)
    expect(three.map(cell => table.game.value.corner[cell])).toEqual([bit(3), bit(3), bit(3)])
    expect(table.game.value.past).toHaveLength(1)
    table.command({ do: 'undo' })
    expect(three.map(cell => table.game.value.corner[cell])).toEqual([0, 0, 0])
  })
  it('keeps the digit in the hand when a second thumb comes down on the board before the first has lifted', async () => {
    const { table, empty } = await sit(), [one, other] = empty as [number, number]
    table.lock(3)
    table.touch([one], 'one', false)
    table.touch([], 'one', false) // so the board gives up the first finger (src/ui/board/pointer.ts)
    table.touch([other], 'one', false)
    expect([one, other].map(cell => table.game.value.digits[cell])).toEqual([3, 3])
    expect(table.hand.value).toMatchObject({ armed: 3, cells: [] })
  })
  it('never writes with the arrow keys, not even with a held digit', async () => {
    const { table, empty } = await sit()
    table.lock(3)
    table.touch([empty[0]!], 'one', true)
    expect(table.game.value.past).toHaveLength(0)
    expect(table.hand.value).toMatchObject({ armed: 0, cells: [empty[0]] })
  })
  it('lets the pen go back after it was held and used', async () => {
    const { table, empty } = await sit()
    table.touch([empty[0]!], 'one', false)
    table.command({ do: 'pen', pen: 'centre' }); table.command({ do: 'sign', value: 1 }); table.command({ do: 'sign', value: 2 }); table.release()
    expect(table.hand.value.pen).toBe('digit')
    expect(digitsOf(table.game.value.centre[empty[0]!]!)).toEqual([1, 2])
  })
  it('says when a given was to be changed', async () => {
    const { table, givens, empty } = await sit(), given = givens.findIndex(Boolean)
    table.touch([given], 'one', false)
    expect(table.sign(5)).toBe(false)
    table.touch([empty[0]!], 'one', false)
    expect(table.sign(5)).toBe(true)
  })
  it('steps out one thing at a time', async () => {
    const { table, empty } = await sit()
    table.touch([empty[0]!], 'one', false)
    table.setMode('guided')
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    table.out(); expect(table.panel.value).toBeNull(); expect(table.marks.value).toMatchObject({ aside: true })
    table.out(); expect(table.marks.value).toBeUndefined(); expect(table.hand.value.cells).toHaveLength(1)
    table.out(); expect(table.hand.value.cells).toHaveLength(0)
  })
})

describe('what cannot be done', () => {
  it('is said when nothing but givens was met, for a sign and for an erasure', async () => {
    const { table, givens, empty } = await sit(), given = givens.findIndex(Boolean)
    table.touch([given], 'one', false)
    expect([table.sign(5), table.erase()]).toEqual([false, false])
    table.touch([given, empty[0]!], 'drag', false)
    expect(table.sign(5)).toBe(true)
    table.touch([empty[0]!], 'one', false)
    expect(table.erase()).toBe(true)
    // An empty cell has nothing to erase, and that needs no words
    expect(table.erase()).toBe(true)
    table.touch([given], 'one', false); table.command({ do: 'pen', pen: 'colour' }); table.release()
    expect([table.sign(1), table.erase(), table.erase()]).toEqual([true, true, true])
  })
})

describe('the clock', () => {
  it('stands still while the game is paused, out of sight or covered', async () => {
    const covered = ref(false), { table, write, empty } = await sit('1-1', { world: { covered: () => covered.value } })
    write(empty[0]!)
    expect(table.elapsed.value).toBe(1000)
    table.pause(); time += 4000; table.resume()
    time += 500; table.seen(false); time += 4000; table.seen(true)
    time += 500; covered.value = true; await nextTick(); time += 4000; covered.value = false; await nextTick()
    time += 1000; table.sign(1)
    expect(table.elapsed.value).toBe(3000)
  })
  it('covers the board after a longer absence', async () => {
    const { table, write, empty } = await sit()
    write(empty[0]!)
    table.seen(false); time += 30_000; table.seen(true)
    expect(table.paused.value).toBe(false)
    table.seen(false); time += 90_000; table.seen(true)
    expect(table.paused.value).toBe(true)
    table.sign(1)
    expect(table.game.value.past).toHaveLength(1)
  })
})

describe('keeping', () => {
  it('gives back the same board, notes, undo list, run and time', async () => {
    const shelf = openSlot(), first = await sit('1-1', { shelf })
    first.write(first.empty[0]!); first.write(first.empty[1]!, 5); first.table.command({ do: 'undo' })
    first.table.touch([first.empty[2]!], 'one', false); first.table.command({ do: 'sign', value: 7, once: 'corner' })
    time += 700
    first.table.seen(false)
    const { past, future, digits, corner } = first.table.game.value, { log, id } = first.table.run.value
    first.scope.stop()
    const second = await sit('1-1', { shelf })
    expect(second.table.game.value).toMatchObject({ past, future, digits, corner })
    expect(second.table.run.value).toMatchObject({ id, log, noted: true })
    expect(second.table.elapsed.value).toBe(2700)
  })
  it('saves after each act without holding it up, and leaves no trace of a board that was only looked at', async () => {
    const { table, write, empty, shelf } = await sit()
    table.touch([empty[0]!], 'one', false)
    table.seen(false); table.seen(true)
    expect(shelf.kept.copy).toBeNull()
    write(empty[0]!)
    expect(shelf.kept.saves).toBe(0)
    vi.advanceTimersByTime(100)
    expect(shelf.kept.saves).toBe(1)
    expect(splitRun(shelf.kept.copy!.state).run!.log).toHaveLength(1)
  })
  it('takes the copy that another tab or device has put there', async () => {
    const other = await sit(), { table, shelf, empty, notices } = await sit()
    other.write(other.empty[3]!)
    other.table.flush(true)
    shelf.kept.copy = other.shelf.kept.copy
    shelf.kept.replaced()
    expect(table.game.value.digits[empty[3]!]).toBe(other.table.game.value.digits[empty[3]!])
    shelf.slot.save = () => null
    table.touch([empty[0]!], 'one', false); table.sign(1); table.flush()
    expect(table.game.value.past).toHaveLength(0)
    expect(notices).toEqual(['gone'])
  })
  it('says so when what was kept belongs to another board or to an older form of the game, and begins anew', async () => {
    const other = await sit('1-2')
    other.write(other.empty[0]!); other.table.flush(true)
    const { state, elapsed } = other.shelf.kept.copy!
    for (const copy of [{ state, elapsed }, { state: `0${state.slice(1)}`, elapsed }]) {
      const shelf = openSlot()
      shelf.kept.copy = copy
      const { table, notices, givens } = await sit('1-1', { shelf })
      expect([notices, table.elapsed.value, [...table.game.value.digits]]).toEqual([['replaced'], 0, [...givens]])
      // Nothing is thrown away before the player has written something here
      expect(shelf.kept.copy).toEqual(copy)
    }
    const { notices } = await sit()
    expect(notices).toEqual([])
  })
  it('lets a drag not go on from the board before, when another copy has come in the middle of it', async () => {
    const { table, shelf, empty, solution, write } = await sit(), other = await sit(), [a, b, ...more] = empty
    for (const cell of more.slice(0, 5)) other.write(cell)
    other.table.flush(true)
    write(more[7]!)
    table.lock(solution[a!]!)
    table.touch([a!], 'one', false)
    shelf.kept.copy = other.shelf.kept.copy
    shelf.kept.replaced()
    table.touch([a!, b!], 'drag', false)
    expect(more.slice(0, 5).map(cell => table.game.value.digits[cell])).toEqual(more.slice(0, 5).map(cell => solution[cell]))
  })
  it('empties the board when it is started again, while the run goes on', async () => {
    const { table, write, empty, solution, shelf, acts } = await sit('1-1', { settings: { mode: 'strict' } }), wrong = solution[empty[1]!]! % 9 + 1
    write(empty[0]!); write(empty[1]!, wrong); time += 3000
    table.command({ do: 'pen', pen: 'corner' }); write(empty[2]!, 4)
    table.stepTo('classic')
    const { id } = table.run.value, before = table.game.value, at = table.elapsed.value
    table.pause(); table.askAgain()
    expect(table.panel.value).toEqual({ is: 'again' })
    time += 60_000 // the clock stands still while the game asks
    table.again()
    expect([table.paused.value, table.panel.value, table.hand.value.cells, acts.at(-1)!.by]).toEqual([false, null, [], 'again'])
    expect([...table.game.value.digits]).toEqual([...before.givens])
    expect(table.game.value.corner.some(Boolean)).toBe(false)
    expect([table.elapsed.value, table.run.value.id, table.mode.value, table.opens('strict'), table.run.value.noted]).toEqual([at, id, 'classic', false, true])
    table.flush()
    expect(splitRun(shelf.kept.copy!.state).run).toEqual(table.run.value)
    table.command({ do: 'undo' })
    expect([...table.game.value.digits]).toEqual([...before.digits])
    table.command({ do: 'redo' })
    for (const cell of empty) write(cell)
    expect(table.result.value).toMatchObject({ facts: { slips: 1, mode: 'classic', bare: false, again: false }, fault: null })
    expect(table.result.value!.facts!.elapsed).toBeGreaterThan(at)
  })
  it('plays a finished board anew, with a run of its own', async () => {
    const { table, write, empty, shelf } = await sit()
    for (const cell of empty) write(cell)
    const { id } = table.run.value
    expect(table.result.value).not.toBeNull()
    table.again()
    expect([table.result.value, table.game.value.past.length, table.elapsed.value, table.run.value.log.length, shelf.kept.copy]).toEqual([null, 0, 0, 0, null])
    expect(table.run.value.id).not.toBe(id)
    for (const cell of empty) write(cell)
    expect(table.result.value!.facts!.again).toBe(true)
  })
  it('can be played before the solution is there', async () => {
    let answer = () => {}
    const slow: Brain = { ask: (ask, question) => new Promise(done => { answer = () => done(think(ask, question)) }) }
    const { table, write, empty, solution, scope } = await sit('1-1', { brain: slow, ready: false, settings: { mode: 'guided', instant: true } })
    write(empty[0]!, solution[empty[0]!]! % 9 + 1)
    expect(table.wrong.value.size).toBe(0)
    answer(); await table.ready; await nextTick()
    expect([...table.wrong.value]).toEqual([empty[0]])
    scope.stop()
  })
})

describe('modes and help', () => {
  it('leaves every mode open before the first digit, and only more help after it', async () => {
    const { table, write, empty, settings } = await sit()
    table.setMode('strict')
    expect([table.mode.value, settings.mode, table.tells.value]).toEqual(['strict', 'strict', false])
    write(empty[0]!)
    expect((['strict', 'classic', 'guided'] as const).map(table.opens)).toEqual([true, true, true])
    table.setMode('classic')
    expect(table.panel.value).toEqual({ is: 'mode', mode: 'classic' })
    expect(table.mode.value).toBe('strict')
    table.stepTo('classic')
    expect([table.mode.value, table.opens('strict'), settings.mode]).toEqual(['classic', false, 'strict'])
  })
  it('shows broken rules in the classic mode and nothing in the strict one', async () => {
    for (const mode of ['classic', 'strict'] as const) {
      const { table, givens, shape, empty, write, acts } = await sit('1-1', { settings: { mode } })
      const cell = empty.find(cell => shape.peers[cell]!.some(peer => givens[peer]))!, digit = givens[shape.peers[cell]!.find(peer => givens[peer])!]!
      write(cell, digit)
      expect(table.clashes.value?.has(cell) ?? false).toBe(mode === 'classic')
      expect(acts.at(-1)!.tells).toBe(mode === 'classic')
      // A digit in red is still to come, so its key does not count it; the empty cells are counted as they are
      expect(table.missing.value[digit]).toBe(9 - givens.filter(given => given === digit).length - (mode === 'classic' ? 0 : 1))
      expect(table.missing.value[0]).toBe(empty.length - 1)
    }
  })
  it('asks once before a hint, counts it once, and leads in three presses to the digit', async () => {
    const { table, solution, shelf } = await sit()
    table.askHint()
    expect(table.panel.value).toMatchObject({ is: 'ask', what: 'hint' })
    expect(table.game.value.hints).toBe(0)
    ;(table.panel.value as { go(): void }).go()
    await vi.waitFor(() => expect(table.hint.value?.stage).toBe(1))
    expect([table.mode.value, table.game.value.hints, table.run.value.hints]).toEqual(['guided', 1, 1])
    table.askHint(); table.askHint()
    expect(table.hint.value!.stage).toBe(3)
    const { cell, digit } = table.step.value!.place[0]!
    expect(digit).toBe(solution[cell])
    table.askHint()
    expect(table.game.value.digits[cell]).toBe(digit)
    expect(table.run.value.log).toEqual([expect.objectContaining({ cell, digit, hint: true })])
    expect([table.hint.value, table.panel.value]).toEqual([null, null])
    table.command({ do: 'undo' })
    expect(table.game.value.digits[cell]).toBe(0)
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    expect(table.game.value.hints).toBe(2)
    table.flush()
    expect(shelf.kept.copy).not.toBeNull()
  })
  it('gives the same hint again for nothing as long as nothing has changed, also after a look at its lesson', async () => {
    const shelf = openSlot(), { table, scope } = await sit('1-1', { shelf, settings: { mode: 'guided' } })
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    const { step } = table, first = step.value
    table.out(); table.out()
    expect(table.hint.value).toBeNull()
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    expect([step.value, table.game.value.hints, table.run.value.hints]).toEqual([first, 1, 1])
    table.flush(true); scope.stop()
    const back = await sit('1-1', { shelf, settings: { mode: 'guided' } })
    back.table.askHint(); await vi.waitFor(() => expect(back.table.hint.value).not.toBeNull())
    expect(back.table.game.value.hints).toBe(1)
    back.write(back.empty[0]!)
    back.table.askHint(); await vi.waitFor(() => expect(back.table.hint.value).not.toBeNull())
    expect([back.table.game.value.hints, back.table.run.value.hints]).toEqual([2, 2])
  })
  it('stands there again at its step for whoever comes back from its lesson, but not on another position and not after it was closed', async () => {
    const shelf = openSlot(), seat = () => sit('1-1', { shelf, settings: { mode: 'guided' } }), leave = ({ scope }: Awaited<ReturnType<typeof sit>>) => { scope.stop() }
    const asks = async ({ table }: Awaited<ReturnType<typeof sit>>) => { table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull()) }
    for (const stage of [1, 2, 3]) {
      const first = await seat()
      await asks(first)
      while (first.table.hint.value!.stage < stage) first.table.more()
      const read = first.table.step.value!
      leave(first)
      const back = await seat()
      expect(back.table.panel.value).toBeNull() // whoever comes by another way begins with the board
      back.table.recall()
      expect([back.table.panel.value, back.table.hint.value!.stage, back.table.step.value]).toEqual([{ is: 'hint' }, stage, read])
      expect(back.table.game.value.hints).toBe(1)
      if (stage === 3) { back.table.more(); expect(back.table.run.value.log).toEqual([expect.objectContaining({ ...read.place[0], hint: true })]) }
      leave(back)
    }
    const closed = await seat()
    await asks(closed); closed.table.dismiss(); leave(closed)
    const after = await seat()
    after.table.recall()
    expect([after.table.hint.value, after.table.panel.value]).toEqual([null, null])
    await asks(after); leave(after)
    const other = await sit('1-2', { settings: { mode: 'guided' } })
    other.table.recall()
    expect(other.table.hint.value).toBeNull()
  })
  it('has the board to itself while its words are read, also when the keys walk over it, and gives it back to a finger', async () => {
    const { table, empty } = await sit('1-1', { settings: { mode: 'guided' } })
    table.touch([empty[0]!], 'one', false)
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    for (const stage of [1, 2, 3]) { expect(table.marks.value, `step ${stage}`).toMatchObject({ alone: true, aside: false }); if (stage < 3) table.askHint() }
    table.touch([empty[1]!], 'one', true)
    expect(table.marks.value).toMatchObject({ alone: true })
    table.touch([empty[2]!], 'one', false)
    expect(table.marks.value).toMatchObject({ alone: false, aside: true })
  })
  it('leaves no digit behind that nobody has written, when a hint is closed at its last step', async () => {
    const { table, empty, givens } = await sit('1-1', { settings: { mode: 'guided' } })
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    table.askHint(); table.askHint()
    const { place: [mark] } = table.step.value!
    expect(table.marks.value).toMatchObject({ place: [mark], aside: false })
    table.dismiss()
    expect([table.panel.value, table.hint.value!.stage, table.marks.value!.place, table.marks.value!.aside]).toEqual([null, 2, undefined, true])
    // The board answers the player as before: the digit of his own cell is the one that stands out
    const own = givens.findIndex(digit => digit > 0 && digit !== mark!.digit)
    table.touch([own], 'one', false)
    expect(table.active.value).toBe(givens[own])
    // The next press brings the words back, at no cost
    const { hints } = table.game.value
    table.askHint()
    expect([table.panel.value, table.hint.value!.stage, table.game.value.hints]).toEqual([{ is: 'hint' }, 2, hints])
    // Whatever is written ends it
    table.touch([empty.find(cell => cell !== mark!.cell)!], 'one', false); table.sign(1)
    expect([table.hint.value, table.marks.value]).toEqual([null, undefined])
  })
  it('gives a hint up that is still being looked for, when it is closed or the page is left', async () => {
    for (const leave of ['dismiss', 'close', 'pause'] as const) {
      let answer = () => {}
      const slow: Brain = { ask: (ask, question) => (ask === 'hint' ? new Promise(done => { answer = () => done(think(ask, question)) }) : Promise.resolve(think(ask, question))) }
      const { table, shelf, write, empty } = await sit('1-1', { brain: slow, settings: { mode: 'guided' } })
      write(empty[0]!)
      table.askHint(); await nextTick()
      expect(table.thinking.value).toBe(true)
      table[leave]()
      answer(); await nextTick(); await nextTick(); table.flush(true)
      expect(table.hint.value, leave).toBeNull()
      expect([table.game.value.hints, table.run.value.hints, splitRun(shelf.kept.copy!.state).run!.hints], leave).toEqual([0, 0, 0])
    }
  })
  it('gives the keys back as soon as a finger touches the board, but not while the arrows move over it', async () => {
    const { table, empty, write, solution } = await sit('1-1', { settings: { mode: 'guided' } })
    write(empty[0]!, solution[empty[0]!]! % 9 + 1)
    for (const ask of [() => table.askCheck(), () => table.askHint()]) {
      ask(); await vi.waitFor(() => expect(table.panel.value).toMatchObject({ count: 1 }))
      table.touch([empty[4]!], 'one', true)
      expect(table.panel.value).not.toBeNull()
      table.touch([empty[5]!], 'one', false)
      expect([table.panel.value, table.hand.value.cells]).toEqual([null, [empty[5]]])
    }
  })
  it('has a way out of every question whose two acts both do something', async () => {
    const { table, empty, write, solution } = await sit('1-1', { settings: { mode: 'guided' } }), question = askedOn(table)
    write(empty[0]!, solution[empty[0]!]! % 9 + 1)
    table.askCheck(); await vi.waitFor(() => expect(question.value!.shows).toMatchObject({ way: 'I will look myself', quiet: 'Go back to where it was right', act: 'Show me where' }))
    const before = table.game.value
    table.dismiss()
    expect([question.value, table.game.value]).toEqual([null, before])
    table.command({ do: 'sign', value: 9, once: 'corner' }); table.touch([empty[1]!], 'one', false); table.command({ do: 'sign', value: 9, once: 'corner' })
    table.askFill()
    expect(question.value!.shows).toMatchObject({ way: 'Not now', quiet: 'Keep mine', act: 'Replace all' })
  })
  it('speaks of a wrong digit first, shows it, or goes back to where all was right', async () => {
    const { table, solution, empty, write } = await sit('1-1', { settings: { mode: 'guided' } }), [a, b, c] = empty as [number, number, number]
    write(a); write(b, solution[b]! % 9 + 1); write(c)
    table.askHint()
    await vi.waitFor(() => expect(table.panel.value).toEqual({ is: 'mistake', count: 1 }))
    expect(table.game.value.hints).toBe(0)
    table.mend('show'); await vi.waitFor(() => expect([...table.wrong.value]).toEqual([b]))
    expect(table.panel.value).toBeNull()
    table.askCheck(); await vi.waitFor(() => expect(table.panel.value).toEqual({ is: 'wrong', count: 1 }))
    table.mend('back'); await vi.waitFor(() => expect(table.wrong.value.size).toBe(0))
    expect([a, b, c].map(cell => table.game.value.digits[cell])).toEqual([solution[a], 0, 0])
  })
  it('says that all is right so far', async () => {
    const { table, write, empty, notices } = await sit('1-1', { settings: { mode: 'guided' } })
    write(empty[0]!)
    table.pause(); table.askCheck()
    await vi.waitFor(() => expect(notices).toEqual(['right']))
    expect(table.paused.value).toBe(false)
  })
  it('fills in notes, and asks what becomes of those that are there', async () => {
    const { table, empty } = await sit('1-1', { settings: { mode: 'guided' } })
    table.touch([empty[0]!], 'one', false); table.command({ do: 'sign', value: 9, once: 'corner' })
    table.askFill()
    expect(table.panel.value).toEqual({ is: 'fill' })
    table.fill(true)
    expect(table.game.value.corner[empty[0]!]).toBe(bit(9))
    expect([empty.slice(1).every(cell => table.game.value.corner[cell]), table.game.value.centre.some(Boolean)]).toEqual([true, false])
    expect(table.run.value.noted).toBe(true)
  })
  it('skips an elimination that the player has made already', async () => {
    const { table } = await sit('3-1', { settings: { mode: 'guided' } })
    for (let i = 0; i < 90 && !table.result.value; i++) {
      table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
      const { drop, place } = table.step.value!, before = table.game.value
      if (!place.length) for (const { cell, digit } of drop) expect((before.corner[cell]! | before.centre[cell]!) === 0 || ((before.corner[cell]! | before.centre[cell]!) & bit(digit)) !== 0).toBe(true)
      table.askHint(); table.askHint(); table.askHint()
      expect(table.game.value).not.toBe(before)
    }
    expect(table.result.value).not.toBeNull()
  })
})

describe('playing without notes', () => {
  it('writes none, whatever is pressed, and keeps those that are there out of sight', async () => {
    const { table, empty, shape, settings } = await sit(), row = empty.filter(cell => shape.rowOf[cell] === shape.rowOf[empty[0]!]).slice(0, 3)
    table.touch([row[0]!], 'one', false); table.command({ do: 'sign', value: 2, once: 'corner' })
    table.command({ do: 'pen', pen: 'corner' }); table.release()
    settings.notes = false
    await nextTick()
    expect(table.hand.value.pen).toBe('digit')
    expect(table.view.value.corner![row[0]!]).toBe(0)
    const { past } = table.game.value
    table.command({ do: 'sign', value: 3, once: 'corner' }); table.command({ do: 'sign', value: 3, once: 'centre' })
    table.touch(row, 'drag', false); table.sign(4)
    table.command({ do: 'pen', pen: 'centre' })
    expect([table.game.value.past, table.hand.value.pen]).toEqual([past, 'digit'])
    table.command({ do: 'turn', by: 1 }); expect(table.hand.value.pen).toBe('colour')
    table.command({ do: 'turn', by: 1 }); expect(table.hand.value.pen).toBe('digit')
    settings.notes = true
    await nextTick()
    expect(table.view.value.corner![row[0]!]).toBe(bit(2))
  })
  it('says when it has no hint, and counts none', async () => {
    const none: Brain = { ask: async (ask, question) => (ask === 'hint' ? { kind: 'none' } as never : think(ask, question)) }
    const { table } = await sit('1-1', { brain: none, settings: { mode: 'guided' } })
    table.askHint()
    expect([table.thinking.value, table.failed.value]).toEqual([true, false])
    await vi.waitFor(() => expect(table.failed.value).toBe(true))
    expect([table.thinking.value, table.panel.value, table.hint.value]).toEqual([false, { is: 'hint' }, null])
    expect([table.game.value.hints, table.run.value.hints]).toEqual([0, 0])
    table.out()
    expect(table.panel.value).toBeNull()
  })
  it('passes over steps that nobody sees, back and forth, and counts only the others', async () => {
    const { table, empty, write, settings, acts, solution } = await sit(), [a, b, c] = empty as [number, number, number]
    const noted = (cell: number, value: number) => { table.touch([cell], 'one', false); table.command({ do: 'sign', value, once: 'corner' }) }
    write(a); noted(b, 1); noted(b, 2); write(c); noted(b, 3); noted(b, 4)
    expect(table.steps.value).toEqual({ past: 6, future: 0 })
    settings.notes = false; await nextTick()
    expect(table.steps.value).toEqual({ past: 2, future: 0 })
    table.command({ do: 'undo' })
    expect([table.game.value.digits[c], table.game.value.past.length, table.steps.value]).toEqual([0, 3, { past: 1, future: 1 }])
    expect(acts.at(-1)).toMatchObject({ by: 'undo', cells: [c] })
    expect(table.hand.value.cells).toEqual([c])
    table.command({ do: 'undo' })
    expect([table.game.value.digits[a], table.steps.value]).toEqual([0, { past: 0, future: 2 }])
    const { game } = table, bottom = game.value
    table.command({ do: 'undo' })
    expect(game.value).toBe(bottom)
    table.command({ do: 'redo' }); table.command({ do: 'redo' })
    expect([a, c].map(cell => game.value.digits[cell])).toEqual([a, c].map(cell => solution[cell]))
    expect(table.steps.value).toEqual({ past: 2, future: 0 })
    // With the notes they are all there again
    settings.notes = true; await nextTick()
    expect(table.steps.value).toEqual({ past: 4, future: 2 })
    table.command({ do: 'redo' }); table.command({ do: 'redo' })
    expect(digitsOf(game.value.corner[b]!)).toEqual([1, 2, 3, 4])
  })
  it('has a sentence of its own for what falls', async () => {
    const { table } = await sit('3-1', { settings: { mode: 'guided', notes: false } }), question = askedOn(table), said = new Set<string>()
    for (let i = 0; i < 90 && !table.result.value; i++) {
      table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
      const { past } = table.game.value
      for (let press = 0; press < 60 && table.game.value.past === past; press++) { if (table.hint.value?.stage === 3) said.add(question.value!.shows.text); table.more() }
    }
    const falls = [...said].filter(text => /struck/.test(text))
    expect(falls.length).toBeGreaterThan(0)
    for (const text of falls) expect(text).toMatch(/^So [1-9, and]+ cannot stand in the struck cells?\.$/)
  })
  it('leads a hint on from an elimination to the digit', async () => {
    const { table } = await sit('3-1', { settings: { mode: 'guided', notes: false } })
    for (let i = 0; i < 90 && !table.result.value; i++) {
      table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
      const { past } = table.game.value
      for (let press = 0; press < 60 && table.game.value.past === past; press++) table.more()
      expect(table.game.value.past.length).toBe(past.length + 1)
    }
    expect(table.result.value!.facts).toMatchObject({ mode: 'guided', bare: true })
  })
})

describe('the end', () => {
  it('knows a finished board, and what the run was worth', async () => {
    const { table, empty, write, solution, shelf } = await sit('1-1', { settings: { mode: 'strict' } })
    write(empty[0]!, solution[empty[0]!]! % 9 + 1)
    time += 5000
    table.sign(solution[empty[0]!]!)
    for (const cell of empty.slice(1)) write(cell)
    const { result } = table
    expect(result.value).toMatchObject({ last: empty.at(-1), facts: { slips: 1, hints: 0, mode: 'strict', bare: true, again: false }, fault: null, finished: { firstTime: true } })
    expect(result.value!.score!.total).toBeGreaterThan(0)
    expect(result.value!.finished!.record.clean).toBe(true)
    expect(shelf.kept.copy).toBeNull()
    const { digits } = table.game.value
    table.sign(1); table.command({ do: 'undo' }); vi.advanceTimersByTime(1000)
    expect(table.game.value.digits).toBe(digits)
    expect(shelf.kept.copy).toBeNull()
  })
  it('tells the record how many hints there were, and asks then how well a board of a day fits', async () => {
    const shelf = openSlot(), order: unknown[] = [], { finish } = shelf.slot
    shelf.slot.finish = result => { order.push(result); return finish(result) }
    shelf.slot.fit = () => { order.push('fit'); return 0.8 }
    const { table, empty, write } = await sit('1-1', { shelf, tier: 3, settings: { mode: 'guided' } })
    table.askHint(); await vi.waitFor(() => expect(table.hint.value).not.toBeNull())
    table.dismiss()
    for (const cell of empty) write(cell)
    expect(order).toEqual([{ elapsed: table.elapsed.value, clean: false, hints: 1 }, 'fit'])
    const { facts, score } = table.result.value!
    // Every board of a day is worth the same, and the easier one counts less. With its tier the server and the game have one par.
    expect(facts).toMatchObject({ fit: 0.8, size: 9, tier: 3, hints: 1 })
    expect(score).toMatchObject({ board: 1000, fit: 0.8 })
    expect(table.par.value).toBe(parTime(60, { size: 9, tier: 3 }))
    const { table: other, empty: rest, write: writeOn } = await sit('1-1')
    for (const cell of rest) writeOn(cell)
    expect(other.result.value!.facts).not.toHaveProperty('fit')
    expect(other.result.value!.score).toMatchObject({ fit: 1 })
  })
  it('comes back as it was when the page is loaded anew, until the board is played again', async () => {
    const first = await sit('1-1', { settings: { mode: 'strict' } })
    first.write(first.empty[0]!, first.solution[first.empty[0]!]! % 9 + 1); time += 3000; first.table.sign(first.solution[first.empty[0]!]!)
    expect(first.table.keep()).toBeNull()
    for (const cell of first.empty.slice(1)) first.write(cell)
    // As the history of the browser keeps it
    const kept = structuredClone(first.table.keep()!), { result } = first.table
    const second = await sit('1-1', { ready: false })
    expect(second.table.restore(kept)).toBe(true)
    const { game, run, old, ...rest } = second.table.result.value!, { game: was, run: ran, ...before } = result.value!
    expect(rest).toEqual(before)
    expect([old, run, [...game.digits], game.elapsed]).toEqual([true, ran, [...was.digits], was.elapsed])
    expect([second.table.elapsed.value, second.table.still.value]).toEqual([was.elapsed, true])
    await second.table.ready; time += 60_000
    second.table.again()
    expect([second.table.result.value, second.table.elapsed.value, second.table.game.value.past.length]).toEqual([null, 0, 0])
    expect(second.table.run.value.id).not.toBe(ran.id)
    // Of another board, or damaged, it is nothing
    for (const [stage, text] of [['1-2', kept.game], ['1-1', `${kept.game}x`]] as const) {
      const { table } = await sit(stage)
      expect([table.restore({ ...kept, game: text }), table.result.value]).toEqual([false, null])
    }
  })
  it('says so when the board is full and not right, and clears nothing', async () => {
    const { table, empty, write, solution } = await sit(), last = empty.at(-1)!
    for (const cell of empty.slice(0, -1)) write(cell)
    write(last, solution[last]! % 9 + 1)
    expect([table.result.value, table.panel.value]).toEqual([null, { is: 'full' }])
    write(last)
    expect(table.result.value).not.toBeNull()
  })
  it('has no score when the run is not whole', async () => {
    const shelf = openSlot(), first = await sit('1-1', { shelf })
    first.write(first.empty[0]!); first.table.flush(true); first.scope.stop()
    shelf.kept.copy = { ...shelf.kept.copy!, state: splitRun(shelf.kept.copy!.state).game }
    const { table, empty, write } = await sit('1-1', { shelf })
    for (const cell of empty.slice(1)) write(cell)
    expect(table.result.value).toMatchObject({ score: null, fault: 'part', finished: { firstTime: true } })
  })
  it('finds out for itself what a board from elsewhere is worth', async () => {
    const { table, empty, write } = await sit('1-1', { effort: 0 })
    await vi.waitFor(() => expect(table.effort.value).toBeGreaterThan(0))
    for (const cell of empty) write(cell)
    expect(table.result.value!.score).not.toBeNull()
  })
})
