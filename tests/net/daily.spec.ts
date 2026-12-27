import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { stageOf } from '../../src/data/boards.ts'
import { FIRST_DAY, indexOf, isOpen, pathOf } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { dayId, dayOf } from '../../src/game/campaign.ts'
import { openDays } from '../../src/game/daily.ts'
import { dayAfter } from '../../src/game/records.ts'
import { joinRun, newRun, packRun, replay, type Run } from '../../src/game/run.ts'
import { parTime, scoreOf, type Score } from '../../src/game/score.ts'
import type { Shelf } from '../../src/game/store.ts'
import { createApi } from '../../src/net/api.ts'
import { createRankingApi } from '../../src/net/ranking.ts'
import { toldIn, type Page } from '../../src/net/sync.ts'
import { createSession } from '../../src/ui/app/session.ts'
import { ADA, GRACE, type FakeUser } from '../../worker/test/fake-library.ts'
import { DATES, openWorld, ORIGIN, type World } from '../../worker/test/world.ts'

/** The day of the world, and the days before it on which somebody has played. */
const TODAY = '2027-01-04', BEFORE = 9
let world: World
/** The clock of the server, and that of the browser, by which it tells the days apart. */
const set = (time: number): void => { world.clock.now = time; vi.setSystemTime(time) }
beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); world = await openWorld(); set(Date.parse(`${FIRST_DAY}T00:00:00Z`)) })
afterEach(async () => { vi.useRealTimers(); await world.close() })

/** The files of the days as they lie in the project. */
const boardOf = openDays(async name => (name === 'index' ? indexOf(DATES) : JSON.parse(readFileSync(new URL(`../../${pathOf(name)}`, import.meta.url), 'utf8'))))
/** A browser with the game, its session and the way of the runs. The clock of the server is that of the player. It starts each day at noon in UTC, and never goes back. */
function openBrowser() {
  const shelf = new Map<string, string>(), at = world.browser()
  const today = ref(TODAY)
  /** `held`: the answers to runs arrive only after this. */
  let tell: Parameters<Page>[0] = () => {}, cut = false, busy = 0, held = Promise.resolve()
  const send: typeof fetch = async (url, init = {}) => {
    if (cut) throw new TypeError('Failed to fetch')
    busy++
    let answer: Response
    try {
      answer = await at.send(String(url), { method: init.method ?? 'GET', ...(init.body && { body: init.body }) }, { ...(init.method === 'POST' && { Origin: ORIGIN }), ...(init.headers as { [name: string]: string }) })
    } finally { setTimeout(() => { busy-- }) }
    if (String(url).endsWith('/run')) await held
    return answer
  }
  const place: Shelf = { getItem: key => shelf.get(key) ?? null, setItem: (key, text) => { shelf.set(key, text) }, removeItem: key => { shelf.delete(key) } }
  const tab = createSession({ shelf: () => place, api: createApi(send), page: then => { tell = then; return () => {} }, now: () => world.clock.now, today: () => today.value })
  const runs = createRankingApi(send, () => world.clock.now, tab.hearSkill)
  /** Nothing is left to send, and the last answer is in. */
  const saved = async () => { await new Promise(done => setTimeout(done)); await vi.waitFor(() => expect([tab.session.sync, busy]).toEqual(['saved', 0]), { timeout: 5000, interval: 5 }) }
  return {
    ...tab, runs, saved,
    line(good: boolean) { cut = !good },
    /** Holds the answers to runs back until this is called. */
    hold(): () => void { let release = () => {}; held = new Promise(done => { release = done }); return release },
    /** How many boards the server has counted in the skill that this browser keeps. */
    counted: () => toldIn((JSON.parse(shelf.get(`ag-sudoku:v1:p${tab.session.player!.id}`)!) as { notes: string }).notes).skill!.runs,
    go(date: string) { today.value = date; set(Math.max(world.clock.now, Date.parse(`${date}T12:00:00Z`))) },
    async signIn(who: FakeUser) { await tab.start(); expect(await tab.signIn({ identifier: who.username, password: who.password, turnstileToken: 'ok' })).toBeNull(); await saved() },
    async exchange() { tell('online'); await saved() },
    /** Plays the board that a day offers, or another one, as the page does it: the record first, then the score, then the run goes to the server. With `share` it is left when so much of it is filled. */
    async play(what: string, tempo = 1, hints = 0, share = 1) {
      const rung = dayOf(what)?.rung ?? tab.rungFor(what).rung, stage = stageOf(what), id = stage || dayOf(what) ? what : dayId(what, rung), board = stage ?? (await boardOf(id))!, { shape, grid } = decode(board.givens)!, solution = solverFor(shape)(grid).solution!
      const cells = [...grid.keys()].filter(cell => !grid[cell]), elapsed = Math.round(parTime(board.effort) / tempo)
      const run: Run = { ...newRun('classic'), noted: true, hints, log: cells.slice(0, share * cells.length).map((cell, i) => ({ at: Math.round(elapsed * (i + 1) / cells.length), cell, digit: solution[cell]!, ...(i < hints && { hint: true }) })) }
      set(world.clock.now + 60_000) // no two boards end in the same moment
      if (share < 1) { tab.saveGame(id, joinRun('aGame', run), elapsed * share); return null! }
      const { firstTime } = tab.finishGame(id, { elapsed, clean: !hints, hints }), facts = replay({ shape, givens: grid, solution, effort: board.effort, tier: board.tier }, run, elapsed, !firstTime)
      if (typeof facts === 'string') throw new Error(facts)
      return { id, rung, score: scoreOf({ ...facts, fit: tab.fitFor(id) }), sent: () => runs.send({ stage: id, elapsed, run: packRun(run), player: tab.session.player!.id }) }
    },
  }
}

