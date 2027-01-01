import { readFileSync } from 'node:fs'
import { createSSRApp, h, nextTick, watch } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { pathOf, readDay } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { dayId } from '../../src/game/campaign.ts'
import { newRun } from '../../src/game/run.ts'
import { createRankingApi, type Ranking, type RankRow } from '../../src/net/ranking.ts'
import { clock } from '../../src/ui/app/format.ts'
import { clearGame, erase, finishGame, rungFor, session, setSetting } from '../../src/ui/app/session.ts'
import { notice } from '../../src/ui/app/toast.ts'
import RankingPage from '../../src/ui/pages/RankingPage.vue'
import { heard, trouble } from '../../src/ui/ranking/answers.ts'
import { fetchBoards } from '../../src/ui/ranking/boards.ts'
import { keepOnDevice } from '../../src/ui/ranking/device.ts'
import { sendRun, sendWaiting, waiting } from '../../src/ui/ranking/outbox.ts'
import PlayerCard from '../../src/ui/ranking/PlayerCard.vue'
import { sampleCard, sampleRanking, type SampleOptions } from '../../src/ui/ranking/sample.ts'
import { dateIn, keepView, lastView, viewOf, type View } from '../../src/ui/ranking/view.ts'
import { endOf } from '../../src/ui/ranking/words.ts'
import { play, send } from '../../worker/test/play.ts'
import { idOf, openWorld, ORIGIN } from '../../worker/test/world.ts'

/**
 * The world of the page stands before its files are loaded, because its calendar is read then. In the morning yesterday is still open, by the
 * afternoon it is over. Nobody looks at a page that is drawn here, so it asks for nothing by itself, and nothing moves; what follows a moment
 * later comes at once.
 */
const { MORNING, EVENING, kept, wake } = vi.hoisted(() => {
  const times = { MORNING: Date.UTC(2026, 11, 27, 9), EVENING: Date.UTC(2026, 11, 27, 15) }, kept = new Map<string, string>(), sleeping: (() => void)[] = [], now = (then: () => void) => { then(); return 0 }
  vi.useFakeTimers({ toFake: ['Date', 'setInterval'], now: times.MORNING })
  vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text) }, removeItem: (key: string) => { kept.delete(key) } })
  vi.stubGlobal('document', { hidden: true, documentElement: { dataset: {} }, createElement: () => ({}), addEventListener: (_: string, then: () => void) => { sleeping.push(then) } })
  vi.stubGlobal('window', { setTimeout: now, addEventListener: () => {} }); vi.stubGlobal('requestAnimationFrame', now); vi.stubGlobal('cancelAnimationFrame', () => {})
  /** The page is seen again, at another time. */
  return { ...times, kept, wake: (at: number) => { vi.setSystemTime(at); sleeping.forEach(then => then()) } }
})
const TODAY = '2026-12-27', YESTERDAY = '2026-12-26'
const signIn = async (player: { id: string; username: string; displayName: string } | null) => { (session as { player: unknown }).player = player; await nextTick(); for (const view of Object.keys(heard) as View[]) delete heard[view]; trouble.value = null }

