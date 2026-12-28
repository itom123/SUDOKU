import type { Page } from '@playwright/test'
import { STAGES } from '../src/data/boards.ts'
import { boardsOf } from '../src/data/days.ts'
import { dayId } from '../src/game/campaign.ts'
import { dayAfter } from '../src/game/records.ts'
import { parTime } from '../src/game/score.ts'
import { LOCALES } from '../src/i18n/index.ts'
import type { Span } from '../src/net/ranking.ts'
import { sampleCard, sampleRanking, type SampleOptions } from '../src/ui/ranking/sample.ts'
import { faultsOf, resizeTo, shiftsOf, strangeFontsOf, watchShifts } from './look.ts'
import { expect, newPlayer, open, signIn, speak, test } from './stand.ts'

// In WebKit a page asks through the service worker, and that would go past the answers that are made up here.
test.use({ serviceWorkers: 'block' })

const PHONES = [[320, 568], [360, 640], [390, 664], [390, 844], [430, 932], [844, 390]] as const
const SCREENS = [[768, 1024], [1024, 768], [1280, 720], [1440, 900]] as const
const PLAYER = { id: 'sample', username: 'sample', displayName: 'Kestrel' }
/** Who has played as a guest, and how much: nine boards of the campaign, and one of today, whose date only the page knows. */
const RUNS = [...STAGES.slice(0, 9).map(({ id }) => id), 'today-5'].map((stage, i) => ({ stage, score: 900 + 37 * i, strength: 3 + i * 5 % 7, mode: 'classic', hints: 0, slips: i % 2, tempo: 1.1, at: Date.now() - i * 60_000, trace: Array.from({ length: 53 }, (_, nth) => [11 * nth, Number(nth === 30)]) }))

/** Somebody whose name is as long as names may be, and who has only played boards of a day: what the server has of him for his card. */
const DAYS_ONLY = { ...sampleCard('p3')!, id: 'days', name: 'Bartholomew Featherstone', rank: 24, score: 0, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape: '0'.repeat(STAGES.length), now: null, last: 0, best: [] }
/** Somebody is signed in, and the ranking has these players. Null: he is a guest who has played. */
async function stage(page: Page, options: SampleOptions | null): Promise<void> {
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) }), all = { now: Date.now(), ...options }
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url()), path = pathname.slice(5), id = searchParams.get('id')!, card = path !== 'player' ? null : id === DAYS_ONLY.id ? DAYS_ONLY : sampleCard(id, all)
    if (path === 'me') return route.fulfill(json({ player: options && PLAYER }))
    if (path === 'ranking') return route.fulfill(json(sampleRanking(searchParams.get('span') as Span, { ...all, ...(searchParams.has('day') && { day: searchParams.get('day')! }) })))
    if (path === 'player') return route.fulfill(card ? json(card) : json({ error: { code: 'not_found' } }, 404))
    return route.fulfill(json(path === 'sync' ? { cursor: 1, records: [], games: [], conflicts: [] } : { ok: true }))
  })
  await page.addInitScript(([player, all]) => {
    const now = new Date(), date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-')
    const runs = all.map(run => ({ ...run, stage: run.stage.replace('today', `d-${date}`) })), records = runs.map(({ stage, at }) => ({ stage, first: at, best: 700_000, clean: true, plays: 1 }))
    if (player) { localStorage.setItem('ag-sudoku:v1:who', JSON.stringify(player)); localStorage.setItem(`ag-sudoku:v1:p${player.id}`, JSON.stringify({ records: [], games: [], settings: null })) }
    else { localStorage.setItem('ag-sudoku:scores', JSON.stringify(runs)); localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null })) }
  }, [options && PLAYER, RUNS] as const)
}
/**
 * What is wrong at each of these sizes. One's own row stands over others when its place is out of sight: they are covered and not overwritten.
 * A long name ends in points, but it is measured whole. The marks on top have tests of their own.
 */