it('from the offer to the ranking both sides mean the same: rung, fit, score, and which day is open', async () => {
  const ada = openBrowser(), scores: [Score, Score][] = []
  await ada.signIn(ADA)
  const first = dayAfter(TODAY, -BEFORE), rungs: number[] = []
  for (let day = first; day <= TODAY; day = dayAfter(day)) {
    ada.go(day)
    const { rung, score, sent } = await ada.play(day), answer = await sent()
    if (!answer.ok) throw new Error(`${day}: ${answer.code}`)
    rungs.push(rung)
    scores.push([score, answer.value.score])
    expect(answer.value, day).toMatchObject({ rank: { before: null, after: 1, of: 1 }, best: true })
    expect(answer.value.late, day).toBeUndefined()
    await ada.saved()
  }
  for (const [mine, theirs] of scores) expect(mine).toEqual(theirs)
  expect(rungs[0]).toBe(1)
  expect(rungs.at(-1)).toBeGreaterThan(4)

  // Another device knows at once what fits him, and has the same days
  const other = openBrowser()
  other.go(TODAY)
  await other.signIn(ADA)
  expect(other.session.fit).toEqual(ada.session.fit)
  for (let day = first; day <= TODAY; day = dayAfter(day)) expect(other.rungFor(day)).toEqual(ada.rungFor(day))
  expect(other.session.archive).toEqual(ada.session.archive)

  // A day that is over is played all the same. It says that it is late, and counts for the days played.
  const missed = FIRST_DAY, late = await ada.play(missed), answer = await late.sent()
  expect(isOpen(missed, world.clock.now)).toBe(false)
  expect(answer).toMatchObject({ ok: true, value: { rank: null, best: false, late: true } })
  expect(answer.ok && answer.value.score).toEqual(late.score)
  expect(ada.session.totals.daily).toBe(BEFORE + 2)
  // The second device hears of it by itself, and tomorrow both offer the same again
  await ada.saved()
  await other.exchange()
  for (const tab of [ada, other]) { tab.go(dayAfter(TODAY)); await tab.exchange() }
  expect(other.session.fit).toEqual(ada.session.fit)
})

it('without a network the boards count on the device, and once each when the runs have come in late', async () => {
  const ada = openBrowser(), waiting: Awaited<ReturnType<typeof ada.play>>[] = []
  await ada.signIn(ADA)
  // Each day ends with the last answer: one that is still on its way over midnight would be the first word of the next day
  for (const day of [1, 2, 3].map(by => dayAfter(TODAY, by - 4))) { ada.go(day); await ada.exchange(); expect((await (await ada.play(day)).sent()).ok).toBe(true); await ada.saved() }
  ada.line(false)
  for (const day of [TODAY, dayAfter(TODAY)]) { ada.go(day); waiting.push(await ada.play(day)) }
  ada.go(dayAfter(TODAY, 2))
  const alone = ada.session.fit.rung
  expect([alone > waiting[0]!.rung, ada.counted()]).toEqual([true, 3])
  ada.line(true)
  await ada.exchange()
  // The server has the records now. They tell of earlier days, which it cannot see from the runs, so it speaks of the skill at once. Of the runs nothing counts twice.
  expect([ada.session.fit.rung, ada.counted()]).toEqual([alone, 5])
  for (const { sent } of waiting) expect((await sent()).ok).toBe(true)
  await ada.exchange()
  expect(ada.counted()).toBe(5)
  // The server knows each board to the letter and the browser only its rung, so the two may differ by a step
  expect(Math.abs(ada.session.fit.rung - alone)).toBeLessThanOrEqual(1)
  expect(world.rows('SELECT count(*) AS runs FROM runs')).toEqual([{ runs: 5 }])
})

