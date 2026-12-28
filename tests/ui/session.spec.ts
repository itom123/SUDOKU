import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'
import { stageOf } from '../../src/data/boards.ts'
import { dateAt } from '../../src/data/days.ts'
import { GREAT, GREAT_SEED, GREAT_SHAPE, greatCell, greatSign } from '../../src/data/great-board.ts'
import { decode, encode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { conflictsOf } from '../../src/engine/shape.ts'
import { fill, solverFor } from '../../src/engine/solver.ts'
import { LEVEL_COUNT, STAGE_COUNT, dayId, stageId } from '../../src/game/campaign.ts'
import { newGame, write } from '../../src/game/game.ts'
import { follow, joinRun, newRun } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { parTime } from '../../src/game/score.ts'
import { emptySkill, USUAL } from '../../src/game/skill.ts'
import { nameOf, openStore, type Shelf } from '../../src/game/store.ts'
import { createApi } from '../../src/net/api.ts'
import type { Page } from '../../src/net/sync.ts'
import { createSession, DEFAULTS } from '../../src/ui/app/session.ts'
import { ADA, GRACE } from '../../worker/test/fake-library.ts'
import type { Browser } from '../../worker/test/local.ts'
import { openWorld, ORIGIN, type World } from '../../worker/test/world.ts'

/** Three copies of the first board. In most tests only their identity counts. */
const [A, B, C] = [1, 2, 3].map(digits => filled('1-1', digits)) as [string, string, string]
const MINUTE = 60_000

function openShelf(): Shelf & { all: Map<string, string> } {
  const all = new Map<string, string>()
  return { all, getItem: key => all.get(key) ?? null, setItem: (key, value) => { all.set(key, value) }, removeItem: key => { all.delete(key) } }
}
/** One tab of a browser. Two tabs share the shelf and the cookies. */
function openTab({ at, shelf = openShelf(), now, today, fails = () => false }: { at?: Browser; shelf?: Shelf; now?: () => number; today?: () => string; /** Requests that get lost. */ fails?: (url: string) => boolean } = {}) {
  let tell: Parameters<Page>[0] = () => {}, cut = !at, busy = 0
  const tab = createSession({
    shelf: () => shelf, ...(now && { now }), ...(today && { today }), page: then => { tell = then; return () => { tell = () => {} } },
    api: createApi(async (url, init = {}) => {
      if (cut || fails(String(url))) throw new TypeError('Failed to fetch')
      busy++
      try {
        return await at!.send(String(url), { method: init.method ?? 'GET', ...(init.body && { body: init.body }) }, { ...(init.method === 'POST' && { Origin: ORIGIN }), ...(init.headers as { [name: string]: string }) })
      } finally { setTimeout(() => { busy-- }) }
    }),
  })
  return { ...tab, shelf, busy: () => busy, hear: (event: 'hidden' | 'visible' | 'online') => tell(event), line: (good: boolean) => { cut = !good } }
}
const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 10 })
/** Nothing is left to send, and the last answer is in. */
const saved = async (tab: ReturnType<typeof openTab>) => {
  await new Promise(done => setTimeout(done))
  await until(() => expect([tab.session.sync, tab.busy()]).toEqual(['saved', 0]))
}
/** Sends and fetches at once, as when the connection comes back. */
const exchange = (tab: ReturnType<typeof openTab>) => { tab.hear('online'); return saved(tab) }
const login = (who = ADA) => ({ identifier: who.username, password: who.password, turnstileToken: 'ok' })

