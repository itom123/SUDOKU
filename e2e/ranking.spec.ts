import type { Page } from '@playwright/test'
import { STAGES } from '../src/data/boards.ts'
import { dayId } from '../src/game/campaign.ts'
import { dayAfter } from '../src/game/records.ts'
import { LOCALES } from '../src/i18n/index.ts'
import type { Span } from '../src/net/ranking.ts'
import { sampleCard, sampleRanking, type SampleOptions } from '../src/ui/ranking/sample.ts'
import { faultsOf, resizeTo, shiftsOf, strangeFontsOf, watchShifts } from './look.ts'
import { expect, newPlayer, open, signIn, speak, test } from './stand.ts'

// In WebKit a page asks through the service worker, and that would go past the answers that are made up here.
test.use({ serviceWorkers: 'block' })

const PHONES = [[320, 568], [360, 640], [390, 664], [390, 844], [430, 932], [844, 390]] as const
const SCREENS = [[768, 1024], [1024, 768], [1280, 720], [1440, 900]] as const
/** Wide windows in which the card has little room under its second number, as when a page is enlarged or a phone lies on its side, and one with a wide column. */
const LOW = [[568, 320], [640, 400], [667, 375], [900, 460], [960, 540], [1024, 600], [1920, 1080]] as const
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
 * The marks on top have tests of their own.
 */
async function faultsAt(page: Page, isMobile: boolean, when: string, sizes: readonly (readonly [number, number])[] = isMobile ? PHONES : SCREENS): Promise<string[]> {
  const faults: string[] = []
  for (const [width, height] of sizes) {
    await resizeTo(page, width, height)
    await page.evaluate(() => {
      const own = document.querySelector('.ranking-list > [data-me]')?.getBoundingClientRect()
      for (const one of document.querySelectorAll<HTMLElement>('.ranking-list > li:not([data-me])')) { const { top, bottom } = one.getBoundingClientRect(); one.style.visibility = own && top < own.bottom - 1 && bottom > own.top + 1 ? 'hidden' : '' }
    })
    for (const fault of await faultsOf(page, { oneScreen: true })) if (!/ in \.(?:ink-press|top-marks)/.test(fault)) faults.push(`${when} at ${width} x ${height}: ${fault}`)
  }
  return faults
}
const row = (page: Page, nth: number) => page.locator('.ranking-list a.ranking-row').nth(nth)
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
    const faults: string[] = [], answers: [number, number][] = [], now = () => page.evaluate(() => performance.now())
    // First what moves by itself, as long as the window keeps its size. What stands on a day is looked at last, because its words are those of no other view.
    for (const view of ['week', 'all', 'yesterday', 'day'] as const) { const from = await now(); await choose(page, view); answers.push([from, await now()]) }
    if (browserName === 'chromium') faults.push(...await shiftsOf(page, answers), ...await strangeFontsOf(page))
    // This week looks as all time does, and yesterday as today.
    for (const view of ['all', 'day'] as const) { await choose(page, view); faults.push(...await faultsAt(page, isMobile, view)) }
    expect(faults).toEqual([])
  })