it('whoever needs hints is offered less than whoever does not, also after a guest has signed in', async () => {
  const [strong, weak] = [openBrowser(), openBrowser()], first = dayAfter(TODAY, -BEFORE)
  for (const [tab, hints] of [[strong, 0], [weak, 4]] as const) {
    for (let day = first; day < TODAY; day = dayAfter(day)) { tab.go(day); await tab.play(day, 1, tab.rungFor(day).rung > 2 ? hints : 0) }
    tab.go(TODAY)
  }
  const before = [strong, weak].map(tab => tab.session.fit.rung)
  expect(before[0]).toBeGreaterThan(before[1]! + 2)
  await strong.signIn(ADA)
  await weak.signIn(GRACE)
  expect([strong, weak].map(tab => tab.session.fit.rung)).toEqual(before)
  // The first run after that does not make a beginner of him
  const { sent } = await strong.play(TODAY)
  expect((await sent()).ok).toBe(true)
  strong.go(dayAfter(TODAY))
  await strong.exchange()
  expect(strong.session.fit.rung).toBeGreaterThanOrEqual(before[0]!)
})

it('goes on with boards that he had left, and nothing moves: he keeps the offer of the morning, pays nothing for it, and both sides say the same score', async () => {
  const ada = openBrowser(), first = dayAfter(TODAY, -BEFORE), left = [['3-3', '3-4', '3-5'], ['4-3'], ['4-4', '4-5', '4-6'], ['5-5', '2-6']]
  /** The score that he sees at the finish, and that of the server a moment later. */
  const play = async (what: string) => {
    const { score, sent } = await ada.play(what), answer = await sent()
    if (!answer.ok) throw new Error(`${what}: ${answer.code}`)
    await ada.saved()
    return [score, answer.value.score] as const
  }
  for (let day = first; day <= TODAY; day = dayAfter(day)) {
    ada.go(day)
    if (day === first) await ada.signIn(ADA)
    await ada.exchange()
    const { rung, moved } = ada.session.fit
    for (const stage of ada.session.games.keys()) { const [here, there] = await play(stage); expect(here, `${day}: ${stage}`).toEqual(there) }
    expect(ada.session.fit, day).toMatchObject({ rung, moved })
    const [here, there] = await play(day)
    expect([there.fit, here], day).toEqual([1, there])
    // Each evening from the third day on he leaves some boards, each of them half full
    for (const next of (day >= dayAfter(first, 2) && left.shift()) || []) await ada.play(next, 1, 0, 0.5)
    await ada.exchange()
  }
  expect([left, ada.session.games.size]).toEqual([[], 0])
  // Boards of days that are over, once more
  for (const by of [1, 2, 3, 5]) { const [here, there] = await play(dayAfter(TODAY, -by)); expect(here, `${by} days ago`).toEqual(there); expect(there.again).toBeLessThan(1) }
}, 20_000)

it('a run that has waited over night does not take the place of the offer of the day, though its answer comes in last', async () => {
  const ada = openBrowser(), days = [1, 2, 3, 4].map(by => dayAfter(TODAY, by - 5))
  await ada.signIn(ADA)
  for (const day of days) { ada.go(day); await ada.exchange(); expect((await (await ada.play(day)).sent()).ok).toBe(true); await ada.saved() }
  ada.go(TODAY)
  await ada.exchange()
  ada.line(false)
  const { sent } = await ada.play(TODAY), next = dayAfter(TODAY), offer = () => world.rows('SELECT offer_rung AS rung, offer_was AS was FROM players')[0] as { rung: number; was: number }
  // The next morning the run is judged before the record of the board is there, which tells when that was.
  ada.go(next)
  ada.line(true)
  const release = ada.hold(), answer = sent()
  await vi.waitFor(() => expect(world.rows('SELECT count(*) AS runs FROM runs')).toEqual([{ runs: 5 }]))
  await ada.exchange()
  const { rung, was } = offer()
  release()
  expect((await answer).ok).toBe(true)
  await ada.saved()
  expect(ada.session.fit).toMatchObject({ rung, moved: rung - was })
  const { score, sent: go } = await ada.play(next), judged = await go()
  expect(judged.ok && [judged.value.score.fit, judged.value.score]).toEqual([1, score])
})