describe('without an account', () => {
  it('starts with the first stage and the usual settings', () => {
    const { session, stateOf, loadGame } = openTab()
    expect(session.player).toBeNull()
    expect(session.sync).toBe('guest')
    expect(session.next).toBe('1-1')
    expect(session.settings).toEqual(DEFAULTS)
    expect(session.totals).toMatchObject({ done: 0, clean: 0, time: 0, days: 0 })
    expect([...session.openLevels]).toEqual([1])
    expect(session.states.size).toBe(144)
    expect([stateOf('1-1'), stateOf('7-3'), stateOf('d-2026-12-27-5')]).toEqual(['open', 'locked', 'open'])
    expect(loadGame('1-1')).toBeNull()
  })
  it('keeps a board, shows it as started and gives it back after a reload', () => {
    const tab = openTab()
    tab.saveGame('1-1', A, 61_000)
    expect(tab.stateOf('1-1')).toBe('started')
    expect(tab.session.next).toBe('1-1')
    expect(openTab({ shelf: tab.shelf }).loadGame('1-1')).toMatchObject({ state: A, elapsed: 61_000 })
    tab.clearGame('1-1')
    expect(tab.stateOf('1-1')).toBe('open')
    expect(openTab({ shelf: tab.shelf }).loadGame('1-1')).toBeNull()
  })
  it('counts a copy as not started that cannot be read, or that was begun on another board', () => {
    const tab = openTab()
    for (const state of ['aDamagedCopy', filled('1-2', 5)]) {
      tab.saveGame('1-1', state, 61_000)
      expect([tab.stateOf('1-1'), tab.session.next, tab.session.totals.time, tab.session.underWay.size]).toEqual(['open', '1-1', 0, 0])
      // It stays where it is, until the board is played.
      expect(tab.session.games.get('1-1')).toMatchObject({ state, elapsed: 61_000 })
    }
    // Nor does it open a closed board, or lead to it.
    tab.saveGame('5-3', 'aDamagedCopy', 1000)
    expect([tab.stateOf('5-3'), tab.session.next]).toEqual(['locked', '1-1'])
    tab.saveGame('5-3', filled('5-3', 1), 2000)
    expect([tab.stateOf('5-3'), tab.session.next, tab.session.totals.time]).toEqual(['started', '5-3', 2000])
    tab.saveGame('1-1', A, 62_000)
    expect(tab.stateOf('1-1')).toBe('started')
    // The boards of the days are not at hand here. They never change, so a copy of them only has to be readable.
    const [good, bad] = [dayId(dateAt(0), 3), dayId(dateAt(0), 4)]
    tab.saveGame(good, A, 1000); tab.saveGame(bad, 'aDamagedCopy', 1000)
    expect([good, bad].map(tab.stateOf)).toEqual(['started', 'open'])
  })
  it('writes a record, and says what is new', () => {
    const tab = openTab()
    tab.saveGame('1-1', A, 1000)
    expect(tab.finishGame('1-1', { elapsed: 5 * MINUTE, clean: false, hints: 1 })).toMatchObject({ firstTime: true, best: true, opened: [], record: { stage: '1-1', best: 5 * MINUTE, clean: false, plays: 1 } })
    expect(tab.stateOf('1-1')).toBe('done')
    expect(tab.loadGame('1-1')).toBeNull()
    expect(tab.finishGame('1-1', { elapsed: 6 * MINUTE, clean: true, hints: 0 })).toMatchObject({ firstTime: false, best: false, record: { best: 5 * MINUTE, clean: true, plays: 2 } })
    expect(tab.stateOf('1-1')).toBe('clean')
    expect(tab.finishGame('2-1', { elapsed: MINUTE, clean: true, hints: 0 }).opened).toEqual([2])
    expect(tab.session.openLevels.has(2)).toBe(true)
    expect(tab.finishGame('d-2026-12-27-5', { elapsed: MINUTE, clean: true, hints: 0 }).firstTime).toBe(true)
    expect(tab.session.totals).toMatchObject({ done: 2, clean: 2, time: 7 * MINUTE, days: 1 })
  })
  it('is followed by whatever reads it', async () => {
    const tab = openTab(), seen: string[] = []
    watch(() => tab.stateOf('1-2'), state => seen.push(state))
    tab.saveGame('1-2', filled('1-2', 1), 1000)
    await nextTick()
    tab.finishGame('1-2', { elapsed: 1000, clean: true, hints: 0 })
    await nextTick()
    expect(seen).toEqual(['started', 'clean'])
  })
  it('keeps settings, and takes none that does not fit', () => {
    const tab = openTab()
    tab.setSetting('sound', true)
    tab.setSetting('mode', 'strict')
    expect(openTab({ shelf: tab.shelf }).session.settings).toEqual({ ...DEFAULTS, sound: true, mode: 'strict' })
    const name = nameOf(null), entry = JSON.parse(tab.shelf.getItem(name)!)
    Object.assign(entry.settings.value, { mode: 'shout', timer: 'yes', lessons: 'x-wing', later: 1 })
    tab.shelf.setItem(name, JSON.stringify(entry))
    const next = openTab({ shelf: tab.shelf })
    expect(next.session.settings).toEqual({ ...DEFAULTS, sound: true })
    next.setSetting('peers', false)
    expect(JSON.parse(tab.shelf.getItem(name)!).settings.value).toMatchObject({ later: 1, peers: false })
  })
  it('works where the browser keeps nothing, and says so', () => {
    const tab = createSession({ shelf: () => { throw new Error('forbidden') } })
    tab.saveGame('1-1', A, 1000)
    expect(tab.loadGame('1-1')).toMatchObject({ state: A })
    expect(tab.session.lasts).toBe(false)
    expect(openTab().session.lasts).toBe(true)
  })
  it('goes into a file and comes out of it', async () => {
    const tab = openTab(), other = openTab(), replaced: string[] = []
    tab.saveGame('1-1', A, 1000)
    tab.finishGame('1-2', { elapsed: MINUTE, clean: true, hints: 0 })
    tab.setSetting('large', true)
    other.finishGame('1-3', { elapsed: MINUTE, clean: false, hints: 1 })
    other.onReplaced(id => replaced.push(id))
    expect(other.importFile(await tab.exportFile().text())).toBe(true)
    expect(replaced).toEqual(['1-1'])
    expect(['1-1', '1-2', '1-3'].map(other.stateOf)).toEqual(['started', 'clean', 'done'])
    expect(other.session.settings.large).toBe(true)
    for (const text of ['', '{}', 'ag-sudoku', '[1]']) expect(other.importFile(text)).toBe(false)
  })
  it('is emptied when the player asks for it', async () => {
    const tab = openTab()
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    expect(await tab.erase()).toBeNull()
    expect(tab.session.records.size).toBe(0)
    expect(openTab({ shelf: tab.shelf }).session.records.size).toBe(0)
  })
})

/** A calendar that the test turns: noon of a day, counted from the first one with boards, or another hour. */
function calendar(from = 0) {
  const day = ref(from), hour = ref(12), today = () => dateAt(day.value)
  return { day, hour, today, now: () => { const [y, m, d] = today().split('-').map(Number); return new Date(y!, m! - 1, d!, hour.value).getTime() } }
}
/** Somebody who finds everything up to level 7 himself, but not without a mistake, finishes the board that he is offered. */
function playOn(tab: ReturnType<typeof openTab>, date: string): string {
  const { rung } = tab.rungFor(date), id = dayId(date, rung)
  tab.finishGame(id, { elapsed: parTime(USUAL[rung - 1]!.effort), clean: false, hints: rung > 7 ? 3 : 0 })
  return id
}
/** A board of the campaign with so many digits. Left like this it was too hard, as long as he does not go on with it. */
function filled(id: string, digits: number): string {
  const { shape, grid } = decode(stageOf(id)!.givens)!, solution = solverFor(shape)(grid).solution!
  let game = newGame({ stage: id, shape, givens: grid, solution }), run = newRun('classic')
  for (const cell of [...grid.keys()].filter(cell => !grid[cell]).slice(0, digits)) { const after = write(game, [cell], solution[cell]!); run = follow(run, game, after); game = after }
  return joinRun(pack(game), run)
}