/** What stands too close on the card: two words under the bar, and what hangs in the columns of a wide window to the marks of the ring. */
const closeOn = (page: Page) => page.evaluate(() => {
  const inkOf = (one: Element) => { const range = document.createRange(); range.selectNodeContents(one); const { left, right, top, bottom } = range.getBoundingClientRect(), box = one.getBoundingClientRect(); return { left: Math.max(left, box.left), right: Math.min(right, box.right), top, bottom } }
  const all = (what: string) => Array.from(document.querySelectorAll(what)).filter(one => one.checkVisibility()), close: string[] = []
  const words = all('.modes-words > span')
  words.slice(1).forEach((word, i) => { const [a, b] = [inkOf(words[i]!), inkOf(word)]; if (Math.abs(a.top - b.top) < 2 && b.left - a.right < 8) close.push(`"${words[i]!.textContent}" and "${word.textContent}": ${Math.round(b.left - a.right)}px`) })
  const marks = Array.from(document.querySelectorAll<SVGPathElement>('.instrument-ring .instrument-mark')).flatMap(path => { const place = path.getScreenCTM()!; return Array.from(path.getAttribute('d')!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g), ([, x, y]) => new DOMPoint(Number(x), Number(y)).matrixTransform(place)) })
  for (const one of all('.player-card-sums .modes-bar, .player-card-sums .modes-name > :not(.sr-only), .player-card-side p > :not(i, .sr-only)')) {
    const { left, right, top, bottom } = one.matches('.modes-bar') ? one.getBoundingClientRect() : inkOf(one), far = Math.min(...marks.map(({ x, y }) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))))
    if (far < 12) close.push(`"${one.textContent}" is ${Math.round(far)}px from a mark`)
  }
  return close
})
for (const id of ['p3', 'p6'])
  test(`the card of a player and the comparison are whole at every size, with ${id === 'p6' ? 'the longest name' : 'somebody who plays now'}`, async ({ page, isMobile }) => {
    await stage(page, { players: 23, me: 5 })
    await open(page, `/ranking#${id}`)
    await expect(page.locator('.player-card .modes').first()).toBeAttached()
    const faults: string[] = []
    for (const compared of [false, true]) {
      if (compared) await page.locator('.instrument-hub').click()
      await rest(page)
      for (const size of [...(isMobile ? PHONES : SCREENS), ...(isMobile ? [] : LOW)]) {
        const when = compared ? 'compared' : 'one player'
        faults.push(...await faultsAt(page, isMobile, when, [size]), ...(await closeOn(page)).map(fault => `${when} at ${size.join(' x ')}: ${fault}`))
      }
    }
    expect(faults).toEqual([])
  })

test('the comparison pushes nothing, and reads no score that does not exist', async ({ page, isMobile }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking#p3')
  await expect(page.locator('.player-card .modes').first()).toBeAttached()
  await rest(page)
  /** The places of what stands under the numbers, and both numbers as the eye reads them, also in the first frame after a press. The second one stands beside a wide ring alone. */
  const look = (press = false) => page.evaluate(async press => {
    if (press) { document.querySelector<HTMLElement>('.instrument-hub')!.click(); await new Promise(done => requestAnimationFrame(done)) }
    const places = ['.player-card-figure > .modes', '.instrument-figure .board-figure', '.player-card-figure > p:last-child', '.instrument-ring > svg'].map(what => { const one = document.querySelector(what); return one?.checkVisibility() ? (({ top, height }) => `${what} ${Math.round(top)} ${Math.round(height)}`)(one.getBoundingClientRect()) : what })
    return { places, reads: Array.from(document.querySelectorAll('.instrument-big .gauge-part .glitch-value > span:last-child'), part => part.textContent).join(''), counts: document.querySelector('.instrument-count .glitch-value > span:last-child')?.textContent ?? '' }
  }, press)
  const alone = await look(), both = await look(true)
  expect(both.reads).toMatch(/^\d+:\d+$/); expect(both.places).toEqual(alone.places)
  await rest(page)
  expect(await look()).toEqual(both)
  expect(await look(true)).toEqual(alone)
  if (isMobile) expect(alone.places.join()).toMatch(/figure \d+ \d+/)
})

test('the way back is the first stop on the card, as it is for the eye', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking#p3')
  await expect(page.locator('.player-card')).toBeVisible()
  expect(await page.locator('.player-card').evaluate(card => { const [first] = card.querySelectorAll('a[href], button, [tabindex="0"]'), { left, top } = first!.getBoundingClientRect(); return [first!.className, left < innerWidth / 8, top < 120, document.elementFromPoint(left + 22, top + 22) === first || first!.contains(document.elementFromPoint(left + 22, top + 22))] })).toEqual(['player-card-back', true, true, true])
  await page.locator('.player-card-back').click()
  await expect(page.locator('.player-card')).toHaveCount(0)
})