it.each([[['4-3']], [['3-3', '3-4', '3-5']]])('nor does a morning without a network, on which he goes on with %s and plays the board that this device offers him', async left => {
  const ada = openBrowser(), days = [1, 2, 3, 4, 5].map(by => dayAfter(TODAY, by - 6))
  await ada.signIn(ADA)
  for (const day of days) { ada.go(day); await ada.exchange(); expect((await (await ada.play(day)).sent()).ok).toBe(true); await ada.saved() }
  for (const stage of left) await ada.play(stage, 1, 0, 0.5)
  await ada.exchange()
  ada.go(TODAY)
  ada.line(false)
  const { rung, moved } = ada.session.fit, waiting = []
  for (const stage of [...left, TODAY]) waiting.push(await ada.play(stage))
  ada.line(true)
  await ada.exchange()
  expect(world.rows('SELECT offer_rung AS rung, offer_rung - offer_was AS moved FROM players')).toEqual([{ rung, moved }])
  expect(ada.session.fit).toMatchObject({ rung, moved })
  for (const { id, score, sent } of waiting) { const answer = await sent(); expect(answer.ok && answer.value.score, id).toEqual(score) }
  // And the boards have arrived
  expect([ada.session.sync, world.rows('SELECT count(*) AS records FROM records'), world.rows('SELECT count(*) AS games FROM games WHERE state IS NOT NULL')]).toEqual(['saved', [{ records: 6 + left.length }], [{ games: 0 }]])
})

describe('whoever plays on over midnight has left nothing. Two bad boards lead down, and one that he had left would be the second', () => {
  /** Some good days, and on the evening of the last one a stage of the campaign goes badly. With `leaves` he has left the board of the day before. */
  async function evening(tempo: number, many: number, bad: string, leaves = false) {
    const ada = openBrowser(), days = Array.from({ length: many }, (_, i) => dayAfter(TODAY, i - many)), last = days.at(-1)!
    await ada.signIn(ADA)
    for (const day of days.slice(0, leaves ? -2 : -1)) { ada.go(day); await ada.exchange(); expect((await (await ada.play(day, tempo)).sent()).ok).toBe(true); await ada.saved() }
    if (leaves) { ada.go(days.at(-2)!); await ada.exchange(); await ada.play(days.at(-2)!, tempo, 0, 0.5); await ada.exchange() }
    ada.go(last)
    await ada.exchange()
    expect(ada.session.fit.start).toBe(false)
    expect((await (await ada.play(bad, tempo, 9)).sent()).ok).toBe(true)
    await ada.saved()
    return { ada, last, before: days.at(-2)! }
  }
  const written = () => world.rows('SELECT offer_rung AS rung, offer_rung - offer_was AS moved FROM players')
  it.each([[0.6, 4, '2-1'], [0.8, 4, '3-1'], [0.8, 5, '4-1'], [0.6, 6, '3-1']])('when he finishes the board of the day (tempo %s, %s days, a bad %s)', async (tempo, many, bad) => {
    const { ada, last } = await evening(tempo, many, bad)
    await ada.play(last, tempo, 0, 0.5)
    await ada.exchange()
    ada.go(TODAY)
    const { score, sent } = await ada.play(last, tempo), { rung, moved } = ada.session.fit, answer = await sent()
    await ada.exchange()
    expect(written()).toEqual([{ rung, moved }])
    expect(ada.session.fit).toMatchObject({ rung, moved })
    expect(answer.ok && [answer.value.score.fit, answer.value.score]).toEqual([1, score])
  })
  it.each([[0.6, 6, '2-1'], [0.8, 5, '3-1'], [0.8, 6, '4-1'], [1, 5, '4-1']])('when he goes on with that of the day before, which spoke against him until then (tempo %s, %s days, a bad %s)', async (tempo, many, bad) => {
    const { ada, before } = await evening(tempo, many, bad, true)
    ada.go(TODAY)
    await ada.play(before, tempo, 0, 0.7)
    await ada.exchange()
    expect(written()[0]!.moved).toBeGreaterThanOrEqual(0)
  })
})

// With five boards before it the factor begins.
it.each([
  ['four, and this one, which he had left', ['1-1', '1-2', '1-3', '1-4'], 1],
  ['five, and this one, which he had left', ['1-1', '1-2', '1-3', '1-4', '1-5'], 1.25],
  ['four, one of them twice, and this one, which he had left', ['1-1', '1-2', '1-3', '1-3', '1-4'], 1.25],
])('of %s, both sides count the same boards before a run', async (_, stages, fit) => {
  const ada = openBrowser(), id = dayId(dayAfter(TODAY, -1), 11)
  ada.go(dayAfter(TODAY, -1))
  await ada.signIn(ADA)
  for (const stage of stages) { expect((await (await ada.play(stage)).sent()).ok).toBe(true); await ada.saved() }
  await ada.play(id, 1, 0, 0.5)
  await ada.exchange()
  ada.go(TODAY)
  await ada.exchange()
  expect(ada.counted()).toBe(stages.length + 1)
  const { score, sent } = await ada.play(id), answer = await sent()
  expect([score.fit, answer.ok && answer.value.score]).toEqual([fit, score])
})
