/** The boards of the days on the pages: which one stands there and why, the ways through the archive, and what comes after a board. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { decode } from '../../src/engine/codec.ts'
import { SHAPES } from '../../src/engine/shape.ts'
import { newGame, write } from '../../src/game/game.ts'
import { joinRun, newRun } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { USUAL } from '../../src/game/skill.ts'
import { parTime } from '../../src/game/score.ts'
import { parse, wayOf } from '../../src/ui/app/router.ts'

const drawer = new Map<string, string>()
beforeEach(() => {
  drawer.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => drawer.get(key) ?? null, setItem: (key: string, value: string) => { drawer.set(key, value) }, removeItem: (key: string) => { drawer.delete(key) } })
})
afterAll(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const noon = (date: string) => new Date(`${date}T12:00:00`).getTime()
/** A finished board of a day, at par and without help. */
const done = (date: string, rung: number, more: object = {}) => ({ stage: `d-${date}-${rung}`, first: noon(date), best: parTime(USUAL[rung - 1]!.effort), clean: true, plays: 1, hints: 0, ...more })
/** One under way, with so many of the digits written. What stands on it makes no difference here. */
function begun(date: string, rung: number, at = noon(date)) {
  const { grid } = decode('4.......2.9.4...5...6...7...5.9.3.......7.......85..4.7.....6...3...9.8...2.....1')!, stage = `d-${date}-${rung}`
  return { stage, state: joinRun(pack(write(newGame({ stage, shape: SHAPES['9'], givens: grid, solution: grid }), [1], 5)), newRun('classic')), elapsed: 60_000, at }
}
/** The pages in a browser on this day, which holds this progress. */
async function start(today: string, { records = [] as object[], games = [] as object[], settings = null as object | null } = {}) {
  vi.useFakeTimers({ now: noon(today), toFake: ['Date'] })
  drawer.set('ag-sudoku:v1:guest', JSON.stringify({ records, games, settings: settings && { value: settings, at: 1 } }))
  return again()
}
/** The same browser, and the page is opened anew. */
async function again() {
  vi.resetModules()
  const [session, rung, days, ahead, naming, names, i18n] = await Promise.all([import('../../src/ui/app/session.ts'), import('../../src/ui/level/rung.ts'), import('../../src/ui/level/days.ts'), import('../../src/ui/play/ahead.ts'), import('../../src/ui/play/naming.ts'), import('../../src/ui/account/names.ts'), import('../../src/i18n/index.ts')])
  return { ...session, ...rung, ...days, ...ahead, ...naming, ...names, ...i18n }
}
/** So many days from the first one on, each with the board that somebody quick would have had. */
const week = (count: number) => Array.from({ length: count }, (_, i) => done(`2026-12-${21 + i}`, Math.min(6, 1 + i)))