test('in every wide window the way back stands over the words of the card, and beside the camera of a phone', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test set the insets')
  const cdp = await page.context().newCDPSession(page), side = isMobile ? 59 : 0
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, topMax: 0, left: side, leftMax: side, right: side, rightMax: side, bottom: 0, bottomMax: 0 } })
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking#p3')
  for (const [width, height] of isMobile ? [[844, 390], [667, 375]] as const : [[1440, 900], [1024, 600], [650, 600]] as const) {
    await resizeTo(page, width, height)
    const [arrow, name] = await page.evaluate(() => ['.player-card-back path', '.instrument-name'].map(part => document.querySelector(part)!.getBoundingClientRect().left))
    expect(name, `${width} x ${height}`).toBeGreaterThanOrEqual(side); expect(Math.abs(arrow! - name!), `${width} x ${height}`).toBeLessThan(1.5)
  }
})

test('what somebody plays now lies on no other word of his card, however low the window is', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await expect(row(page, 0)).toBeVisible()
  await page.evaluate(() => { location.hash = 'p6' })
  await expect(page.locator('.player-card-now')).toBeVisible()
  const faults: string[] = []
  for (const [width, height] of [...LOW, [740, 360], [800, 360], [844, 390], [915, 412], [932, 430]] as const) {
    await resizeTo(page, width, height)
    faults.push(...(await page.evaluate(() => {
      const range = document.createRange(), now = document.querySelector('.player-card-now')!, own = now.getBoundingClientRect(), out: string[] = []
      for (const one of document.querySelectorAll('.player-card :is(.instrument-over, .instrument-name, .instrument-twin, .ink-big, .player-card-side > p > *), .player-card-back svg, .ranking-spans [role=radio]')) {
        if (!one.getClientRects().length) continue
        // A large number is as high as its ink, its box is not.
        range.selectNodeContents(one)
        const { left, right, top, bottom } = one.matches('.ink-big, svg') ? one.getBoundingClientRect() : range.getBoundingClientRect()
        if (Math.min(right, own.right) - Math.max(left, own.left) > 0.5 && Math.min(bottom, own.bottom) - Math.max(top, own.top) > 0.5) out.push(`"${now.textContent}" lies on "${one.textContent!.trim()}"`)
      }
      return out
    })).map(fault => `${width} x ${height}: ${fault}`))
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

test('in another view every player goes to his place, and the list begins at its top', async ({ page, browserName }) => {
  await stage(page, { players: 23, me: 5 })
  if (browserName === 'chromium') await watchShifts(page)
  await open(page, '/ranking')
  const ranks = () => page.locator('.ranking-list .rank-words > b').allTextContents(), order = Array.from({ length: 23 }, (_, i) => String(i + 1))
  await expect.poll(ranks).toEqual(order)
  await page.locator('.ranking-list').evaluate(list => { list.scrollTop = 400 })
  // Three choices, one after the other, as fast as a test can press.
  for (const view of ['week', 'day', 'yesterday'] as const) await field(page, view).click()
  await expect.poll(ranks).toEqual(order)
  await rest(page)
  expect(await page.locator('.ranking-list').evaluate(list => list.scrollTop)).toBe(0)
  const tops = await page.locator('.ranking-list > li').evaluateAll(all => all.filter(one => !one.hasAttribute('data-me')).map(one => Math.round(one.getBoundingClientRect().top)))
  expect(tops).toEqual([...tops].sort((a, b) => a - b))
  if (browserName === 'chromium') expect(await shiftsOf(page)).toEqual([])
})

test('in the first frame of another view everybody stands in his place with rank and score, and one\'s own row alone travels there', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  // The answers for all views are here, so that each choice changes the list at once. And then what moves takes four seconds.
  for (const view of ['week', 'yesterday', 'day', 'all'] as const) await choose(page, view)
  await page.waitForTimeout(400) // two pictures of the list stand 350 ms apart
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 4000ms !important }' })
  for (const view of ['day', 'week', 'yesterday', 'all'] as const) {
    const [before, first, last] = await page.evaluate(async nth => {
      const list = document.querySelector('.ranking-list')!, foot = list.getBoundingClientRect().bottom - 1, frame = () => new Promise(done => requestAnimationFrame(done))
      /** The rows that are seen: one's own, and the others from top to bottom, each with its rank, its name and its score. */
      const seen = () => {
        const all = Array.from(list.children, row => ({ me: row.hasAttribute('data-me'), top: Math.round(row.getBoundingClientRect().top), says: Array.from(row.querySelectorAll('.rank-words > b, .rank-name, .rank-sum > strong'), one => one.textContent).join(' ') })).filter(({ top }) => top < foot)
        return { own: all.find(({ me }) => me)!, others: all.filter(({ me }) => !me).sort((a, b) => a.top - b.top).map(({ top, says }) => `${top}: ${says}`) }
      }
      const before = seen()
      document.querySelectorAll<HTMLElement>('.ranking-spans [role=radio]')[nth]!.click()
      await frame()
      const first = seen(), moves = list.querySelector(':scope > [data-me]')!.getAnimations()
      // Where the way leads. Then it goes on from where it was, so that the next choice falls into it.
      await new Promise(done => setTimeout(done, 900))
      const at = moves.map(({ currentTime }) => currentTime)
      moves.forEach(one => { one.pause(); one.currentTime = 3999 }); await frame()
      const last = seen()
      moves.forEach((one, i) => { one.currentTime = at[i]!; one.play() }); await frame()
      return [before, first, last] as const
    }, VIEWS.indexOf(view))
    expect(first.others, view).toEqual(last.others)
    const ranks = first.others.map(row => Number(/^\d+: (\d+)/.exec(row)![1])); expect(ranks, view).toEqual([...ranks].sort((a, b) => a - b)); expect(ranks[0], view).toBeLessThan(3)
    // One's own row says at once how it stands in this view, and is seen where it was, also when that was in the middle of its way.
    expect(first.own.says, view).toBe(last.own.says); expect(Math.abs(first.own.top - before.own.top), view).toBeLessThanOrEqual(12)
  }
})