/** The way of a call to the server; without one there is no network. The files of the days are always there. */
let line: ((path: string, init: RequestInit) => Promise<Response>) | null = null
beforeAll(async () => {
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const date = /^\/daily\/(.+)\.json$/.exec(path)?.[1]
    if (date) return new Response(readFileSync(new URL(`../../${pathOf(date)}`, import.meta.url)))
    if (!line) throw new TypeError('Failed to fetch')
    return line(path, init)
  })
  for (const date of [TODAY, YESTERDAY]) await fetchBoards(date)
})
afterAll(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
beforeEach(async () => { wake(MORNING); await signIn(null); await erase(); kept.clear() })

const PLAYER = { id: 'sample', username: 'sample', displayName: 'Kestrel' }
/** What a reader finds on the page: the reading, the fields of the choice, the rows with where they lead, what stands in the picture, and the act or the line at the foot. */
async function look(view: View) {
  keepView(view)
  const html = (await renderToString(createSSRApp(RankingPage))).replace(/<!--.*?-->/gs, ''), plain = (text = '') => text.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '\'').replace(/\s+/g, ' ').trim()
  const all = (pattern: RegExp) => Array.from(html.matchAll(new RegExp(pattern, 'g')), match => match.slice(1).map(plain)), one = (pattern: RegExp) => all(pattern)[0]?.join(' ') ?? ''
  return {
    under: one(/<p class="ranking-under"[^>]*>(.*?)<\/p>/), words: one(/<p class="ranking-said"[^>]*>(.*?)<\/p>/), spoken: one(/<section class="ranking-reading"[^>]*><p class="sr-only">(.*?)<\/p>/),
    fields: all(/<button type="button" class="segments-field"[^>]*>(.*?)<\/button>/).map(([field]) => field),
    rows: all(/<a class="ranking-row[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/), notes: all(/<p class="ranking-note">(.*?)<\/p>/).flat(), scale: one(/<div class="ranking-scale">(.*?)<\/div>/),
    ahead: all(/<a class="rank-to"[^>]*?href="([^"]*)" aria-label="([^"]*)"/)[0], next: one(/<small class="rank-next">(.*?)<\/small>/), vessels: Array.from(html.matchAll(/class="gauge-part ink-gauge" style="--share:\s*([\d.]+)/g), match => Number(match[1])), sizes: Array.from(html.matchAll(/<li[^>]*?data-size="(\w+)"/g), match => match[1]),
    act: all(/<a class="ranking-act[^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/)[0] ?? all(/<button class="ranking-act[^>]*>(.*?)<\/button>/)[0], line: one(/<p class="ranking-line"[^>]*>(.*?)<\/p>/),
  }
}
/** Somebody is signed in, and this is what the server says about both days. What he has played or set has to stand there before: with it the session looks into its store again, and there he is a guest. */
async function hears(options: SampleOptions, change: (row: RankRow) => RankRow = row => row): Promise<void> {
  await signIn(PLAYER)
  for (const view of ['yesterday', 'day', 'week', 'all'] as const) {
    const value: Ranking = sampleRanking(view === 'yesterday' ? 'day' : view, { now: Date.now(), ...options, ...(dateIn(view) && { day: dateIn(view) }) })
    heard[view] = { value: { ...value, rows: value.rows.map(change) }, at: Date.now() }
  }
}
const finish = (stage: string, hints = 0) => { finishGame(stage, { elapsed: 600_000, clean: !hints, hints }); clearGame(stage) }

describe('the ranking of a day', () => {
  it('stands beside that of yesterday, which goes on until the day has ended everywhere', async () => {
    await hears({ players: 9, me: 3 })
    // The week ends for all at the same moment, by the clock of the player: in London with Sunday, in Seoul on Monday at nine.
    const { day, time } = endOf(Date.UTC(2026, 11, 28))
    expect((await look('day')).fields).toEqual(['Yesterday still open', 'Today 27 Dec', `This week ends ${day} ends ${day} ${time}`, 'All time 144 boards'])
    vi.setSystemTime(EVENING)
    expect((await look('day')).fields[0]).toBe('Yesterday 26 Dec')
  })
  it('says how hard each board was, and in one line that everybody plays at his own level', async () => {
    await hears({ players: 9, me: 3 })
    for (const view of ['day', 'yesterday'] as const) {
      const { value: { rows } } = heard[view]!, page = await look(view)
      expect(page.under).toBe('9 players, each at their own level')
      expect(page.rows.map(([, words]) => words)).toEqual(rows.map(row => expect.stringMatching(new RegExp(`^${row.rank} .* level ${row.rung} \\d+:\\d\\d ${row.score.toLocaleString('en-GB')}(?: [\\d,]+ (?:to rank \\d+|ahead))?$`))))
      expect(page.rows.map(([href]) => href)).toEqual(rows.map(row => (row.me ? '/record' : `/ranking#${row.id}`))); expect(page.act).toBeUndefined()
    }
    // The boards of the campaign are the same for all.
    const all = await look('all'); expect(all.under).toBe('9 players'); expect(JSON.stringify(all.rows)).not.toContain('level')
  })
  it('leads a player who has not played yet from his own row to the board of his level', async () => {
    await hears({ players: 9, me: 0 })
    const { rung } = rungFor(TODAY), page = await look('day'), [href, words] = page.rows.at(-1)!
    expect([href, words]).toEqual([`/play/${dayId(TODAY, rung)}`, `– Kestrel level ${rung} Play`]); expect(page.under).toBe('9 players, each at their own level'); expect(page.rows).toHaveLength(10)
    // As long as yesterday is open, its board counts as well. Then there is nothing to win any more, and no row without a run.
    expect((await look('yesterday')).rows.at(-1)![0]).toBe(`/play/${dayId(YESTERDAY, rungFor(YESTERDAY).rung)}`)
    vi.setSystemTime(EVENING)
    expect((await look('yesterday')).rows).toHaveLength(9); expect((await look('day')).rows).toHaveLength(10)
  })
  it('does not invite him to a board that he has finished already', async () => {
    finish(dayId(TODAY, 4))
    await hears({ players: 9, me: 0 })
    const page = await look('day'); expect(page.rows.at(-1)).toEqual(['/record', '– Kestrel level 4 0'])
    // He has played it as a guest, or its run is still on its way.
    expect(page.line).toBe('Boards you finish from now on count.')
    expect((await look('yesterday')).line).toBe('')
  })
  it('says a thing once: what counts from now on stands in the picture of a ranking without anybody, and not at the foot as well', async () => {
    finish(dayId(TODAY, 1)); finish(dayId(YESTERDAY, 1))
    await hears({ players: 0, me: 0 })
    expect(await look('day')).toMatchObject({ notes: ['Nobody is ranked today yet. Boards you finish from now on count.'], line: '', act: undefined })
    expect(await look('yesterday')).toMatchObject({ notes: ['Nobody is ranked yet. Boards you finish from now on count.'], line: '', act: undefined })
  })
  it('without anybody invites him to be the first, and says which board that is', async () => {
    setSetting('daily', 7)
    await hears({ players: 0, me: 0 })
    const page = await look('day')
    expect(page).toMatchObject({ act: [`/play/${dayId(TODAY, 7)}`, 'Play today\'s board'], under: 'points, level 7', notes: ['Nobody is ranked today yet.'], rows: [] })
    expect(await look('yesterday')).toMatchObject({ act: [`/play/${dayId(YESTERDAY, 7)}`, 'Play yesterday\'s board'], notes: ['Nobody is ranked yet.'] })
    vi.setSystemTime(EVENING)
    // Nothing can be won any more, so there is no board whose time stands on the scale.
    expect(await look('yesterday')).toMatchObject({ act: undefined, under: 'points', notes: ['Nobody was ranked yesterday.'], line: '' })
  })
  it('of a guest is his first board of the day, and before that the invitation to play one', async () => {
    const { rung } = rungFor(TODAY)
    expect(await look('day')).toMatchObject({ act: [`/play/${dayId(TODAY, rung)}`, 'Play today\'s board'], under: `points, level ${rung}` })
    expect((await look('all')).act).toEqual(['Sign in to compare'])
    vi.setSystemTime(EVENING)
    expect((await look('yesterday')).act).toEqual(['Sign in to compare'])
  })
  it('has the board on which a guest has been yesterday, too', async () => {
    const { givens } = readDay(JSON.parse(readFileSync(new URL(`../../${pathOf(YESTERDAY)}`, import.meta.url), 'utf8')), YESTERDAY).boards[2]!, { shape, grid } = decode(givens)!, solution = solverFor(shape)(grid, { limit: 1 }).solution!, empty = [...grid.keys()].filter(cell => !grid[cell]), stage = dayId(YESTERDAY, 3)
    finish(stage)
    await keepOnDevice({ stage, elapsed: 600_000, run: { ...newRun('strict'), log: empty.map((cell, i) => ({ at: (i + 1) * 5000, cell, digit: solution[cell]! })) } }, MORNING)
    expect(await look('yesterday')).toMatchObject({ under: 'on this device, level 3', act: ['Sign in to compare'], rows: [['/record', expect.stringMatching(/^– You level 3 \d+:\d\d 1,\d{3}$/)]], vessels: [], spoken: expect.stringMatching(/^not ranked yet, 1,\d{3} points, on this device, level 3$/) })
    expect((await look('day')).act![1]).toBe('Play today\'s board')
  })
  it('of today is that of yesterday from midnight on, and nobody has played the new boards yet', async () => {
    await hears({ players: 9, me: 3 })
    const { value } = heard.day!, noon = (day: number) => Date.UTC(2026, 11, day, 11)
    wake(noon(28)); await nextTick()
    expect(heard.yesterday?.value).toBe(value); expect(heard.day).toBeUndefined()
    // After two days in a drawer it is the ranking of neither day.
    heard.day = { value, at: 0 }
    wake(noon(30)); await nextTick()
    expect([heard.yesterday, heard.day]).toEqual([undefined, undefined])
  })
  it('comes from the real server as it stands here: one list for players on three levels, and a run that came late in none', async () => {
    const world = await openWorld(), players = [['Ada', 9, 6000], ['Grace', 2, 5000], ['Kim', 12, 9000]] as const, runs = new Map(players.map(([name, rung, pace]) => [name, play(dayId(TODAY, rung), { pace }).sent])), browsers = await Promise.all(players.map(([name]) => world.join(name)))
    world.clock.now = MORNING
    for (const [i, [name]] of players.entries()) expect(await send(browsers[i]!, runs.get(name)!)).toMatchObject({ best: true, rank: { after: expect.any(Number), of: i + 1 } })
    // Kim plays another board of today, which counts no more, and one of the archive.
    expect(await send(browsers[2]!, play(dayId(TODAY, 1), { pace: 1000 }).sent)).toMatchObject({ best: false }); expect(await send(browsers[2]!, play(dayId('2026-12-22', 1)).sent)).toMatchObject({ late: true, rank: null })
    const api = createRankingApi((url, init = {}) => browsers[0]!.send(String(url), { method: init.method ?? 'GET' }, {}), () => world.clock.now), [day, before] = [await api.ranking('day', TODAY), await api.ranking('day', YESTERDAY)]
    await signIn(PLAYER)
    if (day.ok && before.ok) Object.assign(heard, { day: { value: day.value, at: MORNING }, yesterday: { value: before.value, at: MORNING } })
    const page = await look('day'), rows = page.rows.map(([, words]) => /^(\d) (\w+) level (\d+) ([\d:]+) ([\d,]+)(?: [\d,]+ (?:to rank \d|ahead))?$/.exec(words!)!.slice(1)), points = rows.map(row => Number(row[4]!.replace(',', '')))
    expect(rows.map(([rank]) => rank)).toEqual(['1', '2', '3']); expect(points).toEqual([...points].sort((a, b) => b - a)); expect(page.under).toBe('3 players, each at their own level')
    for (const [name, rung] of players) expect(rows.find(row => row[1] === name)!.slice(2, 4)).toEqual([String(rung), clock(runs.get(name)!.elapsed)])
    // Nobody has played yesterday, and there is still time.
    expect(await look('yesterday')).toMatchObject({ notes: ['Nobody is ranked yet.'], act: [expect.stringContaining(`/play/d-${YESTERDAY}-`), 'Play yesterday\'s board'] })
    await world.close()
  })
  it('says why when it cannot be had', async () => {
    await signIn(PLAYER); trouble.value = 'offline'
    expect(await look('day')).toMatchObject({ words: 'No connection. The ranking comes back by itself.', act: undefined, rows: [] })
  })
})

describe('the ranking of all time and of a week', () => {
  it('tells a player without a rank that one board is enough, and his row leads there', async () => {
    await hears({ players: 9, me: 0 })
    expect(session.next).toBeTruthy()
    for (const view of ['all', 'week'] as const) {
      const page = await look(view)
      expect(page.under, view).toBe('Finish one board to be ranked'); expect(page.spoken, view).toContain('Finish one board to be ranked')
      expect(page.rows.at(-1), view).toEqual([`/play/${session.next}`, `– Kestrel ${session.next} Play`]); expect(page.ahead, view).toBeUndefined()
    }
    // Without anybody the same board stands at the foot.
    await hears({ players: 0, me: 0 })
    expect(await look('all')).toMatchObject({ act: [`/play/${session.next}`, 'Play'], under: 'Finish one board to be ranked', rows: [], vessels: [0] })
  })
  it('leads from the distance to the next rank to the player who has it, and the first has nobody before him', async () => {
    await hears({ players: 9, me: 5 })
    const { value: { rows } } = heard.all!, second = rows[3]!, mine = rows[4]!
    const [href, words] = (await look('all')).ahead!
    expect(href).toBe(`/ranking#${second.id}`); expect(words).toBe(`${(second.score - mine.score).toLocaleString('en-GB')} to rank 4, ${second.name}`)
    await hears({ players: 9, me: 1 })
    const first = await look('all'), [best, other] = heard.all!.value.rows
    expect(first.ahead).toBeUndefined(); expect(first.next).toBe(`${(best!.score - other!.score).toLocaleString('en-GB')} ahead`)
  })
  it('fills the digits of each rank by the score beside that of the first, and has no other drawing', async () => {
    await hears({ players: 9, me: 3 })
    for (const view of ['all', 'week', 'day'] as const) {
      const rows = heard[view]!.value.rows.filter(row => row.boards), { vessels, sizes } = await look(view)
      expect(rows.length, view).toBeGreaterThan(3); expect(vessels, view).toHaveLength(rows.length); expect(vessels[0], view).toBe(1); expect(sizes, view).toEqual(['lead', 'next', 'next'])
      rows.forEach((row, i) => { if (i) { expect(vessels[i]!, view).toBeLessThan(0.95); expect(vessels[i]!, view).toBeLessThanOrEqual(vessels[i - 1]!) } else expect(row.rank).toBe(1) })
    }
    keepView('all')
    expect(await renderToString(createSSRApp(RankingPage))).not.toMatch(/class="(?:tape|trace|scale|rank-field|rank-bar|ranking-number)/)
  })
  it('gives the large places to players with a rank alone, however few they are', async () => {
    await hears({ players: 2, me: 0 })
    expect(await look('all')).toMatchObject({ sizes: ['lead', 'next'], under: 'Finish one board to be ranked' }); expect((await look('all')).rows).toHaveLength(3)
    // Somebody alone has his rank as the large number, and no second one in the list.
    await hears({ players: 1, me: 1 })
    expect(await look('all')).toMatchObject({ sizes: [], under: 'of 1' })
  })
  it('stands players with the same score in the order of the server, each as full as the other', async () => {
    await hears({ players: 4, me: 4 }, row => ({ ...row, score: 500 }))
    expect((await look('all')).vessels).toEqual([1, 1, 1, 1])
  })
})

describe('a player without a name', () => {
  const nameless = (row: RankRow): RankRow => (row.me || row.rank === 2 ? { ...row, name: '' } : row)
  it('is asked for one at the foot, in every view, and reads `You`; the others read a quiet `Player`', async () => {
    await hears({ players: 9, me: 5 }, nameless)
    for (const view of ['all', 'week', 'day'] as const) expect((await look(view)).act, view).toEqual(['Add your name'])
    const { rows } = await look('all')
    expect(rows[1]![1]).toContain('Player'); expect(rows[4]![1]).toContain('You')
    await hears({ players: 9, me: 5 })
    expect((await look('all')).act).toBeUndefined()
  })
  it('is led to his first board before that, when nobody is ranked', async () => {
    await hears({ players: 0, me: 0 }, nameless)
    expect((await look('all')).act).toEqual([`/play/${session.next}`, 'Play'])
  })
})

describe('a run on its way', () => {
  /** Ada plays here, and the real server is there or not. */
  async function join() {
    const world = await openWorld(), at = await world.join('Ada')
    const online = (is: boolean) => { line = is ? (path, { method = 'GET', body }) => at.send(path, { method, ...(body ? { body } : {}) }, { Origin: ORIGIN, 'Content-Type': 'application/json' }) : null }
    world.clock.now = MORNING; online(true)
    return { online, signIn: () => signIn({ id: idOf('Ada'), username: 'ada', displayName: 'Ada' }), later: (now: number) => { world.clock.now = now; wake(now) }, close: async () => { line = null; await world.close() } }
  }
  const finished = (stage: string) => { const { sent: { elapsed }, run } = play(stage); return { stage, elapsed, run } }
  it('makes the page open where it counts: all time, today, or yesterday for whoever has finished after midnight', async () => {
    const { signIn, close } = await join()
    await signIn()
    for (const [stage, view] of [['1-1', 'all'], [dayId(TODAY, 1), 'day'], ['1-2', 'all'], [dayId(YESTERDAY, 1), 'yesterday']] as const) { expect(await sendRun(finished(stage)), stage).toMatchObject({ rank: { after: 1 } }); expect(lastView(), stage).toBe(view) }
    // One of the archive counts in none, so the page stays where it was.
    expect(await sendRun(finished(dayId('2026-12-22', 1)))).toMatchObject({ late: true, rank: null }); expect(lastView()).toBe('yesterday')
    await close()
  })
  it('stands at the foot also for a player who is alone in the ranking: his picture has no words that could say it', async () => {
    await hears({ players: 1, me: 1 })
    expect(await look('all')).toMatchObject({ notes: [], line: '' })
    expect(await sendRun(finished('1-1'))).toBeNull()
    expect(await look('all')).toMatchObject({ notes: [], line: '1 run waits to be sent' })
  })
  it('that has waited too long for a network says so, but not after a board of the archive, and the page stays where it was', async () => {
    const { online, signIn, later, close } = await join(), stages = ['1-3', dayId('2026-12-22', 1), dayId(TODAY, 1)]
    stages.forEach(stage => finish(stage))
    await signIn(); online(false)
    for (const stage of stages) expect(await sendRun(finished(stage))).toBeNull()
    keepView('week'); later(MORNING + 3 * 86_400_000); online(true)
    const said: string[] = [], stop = watch(notice, now => { if (now) said.push(now.text) }, { flush: 'sync' })
    await sendWaiting()
    stop()
    expect(waiting.value).toBe(0); expect(said).toEqual(['The ranking of 27 December is closed. Your board counts for you alone.']); expect(lastView()).toBe('week')
    await close()
  })
})

describe('the card of a player', () => {
  /** What stands on it: the title for ears, the name, the words in the place of the number, the hub, and everything else. */
  async function words(row: RankRow | null, more: object = {}) {
    const html = (await renderToString(createSSRApp({ render: () => h(PlayerCard, { row, card: null, mine: null, mineCard: null, trouble: null, ...more }) }))).replace(/<!--.*?-->/g, ''), plain = (text = '') => text.replace(/<svg.*?<\/svg>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    const one = (pattern: RegExp) => plain(pattern.exec(html)?.[1])
    return { title: one(/<h2[^>]*>(.*?)<\/h2>/), name: one(/<div class="instrument-name[^>]*>(.*?)<\/div>/), said: one(/<div class="instrument-heading">(.*?)<\/div>/), hub: one(/<span class="instrument-hub-word">(.*?)<\/span>/), all: plain(html) }
  }
  it('who is ranked on boards of a day alone says so under his name, and is no page of zeros', async () => {
    const world = await openWorld(), [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    world.clock.now = MORNING
    await send(ada, play(dayId(TODAY, 6)).sent)
    const api = createRankingApi((url, init = {}) => ben.send(String(url), { method: init.method ?? 'GET' }, {}), () => world.clock.now), day = await api.ranking('day', TODAY), leader = day.ok ? day.value.rows[0]! : null, card = await api.player(leader!.id)
    expect(leader).toMatchObject({ name: 'Ada', rank: 1, rung: 6 })
    // He leads the day, and the ranking of the campaign knows nothing of him.
    if (!card.ok) throw new Error(card.code)
    expect(card.value).toMatchObject({ name: 'Ada', me: false, boards: 0, score: 0 })
    const page = await words(card.value, { card: card.value }), line = 'Only ranked on daily boards so far.'
    expect(page).toMatchObject({ title: `Ada, ${line}`, name: 'Ada', said: line, hub: 'Back' }); expect(page.all).not.toMatch(/–|\b0\b|0\.0|points|not finished|Compare/)
    // What is known of her stays true when the network is gone.
    expect(await words(card.value, { card: card.value, trouble: 'offline' })).toEqual(page)
    // With his first board of the campaign it is a card like any other.
    await send(ada, play('1-1').sent)
    world.clock.now += 60_000
    const later = await api.player(leader!.id)
    if (!later.ok) throw new Error(later.code)
    expect(await words(later.value, { card: later.value, mine: later.value })).toMatchObject({ title: 'Ada, Rank 1', name: 'Ada', said: '', hub: 'Compare' })
    await world.close()
  })
  it('says why there is none, and one\'s own, which leads to the record, needs no words', async () => {
    const own = sampleRanking('all', { players: 3, me: 0 }).rows.at(-1)!
    expect(own).toMatchObject({ me: true, boards: 0 }); expect(await words(own)).toMatchObject({ title: 'Kestrel, Rank –', name: 'Kestrel', said: '', hub: 'Record' })
    for (const [trouble, line] of [['not_found', 'This player is not in the ranking any more.'], ['offline', 'No connection. The ranking comes back by itself.'], ['server_error', 'The ranking does not answer.']] as const) expect(await words(null, { trouble }), trouble).toMatchObject({ title: line, name: '', said: line, hub: 'Back' })
    // As long as nothing has come it says nothing.
    expect(await words(null)).toMatchObject({ title: '', said: '', hub: 'Compare' })
  })
  it('leads back before anything else, and says one thing in a line beside the ring', async () => {
    const card = sampleCard('p3')!, html = (await renderToString(createSSRApp({ render: () => h(PlayerCard, { row: card, card, mine: null, mineCard: null, trouble: null }) }))).replace(/<!--.*?-->/g, '')
    expect(html.indexOf('class="player-card-back"')).toBeGreaterThan(0); expect(html.indexOf('class="player-card-back"')).toBeLessThan(html.indexOf('class="instrument"'))
  })
  it('takes the score of a board apart, and names how well it fitted him only where that made a difference', async () => {
    const card = sampleCard('p3')!, [best, ...others] = card.best
    const partsWith = async (fit: number) => {
      const props = { row: card, card: { ...card, best: [{ ...best!, score: { ...best!.score, fit } }, ...others] }, mine: null, mineCard: null, trouble: null }
      return /<div class="player-card-figure">.*?<\/svg><p[^>]*>([^<]*)<\/p>/.exec((await renderToString(createSSRApp({ render: () => h(PlayerCard, props) }))).replace(/<!--.*?-->/g, ''))?.[1]?.replaceAll('\u00a0', ' ')
    }
    const parts = [best!.stage, best!.score.total.toLocaleString('en-GB'), expect.stringMatching(/^\d+:\d\d$/), expect.stringMatching(/ slips?$/), best!.mode]
    expect((await partsWith(1))!.split('   ')).toEqual(parts)
    expect((await partsWith(0.8))!.split('   ')).toEqual([...parts, '× 0.8 level']); expect((await partsWith(1.12))!.split('   ').at(-1)).toBe('× 1.12 level')
  })
})

describe('the view of the page', () => {
  it('is the one of the last visit, but yesterday is another day by tomorrow', () => {
    expect(lastView()).toBe('all')
    for (const view of ['day', 'week', 'all', 'yesterday'] as const) { keepView(view); expect(lastView()).toBe(view) }
    expect(kept.get('ag-sudoku:span')).toBe(YESTERDAY)
    for (const [text, view] of [['2026-12-24', 'day'], ['yesterday', 'all'], ['', 'all'], ['2026-13-01', 'all'], ['2020-01-01', 'all']] as const) { kept.set('ag-sudoku:span', text); expect(lastView(), text).toBe(view) }
  })
  it('is known for every board: where its run counts', () => {
    expect([viewOf('3-6'), viewOf(dayId(TODAY, 5)), viewOf(dayId(YESTERDAY, 12)), viewOf(dayId('2026-12-25', 1)), viewOf(dayId('2026-12-28', 1))]).toEqual(['all', 'day', 'yesterday', undefined, undefined])
  })
})