describe('the board of a day on its page', () => {
  it('is the first one for a newcomer, and from then on the one that fits', async () => {
    const { useRungs } = await start('2026-12-27'), { shownOn } = useRungs()
    expect(shownOn('2026-12-27')).toEqual({ id: 'd-2026-12-27-1', rung: 1, why: 'days.start' })
    const later = await start('2026-12-27', { records: week(6) }), { rung } = later.session.fit
    expect(rung).toBeGreaterThan(1)
    expect(later.useRungs().shownOn('2026-12-27')).toEqual({ id: `d-2026-12-27-${rung}`, rung, why: 'days.fits' })
  })
  it('says in its own word that the player has chosen it, for the day or for all of them, and has the first word again when he comes back to it', async () => {
    const { useRungs, session } = await start('2026-12-27', { records: week(6) }), { shownOn, turn } = useRungs(), { rung } = session.fit
    turn('2026-12-27', 1)
    expect(shownOn('2026-12-27')).toMatchObject({ rung: rung + 1, why: 'days.chosen' })
    // Every other day keeps the one that fits.
    expect(shownOn('2027-01-03')).toMatchObject({ rung, why: 'days.fits' })
    turn('2026-12-27', -1)
    expect(shownOn('2026-12-27')).toMatchObject({ rung, why: 'days.fits' })
    const fixed = await start('2026-12-27', { records: week(6), settings: { daily: 9 } }), rungs = fixed.useRungs()
    expect(rungs.shownOn('2026-12-27')).toMatchObject({ rung: 9, why: 'days.fixed' })
    rungs.turn('2026-12-27', -1)
    expect(rungs.shownOn('2026-12-27')).toMatchObject({ rung: 8, why: 'days.chosen' })
  })
  it('leads from a board that he has begun or finished to the others of that day, and back to it', async () => {
    const { useRungs, rungFor } = await start('2026-12-27', { records: [done('2026-12-25', 4)], games: [begun('2026-12-26', 3)] }), { shownOn, turn } = useRungs()
    expect([shownOn('2026-12-25'), shownOn('2026-12-26')]).toEqual([{ id: 'd-2026-12-25-4', rung: 4, why: 'days.done' }, { id: 'd-2026-12-26-3', rung: 3, why: 'days.begun' }])
    for (const date of ['2026-12-25', '2026-12-26']) { turn(date, 1); turn(date, 1) }
    expect([shownOn('2026-12-25'), shownOn('2026-12-26')]).toMatchObject([{ rung: 6, why: 'days.chosen' }, { rung: 5, why: 'days.chosen' }])
    turn('2026-12-26', -1); turn('2026-12-26', -1)
    expect(shownOn('2026-12-26')).toMatchObject({ rung: 3, why: 'days.begun' })
    // The day itself stays with his board, and so does the page when it is opened anew.
    expect(rungFor('2026-12-25')).toMatchObject({ rung: 4, why: 'finished' })
    expect(useRungs().shownOn('2026-12-25').rung).toBe(4)
  })
  it('is as hard as the one that he looked for beside his very first board', async () => {
    const { useRungs, offerOf, session } = await start('2026-12-27', { records: [done('2026-12-27', 1)] }), { shownOn, turn } = useRungs()
    expect([session.fit.start, offerOf('2026-12-26').rung]).toEqual([true, 1])
    for (let i = 0; i < 4; i++) turn('2026-12-27', 1)
    expect([shownOn('2026-12-27'), shownOn('2026-12-26')]).toMatchObject([{ rung: 5, why: 'days.chosen' }, { rung: 5, why: 'days.chosen' }])
    expect(offerOf('2026-12-26').id).toBe('d-2026-12-26-5')
  })
  it('ends at the first and at the last of the twelve, however often he asks', async () => {
    const { useRungs } = await start('2026-12-27', { records: [done('2026-12-25', 11)] }), { shownOn, turn } = useRungs()
    for (const date of ['2026-12-25', '2026-12-27']) for (let i = 0; i < 20; i++) turn(date, 1)
    expect([shownOn('2026-12-25').rung, shownOn('2026-12-27').rung]).toEqual([12, 12])
    for (const date of ['2026-12-25', '2026-12-27']) for (let i = 0; i < 20; i++) turn(date, -1)
    expect([shownOn('2026-12-25').rung, shownOn('2026-12-27').rung]).toEqual([1, 1])
  })
})

describe('another level than the last time', () => {
  /** Two boards without help, so that the third day offers a harder one. */
  const story = { records: week(2) }
  it('is told on one visit of the page, and never again as long as it is the same', async () => {
    const { useMoved, session, rungFor } = await start('2026-12-23', story), { rung, moved } = session.fit
    expect(rungFor('2026-12-23').moved).toBeGreaterThan(0)
    // Another day stands under the needle: he has not seen it, so it is told later.
    let seen = false
    expect(useMoved(() => seen).value).toBe(session.fit.moved)
    expect(drawer.has('ag-sudoku:told')).toBe(false)
    seen = true
    expect(useMoved(() => seen).value).toBe(session.fit.moved)
    expect(drawer.get('ag-sudoku:told')).toBe(String(rung))
    expect((await again()).useMoved(() => true).value).toBe(0)
    // On the days after that he only looks. His level is still higher than on the last day on which he played, but that is no news.
    for (const date of ['2026-12-24', '2026-12-27']) {
      vi.setSystemTime(noon(date))
      const later = await again()
      expect(later.session.fit).toMatchObject({ rung, moved })
      expect(later.useMoved(() => true).value).toBe(0)
    }
  })
  it('is told of the next one, up and down', async () => {
    drawer.set('ag-sudoku:told', '2')
    const { useMoved, session } = await start('2026-12-24', { records: week(3) })
    expect(session.fit.rung).toBeGreaterThan(3)
    expect(useMoved(() => true).value).toBe(session.fit.moved)
    const hard = { best: 6_000_000, clean: false, hints: 9 }, down = await start('2026-12-27', { records: [...week(4).map(one => ({ ...one, best: 200_000 })), done('2026-12-25', 8, hard), done('2026-12-26', 8, hard)] })
    expect(down.session.fit.moved).toBeLessThan(0)
    expect(down.useMoved(() => true).value).toBe(down.session.fit.moved)
    expect(drawer.get('ag-sudoku:told')).toBe(String(down.session.fit.rung))
  })
  it('is not told when it is not true of the board that he had last, because he had chosen that himself', async () => {
    for (const last of [{ records: [done('2026-12-27', 8)] }, { records: [done('2026-12-27', 1)], games: [begun('2026-12-27', 9, noon('2026-12-27') + 1)] }]) {
      const { useMoved, session } = await start('2026-12-28', last), { rung, moved } = session.fit
      expect(moved).toBeGreaterThan(0)
      expect(rung).toBeLessThan(8)
      expect(useMoved(() => true).value).toBe(0)
    }
    expect(drawer.has('ag-sudoku:told')).toBe(false)
  })
  it('is not told where the player has chosen for himself, and not of a newcomer', async () => {
    expect((await start('2026-12-23', { ...story, settings: { daily: 7 } })).useMoved(() => true).value).toBe(0)
    const chosen = await start('2026-12-23', story)
    chosen.changeRung('2026-12-23', 1)
    expect(chosen.useMoved(() => true).value).toBe(0)
    expect((await start('2026-12-23')).useMoved(() => true).value).toBe(0)
    expect(drawer.has('ag-sudoku:told')).toBe(false)
  })
  it('has words for both ways, and none of them blames anybody', async () => {
    const { t, setLocale } = await start('2026-12-23')
    expect([t('days.up', { n: 1 }), t('days.up', { n: 2 }), t('days.down')]).toEqual(['one level up', '2 levels up', 'a little easier today'])
    for (const locale of ['zh', 'ko'] as const) { setLocale(locale); expect(t('days.up', { n: 2 })).toContain('2'); expect(t('days.down')).not.toMatch(/降|退|내려|떨어/) }
  })
})