test('however fast the views are chosen, the list changes less than three times in a second, and ends with the last choice', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  for (const view of ['week', 'day', 'all'] as const) await choose(page, view)
  const { first, gaps, last } = await page.evaluate(async order => {
    const fields = document.querySelectorAll<HTMLElement>('.ranking-spans [role=radio]'), scores = () => Array.from(document.querySelectorAll('.ranking-list .rank-sum > strong'), one => one.textContent).slice(0, 3).join(), begin = performance.now(), changes: number[] = []
    let says = scores(), presses = 0
    // The moment at which the list has become another one, and not the frame that shows it: on a busy computer a frame comes late, and the one after it does not.
    const eye = new MutationObserver(() => { if (scores() !== says) { says = scores(); changes.push(performance.now() - begin) } })
    eye.observe(document.querySelector('.ranking-list')!, { childList: true, characterData: true, subtree: true })
    for (let now = begin; now - begin < 2400; now = performance.now()) {
      if (now - begin < 1600 && now - begin >= presses * 70) fields[order[presses++ % order.length]!]!.click()
      await new Promise(done => requestAnimationFrame(done))
    }
    eye.disconnect()
    return { first: changes[0]!, gaps: changes.slice(1).map((at, i) => Math.round(at - changes[i]!)), last: order[(presses - 1) % order.length]! }
  }, [VIEWS.indexOf('day'), VIEWS.indexOf('week'), VIEWS.indexOf('all')])
  expect(first).toBeLessThan(150) // the first choice waits for nothing
  // They are 350 ms apart, less the time that the list before took to be made.
  expect(gaps.length).toBeGreaterThan(2); expect(Math.min(...gaps), String(gaps)).toBeGreaterThan(250)
  expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length, String(gaps)).toBeGreaterThan(1000 / 3)
  await expect(page.getByRole('radio').nth(last)).toBeChecked(); await expect(page.locator('.ranking-list')).toHaveAttribute('aria-busy', 'false')
})