async function faultsAt(page: Page, isMobile: boolean, when: string): Promise<string[]> {
  const faults: string[] = []
  for (const [width, height] of isMobile ? PHONES : SCREENS) {
    await resizeTo(page, width, height)
    await page.evaluate(() => {
      const own = document.querySelector('.ranking-list > [data-me]')?.getBoundingClientRect()
      for (const one of document.querySelectorAll<HTMLElement>('.ranking-list > li:not([data-me])')) { const { top, bottom } = one.getBoundingClientRect(); one.style.visibility = own && top < own.bottom - 1 && bottom > own.top + 1 ? 'hidden' : '' }
    })
    for (const fault of await faultsOf(page, { oneScreen: true })) if (!/ in \.(?:ink-press|top-marks)|stands on .* in \.rank-name/.test(fault)) faults.push(`${when} at ${width} x ${height}: ${fault}`)
  }
  return faults
}
const row = (page: Page, nth: number) => page.locator('.ranking-list a').nth(nth)
/** Waits until nothing moves by itself. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
/** The four fields of the choice, from left to right. */
const VIEWS = ['yesterday', 'day', 'week', 'all'] as const
type View = typeof VIEWS[number]
const field = (page: Page, view: View) => page.getByRole('radio').nth(VIEWS.indexOf(view))
/** Another view, once its ranking is here and stands. */
async function choose(page: Page, view: View): Promise<void> { await field(page, view).click(); await expect(page.locator('.ranking-list')).toHaveAttribute('aria-busy', 'false'); await rest(page) }
/** The date where the player is. */
const dateIn = (page: Page) => page.evaluate(() => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-') })

const STATES: Record<string, SampleOptions | null> = { 'a guest who has played': null, 'a ranking without anybody': { players: 0, me: 0 }, 'one player alone': { players: 1, me: 1, reach: 0.1 }, 'three players': { players: 3, me: 2, reach: 0.3 }, 'three players, and nothing of mine': { players: 3, me: 0, reach: 0.3 }, 'five hundred': { players: 500, me: 312 } }
for (const { value: locale } of LOCALES) for (const [name, options] of Object.entries(STATES))
  test(`${name} in ${locale}`, async ({ page, browserName, isMobile }) => {
    test.slow() // up to a hundred tapes, looked at twelve times
    await speak(page.context(), locale)
    await stage(page, options)
    if (browserName === 'chromium') await watchShifts(page)
    await open(page, '/ranking')
    await expect(page.locator('.ranking-list > li').first()).toBeVisible()
    const faults: string[] = []
    // First what moves by itself, as long as the window keeps its size. What stands on a day is looked at last, because its words are those of no other view.
    for (const view of ['week', 'all', 'yesterday', 'day'] as const) await choose(page, view)
    if (browserName === 'chromium') faults.push(...await shiftsOf(page), ...await strangeFontsOf(page))
    // This week looks as all time does, and yesterday as today.
    for (const view of ['all', 'day'] as const) { await choose(page, view); faults.push(...await faultsAt(page, isMobile, view)) }
    expect(faults).toEqual([])
  })

test('the card of a player and the comparison are whole at every size', async ({ page, isMobile }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking#p3')
  await expect(page.locator('.player-card .modes').first()).toBeAttached()
  const faults: string[] = []
  for (const compared of [false, true]) {
    if (compared) await page.locator('.instrument-hub').click()
    await rest(page)
    faults.push(...await faultsAt(page, isMobile, compared ? 'compared' : 'one player'))
  }
  expect(faults).toEqual([])
})

test('on an upright tablet the small words of a card stand beside its figure, as on every other page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a tablet')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking#p3')
  await expect(page.locator('.player-card .modes').first()).toBeAttached()
  for (const [width, height] of [[768, 1024], [600, 960]] as const) {
    await resizeTo(page, width, height)
    const [figure, left, right] = await page.locator('.player-card').evaluate(card => {
      const range = document.createRange()
      return ['.player-card-figure', '.instrument-twin[data-side=left]', '.instrument-twin[data-side=right]'].map(part => { const at = card.querySelector(part)!; if (part.startsWith('.instrument')) range.selectNodeContents(at); const box = (part.startsWith('.instrument') ? range : at).getBoundingClientRect(); return { left: box.left, right: box.right } })
    }) as [{ left: number; right: number }, { left: number; right: number }, { left: number; right: number }]
    expect([Math.abs(left.right - figure.left), Math.abs(right.left - figure.right)].every(far => far < 1), `${width} x ${height}: ${JSON.stringify([figure, left, right])}`).toBe(true)
  }
})