describe('the board of a day', () => {
  it('fits the player, day after day, and a finished day shows what was played', () => {
    const time = calendar(), tab = openTab(time), rungs: number[] = []
    for (; time.day.value < 12; time.day.value++) { rungs.push(tab.rungFor(time.today()).rung); playOn(tab, time.today()) }
    expect(tab.rungFor(dateAt(0))).toEqual({ rung: 1, why: 'finished', moved: 0 })
    expect(rungs.at(-1)).toBeGreaterThan(4)
    expect(rungs.map((_, day) => tab.rungFor(dateAt(day)).rung)).toEqual(rungs)
    // The next day, and any day that he has missed, takes what fits him now
    expect(tab.rungFor(dateAt(12))).toEqual({ rung: tab.session.fit.rung, why: 'fits', moved: tab.session.fit.moved })
    expect(tab.session.fit.rung).toBeGreaterThanOrEqual(rungs.at(-1)!)
    expect(openTab({ ...time, shelf: tab.shelf }).session.fit).toEqual(tab.session.fit)
    expect(tab.session.archive).toMatchObject({ first: dateAt(0), last: dateAt(12), days: 13, unplayed: dateAt(12) })
    expect([tab.session.archive.played.size, tab.session.totals.daily]).toEqual([12, 12])
  })
  it('is easier or harder when he wants it, for this day and this visit', async () => {
    const time = calendar(), tab = openTab(time), [day, other] = [dateAt(9), dateAt(3)] as const
    for (const played of [0, 1, 2, 4]) { time.day.value = played; playOn(tab, time.today()) }
    time.day.value = 9
    const { rung, moved } = tab.session.fit
    tab.changeRung(day, 1)
    tab.changeRung(day, 1)
    expect([tab.rungFor(day), tab.rungFor(other)]).toEqual([{ rung: rung + 2, why: 'chosen', moved: 0 }, { rung, why: 'fits', moved }])
    tab.changeRung(day, -1)
    expect(tab.rungFor(day).rung).toBe(rung + 1)
    for (let i = 0; i < 20; i++) tab.changeRung(day, 1)
    for (let i = 0; i < 20; i++) tab.changeRung(other, -1)
    expect([tab.rungFor(day).rung, tab.rungFor(other).rung]).toEqual([12, 1])
    expect(openTab({ ...time, shelf: tab.shelf }).rungFor(day).rung).toBe(rung)
    // What he does on the day counts for more
    tab.saveGame(dayId(day, 4), A, 1000)
    expect(tab.rungFor(day)).toEqual({ rung: 4, why: 'started', moved: 0 })
    tab.changeRung(day, 1)
    expect(tab.rungFor(day).rung).toBe(4)
    // Whoever plays here next has chosen nothing
    await tab.erase()
    expect(tab.rungFor(day)).toEqual({ rung: 1, why: 'start', moved: 0 })
  })
  it('is as hard as he chose it last, on every day, as long as nobody knows how strong he is', () => {
    const time = calendar(6), tab = openTab(time), days = [6, 5, 4, 3].map(dateAt) as [string, string, string, string], [today, second, third] = days
    const rungs = () => days.map(day => tab.rungFor(day).rung)
    for (let i = 0; i < 7; i++) tab.changeRung(today, 1)
    tab.finishGame(dayId(today, 8), { elapsed: 3 * MINUTE, clean: true, hints: 0 })
    // The next board is not the first one again.
    expect([rungs(), tab.rungFor(second)]).toEqual([[8, 8, 8, 8], { rung: 8, why: 'chosen', moved: 0 }])
    tab.changeRung(second, 1)
    tab.changeRung(third, 1); tab.changeRung(third, 1)
    expect(rungs()).toEqual([8, 9, 11, 11])
    // The last choice is that of the day that he has touched last, whatever he chose there before.
    tab.changeRung(second, -1); tab.changeRung(second, -1)
    expect(rungs()).toEqual([8, 7, 11, 7])
    // From the next day on his boards tell, and only a day that he chose himself stays as it was.
    time.day.value = 7
    expect(['fits', 'chosen', 'chosen', 'fits']).toEqual([dateAt(7), second, third, days[3]].map(day => tab.rungFor(day).why))
    // And with the page the choice is gone.
    expect(openTab(calendar(6)).rungFor(second)).toEqual({ rung: 1, why: 'start', moved: 0 })
  })
  describe('stays the one that he was offered first on the day', () => {
    type Tab = ReturnType<typeof openTab>
    /** What he sees of it. The chance is that of the moment. */
    const seen = ({ session: { fit: { rung, moved, start } } }: Pick<Tab, 'session'>) => ({ rung, moved, start })
    /** So many days somebody who finds everything plays the board of the day, and on the last evening he leaves these boards. This is the next morning. */
    function morning(days = 4, left = ['3-3', '3-4', '3-5'], shelf?: Shelf) {
      const time = calendar(), tab = openTab({ ...time, ...(shelf && { shelf }) })
      for (; time.day.value < days; time.day.value++) { const { rung } = tab.rungFor(time.today()); tab.finishGame(dayId(time.today(), rung), { elapsed: parTime(USUAL[rung - 1]!.effort), clean: true, hints: 0 }) }
      time.day.value = days - 1
      time.hour.value = 22
      for (const id of left) tab.saveGame(id, filled(id, 30), MINUTE)
      time.day.value = days
      time.hour.value = 8
      return { time, tab, left, day: time.today() }
    }
    /** How much a board that was left weighs is the matter of skill.ts. So there are several stories, and at least one of them has to show what the test is about. */
    const stories = [3, 4, 5, 6].flatMap(days => [['3-3'], ['3-3', '3-4', '3-5'], ['4-3', '4-4', '4-5']].map((left): [number, string[]] => [days, left]))
    const finish = (tab: Tab, id: string) => { tab.finishGame(id, { elapsed: parTime(stageOf(id)!.effort), clean: true, hints: 0 }) }
    it.each<[string, (tab: Tab, id: string) => void]>([
      ['goes on with a board that he had left', (tab, id) => { tab.saveGame(id, filled(id, 35), 2 * MINUTE) }],
      ['finishes it', finish],
      ['throws it away', (tab, id) => { tab.loadGame(id); tab.clearGame(id) }],
    ])('when he %s', (_, act) => {
      let moved = 0
      for (const story of stories) {
        const { time, tab, left, day } = morning(...story), first = seen(tab), { tab: other } = morning(...story)
        for (const one of [tab, other]) for (const id of left) act(one, id)
        for (const one of [tab, openTab({ ...time, shelf: tab.shelf })]) {
          expect(seen(one), String(story)).toEqual(first)
          expect(one.rungFor(day)).toEqual({ rung: first.rung, why: 'fits', moved: first.moved })
          // So the board that the game has given him is his own one also for the score
          expect(one.fitFor(dayId(day, first.rung)), String(story)).toBe(1)
        }
        // The other one looks only now, and sees where it would have gone.
        moved += Number(seen(other).rung !== first.rung)
      }
      expect(moved).toBeGreaterThan(0)
    })
    it('and the next day goes on from there, by one step', () => {
      let others = 0
      for (const story of stories) {
        const { time, tab, left, day } = morning(...story), { rung } = seen(tab), { tab: other } = morning(...story)
        for (const one of [tab, other]) for (const id of left) finish(one, id)
        time.day.value++
        const next = seen(tab), unseen = seen(openTab({ ...time, shelf: other.shelf }))
        expect([next.rung - next.moved, Math.abs(next.moved) <= 2], String(story)).toEqual([rung, true])
        // He may finish the board of yesterday today, and it still is the one that the game has given him
        expect([tab.fitFor(dayId(day, rung)), tab.fitFor(dayId(time.today(), next.rung))], String(story)).toEqual([1, 1])
        // Whoever has not seen that offer goes on from what his boards say of that day by now.
        others += Number(unseen.rung - unseen.moved !== rung)
      }
      expect(others).toBeGreaterThan(0)
    })
    it('and a look while he sits before a board over midnight does not take that for one that he has left', () => {
      let lower = 0
      for (const [days, left] of stories) {
        const { time, tab, left: open } = morning(days, left), without = morning(days, []), late = { ...time, shelf: tab.shelf }
        // His last move was at ten in the evening. At midnight he looks at the board of the new day, and goes on.
        time.hour.value = without.time.hour.value = 0
        const first = seen(tab)
        expect(first, String([days, left])).toEqual(seen(without.tab))
        expect(JSON.parse(tab.shelf.getItem(nameOf(null))!).offer.left).toEqual([])
        for (const id of open) tab.saveGame(id, filled(id, 35), 2 * MINUTE)
        expect(seen(openTab(late)), String([days, left])).toEqual(first)
        // Whoever looks in the morning for the first time has left it.
        lower += Number(seen(morning(days, left).tab).rung < first.rung)
      }
      expect(lower).toBeGreaterThan(0)
    })
    it('and for as long as he only looks at the game', () => {
      const { time, tab, left } = morning(), first = seen(tab)
      for (let day = 5; day < 10; day++) { time.day.value = day; expect(seen(tab)).toEqual(first) }
      for (const id of left) finish(tab, id)
      expect(seen(tab)).toEqual(first)
      time.day.value++
      const next = seen(tab)
      expect(next.rung - next.moved).toBe(first.rung)
    })
    it('and is written down once', () => {
      const { tab } = morning(), write = vi.spyOn(tab.shelf, 'setItem')
      for (let i = 0; i < 3; i++) { void tab.session.fit; tab.saveGame('1-1', filled('1-1', i + 1), MINUTE) }
      expect(write).toHaveBeenCalledTimes(1 + 3)
    })
    it('but of a newcomer nothing is written down: he may only have come to look', () => {
      const time = calendar(3), tab = openTab(time)
      expect(tab.rungFor(time.today())).toEqual({ rung: 1, why: 'start', moved: 0 })
      expect((tab.shelf as ReturnType<typeof openShelf>).all.size).toBe(0)
    })
    it('also where the browser keeps nothing', () => {
      const no = (): never => { throw new Error('forbidden') }
      for (const story of stories) {
        const { tab, left } = morning(...story, { getItem: no, setItem: no, removeItem: no }), first = seen(tab)
        for (const id of left) finish(tab, id)
        expect(seen(tab), String(story)).toEqual(first)
      }
    })
    it('as long as his progress is the same: a file brings another one, and so does a new player', async () => {
      const { time, tab } = morning(), weak = openTab({ ...time }), file = await tab.exportFile().text()
      expect(file).not.toContain('offer')
      weak.finishGame('1-1', { elapsed: 60 * MINUTE, clean: false, hints: 9 })
      time.day.value++
      expect(seen(weak).rung).toBe(1)
      weak.importFile(file)
      expect(seen(weak).rung).toBeGreaterThan(2)
      await weak.erase()
      expect(seen(weak)).toEqual({ rung: 1, moved: 0, start: true })
    })
    it('and nothing else that lies in its place counts', () => {
      const { time, tab } = morning(), first = seen(tab), name = nameOf(null), entry = JSON.parse(tab.shelf.getItem(name)!), day = Date.parse(time.today()) / 86_400_000
      const with_ = (offer: unknown) => { tab.shelf.setItem(name, JSON.stringify({ ...entry, offer })); return seen(openTab({ ...time, shelf: tab.shelf })) }
      expect(entry.offer).toEqual({ day, rung: first.rung, was: first.rung - first.moved, left: ['3-3', '3-4', '3-5'] })
      expect(with_({ day, rung: 2, was: 1, left: [] })).toEqual({ rung: 2, moved: 1, start: false })
      const none = with_(undefined)
      for (const strange of [null, 7, 'text', [], { day, rung: 2, was: 1 }, ...[{ rung: 2 }, { day: String(day), rung: 2, was: 1 }, { day, rung: 13, was: 2 }, { day, rung: '2', was: 1 }, { day, rung: 2, was: 0 }, { day: time.today(), rung: 2, was: 1 }, { day: day - 20, rung: 2, was: 1 }].map(one => ({ ...one, left: [] }))]) expect(with_(strange), JSON.stringify(strange)).toEqual(none)
    })
  })
  it('is the one of the settings when he has set one, and a rung that is none counts as not set', () => {
    const time = calendar(9), tab = openTab(time)
    expect(tab.session.settings.daily).toBe(0)
    tab.setSetting('daily', 7)
    expect(tab.rungFor(dateAt(9))).toEqual({ rung: 7, why: 'fixed', moved: 0 })
    tab.changeRung(dateAt(9), -1)
    // One day of his own choice changes none of the others.
    expect([9, 8].map(day => tab.rungFor(dateAt(day)))).toEqual([{ rung: 6, why: 'chosen', moved: 0 }, { rung: 7, why: 'fixed', moved: 0 }])
    expect(openTab({ ...time, shelf: tab.shelf }).rungFor(dateAt(9)).rung).toBe(7)
    const name = nameOf(null), entry = JSON.parse(tab.shelf.getItem(name)!)
    for (const daily of [13, -1, 2.5, '7', null]) {
      tab.shelf.setItem(name, JSON.stringify({ ...entry, settings: { value: { daily }, at: 1 } }))
      const next = openTab({ ...time, shelf: tab.shelf })
      expect([next.session.settings.daily, next.rungFor(dateAt(9)).rung]).toEqual([0, 1])
    }
  })
  it('is the one that he has just set, whatever he had chosen for a day before', () => {
    const time = calendar(9), tab = openTab(time), day = time.today()
    tab.changeRung(day, 1)
    tab.setSetting('sound', true)
    expect(tab.rungFor(day)).toEqual({ rung: 2, why: 'chosen', moved: 0 })
    tab.setSetting('daily', 8)
    expect(tab.rungFor(day)).toEqual({ rung: 8, why: 'fixed', moved: 0 })
    tab.changeRung(day, 1)
    expect(tab.rungFor(day)).toEqual({ rung: 9, why: 'chosen', moved: 0 })
    tab.setSetting('daily', 0)
    expect(tab.rungFor(day)).toEqual({ rung: 1, why: 'start', moved: 0 })
  })
  it('is followed by whatever reads it, also when midnight has passed', async () => {
    const time = calendar(), tab = openTab(time), seen: string[] = []
    watch(() => { const { rung, why } = tab.rungFor(time.today()); return `${time.today().slice(8)} ${rung} ${why}` }, now => seen.push(now))
    const id = playOn(tab, dateAt(0))
    await nextTick()
    time.day.value = 1
    await nextTick()
    tab.saveGame(dayId(dateAt(1), 2), A, 1)
    await nextTick()
    tab.clearGame(dayId(dateAt(1), 2))
    await nextTick()
    expect(id).toBe('d-2026-12-21-1')
    expect(seen).toEqual(['21 1 finished', expect.stringMatching(/^22 [12] fits$/), '22 2 started', expect.stringMatching(/^22 [12] fits$/)])
  })
  it('is offered where the browser keeps nothing, and where its clock is wrong', () => {
    const time = calendar(5), nowhere = createSession({ ...time, shelf: () => { throw new Error('forbidden') } })
    nowhere.finishGame(dayId(dateAt(5), 1), { elapsed: MINUTE, clean: true, hints: 0 })
    expect([nowhere.rungFor(dateAt(5)), nowhere.session.archive.played.size]).toEqual([{ rung: 1, why: 'finished', moved: 0 }, 1])
    for (const today of ['1970-01-01', '2099-12-31']) {
      const tab = openTab({ today: () => today, now: () => Date.parse(`${today}T12:00:00Z`) })
      tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
      expect(tab.rungFor(dateAt(0)), today).toEqual({ rung: 1, why: 'start', moved: 0 })
      expect(tab.session.archive.days, today).toBeGreaterThan(0)
    }
  })
  it('leaves a record that knows how many hints there were', () => {
    const tab = openTab(), finish = (id: string, hints: number) => tab.finishGame(id, { elapsed: MINUTE, clean: !hints, hints }).record.hints
    // The fewest of all finishes stay.
    expect([finish('1-1', 5), finish('1-1', 2), finish('1-1', 3), finish('1-2', 0)]).toEqual([5, 2, 2, 0])
    expect(openTab({ shelf: tab.shelf }).session.records.get('1-1')!.hints).toBe(2)
  })
  it('has a factor in the ranking of its day, which a board of the campaign has not', () => {
    const time = calendar(), tab = openTab(time)
    for (; time.day.value < 6; time.day.value++) playOn(tab, time.today())
    const day = time.today(), fits = tab.rungFor(day).rung, factor = (rung: number) => tab.fitFor(dayId(day, rung))
    expect([tab.fitFor('1-1'), factor(fits), openTab(time).fitFor(dayId(day, 9))]).toEqual([undefined, 1, 1])
    expect(factor(fits - 2)).toBeLessThan(factor(fits - 1)!)
    expect(factor(fits - 1)).toBeLessThan(1)
    expect(factor(fits + 1)).toBeGreaterThan(1)
    // The board itself is finished when its score is worked out, and must not count: with it this player would have five
    const young = calendar(), few = openTab(young)
    for (; young.day.value < 4; young.day.value++) playOn(few, young.today())
    const own = dayId(young.today(), 12)
    few.finishGame(own, { elapsed: MINUTE, clean: false, hints: 1 })
    expect([few.fitFor(own), few.fitFor(dayId(young.today(), 11))]).toEqual([1, expect.not.closeTo(1)])
  })
  it('has that factor from five boards on, and one before which he may still be sitting is none of them', () => {
    const time = calendar(), tab = openTab(time)
    time.hour.value = 22
    for (const id of ['1-1', '1-2', '1-3', '1-4']) tab.finishGame(id, { elapsed: parTime(stageOf(id)!.effort), clean: true, hints: 0 })
    tab.saveGame('1-5', filled('1-5', 20), MINUTE)
    time.day.value = 1
    const factors = [0, 3].map(hour => { time.hour.value = hour; return tab.fitFor(dayId(time.today(), 9)) })
    expect(factors).toEqual([1, 1.25])
  })
  it('goes into a file and comes out of it, with its rung', async () => {
    const time = calendar(6), tab = openTab(time), other = openTab(time), [done, begun] = [dayId(dateAt(6), 11), dayId(dateAt(2), 12)]
    tab.finishGame(done, { elapsed: MINUTE, clean: false, hints: 3 })
    tab.saveGame(begun, A, 1000)
    tab.setSetting('daily', 4)
    expect(other.importFile(await tab.exportFile().text())).toBe(true)
    expect([other.stateOf(done), other.stateOf(begun), other.session.records.get(done)!.hints, other.session.settings.daily]).toEqual(['done', 'started', 3, 4])
    expect([other.rungFor(dateAt(6)).rung, other.rungFor(dateAt(2)).rung, other.rungFor(dateAt(1)).rung]).toEqual([11, 12, 4])
  })
})