test('the digits of each rank are as full as the score beside that of the first player, in every view, and never run empty on the way', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  /** Each row whose ink is not where its score puts it: 73 of the 81 parts of the ground are digit, and a beginning shows at their foot. */
  const faults = () => page.locator('.ranking-list > li').evaluateAll(rows => {
    const all = rows.map(row => ({ ink: Number(getComputedStyle(row.querySelector('.gauge-part')!).getPropertyValue('--share')), score: Number(row.querySelector('.rank-sum > strong')!.textContent!.replace(/\D/g, '')) })), first = Math.max(...all.map(one => one.score))
    return all.filter(({ ink, score }) => Math.abs(ink - (score === first ? 1 : (0.04 + 0.73 * Math.min(0.92, Math.max(0.08, score / first))) / 0.81)) > 0.01)
  })
  for (const view of ['yesterday', 'day', 'week', 'all'] as const) { await choose(page, view); expect(await faults(), view).toEqual([]) }
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 2000ms !important }' })
  const least = await page.evaluate(async order => {
    const seen: number[] = []
    for (const nth of order) {
      document.querySelectorAll<HTMLElement>('.ranking-spans [role=radio]')[nth]!.click()
      await new Promise(done => requestAnimationFrame(done))
      seen.push(...Array.from(document.querySelectorAll('.ranking-list .gauge-part'), one => Number(getComputedStyle(one).getPropertyValue('--share'))))
      await new Promise(done => setTimeout(done, 700))
    }
    return Math.min(...seen)
  }, [VIEWS.indexOf('week'), VIEWS.indexOf('all'), VIEWS.indexOf('week')])
  expect(least).toBeGreaterThan(0)
})

test('the distance to the next rank is a target for a thumb over its words, and leads to the player who has it', async ({ page, isMobile }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  const way = page.locator('a.rank-to')
  for (const [width, height] of isMobile ? PHONES : SCREENS) {
    await resizeTo(page, width, height)
    const target = (await way.boundingBox())!, words = (await page.locator('.rank-next').boundingBox())!, name = `${width} x ${height}`
    expect(target.width, name).toBeGreaterThanOrEqual(44); expect(target.height, name).toBeGreaterThanOrEqual(43.5)
    expect(words.x, name).toBeGreaterThanOrEqual(target.x); expect(words.x + words.width, name).toBeLessThanOrEqual(target.x + target.width)
  }
  const name = await row(page, 3).locator('.rank-name').textContent()
  await way.click()
  await expect(page.locator('.player-card .instrument-name')).toHaveText(name!)
})

test('one\'s own row among the first three keeps its place there, and covers nobody', async ({ page }) => {
  await stage(page, { players: 23, me: 2 })
  await open(page, '/ranking')
  const own = page.locator('.ranking-list > [data-me]'), third = page.locator('.ranking-list > li').nth(2)
  await expect(own).toHaveAttribute('data-size', 'next')
  const [a, b] = [(await own.boundingBox())!, (await third.boundingBox())!]
  expect(a.y).toBeCloseTo(b.y, 0); expect(a.x + a.width).toBeLessThanOrEqual(b.x + 0.5)
  await expect(page.locator('.ranking-list > li')).toHaveCount(23)
  await page.locator('.ranking-list').evaluate(list => { list.scrollTop = list.scrollHeight })
  await expect(own).not.toBeInViewport()
})

test('whoever has no rank yet is told that one board is enough, and his row leads there', async ({ page }) => {
  await stage(page, { players: 23, me: 0 })
  await open(page, '/ranking')
  await expect(page.locator('.ranking-under')).toHaveText('Finish one board to be ranked')
  await page.locator('.ranking-list > [data-me] a').click()
  await expect(page).toHaveURL(/\/play\/1-1$/)
})