for (const { value: locale } of LOCALES)
  test(`the card of somebody who is ranked on daily boards alone is whole at every size, and leads back, in ${locale}`, async ({ page, isMobile }) => {
    await speak(page.context(), locale)
    await stage(page, { players: 23, me: 5 })
    await open(page, `/ranking#${DAYS_ONLY.id}`)
    const card = page.locator('.player-card')
    await expect(card.locator('.instrument-name')).toHaveText(DAYS_ONLY.name); await expect(card.locator('.instrument-heading')).not.toBeEmpty()
    // There is no number of the campaign to show: no rank, no slips, no board under the needle.
    for (const part of ['.instrument-big', '.instrument-score', '.modes', '.player-card-figure', '.player-card-side']) await expect(card.locator(part), part).toHaveCount(0)
    await rest(page)
    expect(await faultsAt(page, isMobile, 'daily boards alone')).toEqual([])
    await page.locator('.instrument-hub').click()
    await expect(card).toHaveCount(0); await expect(page).toHaveURL(/\/ranking$/)
  })

test('in another span every player goes to his place, and the list begins at its top', async ({ page, browserName }) => {
  await stage(page, { players: 23, me: 5 })
  if (browserName === 'chromium') await watchShifts(page)
  await open(page, '/ranking')
  const ranks = () => page.locator('.ranking-list .rank-words > b').allTextContents(), order = Array.from({ length: 23 }, (_, i) => String(i + 1))
  await expect.poll(ranks).toEqual(order)
  await page.locator('.ranking-list').evaluate(list => { list.scrollTop = 400 })
  // The second choice falls into the way of the first one, and the third into that of the second.
  for (const view of ['week', 'day', 'yesterday'] as const) await field(page, view).click()
  await expect.poll(ranks).toEqual(order)
  await rest(page)
  expect(await page.locator('.ranking-list').evaluate(list => list.scrollTop)).toBe(0)
  const tops = await page.locator('.ranking-list > li').evaluateAll(all => all.filter(one => !one.hasAttribute('data-me')).map(one => Math.round(one.getBoundingClientRect().top)))
  expect(tops).toEqual([...tops].sort((a, b) => a - b))
  if (browserName === 'chromium') expect(await shiftsOf(page)).toEqual([])
})

test('a second choice takes the rows from where they are, and none of them jumps', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  // The answers for all views are here, so that each choice moves the rows at once.
  for (const view of ['week', 'yesterday', 'day', 'all'] as const) await choose(page, view)
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 4000ms !important }' })
  const jumps = await page.evaluate(async ([first, second]) => {
    const choose = (nth: number) => document.querySelectorAll<HTMLElement>('.ranking-spans [role=radio]')[nth]!.click(), frame = () => new Promise(done => requestAnimationFrame(done))
    const seen = () => new Map(Array.from(document.querySelectorAll('.ranking-list > li'), row => [row.querySelector('.rank-name')!.textContent!, row.getBoundingClientRect().top] as const))
    choose(first)
    await new Promise(done => setTimeout(done, 900)); await frame()
    const before = seen()
    choose(second); await frame()
    const after = seen()
    return [...before].filter(([name, top]) => top < innerHeight && after.has(name) && Math.abs(after.get(name)! - top) > 12).map(([name, top]) => `${name}: ${top} -> ${after.get(name)}`)
  }, [VIEWS.indexOf('week'), VIEWS.indexOf('all')] as const)
  expect(jumps).toEqual([])
})