describe('the archive', () => {
  it('shows each day by what he has done on it, on whatever board', async () => {
    const { stateOfDay, isOpenDay } = await start('2026-12-27', { records: [done('2026-12-21', 2, { clean: false }), done('2026-12-22', 7), done('2026-12-23', 3, { clean: false }), done('2026-12-23', 4)], games: [begun('2026-12-23', 5), begun('2026-12-24', 1)] })
    expect(['21', '22', '23', '24', '25'].map(day => stateOfDay(`2026-12-${day}`))).toEqual(['done', 'clean', 'clean', 'started', 'open'])
    expect(['2026-12-20', '2026-12-21', '2026-12-27', '2026-12-28'].map(isOpenDay)).toEqual([false, true, true, false])
  })
  it('knows the last day that was not played before any other', async () => {
    const { leftBefore } = await start('2026-12-27', { records: ['22', '25', '26'].map(day => done(`2026-12-${day}`, 1)) })
    expect(['27', '26', '24', '23', '22', '21'].map(day => leftBefore(`2026-12-${day}`))).toEqual(['2026-12-24', '2026-12-24', '2026-12-23', '2026-12-21', '2026-12-21', null])
  })
  it('stays open by a clock that is wrong', async () => {
    const { session, isOpenDay, useRungs } = await start('1999-01-01')
    expect([session.archive.last, isOpenDay('2026-12-21')]).toEqual(['2026-12-21', true])
    expect(useRungs().shownOn('2026-12-21').id).toBe('d-2026-12-21-1')
  })
})

describe('a board that did not come', () => {
  it('is asked for again when the network is back, some times and further and further apart, until it is there or the page is left', async () => {
    vi.resetModules()
    vi.useFakeTimers()
    const [{ offline }, { useAgain }, { effectScope, nextTick }] = await Promise.all([import('../../src/ui/app/offline.ts'), import('../../src/ui/level/again.ts'), import('vue')])
    /** A page whose board comes with the try of this number. */
    async function page(needs: number) {
      offline.value = true
      const asked = { tries: 0 }, scope = effectScope()
      scope.run(() => { useAgain(() => asked.tries < needs, async () => { asked.tries++ }) })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(asked.tries).toBe(0)
      offline.value = false
      await nextTick()
      expect(asked.tries).toBe(1)
      return { asked, scope }
    }
    const { asked } = await page(3), tries: number[] = []
    for (const ms of [999, 1, 2999, 1, 600_000]) { await vi.advanceTimersByTimeAsync(ms); tries.push(asked.tries) }
    expect(tries).toEqual([1, 2, 2, 3, 3])
    // Where nothing helps it gives up, and a page that is left asks no more.
    const never = await page(Infinity)
    await vi.advanceTimersByTimeAsync(3_600_000)
    never.scope.stop()
    const left = await page(Infinity)
    left.scope.stop()
    await vi.advanceTimersByTimeAsync(3_600_000)
    expect([never.asked.tries, left.asked.tries]).toEqual([5, 1])
  })
})