for (const view of ['all', 'day'] as const)
  test(`the row with the focus is never covered by one's own, whichever way the keys lead: ${view}`, async ({ page, browserName, isMobile }) => {
    test.slow() // every key is pressed for itself
    // One's own row waits at the foot for the first half of the players, and at the top for the others.
    await stage(page, { players: 23, me: 12 })
    await open(page, '/ranking')
    await choose(page, view)
    const covered: string[] = []
    for (const [width, height] of !isMobile ? [[1440, 900]] as const : view === 'all' ? [[390, 844], [844, 390], [568, 320]] as const : [[844, 390]] as const) {
      await resizeTo(page, width, height)
      await expect(page.locator('.ranking-list > li')).toHaveCount(23)
      // Safari goes from link to link with Tab only for those who have asked for it. The arrows lead through the list everywhere.
      for (const [key, from] of [['ArrowDown', 'first'], ['ArrowUp', 'last'], ...(browserName === 'chromium' ? [['Tab', 'first'], ['Shift+Tab', 'last']] as const : [])] as const) {
        await page.locator('.ranking-list a')[from]().focus()
        for (let nth = 1; nth < 23; nth++) {
          await page.keyboard.press(key)
          const fault = await page.evaluate(async () => {
            // WebKit scrolls to what has the focus when it draws the next time.
            for (let i = 0; i < 2; i++) await new Promise(done => requestAnimationFrame(done))
            const at = document.activeElement!, list = document.querySelector('.ranking-list')!.getBoundingClientRect(), own = document.querySelector('.ranking-list > [data-me]')!, { top, bottom } = at.getBoundingClientRect(), over = own.getBoundingClientRect()
            if (!at.matches('.ranking-row, .rank-to')) return 'the focus is not on a row'
            if (own.contains(at)) return ''
            const hidden = Math.max(0, Math.min(bottom, over.bottom) - Math.max(top, over.top)) + Math.max(0, list.top - top) + Math.max(0, bottom - list.bottom)
            return hidden > 2 ? `${at.getAttribute('aria-label')?.slice(0, 20)}: ${Math.round(hidden)}px` : ''
          })
          if (fault) covered.push(`${width} x ${height}, ${key}: ${fault}`)
        }
      }
    }
    expect(covered).toEqual([])
  })

test('the digits and the words of a player stand on one middle, inside of his own field', async ({ page, isMobile }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  for (const view of ['all', 'day'] as const) {
    await choose(page, view)
    for (const [width, height] of isMobile ? PHONES : SCREENS) {
      await resizeTo(page, width, height)
      const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.ranking-list > li'), one => {
        const field = one.getBoundingClientRect(), digits = one.querySelector('.gauge')!.getBoundingClientRect(), words = Array.from(one.querySelectorAll('.rank-name, .rank-aside, .rank-sum > strong'), word => word.getBoundingClientRect()).filter(box => box.height)
        return { off: (digits.top + digits.bottom) / 2 - (Math.min(...words.map(box => box.top)) + Math.max(...words.map(box => box.bottom))) / 2, free: Math.min(digits.top - field.top, field.bottom - digits.bottom) }
      }))
      for (const [i, { off, free }] of rows.slice(0, 7).entries()) { expect(Math.abs(off), `${view}, rank ${i + 1} at ${width} x ${height}`).toBeLessThanOrEqual(1.5); expect(free, `${view}, rank ${i + 1} at ${width} x ${height}`).toBeGreaterThanOrEqual(4) }
    }
  }
})