test('on a day everybody has the board of his own level, and his run is measured by that', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await choose(page, 'day')
  // With the files that the game itself has got, whatever the day is on which this runs.
  const boards = (await boardsOf(await dateIn(page), async name => { const answer = await page.request.get(`/daily/${name}.json`); return answer.ok() ? answer.json() : null }))!
  const runs = await page.locator('.ranking-list > li').evaluateAll(rows => rows.slice(0, 7).map(row => {
    const words = row.querySelector('.rank-who')!.textContent!, [minutes, seconds] = row.querySelector('.rank-aside')!.textContent!.split(':').map(Number), drawing = row.querySelector<SVGElement>('.trace')!
    // The ticks are the third drawing, whatever tone they have: after the dots of the ground and those of par.
    const ticks = Array.from(drawing.children[2]!.getAttribute('d')!.matchAll(/M([\d.]+) /g), match => Number(match[1]))
    return { rung: Number(/level (\d+)$/.exec(words.trim())?.[1]), seconds: minutes! * 60 + seconds!, last: Math.max(...ticks) / Number(drawing.getAttribute('viewBox')!.split(' ')[2]) }
  }))
  expect(new Set(runs.map(run => run.rung)).size).toBeGreaterThan(3)
  for (const { rung, seconds, last } of runs) {
    const { effort, shape, tier } = boards[rung - 1]!, share = seconds / (2 * parTime(effort, { size: Number(shape), tier }) / 1000)
    if (share < 0.98) expect(Math.abs(last - share), `level ${rung}, ${seconds} s`).toBeLessThan(0.01)
  }
})

test('the arrow in one\'s own row has the colour of the mark of the day: both lead to the same board', async ({ page, browserName }) => {
  await stage(page, { players: 3, me: 0 })
  await page.addInitScript(id => localStorage.setItem(`ag-sudoku:v1:p${id}`, JSON.stringify({ records: [], games: [], settings: { value: { daily: 8 }, at: 1 } })), PLAYER.id)
  await open(page, '/ranking')
  await choose(page, 'day')
  await expect(page.locator('.ranking-list > [data-me] a')).toHaveAttribute('href', `/play/${dayId(await dateIn(page), 8)}`)
  const coloursOf = () => page.evaluate(() => { const play = document.querySelector('.rank-play')!; return { arrow: getComputedStyle(play, '::before').borderLeftColor, word: getComputedStyle(play).color, mark: getComputedStyle(document.querySelector('.top-marks-attention')!).backgroundColor } })
  const { arrow, mark } = await coloursOf()
  expect(arrow).toBe(mark)
  if (browserName !== 'chromium') return // only there a test can have the colours of the system
  // On a ground that the system has chosen it is seen as well as the word beside it.
  await page.emulateMedia({ forcedColors: 'active' })
  const forced = await coloursOf()
  expect(forced.arrow).toBe(forced.word); expect(forced.arrow).not.toBe(arrow)
})

test('yesterday stands beside today with a ranking of its own, and is there again after a reload', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  /** The rows out of sight come a moment after the others. */
  const order = async () => { await expect(page.locator('.ranking-list > li')).toHaveCount(23); return page.locator('.ranking-list .rank-name').allTextContents() }
  await choose(page, 'day')
  const today = await order()
  await choose(page, 'yesterday')
  const before = await order()
  expect(before).not.toEqual(today); expect([...before].sort()).toEqual([...today].sort())
  await page.reload()
  await expect(field(page, 'yesterday')).toBeChecked()
  await expect.poll(order).toEqual(before)
  // Somebody's card, and back to the same place.
  await row(page, 1).click()
  await expect(page.locator('.player-card')).toBeVisible()
  await page.goBack()
  await expect(field(page, 'yesterday')).toBeChecked()
  await expect.poll(order).toEqual(before)
})

