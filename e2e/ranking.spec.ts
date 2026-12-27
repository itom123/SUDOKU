import type { Page } from '@playwright/test'
import { STAGES } from '../src/data/boards.ts'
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
/** Who has played as a guest, and how much. */
const RUNS = STAGES.slice(0, 9).map(({ id }, i) => ({ stage: id, score: 900 + 37 * i, strength: 3 + i * 5 % 7, mode: 'classic', hints: 0, slips: i % 2, tempo: 1.1, at: Date.now() - i * 60_000 }))

/** Somebody is signed in, and the ranking has these players. Null: he is a guest who has finished nine boards. */
async function stage(page: Page, options: SampleOptions | null): Promise<void> {
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) }), all = { now: Date.now(), ...options }
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url()), path = pathname.slice(5), card = path === 'player' ? sampleCard(searchParams.get('id')!, all) : null
    if (path === 'me') return route.fulfill(json({ player: options && PLAYER }))
    if (path === 'ranking') return route.fulfill(json(sampleRanking(searchParams.get('span') as Span, all)))
    if (path === 'player') return route.fulfill(card ? json(card) : json({ error: { code: 'not_found' } }, 404))
    return route.fulfill(json(path === 'sync' ? { cursor: 1, records: [], games: [], conflicts: [] } : { ok: true }))
  })
  await page.addInitScript(([player, runs]) => {
    const records = runs.map(({ stage, at }) => ({ stage, first: at, best: 700_000, clean: true, plays: 1 }))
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

const STATES: Record<string, SampleOptions | null> = { 'a guest with nine boards': null, 'a ranking without anybody': { players: 0, me: 0 }, 'one player alone': { players: 1, me: 1, reach: 0.1 }, 'three players': { players: 3, me: 2, reach: 0.3 }, 'three players, and nothing of mine': { players: 3, me: 0, reach: 0.3 }, 'five hundred': { players: 500, me: 312 } }
for (const { value: locale } of LOCALES) for (const [name, options] of Object.entries(STATES))
  test(`${name} in ${locale}`, async ({ page, browserName, isMobile }) => {
    test.slow() // up to a hundred tapes, looked at twelve times
    await speak(page.context(), locale)
    await stage(page, options)
    if (browserName === 'chromium') await watchShifts(page)
    await open(page, '/ranking')
    await expect(page.locator('.ranking-list > li').first()).toBeVisible()
    const choose = async (span: number) => { await page.getByRole('radio').nth(span).click(); await expect(page.locator('.ranking-list')).toHaveAttribute('aria-busy', 'false'); await rest(page) }, faults: string[] = []
    // First what moves by itself, as long as the window keeps its size.
    for (const span of [1, 0, 2]) await choose(span)
    if (browserName === 'chromium') faults.push(...await shiftsOf(page), ...await strangeFontsOf(page))
    // This week looks as all time does.
    for (const span of [2, 0]) { await choose(span); faults.push(...await faultsAt(page, isMobile, `span ${span}`)) }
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

test('in another span every player goes to his place, and the list begins at its top', async ({ page, browserName }) => {
  await stage(page, { players: 23, me: 5 })
  if (browserName === 'chromium') await watchShifts(page)
  await open(page, '/ranking')
  const ranks = () => page.locator('.ranking-list .rank-words > b').allTextContents(), order = Array.from({ length: 23 }, (_, i) => String(i + 1))
  await expect.poll(ranks).toEqual(order)
  await page.locator('.ranking-list').evaluate(list => { list.scrollTop = 400 })
  // The second choice falls into the way of the first one.
  await page.getByRole('radio').nth(1).click()
  await page.getByRole('radio').nth(0).click()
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
  // The answers for all three spans are here, so that each choice moves the rows at once.
  for (const span of [1, 0, 2]) { await page.getByRole('radio').nth(span).click(); await expect(page.locator('.ranking-list')).toHaveAttribute('aria-busy', 'false'); await rest(page) }
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 4000ms !important }' })
  const jumps = await page.evaluate(async () => {
    const choose = (nth: number) => document.querySelectorAll<HTMLElement>('.ranking-spans [role=radio]')[nth]!.click(), frame = () => new Promise(done => requestAnimationFrame(done))
    const seen = () => new Map(Array.from(document.querySelectorAll('.ranking-list > li'), row => [row.querySelector('.rank-name')!.textContent!, row.getBoundingClientRect().top] as const))
    choose(1)
    await new Promise(done => setTimeout(done, 900)); await frame()
    const before = seen()
    choose(2); await frame()
    const after = seen()
    return [...before].filter(([name, top]) => top < innerHeight && after.has(name) && Math.abs(after.get(name)! - top) > 12).map(([name, top]) => `${name}: ${top} -> ${after.get(name)}`)
  })
  expect(jumps).toEqual([])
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
  await page.getByRole('radio').nth(0).click()
  await expect(page.locator('.ranking-list .trace').first()).toBeAttached()
  await page.getByRole('radio').nth(2).click()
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
  await page.getByRole('radio').nth(1).click()
  expect((await left(page))[0]).toBe('week')
  await page.locator('.top-marks button').click()
  await page.locator('.settings-act').click()
  await page.locator('.sheet-foot > button[data-ink]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([null, null])
})
test('a guest who deletes his data leaves nothing of the ranking behind', async ({ page }) => {
  await open(page, '/ranking')
  await page.getByRole('radio').nth(0).click()
  expect((await left(page))[0]).toBe('day')
  await page.locator('.top-marks button').click()
  await page.locator('[data-level=data]').click()
  await page.locator('dialog button.sheet-line').last().click()
  await page.locator('dialog .sheet-foot > button[data-crit]').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([null, null])
})