test('on a day everybody has the board of his own level, and the row says which one and how long it took', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await choose(page, 'day')
  const sent = sampleRanking('day', { players: 23, me: 5, day: await dateIn(page) }).rows.slice(0, 7).map(({ rung, trace }) => ({ rung, seconds: trace!.at(-1)![0] }))
  const runs = await page.locator('.ranking-list > li').evaluateAll(rows => rows.slice(0, 7).map(row => {
    const [, rung, clock] = /level\s(\d+)\s+([\d:]+)$/.exec(row.querySelector('.rank-aside')!.textContent!.trim()) ?? [], time = (clock ?? '').split(':').map(Number)
    return { rung: Number(rung), seconds: time.reduce((all, part) => all * 60 + part, 0) }
  }))
  expect(new Set(runs.map(run => run.rung)).size).toBeGreaterThan(3); expect(runs).toEqual(sent)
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
  const date = new Date().toISOString().slice(0, 10), play = page.locator('.ranking-act'), at = (time: string) => page.clock.setFixedTime(new Date(`${date}T${time}:00Z`))
  await at('09:00')
  await stage(page, { players: 0, me: 0 })
  await open(page, '/ranking')
  // In the morning yesterday goes on where the clocks are behind.
  for (const [view, day] of [['day', date], ['yesterday', dayAfter(date, -1)]] as const) {
    await choose(page, view)
    await expect(play).toHaveAttribute('href', `/play/${dayId(day, 1)}`)
  }
  await expect(field(page, 'yesterday')).toHaveText('Yesterdaystill open')
  // By the afternoon it is over everywhere. Then nobody is sent there.
  await at('15:00')
  for (const view of ['day', 'yesterday'] as const) await choose(page, view)
  await expect(field(page, 'yesterday')).not.toContainText('open'); await expect(play).toHaveCount(0)
  await choose(page, 'day')
  await play.click()
  await expect(page).toHaveURL(new RegExp(`/play/${dayId(date, 1)}$`))
  await page.goBack()
  await expect(field(page, 'day')).toBeChecked()
})

test('a row opens the card of its player with the whole ring, and the way back leads to the row', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await rest(page)
  await row(page, 2).click()
  await expect(page.locator('.player-card')).toBeVisible(); await rest(page)
  const ring = await page.evaluate(() => Array.from(document.querySelectorAll('.instrument-ring g > g > .instrument-mark:not(.player-card-inner > *)'), marks => marks.getAttribute('d')).join(' '))
  expect(ring.match(/Z/g)).toHaveLength(STAGES.length)
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('.instrument-ring .instrument-mark'), marks => getComputedStyle(marks).visibility))).not.toContain('hidden')
  await page.locator('.instrument-hub').click()
  await expect(page.locator('.player-card[data-compare] .player-card-inner')).toBeAttached()
  await page.goBack()
  await expect(page.locator('.player-card')).toHaveCount(0)
  await expect(row(page, 2)).toBeFocused()
  // Everything stands: nobody has to see it come twice.
  expect(await page.evaluate(() => document.querySelectorAll('.ranking-list [data-arrive]').length)).toBe(0)
})

test('two quick taps on Compare open the comparison, and two on Done close it', async ({ page, isMobile }) => {
  await page.clock.install()
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await row(page, 2).click()
  const card = page.locator('.player-card'), word = page.locator('.instrument-hub-word').last()
  await rest(page)
  for (const [act, other] of [['Compare', 'Done'], ['Done', 'Compare']] as const) {
    await expect(word).toHaveText(act)
    await page.waitForTimeout(600) // for so long the press before has kept its place
    // On the word itself, which is inside of the hub of both. The clock stands still, so the second tap is quick on a busy computer as well.
    const { x, y, width, height } = (await word.boundingBox())!, tap = () => (isMobile ? page.touchscreen.tap(x + width / 2, y + height / 2) : page.mouse.click(x + width / 2, y + height / 2))
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
    await tap()
    await expect(word).toHaveText(other)
    await page.clock.runFor(200)
    await tap()
    await page.clock.resume()
    await page.waitForTimeout(150)
    await expect(word, `after ${act}`).toHaveText(other)
    await expect(card.locator('.player-card-inner'), `after ${act}`).toHaveCount(Number(act === 'Compare'))
  }
})