describe('what comes after a board of a day', () => {
  it('is today, as long as it was not played, then the last day before this one, then the last one at all', async () => {
    const { dayToPlay } = await start('2026-12-27'), day = (n: number) => `2026-12-${n}`
    const archive = (...played: number[]) => { const all = new Set(played.map(day)); return { first: day(21), last: day(27), days: 7, played: all, unplayed: [27, 26, 25, 24, 23, 22, 21].map(day).find(date => !all.has(date)) ?? null } }
    expect(dayToPlay(day(23), archive(23))).toBe(day(27))
    expect(dayToPlay(day(27), archive(27))).toBe(day(26))
    expect(dayToPlay(day(24), archive(27, 24))).toBe(day(23))
    expect(dayToPlay(day(22), archive(27, 26, 22, 21))).toBe(day(25))
    expect(dayToPlay(day(27), archive(27, 26, 25, 24, 23, 22, 21))).toBeNull()
  })
  it('is the board that fits him on that day', async () => {
    const { offerOf, session } = await start('2026-12-27', { records: week(6) }), { rung } = session.fit
    expect(offerOf('2026-12-27')).toEqual({ id: `d-2026-12-27-${rung}`, date: '2026-12-27', rung })
  })
})

describe('the name of a board of a day', () => {
  it('has the day and how hard it is, and where it could be taken for that of another year, the year', async () => {
    const { namesOf, boardName } = await start('2027-12-27'), names = namesOf('d-2027-12-26-5', SHAPES['9']), old = namesOf('d-2026-12-26-11', SHAPES['12'])
    expect([names.id.value, names.below.value, names.title.value, names.name.value, names.rank.value, names.big, names.size]).toEqual(['26 December', 'Level 5', '26 December, Level 5', 'December 2027', 'Level 5', '26', '9 × 9'])
    expect([old.id.value, old.title.value, old.zone, old.size]).toEqual(['26 December', '26 December 2026, Level 11', 'money', '12 × 12'])
    expect(names.printed.value).toEqual({ id: '26 December 2027', name: 'Level 5', rank: '' })
    expect([boardName('d-2027-12-26-5'), boardName('d-2026-12-26-11'), boardName('7-3')]).toEqual(['Daily board 26 December, Level 5', 'Daily board 26 December 2026, Level 11', '7-3'])
  })
  it('leads back to its day', async () => {
    const { namesOf } = await start('2027-12-27')
    expect(['d-2027-12-27-5', 'd-2027-12-26-5', 'd-2026-12-26-11', '7-3', 'own'].map(slot => namesOf(slot, SHAPES['9']).home)).toEqual(['/daily', '/daily/2027-12-26', '/daily/2026-12-26', '/level/7', '/open'])
  })
})

describe('the addresses of the days', () => {
  it('are those of a board, a day, a month and all months', () => {
    expect(['/play/d-2026-12-27-5', '/play/d-2028-02-29-12'].map(path => parse(path))).toEqual([{ page: 'play', stage: 'd-2026-12-27-5' }, { page: 'play', stage: 'd-2028-02-29-12' }])
    expect(['/daily', '/daily/2027-03', '/daily/2027-03-14', '/daily/months', '/daily/months/2027-03'].map(path => parse(path)))
      .toEqual([{ page: 'daily' }, { page: 'daily', month: '2027-03' }, { page: 'daily', month: '2027-03', day: '2027-03-14' }, { page: 'months' }, { page: 'months', month: '2027-03' }])
  })
  it('are none when the day, the board or the month does not exist', () => {
    for (const path of ['/play/d-2026-02-30-5', '/play/d-2026-12-27', '/play/d-2026-12-27-0', '/play/d-2026-12-27-13', '/play/d-2026-12-27-05', '/play/d-26-12-27-5', '/daily/2026-13', '/daily/2026-02-30', '/daily/2026-12-1', '/daily/months/2026-13', '/daily/months/2026-12/1', '/daily/2026-12/27', '/daily/yesterday'])
      expect(parse(path), path).toEqual({ page: 'missing' })
  })
  it('are one instrument, so between them the ring moves and no page passes', () => {
    const way = (from: string, to: string) => wayOf(parse(from), parse(to))
    expect([way('/daily', '/daily/months'), way('/daily/months/2027-03', '/daily/2027-03'), way('/daily/2027-03', '/daily/2027-02-28')]).toEqual([null, null, null])
    expect([way('/daily/months', '/play/d-2026-12-27-5'), way('/play/d-2026-12-27-5', '/daily'), way('/daily/months', '/lessons'), way('/lessons', '/daily/months')]).toEqual(['deeper', 'back', 'deeper', 'back'])
  })
})