describe('with an account', () => {
  let world: World
  beforeEach(async () => { world = await openWorld({ now: () => Date.now() }) })
  afterEach(async () => { await world.close() })
  async function signedIn(who = ADA) {
    const tab = openTab({ at: world.browser() })
    await tab.start()
    expect(await tab.signIn(login(who))).toBeNull()
    await saved(tab)
    return tab
  }

  it('takes along what the guest has done, and leaves nothing behind when the player signs out', async () => {
    const tab = openTab({ at: world.browser() })
    await tab.start()
    tab.saveGame('1-1', A, 1000)
    tab.finishGame('1-2', { elapsed: MINUTE, clean: true, hints: 0 })
    expect(await tab.signIn({ ...login(), password: 'wrong' })).toBe('invalid_credentials')
    expect(tab.session.player).toBeNull()
    expect(await tab.signIn(login())).toBeNull()
    expect(tab.session.player).toMatchObject({ username: ADA.username, displayName: ADA.displayName })
    await saved(tab)
    expect(['1-1', '1-2'].map(tab.stateOf)).toEqual(['started', 'clean'])

    expect(await tab.signOut()).toBeNull()
    expect(tab.session.player).toBeNull()
    expect(tab.session.sync).toBe('guest')
    expect(tab.session.records.size + tab.session.games.size).toBe(0)

    const other = await signedIn()
    expect(['1-1', '1-2'].map(other.stateOf)).toEqual(['started', 'clean'])
  })
  it('asks before something is lost, and stays signed in when the server cannot be told', async () => {
    const tab = await signedIn()
    tab.line(false)
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    expect(await tab.signOut()).toBe('unsaved')
    expect(tab.session.sync).toBe('offline')
    expect(await tab.signOut(true)).toBe('offline')
    expect(tab.session.player).not.toBeNull()
    expect(tab.stateOf('1-1')).toBe('clean')
    tab.line(true)
    expect(await tab.signOut()).toBeNull()
  })
  it('brings a board to the other device, and tells the page that shows it', async () => {
    const one = await signedIn(), two = await signedIn(), replaced: string[] = []
    two.onReplaced(id => replaced.push(id))
    one.saveGame('1-1', A, 1000)
    await exchange(one)
    two.hear('online')
    await until(() => expect(two.loadGame('1-1')).toMatchObject({ state: A }))
    expect(replaced).toEqual(['1-1'])
  })
  it.each([['here', B], ['other', C]] as const)('lets the player choose between two copies: %s', async (which, stays) => {
    const one = await signedIn(), two = await signedIn(), replaced: string[] = []
    one.saveGame('1-1', A, 1000)
    await exchange(one)
    two.hear('online')
    await until(() => expect(two.loadGame('1-1')).toMatchObject({ state: A }))
    two.saveGame('1-1', C, 3000)
    await exchange(two)
    one.saveGame('1-1', B, 2000)
    one.hear('online')
    await until(() => expect(one.session.conflicts).toHaveLength(1))
    const [conflict] = one.session.conflicts
    expect(conflict).toMatchObject({ stage: '1-1', here: { state: B, elapsed: 2000 }, other: { state: C, elapsed: 3000 } })
    one.onReplaced(id => replaced.push(id))
    await one.chooseCopy(conflict!, which)
    expect(one.session.conflicts).toHaveLength(0)
    expect(one.loadGame('1-1')).toMatchObject({ state: stays })
    expect(replaced).toEqual(which === 'other' ? ['1-1'] : [])
    await saved(one)
    two.hear('online')
    await until(() => expect(two.loadGame('1-1')).toMatchObject({ state: stays }))
  })
  it('keeps every lesson that was done, whoever changed the settings last', async () => {
    const one = await signedIn(), two = await signedIn()
    one.setSetting('lessons', ['x-wing'])
    two.setSetting('lessons', ['skyscraper'])
    two.setSetting('sound', true)
    for (const tab of [one, two, one, two]) await exchange(tab)
    for (const tab of [one, two]) {
      expect([...tab.session.settings.lessons].sort()).toEqual(['skyscraper', 'x-wing'])
      expect(tab.session.settings.sound).toBe(true)
    }
  })
  it('does not lose the settings of the account to a guest who signs in', async () => {
    const one = await signedIn()
    one.setSetting('large', true)
    one.setSetting('lessons', ['x-wing'])
    await exchange(one)
    const guest = openTab({ at: world.browser() })
    await guest.start()
    guest.setSetting('lessons', ['skyscraper'])
    await guest.signIn(login())
    await until(() => expect([...guest.session.settings.lessons].sort()).toEqual(['skyscraper', 'x-wing']))
    expect(guest.session.settings.large).toBe(true)
  })
  it('does not lose them either when the page is opened anew before the account has answered', async () => {
    const one = await signedIn()
    one.setSetting('large', true)
    one.setSetting('lessons', ['x-wing', 'skyscraper'])
    await exchange(one)
    const at = world.browser(), guest = openTab({ at, fails: url => url.endsWith('/api/sync') })
    await guest.start()
    guest.setSetting('sound', true)
    await guest.signIn(login())
    await until(() => expect([guest.session.player?.username, guest.busy()]).toEqual([ADA.username, 0]))
    const again = openTab({ at, shelf: guest.shelf })
    await again.start()
    await until(() => expect(again.session.settings).toMatchObject({ sound: true, large: true }))
    expect([...again.session.settings.lessons].sort()).toEqual(['skyscraper', 'x-wing'])
    await saved(again)
    const settings = JSON.parse(world.rows('SELECT settings FROM players')[0]!.settings as string) as { lessons?: string[] }
    expect(JSON.stringify(settings)).toContain('x-wing')
    // The mark is gone with the first answer: from now on his own changes are sent.
    again.setSetting('large', false)
    await exchange(again)
    expect((await signedIn()).session.settings.large).toBe(false)
    expect([...(guest.shelf as ReturnType<typeof openShelf>).all.keys()].filter(key => key.includes('newcomer'))).toEqual([])
  })
  it('takes the settings of a guest when the account has none', async () => {
    const guest = openTab({ at: world.browser() })
    await guest.start()
    guest.setSetting('large', true)
    await guest.signIn(login())
    await saved(guest)
    await until(() => expect(world.rows('SELECT settings FROM players')[0]!.settings).toContain('"large":true'))
    expect((await signedIn()).session.settings.large).toBe(true)
  })
  it('goes on without the boards of the first hours, whose ids had no rung', async () => {
    const at = world.browser(), then = openTab({ at }), day = 'd-2026-12-27', shelf = then.shelf as ReturnType<typeof openShelf>
    await then.start()
    await then.signIn(login())
    then.finishGame('1-2', { elapsed: MINUTE, clean: true, hints: 0 }); then.finishGame(`${day}-5`, { elapsed: MINUTE, clean: true, hints: 0 })
    then.saveGame('1-1', A, 1000); then.saveGame(`${day}-6`, B, 1000)
    await saved(then)
    then.elsewhere()
    // As the browser and the account have them from then: one id for the record, the board in progress and the notes of the sync.
    for (const [key, text] of shelf.all) shelf.all.set(key, text.replaceAll(/(d-2026-12-27)-[56]/g, '$1'))
    world.db.raw.exec(`UPDATE records SET stage = '${day}' WHERE stage LIKE 'd-%'; UPDATE games SET stage = '${day}' WHERE stage LIKE 'd-%'`)

    const now = openTab({ at, shelf })
    expect([...now.session.archive.played, ...now.session.games.keys()]).toEqual(['1-1'])
    await now.start()
    await saved(now)
    expect([[...now.session.records.keys()], [...now.session.games.keys()], now.session.conflicts]).toEqual([['1-2'], ['1-1'], []])
    // The notes hold from now on. Without them each visit would compare everything again, and ask about boards that have grown here.
    expect(openStore(() => shelf).notes()).not.toBeNull()
    expect(world.rows('SELECT stage FROM records ORDER BY stage')).toEqual([{ stage: '1-2' }, { stage: day }])
  })
  it('goes on in another tab without a question', async () => {
    const at = world.browser(), one = openTab({ at }), two = openTab({ at, shelf: one.shelf })
    await one.start()
    await one.signIn(login())
    await saved(one)
    two.elsewhere()
    await two.start()
    await saved(two)
    expect(two.session.player).toMatchObject({ username: ADA.username })

    one.saveGame('1-1', A, 1000)
    await exchange(one)
    two.elsewhere()
    expect(two.loadGame('1-1')).toMatchObject({ state: A })
    two.back()
    two.saveGame('1-1', B, 2000)
    two.hear('online')
    await until(() => expect(world.rows('SELECT state FROM games')[0]).toEqual({ state: B }))
    one.elsewhere()
    one.saveGame('1-1', C, 3000)
    one.hear('online')
    await until(() => expect(world.rows('SELECT state FROM games')[0]).toEqual({ state: C }))
    expect([...one.session.conflicts, ...two.session.conflicts]).toEqual([])
  })
  it('does not ask again what was answered in another tab', async () => {
    const at = world.browser(), one = openTab({ at }), two = openTab({ at, shelf: one.shelf }), far = await signedIn()
    await one.start()
    await one.signIn(login())
    await saved(one)
    far.saveGame('1-1', A, 1000)
    await exchange(far)
    one.saveGame('1-1', B, 2000)
    one.hear('online')
    await until(() => expect(one.session.conflicts).toHaveLength(1))
    two.elsewhere()
    await two.start()
    await until(() => expect(two.session.conflicts).toHaveLength(1))
    await two.chooseCopy(two.session.conflicts[0]!, 'other')
    one.elsewhere()
    expect(one.session.conflicts).toEqual([])
    one.back()
    await saved(one)
    expect([one, two].map(tab => tab.loadGame('1-1')!.state)).toEqual([A, A])
    expect([...one.session.conflicts, ...two.session.conflicts]).toEqual([])
  })
  it('offers the same board of a day on every device, also on a new one and without a network the next morning', async () => {
    const time = calendar()
    await world.close()
    world = await openWorld({ now: time.now }) // the server has the same calendar
    const one = openTab({ ...time, at: world.browser() })
    await one.start()
    for (; time.day.value < 9; time.day.value++) playOn(one, time.today())
    const guest = one.rungFor(time.today())
    expect(await one.signIn(login())).toBeNull()
    await saved(one)
    const two = openTab({ ...time, at: world.browser() })
    await two.start()
    expect(await two.signIn(login())).toBeNull()
    await saved(two)
    expect([one, two].map(tab => tab.rungFor(time.today()))).toEqual([guest, guest])
    // What he finishes without a network counts from the next day on, before the server knows of it
    one.line(false)
    playOn(one, time.today())
    time.day.value++
    const next = one.rungFor(time.today())
    expect(next.rung).toBeGreaterThanOrEqual(guest.rung)
    expect(openTab({ ...time, shelf: one.shelf }).rungFor(time.today())).toEqual(next)
  })
  it('remembers what the server says of his skill in the answer to a run', async () => {
    const time = calendar(3), tab = openTab({ ...time, at: world.browser() })
    await tab.start()
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    await tab.signIn(login())
    await saved(tab)
    time.day.value = 4
    const strong = { ...emptySkill(), runs: 9, day: Date.parse(dateAt(4)) / 86_400_000, days: 5, rung: 8, was: 8, shown: 8 }
    tab.hearSkill('somebody else', '1-1', strong)
    expect(tab.session.fit.rung).toBeLessThan(5)
    tab.hearSkill(tab.session.player!.id, '1-1', strong)
    expect(tab.session.fit.rung).toBeGreaterThan(5)
    expect(openTab({ ...time, shelf: tab.shelf }).session.fit.rung).toBe(tab.session.fit.rung)
    await tab.signOut()
    expect(tab.session.fit).toMatchObject({ rung: 1, start: true })
  })
  it('offers the same all day long without a network too, until the server speaks of this day', async () => {
    const time = calendar(), turn = (day: number) => { time.day.value = day; vi.setSystemTime(time.now()) }
    vi.useFakeTimers({ toFake: ['Date'] })
    turn(0)
    try {
      const tab = openTab({ ...time, at: world.browser() }), left = ['3-3', '3-4', '3-5']
      await tab.start()
      expect(await tab.signIn(login())).toBeNull()
      for (let day = 0; day < 6; day++) { turn(day); playOn(tab, time.today()); await exchange(tab) }
      for (const id of left) tab.saveGame(id, filled(id, 30), MINUTE)
      await exchange(tab)
      tab.line(false)
      turn(6)
      const first = tab.session.fit, factor = (rung: number, day = time.today()) => tab.fitFor(dayId(day, rung)), stays = { rung: first.rung, moved: first.moved }
      for (const id of left) tab.finishGame(id, { elapsed: 9 * MINUTE, clean: true, hints: 0 })
      for (const { session } of [tab, openTab({ ...time, shelf: tab.shelf })]) expect(session.fit).toMatchObject(stays)
      expect([factor(first.rung), factor(first.rung - first.moved, dateAt(5)), factor(first.rung - 2)]).toEqual([1, 1, 0.64])

      // What it makes of a run is no word of this day before it has answered a request of this day.
      const word = { ...emptySkill(), runs: 9, day: Date.parse(time.today()) / 86_400_000, days: 7, rung: first.rung + 2, was: first.rung + 1, shown: 9 }, who = tab.session.player!.id
      tab.hearSkill(who, '3-3', word)
      expect(tab.session.fit).toMatchObject(stays)
      tab.line(true)
      await exchange(tab)
      const [{ rung, was }] = world.rows('SELECT offer_rung AS rung, offer_was AS was FROM players') as [{ rung: number; was: number }]
      expect(tab.session.fit).toMatchObject({ rung, moved: rung - was })
      tab.hearSkill(who, '3-3', word)
      expect(tab.session.fit).toMatchObject({ rung: first.rung + 2, moved: 1 })
      expect([factor(first.rung + 2), factor(first.rung + 1, dateAt(5)), factor(first.rung)]).toEqual([1, 1, 0.64])
    } finally { vi.useRealTimers() }
  })
  it('takes the rung of the settings to the other device', async () => {
    const one = await signedIn(), two = await signedIn()
    one.setSetting('daily', 9)
    await exchange(one)
    two.hear('online')
    await until(() => expect(two.session.settings.daily).toBe(9))
  })
  it('is another one after another player has signed in', async () => {
    const tab = await signedIn()
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    await saved(tab)
    await tab.signOut()
    expect(await tab.signIn(login(GRACE))).toBeNull()
    await saved(tab)
    expect(tab.session.player).toMatchObject({ username: GRACE.username })
    expect(tab.session.records.size).toBe(0)
  })
  it('says when the session is over, and goes on after a new sign-in', async () => {
    const tab = await signedIn()
    world.db.raw.exec('DELETE FROM sessions')
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    await until(() => expect(tab.session.sync).toBe('signed-out'))
    expect(tab.stateOf('1-1')).toBe('clean')
    expect(await tab.signIn(login())).toBeNull()
    await saved(tab)
    expect(world.rows('SELECT stage FROM records')).toEqual([{ stage: '1-1' }])
  })
  describe('when a session is over and somebody else signs in', () => {
    const over = () => world.db.raw.exec('DELETE FROM sessions'), ended = (tab: ReturnType<typeof openTab>) => { tab.hear('online'); return until(() => expect(tab.session.sync).toBe('signed-out')) }
    const keysOf = ({ shelf }: ReturnType<typeof openTab>) => [...(shelf as ReturnType<typeof openShelf>).all.keys()].sort()
    const idOf = (who: typeof ADA) => String(world.rows(`SELECT id FROM players WHERE username = '${who.username}'`)[0]!.id)
    /** The first has a board in the account and plays on without a session: another move, a finished board and a setting. */
    async function left() {
      const tab = await signedIn()
      tab.saveGame('1-1', A, 1000)
      await exchange(tab)
      over()
      tab.saveGame('1-1', B, 2000)
      tab.finishGame('1-2', { elapsed: MINUTE, clean: true, hints: 0 })
      tab.setSetting('large', true)
      await ended(tab)
      return tab
    }
    const isFirst = (tab: ReturnType<typeof openTab>) => {
      expect(tab.session.player).toMatchObject({ username: ADA.username })
      expect([tab.stateOf('1-2'), tab.loadGame('1-1')?.state, tab.session.settings.large, tab.session.conflicts]).toEqual(['clean', B, true, []])
    }

    it('what the account of the first has not got waits for him, and nobody sees it', async () => {
      const tab = await left()
      expect(await tab.signIn(login(GRACE))).toBeNull()
      await saved(tab)
      expect(tab.session.player).toMatchObject({ username: GRACE.username })
      expect([tab.session.records.size, tab.session.games.size, tab.session.settings]).toEqual([0, 0, DEFAULTS])
      expect(tab.exportFile().size).toBeLessThan(100)
      tab.finishGame('1-3', { elapsed: MINUTE, clean: false, hints: 1 })
      await saved(tab)
      expect(await tab.signOut()).toBeNull()
      expect([tab.session.records.size, tab.session.games.size, keysOf(tab)]).toEqual([0, 0, [nameOf({ id: idOf(ADA) })]])

      expect(await tab.signIn(login())).toBeNull()
      await exchange(tab)
      isFirst(tab)
      expect(world.rows('SELECT p.username, r.stage FROM records r JOIN players p ON p.id = r.player_id ORDER BY stage')).toEqual([{ username: 'ada', stage: '1-2' }, { username: 'grace', stage: '1-3' }])
      expect(world.rows('SELECT state FROM games')).toEqual([{ state: B }])
      expect(await tab.signOut()).toBeNull()
      expect(keysOf(tab)).toEqual([])
    })
    it('two can take turns without signing out, and each gets his own again', async () => {
      const tab = await left()
      expect(await tab.signIn(login(GRACE))).toBeNull()
      await saved(tab)
      over()
      tab.saveGame('1-1', C, 3000)
      await ended(tab)
      expect(await tab.signIn(login())).toBeNull()
      await exchange(tab)
      isFirst(tab)
      over()
      tab.finishGame('1-4', { elapsed: MINUTE, clean: false, hints: 1 })
      await ended(tab)
      expect(await tab.signIn(login(GRACE))).toBeNull()
      await saved(tab)
      expect([tab.loadGame('1-1')?.state, tab.session.records.size, tab.session.settings.large]).toEqual([C, 0, false])
    })
    it('a question that is still open is asked when its player is back', async () => {
      const far = await signedIn(), tab = await signedIn()
      far.saveGame('1-1', C, 1000)
      await exchange(far)
      tab.saveGame('1-1', B, 2000)
      tab.hear('online')
      await until(() => expect(tab.session.conflicts).toHaveLength(1))
      over()
      await ended(tab)
      expect(await tab.signIn(login(GRACE))).toBeNull()
      await saved(tab)
      expect(tab.session.conflicts).toEqual([])
      expect(await tab.signIn(login())).toBeNull()
      await until(() => expect(tab.session.conflicts).toMatchObject([{ here: { state: B }, other: { state: C } }]))
    })
    it('nothing stays when the account has everything', async () => {
      const tab = await signedIn()
      tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
      tab.saveGame('1-2', A, 1000)
      await exchange(tab)
      over()
      tab.saveGame('1-2', A, 9000) // only its clock has gone on
      await ended(tab)
      expect(await tab.signIn(login(GRACE))).toBeNull()
      await saved(tab)
      expect(keysOf(tab)).toEqual([nameOf({ id: idOf(GRACE) }), 'ag-sudoku:v1:who'].sort())
    })
    it('nothing of an account that was erased comes back or stays, though its player is the same', async () => {
      const tab = await left(), before = idOf(ADA), phone = await signedIn()
      expect(await phone.erase()).toBeNull()
      expect(await tab.signIn(login())).toBeNull()
      await saved(tab)
      expect([tab.session.records.size, tab.session.games.size, idOf(ADA) === before]).toEqual([0, 0, false])
      expect(keysOf(tab)).toEqual([nameOf({ id: idOf(ADA) }), 'ag-sudoku:v1:who'].sort())
    })
  })
  it('is deleted there and here', async () => {
    const tab = await signedIn()
    tab.finishGame('1-1', { elapsed: MINUTE, clean: true, hints: 0 })
    await saved(tab)
    expect(await tab.erase()).toBeNull()
    expect(tab.session.player).toBeNull()
    expect(tab.session.records.size).toBe(0)
    expect(world.rows('SELECT * FROM players')).toEqual([])
    const offline = await signedIn()
    offline.line(false)
    expect(await offline.erase()).toBe('offline')
    expect(offline.session.player).not.toBeNull()
  })
})