test('the card and the list take each other\'s place behind an edge, as two pages do', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  for (const view of ['day', 'all'] as const) await choose(page, view)
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 1500ms !important }' })
  test.skip(!await page.evaluate(() => 'startViewTransition' in document), 'this browser changes its pages at once')
  /** Behind which edge the act changes the page, once the other side stands there. */
  const edge = (act: string, stands: string) => page.evaluate(async ([act, stands]) => { document.querySelector<HTMLElement>(act!)!.click(); const { dataset } = document.documentElement; while (!document.querySelector(stands!)?.checkVisibility()) await new Promise(done => requestAnimationFrame(done)); return dataset.way ?? 'none' }, [act, stands])
  const third = '.ranking-list > li:nth-child(3) > a', card = '.player-card', list = '.ranking-list'
  expect(await edge(third, card)).toBe('deeper')
  await rest(page)
  expect(await edge('.player-card-back', list)).toBe('back')
  await expect(page.locator(third)).toBeFocused(); await rest(page)
  await choose(page, 'day')
  expect(await edge('.ranking-list > li:not([data-me]) > a', card)).toBe('deeper')
  // Who hurries ends the edge, and nothing of it stays.
  await page.goBack()
  await expect(page.locator(card)).toHaveCount(0); await rest(page)
  await expect(page.locator('html')).not.toHaveAttribute('data-way')
})

test('back from a card the row has the focus, and its frame only for whoever has come with the keys', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  const card = page.locator('.player-card'), framed = async () => { await expect(card).toHaveCount(0); await expect(row(page, 2)).toBeFocused(); return row(page, 2).evaluate(one => one.matches(':focus-visible')) }
  await row(page, 2).click()
  await page.locator('.player-card-back').click()
  expect(await framed()).toBe(false)
  await row(page, 1).focus()
  for (const key of ['ArrowDown', 'Enter']) await page.keyboard.press(key)
  await expect(card).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await framed()).toBe(true)
})

test('what is heard while the edge of the page still passes is drawn when it has passed', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  await open(page, '/')
  await page.waitForTimeout(1700) // by then the files of all pages are here
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 1200ms !important }' })
  const heard = page.waitForResponse(/\/api\/ranking/)
  await page.locator('.top-marks a').nth(3).click()
  await heard
  // In every frame until the rows are there: does the edge still pass?
  expect(await page.evaluate(async () => { while (!document.querySelector('.ranking-list .gauge-part')) await new Promise(done => requestAnimationFrame(done)); return document.documentElement.dataset.way ?? 'the page stands' })).toBe('the page stands')
})

test('with reduced motion everything stands at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stage(page, { players: 23, me: 5 })
  await open(page, '/ranking')
  await expect(row(page, 0)).toBeVisible()
  const moves = () => page.evaluate(() => document.getAnimations().length + document.querySelectorAll('.ranking-page [data-arrive]').length)
  expect(await moves()).toBe(0)
  await field(page, 'day').click()
  await expect(page.locator('.ranking-list .rank-aside', { hasText: 'level' }).first()).toBeAttached()
  await field(page, 'all').click()
  await row(page, 2).click()
  await expect(page.locator('.player-card')).toBeVisible()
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
test('the choice keeps its place when a view has nobody else in it', async ({ page }) => {
  await stage(page, { players: 23, me: 5 })
  // Early on a day the player is the only one who has played.
  await page.route('**/api/ranking?*', route => {
    const asked = new URL(route.request().url()).searchParams, day = asked.get('day')
    return day ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sampleRanking(asked.get('span') as Span, { now: Date.now(), players: 1, me: 1, day })) }) : route.fallback()
  })
  await open(page, '/ranking')
  const place = async () => page.locator('.ranking-spans').boundingBox()
  await choose(page, 'all')
  await expect(page.locator('.ranking-list > [data-size=lead]')).toBeVisible()
  const before = await place()
  await choose(page, 'day')
  await expect(page.locator('.ranking-number')).toBeVisible()
  expect(await place()).toEqual(before)
})