test('a day without anybody leads the player to his board, as long as a run on it can be ranked', async ({ page }) => {
  const date = new Date().toISOString().slice(0, 10), play = page.locator('.ranking-act'), scale = page.locator('.ranking-scale'), at = (time: string) => page.clock.setFixedTime(new Date(`${date}T${time}:00Z`))
  await at('09:00')
  await stage(page, { players: 0, me: 0 })
  await open(page, '/ranking')
  // In the morning yesterday goes on where the clocks are behind. The scale has the time of the board that waits for the player.
  for (const [view, day] of [['day', date], ['yesterday', dayAfter(date, -1)]] as const) {
    await choose(page, view)
    await expect(play).toHaveAttribute('href', `/play/${dayId(day, 1)}`); await expect(scale).toHaveText(/^0par \d+:\d\d\d+:\d\d$/)
  }
  await expect(field(page, 'yesterday')).toHaveText('Yesterdaystill open')
  // By the afternoon it is over everywhere. Then nobody is sent there, and no board is measured.
  await at('15:00')
  for (const view of ['day', 'yesterday'] as const) await choose(page, view)
  await expect(field(page, 'yesterday')).not.toContainText('open'); await expect(play).toHaveCount(0); await expect(scale).toHaveText('0par2 × par')
  await choose(page, 'day')
  await play.click()
  await expect(page).toHaveURL(new RegExp(`/play/${dayId(date, 1)}$`))
  await page.goBack()
  await expect(field(page, 'day')).toBeChecked()
})

test('the tape of a row bends into the ring of the card, and the way back leads to the row', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await rest(page)
  await page.addStyleTag({ content: ':root { --ag-slow-01: 3000ms !important }' })
  // Measured in the page, in the first frame: the ring sets out from where the row has stood.
  const [stood, begins] = await page.evaluate(async () => {
    const link = document.querySelectorAll<HTMLElement>('.ranking-list a')[2]!, foot = (one: Element) => one.getBoundingClientRect().bottom, stood = foot(link.querySelector('.tape')!)
    link.click()
    await new Promise(done => requestAnimationFrame(done))
    return [stood, foot(document.querySelector('.player-card-bend')!)] as const
  })
  expect(Math.abs(begins - stood)).toBeLessThan(6)
  // A finger has the ring at once.
  const hub = (await page.locator('.instrument-hub').boundingBox())!
  await page.mouse.move(hub.x + hub.width / 2, hub.y + 40); await page.mouse.down()
  await expect(page.locator('.player-card-bend')).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('.player-card[data-compare] .player-card-inner')).toBeAttached()
  await page.goBack()
  await expect(page.locator('.player-card')).toHaveCount(0)
  await expect(row(page, 2)).toBeFocused()
  // Everything stands: nobody has to see it come twice.
  expect(await page.evaluate(() => document.querySelectorAll('.ranking-list [data-arrive]').length)).toBe(0)
})

test('with reduced motion everything stands at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await expect(row(page, 0)).toBeVisible()
  const moves = () => page.evaluate(() => document.getAnimations().length + document.querySelectorAll('.ranking-page [data-arrive], .player-card-bend').length)
  expect(await moves()).toBe(0)
  await field(page, 'day').click()
  await expect(page.locator('.ranking-list .trace').first()).toBeAttached()
  await field(page, 'all').click()
  await row(page, 2).click()
  await expect(page.locator('.player-card')).toBeVisible()
  expect(await page.locator('.player-card-bend').count()).toBe(0)
})

/** What the page remembers of the last visit. */
const left = (page: Page) => page.evaluate(() => ['ag-sudoku:span', 'ag-sudoku:reached'].map(key => localStorage.getItem(key)))
test('whoever signs out leaves nothing of the ranking behind', async ({ page }) => {
  await open(page, '/ranking')
  await signIn(page, newPlayer())
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await field(page, 'week').click()
  expect((await left(page))[0]).toBe('week')
  await page.locator('.top-marks button').click()
  await page.locator('.settings-act').click()
  await page.locator('.sheet-foot > button[data-ink]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([null, null])
})
test('a guest who deletes his data leaves nothing of the ranking behind', async ({ page }) => {
  await open(page, '/ranking')
  await field(page, 'day').click()
  expect((await left(page))[0]).toBe('day')
  await page.locator('.top-marks button').click()
  await page.locator('[data-level=data]').click()
  await page.locator('dialog button.sheet-line').last().click()
  await page.locator('dialog .sheet-foot > button[data-crit]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([null, null])
})