describe('what the pages keep beside the progress', () => {
  const BESIDE = ['ag-sudoku:own', 'ag-sudoku:hand', 'ag-sudoku:view', 'ag-sudoku:told'], OTHERS = ['ag-sudoku:locale', 'theme']
  const played = (tab: ReturnType<typeof openTab>) => { for (const key of [...BESIDE, ...OTHERS]) tab.shelf.setItem(key, 'x') }
  const kept = (tab: ReturnType<typeof openTab>) => [...BESIDE, ...OTHERS].filter(key => tab.shelf.getItem(key) !== null)

  it('goes with the data of a guest', async () => {
    const tab = openTab()
    played(tab)
    expect(await tab.erase()).toBeNull()
    expect(kept(tab)).toEqual(OTHERS)
  })
  it('goes with a player who signs out or deletes his data, and not when he signs in or cannot be signed out', async () => {
    const world = await openWorld({ now: () => Date.now() }), tab = openTab({ at: world.browser() })
    for (const leave of [tab.signOut, tab.erase]) {
      await tab.start()
      played(tab)
      expect(await tab.signIn(login())).toBeNull()
      await saved(tab)
      tab.line(false)
      expect(await leave()).toBe('offline')
      expect(kept(tab)).toEqual([...BESIDE, ...OTHERS])
      tab.line(true)
      expect(await leave()).toBeNull()
      expect(kept(tab)).toEqual(OTHERS)
    }
    await world.close()
  })
  it('does no harm where storage is forbidden', async () => {
    const tab = createSession({ shelf: () => { throw new Error('forbidden') } })
    tab.saveGame('1-1', A, 1000)
    expect(await tab.erase()).toBeNull()
    expect(tab.session.games.size).toBe(0)
  })
})

describe('the great board', () => {
  it('is a valid board, made from its seed, with one sign for each stage', () => {
    expect(encode(GREAT)).toBe(encode(fill(GREAT_SHAPE, rng(GREAT_SEED))))
    expect(GREAT.every(digit => digit >= 1 && digit <= GREAT_SHAPE.n)).toBe(true)
    expect(conflictsOf(GREAT_SHAPE, GREAT).size).toBe(0)
    const ids = Array.from({ length: LEVEL_COUNT * STAGE_COUNT }, (_, i) => stageId(Math.floor(i / STAGE_COUNT) + 1, i % STAGE_COUNT + 1))
    expect(ids.map(greatCell)).toEqual(ids.map((_, i) => i))
    expect(ids.map(greatSign).join('')).toBe(encode(GREAT))
    expect([greatSign('d-2026-12-27-5'), greatCell('d-2026-12-27-5')]).toEqual(['', -1])
  })
})
