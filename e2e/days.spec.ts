import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import type { DayFile } from '../src/data/days.ts'
import { decode, encode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { newGame, write } from '../src/game/game.ts'
import { dayAfter } from '../src/game/records.ts'
import { joinRun, newRun } from '../src/game/run.ts'
import { pack } from '../src/game/save.ts'
import { LOCALES } from '../src/i18n/index.ts'
import { zoneOf } from '../src/ui/level/zone.ts'
import { startDev } from '../worker/test/dev.ts'
import { faultsOf, resizeTo } from './look.ts'
import { freePort } from './port.ts'
import { expect, kept, needle, NO_NETWORK, open, PLAYER, readBoard, signIn, speak, test as base } from './stand.ts'

const DIST = process.env.E2E_DIST ?? 'dist'
/** What a browser says about a day that it cannot get. */
const NOTHING = new RegExp(`${NO_NETWORK.source}|Fetch API cannot load`, 'i')
/** In UTC. Where the player is, it may be the day before or the day after. */
const TODAY = new Date().toISOString().slice(0, 10)

/** A site of its own for each test, with days around today, whenever this runs. They all have the boards of the first day, and so has the server. `write` puts another board on the first rung of a day; `effort` tells it from the others. */
const test = base.extend<{ site: { origin: string; write(date: string, effort: number): void } }>({
  site: async ({}, use, info) => {
    const folder = info.outputPath('site'), days = `${folder}/daily`
    mkdirSync(folder, { recursive: true })
    cpSync(DIST, folder, { recursive: true })
    const [first] = readdirSync(days).sort(), some = JSON.parse(readFileSync(`${days}/${first}`, 'utf8')) as { boards: object[] }, judge = readFileSync(`${folder}/judge/${first}`)
    rmSync(days, { recursive: true })
    mkdirSync(days)
    const write = (date: string, effort: number) => {
      writeFileSync(`${days}/${date}.json`, JSON.stringify({ ...some, date, boards: some.boards.map((board, i) => (i ? board : { ...board, effort })) }))
      writeFileSync(`${folder}/judge/${date}.json`, judge)
    }
    for (let by = -9; by <= 9; by++) write(dayAfter(TODAY, by), 60)
    writeFileSync(`${days}/index.json`, JSON.stringify({ first: dayAfter(TODAY, -9), last: dayAfter(TODAY, 9), gaps: [] }))
    const server = await startDev({ port: await freePort(), dist: folder, log: () => {} })
    await use({ origin: server.origin, write })
    await server.close()
  },
})
test.use({ who: 'player' })
/** What the game gets for a day: the effort of its first board, or null when nothing comes. */
const ask = (page: Page, date: string): Promise<number | null> =>
  page.evaluate(date => fetch(`/daily/${date}.json`).then(answer => answer.json()).then(day => day.boards[0].effort as number, () => null), date)
const pathsIn = (page: Page): Promise<string[]> => page.evaluate(async () => {
  const all: string[] = []
  for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) all.push(new URL(url).pathname)
  return all
})
const daysIn = async (page: Page): Promise<string[]> => (await pathsIn(page)).filter(path => path.startsWith('/daily/')).map(path => path.slice(7, -5)).sort()

test('today, the next two days and every day that was opened are there without a network', async ({ page, context, site, allow }) => {
  allow(NOTHING)
  await open(page, site.origin)
  await kept(page)
  await expect.poll(() => daysIn(page)).toHaveLength(3)
  const [first, ...next] = await daysIn(page), opened = dayAfter(TODAY, -6)
  expect([-1, 0, 1].map(by => dayAfter(TODAY, by))).toContain(first)
  expect(next).toEqual([dayAfter(first!), dayAfter(first!, 2)])
  expect(await ask(page, opened)).toBe(60)
  await context.setOffline(true)
  for (const date of [first!, ...next, opened]) expect(await ask(page, date), date).toBe(60)
  expect(await ask(page, dayAfter(TODAY, -8))).toBeNull()
})

test('in a game that is never closed the next days come along with the board of today', async ({ page, site }) => {
  await open(page, site.origin)
  await kept(page)
  await expect.poll(() => daysIn(page)).toHaveLength(3)
  const [today, ...next] = await daysIn(page)
  await page.evaluate(() => caches.delete('ag-sudoku-days'))
  await ask(page, next[0]!)
  expect(await daysIn(page)).toEqual([next[0]])
  await ask(page, today!)
  await expect.poll(() => daysIn(page)).toEqual([today, ...next])
})

test('a day that has begun stays as it is, and one that has not begun is asked for again', async ({ page, context, site, allow }) => {
  allow(NOTHING)
  await open(page, site.origin)
  await kept(page)
  const [past, coming] = [dayAfter(TODAY, -4), dayAfter(TODAY, 7)]
  for (const effort of [60, 61, 62]) {
    for (const date of [past, coming]) site.write(date, effort)
    expect([await ask(page, past), await ask(page, coming)]).toEqual([60, effort])
  }
  await context.setOffline(true)
  expect([await ask(page, past), await ask(page, coming)]).toEqual([60, 62])
})

test('the index is never kept, and nobody gets a solution', async ({ page, site, allow }) => {
  allow(/404/)
  await open(page, site.origin)
  await kept(page)
  const answers = await page.evaluate(paths => Promise.all(paths.map(path => fetch(path).then(answer => answer.status))), ['/daily/index.json', '/daily/2020-01-01.json', '/judge/2026-12-21.json', `/judge/${TODAY}.json`])
  expect(answers).toEqual([200, 404, 404, 404])
  await expect.poll(() => daysIn(page)).toHaveLength(3)
  expect((await pathsIn(page)).filter(path => /index\.json|judge|2020/.test(path))).toEqual([])
})

// The pages. Their calendar is that of the test, whenever this runs: the first days that there are, or a year later.

const START = '2026-12-27', LATER = '2027-12-27'
/** The page lives on this day from ten in the morning on, for a player who has finished these boards, and has begun those. The days after the last file have the boards of earlier ones. */
async function live(page: Page, today: string, records: object[] = [], games: object[] = []): Promise<void> {
  await page.clock.install({ time: new Date(`${today}T10:00:00Z`) })
  await page.addInitScript(([name, records, games]) => { if (!localStorage.getItem(name)) localStorage.setItem(name, JSON.stringify({ records, games, settings: null })) }, [`ag-sudoku:v1:p${PLAYER.id}`, records, games] as const)
}
const record = (stage: string, date: string, best = 400_000) => ({ stage, first: Date.parse(`${date}T12:00:00Z`), best, clean: true, plays: 1, hints: 0 })
const played = (dates: readonly string[], rung = 3) => dates.map(date => record(`d-${date}-${rung}`, date))
const until = (last: string, count: number) => Array.from({ length: count }, (_, i) => dayAfter(last, -i))
/** A board of a day as it lies in the build, with its solution. */
function dayBoard(date: string, rung: number): { givens: string; solution: string } {
  const { givens } = (JSON.parse(readFileSync(`${DIST}/daily/${date}.json`, 'utf8')) as DayFile).boards[rung - 1]!, { shape, grid } = decode(givens)!
  return { givens, solution: encode(solverFor(shape)(grid).solution!) }
}
/** A board that was begun on its day: a third of its cells are written. */
function begun(date: string, rung: number): object {
  const stage = `d-${date}-${rung}`, { givens, solution } = dayBoard(START, rung), { shape, grid } = decode(givens)!, empty = [...grid.keys()].filter(cell => !grid[cell])
  const game = empty.slice(0, empty.length / 3).reduce((all, cell) => write(all, [cell], parseInt(solution[cell]!, 16)), newGame({ stage, shape, givens: grid, solution: decode(solution)!.grid }))
  return { stage, state: joinRun(pack(game), newRun('classic')), elapsed: 60_000, at: Date.parse(`${date}T12:00:00Z`) }
}
/** Writes all of it but the last so many cells, no faster than a hand does. */
async function fill(page: Page, { givens, solution }: { givens: string; solution: string }, left = 0): Promise<void> {
  const cells = [...givens].flatMap((sign, cell) => (sign === '.' ? [cell] : []))
  await expect(page.locator('[role=gridcell]')).toHaveCount(givens.length)
  for (const cell of cells.slice(0, cells.length - left)) { await page.clock.fastForward(4000); await page.locator(`[role=gridcell][data-cell="${cell}"]`).focus(); await page.keyboard.press(solution[cell]!.toLowerCase()) }
}
/** What stands on the page, wherever its layout has it: the reading of the level, and a way at the end of the scale. */
const level = (page: Page) => page.locator('.rung-line:visible'), way = (page: Page, side: 'left' | 'right') => page.locator(`.way-to[data-side=${side}]:visible`), hub = (page: Page) => page.locator('.instrument-hub')

test('the board of the day fits, can be easier or harder, and is played and left to its day', async ({ page }) => {
  await live(page, START)
  await open(page, '/daily')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 1, to start')
  const [easier, harder] = [level(page).getByRole('button', { name: 'Easier' }), level(page).getByRole('button', { name: 'Harder' })], figure = () => page.locator('.board-figure:visible').first().locator('rect').evaluateAll(all => all.map(cell => (cell.getAttribute('data-is') === 'given' ? 1 : 0)).join(''))
  const shape = (rung: number) => [...dayBoard(START, rung).givens].map(sign => (sign === '.' ? 0 : 1)).join('')
  await expect.poll(figure).toBe(shape(1))
  await expect(easier).toBeDisabled()
  await harder.click()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 2, chosen')
  await expect.poll(figure).toBe(shape(2))
  // The signs do the same as the two arrows, as fast as one can press them.
  for (const key of ['+', '+', '-', '+', '+', '-', '-', '-', '-', '-', '-']) await page.keyboard.press(key)
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 1, to start')
  await page.keyboard.press('+'); await page.keyboard.press('+')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December, Sunday, Level 3, chosen, 9 × 9, not started/)
  await hub(page).click()
  await expect(page).toHaveURL(/\/play\/d-2026-12-27-3$/)
  await expect(page).toHaveTitle(/^27 December, Level 3 /)
  // On paper it has its year as well.
  await expect(page.locator('.play-paper-head')).toHaveText('27 December 2026Level 3')
  await expect.poll(() => readBoard(page)).toBe(dayBoard(START, 3).givens)
  await page.keyboard.press('Escape')
  await page.locator('.play-head-back').click()
  // Nothing was written, and what he has chosen for this day holds as long as the page is open.
  await expect(page).toHaveURL(/\/daily$/)
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 3, chosen')
  await page.reload()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 1, to start')
})

test('a finished board of today says when the next one comes, and leads to a day that waits', async ({ page }) => {
  await live(page, START, played(['2026-12-26', '2026-12-24']))
  await open(page, '/daily')
  await expect(page.locator('.top-marks a').first()).toHaveAttribute('aria-label', 'Daily board, not played')
  const board = dayBoard(START, 2)
  await open(page, `/play/d-${START}-2`)
  await fill(page, board)
  await expect(page.locator('.play-done')).toBeVisible()
  await expect(page.locator('.play-done-line')).toHaveText(/^Tomorrow's board opens in 13 h \d+ min\.$/)
  await expect(page.locator('.play-done-sum')).toContainText('1,000')
  await expect(page.locator('.play-done-twins')).toContainText('3days played')
  const next = page.locator('.play-done-next')
  await expect(next).toContainText('25 December')
  await expect(next.locator('rect[data-is=given]').first()).toBeAttached()
  // The finished board stands there again when the page is loaded anew.
  await page.reload()
  await expect(page.locator('.play-done')).toBeVisible()
  await next.click()
  await expect(page).toHaveURL(/\/play\/d-2026-12-25-\d+$/)
  await expect(page.locator('[role=gridcell]').first()).toBeAttached()
  // The way back leads to the day that he has come to, and today is full.
  await page.locator('.play-head-back').click()
  await expect(page).toHaveURL(/\/daily(\/2026-12-25)?$/)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^25 December/)
  await expect(page.locator('.top-marks a').first()).toHaveAttribute('aria-label', 'Daily board, played')
})

test('however fast the level is changed, the figure stands still for a moment each time, and ends with the last board', async ({ page }) => {
  await live(page, START)
  await open(page, '/daily')
  const figure = page.locator('.board-figure:visible').first()
  await expect(figure.locator('rect[data-is=given]').first()).toBeAttached()
  await page.waitForTimeout(500)
  await figure.evaluate(figure => {
    const seen: number[] = []
    Object.assign(window, { seen })
    // The cells of one picture change in one go.
    new MutationObserver(() => { seen.push(performance.now()) }).observe(figure, { subtree: true, attributes: true, attributeFilter: ['data-is'] })
  })
  for (let i = 0; i < 7; i++) { await page.keyboard.press('+'); await page.waitForTimeout(100) }
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 8, chosen')
  await expect.poll(() => figure.locator('rect').evaluateAll(all => all.map(cell => (cell.getAttribute('data-is') === 'given' ? 1 : 0)).join(''))).toBe([...dayBoard(START, 8).givens].map(sign => (sign === '.' ? 0 : 1)).join(''))
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen)
  expect(seen.length).toBeGreaterThan(1)
  expect(Math.max(...seen.map(at => seen.filter(other => other >= at && other < at + 1000).length))).toBeLessThanOrEqual(3)
})

test('the mark on top leads to today, also from another day of the same page', async ({ page }) => {
  await live(page, START)
  await open(page, '/daily')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^24 December/)
  await page.locator('.top-marks a').first().click()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December/)
  await expect(page).toHaveURL(/\/daily$/)
  // Also when the page is still that of the month before.
  await page.keyboard.press('ArrowLeft')
  await page.clock.setFixedTime(new Date('2027-01-02T07:00:00Z'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^26 December/)
  await page.locator('.top-marks a').first().click()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^2 January/)
})

test('a board that he has begun keeps its mark on the ring while he looks at the others of its day', async ({ page }) => {
  await live(page, START, [], [begun('2026-12-25', 2)])
  await open(page, '/daily/2026-12-25')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 2, begun')
  const mark = page.locator('.instrument-mark[data-is=started]').first(), before = await mark.evaluate(async path => { while (document.getAnimations().some(one => one.playState === 'running')) await new Promise(requestAnimationFrame); return [path.getAttribute('d'), getComputedStyle(path).fill] })
  for (let i = 0; i < 10; i++) await page.keyboard.press('+')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 12, chosen')
  await expect(hub(page)).toContainText('new')
  expect(await mark.evaluate(path => [path.getAttribute('d'), getComputedStyle(path).fill])).toEqual(before)
})

test('a day that he has played leads to its other boards, and keeps what he has done', async ({ page }) => {
  await live(page, START, played([START]))
  await open(page, '/daily')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 3, played')
  await expect(hub(page)).toContainText('Play again')
  await level(page).getByRole('button', { name: 'Harder' }).click()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 4, chosen')
  await expect(hub(page)).toContainText('new')
  await hub(page).click()
  await expect(page).toHaveURL(/\/play\/d-2026-12-27-4$/)
  await fill(page, dayBoard(START, 4), 40)
  await page.locator('.play-head-back').click()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 4, begun')
  await expect(hub(page)).toContainText('Continue')
  // One board makes the day played, whatever is under way.
  await page.keyboard.press('-')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 3, played')
  expect(await page.locator('.instrument-mark[data-is=done]').first().getAttribute('d')).not.toBe('')
})

test('another level than the last time is said once', async ({ page }) => {
  await live(page, '2026-12-23', [record('d-2026-12-21-1', '2026-12-21', 330_000), record('d-2026-12-22-2', '2026-12-22', 420_000)])
  await open(page, '/daily')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 3, for you')
  await expect(hub(page)).toContainText('one level up')
  await page.reload()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 3, for you')
  await expect(hub(page)).toContainText('new')
})

test('a certain day of last year is found through the months', async ({ page, allow, isMobile }) => {
  allow(/404/) // the days after the last file
  await live(page, LATER, played(until('2027-12-26', 340).filter(date => date !== '2027-03-14')))
  await open(page, '/daily')
  // The words under the number are underlined, and lead there as the number does.
  const words = page.locator(isMobile ? '.instrument-twin[data-side=right] > span' : '.instrument-score > .instrument-name')
  await expect(words).toHaveText('days played')
  await expect(words).toHaveCSS('text-decoration-line', 'underline')
  const { x, y, width, height } = (await words.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect(page).toHaveURL(/\/daily\/months\/2027-12$/)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', 'December 2027, 26 of 27 days played')
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', 'March 2027, 30 of 31 days played')
  await expect(hub(page)).toContainText('one day to play')
  await expect(page.locator('.month-figure:visible [data-is=open]')).toHaveCount(1)
  // The month opens on the one day that is left in it. On a wide window the calendar stands in the hub, and a press on a day would open that one.
  await hub(page).locator('.instrument-hub-word').click()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^14 March, Sunday/)
  await expect(page.locator('main')).toHaveCount(1)
  await page.goBack()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', 'March 2027, 30 of 31 days played')
})

test('a day of the calendar opens when it is pressed, wherever in its square, and beside the days the month does', async ({ page, allow }) => {
  allow(/404/)
  await live(page, LATER, played(until('2027-12-26', 340).filter(date => date !== '2027-03-14')))
  const calendar = page.locator('.month-figure > svg:visible')
  for (const [day, words] of [['2027-03-09', /^9 March, Tuesday/], [LATER, /^27 December, Monday/], ['2027-12-30', /^30 December, Thursday, Closed, opens 30 December/]] as const) {
    await open(page, `/daily/months/${day.slice(0, 7)}`)
    await calendar.locator(`[data-day='${day}']`).click({ position: { x: 1, y: 1 } })
    await expect(needle(page)).toHaveAttribute('aria-valuetext', words)
    await expect(page).toHaveURL(day === LATER ? /\/daily$/ : new RegExp(`/daily/${day}$`))
  }
  await open(page, '/daily/months/2027-03')
  const { x, y, width, height } = (await calendar.boundingBox())!, side = width / 7, row = height / 6
  // Pulled, the figure turns the ring, as ever, and its days do not hear of it.
  await page.mouse.move(x + side, y + 3 * row); await page.mouse.down()
  for (let by = 0; by <= 120; by += 10) { await page.mouse.move(x + side + by, y + 3 * row); await page.waitForTimeout(16) }
  await page.mouse.up()
  await expect(needle(page)).not.toHaveAttribute('aria-valuetext', /^March/)
  await expect(page).toHaveURL(/\/daily\/months\/2027-03$/)
  // After the 31st nothing stands: there the month opens on the one day that is left in it.
  await open(page, '/daily/months/2027-03')
  await page.mouse.click(x + 5.5 * side, y + 5 * row)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^14 March, Sunday/)
})

test('each day of the calendar is as wide as a thumb on a phone, and a square in the hub', async ({ page, isMobile }) => {
  await live(page, START, played(['2026-12-22', '2026-12-23']))
  await open(page, '/daily/months')
  for (const [width, height, wide, high] of isMobile ? [[320, 568, 41, 26], [375, 548, 44, 26], [360, 664, 44, 34], [390, 664, 44, 34], [412, 732, 44, 39]] as const : [[1440, 900], [844, 390]] as const) {
    await resizeTo(page, width, height)
    const { day, free } = await page.locator('.month-figure > svg:visible').evaluate(svg => {
      const { left, right } = svg.getBoundingClientRect(), { width, height } = svg.querySelector('.month-figure-room')!.getBoundingClientRect()
      return { day: [width, height], free: Math.min(left, innerWidth - right) }
    })
    expect(free, `${width} x ${height}`).toBeGreaterThanOrEqual(16)
    if (wide) { expect(day[0], `${width} x ${height}`).toBeGreaterThanOrEqual(wide); expect(day[1], `${width} x ${height}`).toBeGreaterThanOrEqual(high) } else expect(day[0]).toBe(day[1])
  }
})

test('the calendar stands on the axis, its numbers in the middle of their squares, and one of a board under way is ink on paper', async ({ page, isMobile }) => {
  await live(page, START, played(['2026-12-22', '2026-12-23']), [begun('2026-12-25', 5)])
  await open(page, '/daily/months')
  for (const [width, height] of isMobile ? [[320, 568], [390, 844]] as const : [[768, 1024], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const { off, beside, side, begun, closed } = await page.locator('.month-figure > svg:visible').evaluate(svg => {
      const middle = (box: DOMRect) => [box.x + box.width / 2, box.y + box.height / 2] as const
      const off = [...svg.querySelectorAll('g')].map(day => { const square = middle(day.querySelector('rect:last-of-type')!.getBoundingClientRect()), number = middle(day.querySelector('text')!.getBoundingClientRect()); return Math.max(Math.abs(square[0] - number[0]), Math.abs(square[1] - number[1])) })
      const boxes = [...svg.querySelectorAll('rect:last-of-type')].map(square => square.getBoundingClientRect()), left = Math.min(...boxes.map(box => box.left)), right = Math.max(...boxes.map(box => box.right))
      const day = svg.querySelector('[data-is=started]')!, [frame, number] = [day.querySelector('rect:last-of-type')!, day.querySelector('text')!].map(part => getComputedStyle(part))
      const closed = getComputedStyle(svg.querySelector('[data-is=locked] > rect:last-of-type')!).stroke
      return { off: Math.max(...off), beside: (left + right - innerWidth) / 2, side: svg.getBoundingClientRect().width / 7, begun: [frame!.fill, frame!.stroke !== frame!.color, number!.fill === number!.color], closed }
    })
    expect(off, `${width} x ${height}`).toBeLessThan(0.6)
    expect(Math.abs(beside), `${width} x ${height}`).toBeLessThan(0.5)
    expect(side % 1, `${width} x ${height}`).toBeCloseTo(0, 2)
    expect(begun).toEqual(['none', true, true])
    // A closed day is as grey as a closed mark on the ring, on paper and on ink: 42 hundredths.
    expect(closed, `${width} x ${height}`).toMatch(/ \/ 0\.42\)$/)
  }
})

/** Pulls the ring by so many degrees, as slowly as a thumb does: a step of two in each frame. */
async function pull(page: Page, by: number): Promise<void> {
  const at = (angle: number) => page.evaluate(angle => {
    const ring = document.querySelector<HTMLElement>('.instrument')!, { left, top } = ring.getBoundingClientRect(), of = (name: string) => parseFloat(ring.style.getPropertyValue(name)), turn = angle * Math.PI / 180, far = 280 * of('--s')
    return [left + of('--cx') + Math.sin(turn) * far, top + of('--cy') - Math.cos(turn) * far] as [number, number]
  }, angle)
  await page.mouse.move(...await at(-by / 2))
  await page.mouse.down()
  for (let step = 1; step <= Math.abs(by) / 2; step++) { await page.mouse.move(...await at(-by / 2 + step * 2 * Math.sign(by))); await page.waitForTimeout(16) }
  await page.mouse.up()
}
test('a slow pull on the ring leads over the end of a month, and a short one does not', async ({ page, allow }) => {
  allow(/404/)
  await live(page, LATER)
  await open(page, '/daily/2027-12-01')
  await pull(page, 10)
  await page.waitForTimeout(300)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1 December/)
  await pull(page, 70)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^30 November/)
  await page.waitForTimeout(500)
  await pull(page, -70)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1 December/)
})

test('what the scale does not show has a way at its end, and the months follow each other', async ({ page, allow }) => {
  allow(/404/)
  await live(page, LATER, played(until(LATER, 40).filter(date => date !== '2027-12-05')))
  await open(page, '/daily')
  await expect(way(page, 'right')).toHaveCount(0)
  await way(page, 'left').click()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^5 December/)
  await expect(way(page, 'left')).toBeVisible() // 17 November
  await way(page, 'right').click()
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December/)
  // By the keys: the same day of the month before, its last day, over the end into the next month, and what was not played last.
  await page.keyboard.press('PageUp')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 November/)
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowRight')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1 December/)
  await page.keyboard.press('l')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^5 December/)
  await page.keyboard.press('t')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December/)
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog')).toContainText('last day not played')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('m')
  await expect(page).toHaveURL(/\/daily\/months\/2027-12$/)
  // The name of the month leads to today.
  await open(page, '/daily/2027-02-10')
  await page.getByRole('button', { name: 'Back to today', exact: true }).click()
  await expect(page).toHaveURL(/\/daily$/)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December/)
})

test('a day that has not begun stays closed and says when it opens, and what is no board says so', async ({ page }) => {
  await live(page, START)
  for (const [path, words] of [['/play/d-2026-12-28-5', /^This board opens in 1[34] h \d+ min$/], ['/play/d-2026-12-30-5', 'This board opens on 30 December'], ['/play/d-2026-12-20-5', 'There is no board for this day'], ['/play/d-2026-02-30-5', 'Nothing here'], ['/play/d-2026-12-27', 'Nothing here'], ['/play/d-2026-12-27-13', 'Nothing here'], ['/daily/2026-02-30', 'Nothing here']] as const) {
    await open(page, path)
    await expect(page.locator('main.halt h1'), path).toHaveText(words)
    // A full number means done. Nothing of what is closed is.
    for (const share of await page.locator('.halt-big .gauge-part:not([data-sign])').evaluateAll(all => all.map(part => getComputedStyle(part).getPropertyValue('--share')))) expect(share, path).toBe('0')
    await expect(page.locator('.halt-big .gauge').first(), path).toBeAttached()
  }
  // At midnight it is there.
  await open(page, '/play/d-2026-12-28-5')
  await page.clock.setFixedTime(new Date('2026-12-28T00:00:01Z'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => readBoard(page)).toBe(dayBoard('2026-12-28', 5).givens)
})

test('the days follow midnight while they are open, also into another month', async ({ page, allow }) => {
  allow(/404/)
  const midnight = async (date: string) => { await page.clock.setFixedTime(new Date(`${date}T07:00:00Z`)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))) }
  await live(page, '2027-01-29')
  await open(page, '/daily')
  await midnight('2027-01-30')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^30 January, Saturday/)
  // Whoever has slept over the end of the month, too, finds today, and the way back is no longer than it was.
  const steps = await page.evaluate(() => history.length)
  await midnight('2027-02-01')
  await expect(page).toHaveURL(/\/daily\/2027-02$/)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1 February, Monday/)
  await expect(hub(page)).toContainText('Play')
  expect(await page.evaluate(() => history.length)).toBe(steps)
  // Whoever looks at another day stays there, and has the way to today.
  await open(page, '/daily/2027-01-31')
  await page.keyboard.press('End')
  await midnight('2027-03-01')
  await expect(way(page, 'right')).toHaveText('today')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^31 January/)
  await expect(hub(page)).toContainText('Play')
})

test('a board that cannot come without a network says so, and is there as soon as it can', async ({ page, context, site, allow }) => {
  allow(NOTHING)
  await open(page, site.origin)
  await kept(page)
  await expect.poll(() => daysIn(page)).toHaveLength(3)
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00Z`))
  const far = dayAfter(TODAY, -5)
  test.skip(far < '2026-12-21', 'there is no such day yet')
  await context.setOffline(true)
  await open(page, `${site.origin}/daily/${far}`)
  await expect(hub(page)).toContainText('Try again')
  await open(page, `${site.origin}/play/d-${far}-1`)
  await expect(page.locator('main.halt h1')).toHaveText('No connection, and this board is not on this device yet')
  await context.setOffline(false)
  await expect(page.locator('[role=gridcell]')).toHaveCount(81)
})

test.describe('on a slow line', () => {
  test.use({ serviceWorkers: 'block' }) // it would fetch the file past the hand that holds it back
  test('a board on its way says which one it is, and does not hold the player', async ({ page }) => {
    let send: () => void = () => undefined
    const held = new Promise<void>(done => { send = done })
    await page.route('**/daily/2026-12-26.json', async route => { await held; await route.continue() })
    await live(page, START)
    await open(page, '/play/d-2026-12-26-5')
    const marks = page.locator('.top-marks'), ticks = page.locator('main > .ink-coming')
    await expect(ticks).toBeVisible()
    await expect(marks).toBeVisible()
    await expect(page.locator('main h1')).toHaveText('26 December, Level 5')
    expect((await page.locator('main h1').boundingBox())!.width).toBeGreaterThan(100)
    await marks.locator('a').first().click()
    await expect(needle(page)).toHaveAttribute('aria-valuetext', /^27 December/)
    await page.goBack()
    await expect(ticks).toBeVisible()
    send()
    await expect(page.locator('[role=gridcell]')).toHaveCount(81)
    await expect(marks).toHaveCount(0)
  })
})

test.describe('with the server', () => {
test.use({ who: 'guest' })
test('the ranking of a day takes the first board of it, and none when the day is over', async ({ page, site, browserName }) => {
  test.skip(browserName === 'webkit', 'one browser that plays three whole boards is enough')
  test.slow()
  // The server has a clock of its own, so this is played today, on the days of the site.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()), over = dayAfter(today, -6)
  await page.clock.install()
  const finish = async (date: string, rung: number) => {
    await open(page, `${site.origin}/play/d-${date}-${rung}`)
    // Every day of the site has the boards of the first one.
    await fill(page, dayBoard('2026-12-21', rung))
    await expect(page.locator('.play-done')).toBeVisible()
  }, rank = page.locator('.play-done-rank'), line = page.locator('.play-done-line')
  // What was played here before there was an account stands in no ranking. So after the sign-in his next board is the first one that counts, and nothing says the contrary.
  await page.addInitScript(stage => {
    if (localStorage.getItem('ag-sudoku:v1:who')) return
    const records = [{ stage, first: Date.now() - 60_000, best: 400_000, clean: true, plays: 1, hints: 0 }]
    localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null }))
  }, `d-${today}-1`)
  await open(page, `${site.origin}/daily`)
  await signIn(page, 'ada', 'analytical-engine-1843')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await finish(today, 2)
  await expect(rank).toContainText('1of 1 on this day')
  await expect(line).toHaveText(/^Tomorrow's board opens in /)
  await finish(today, 3)
  await expect(line).toHaveText('Only the first board of a day counts in its ranking.')
  // It leads to the ranking in which it is a rank.
  await rank.click()
  await expect(page).toHaveURL(/\/ranking$/)
  await expect(page.getByRole('radio', { checked: true })).toContainText('Today')
  test.skip(over < '2026-12-21', 'there is no such day yet')
  await finish(over, 1)
  await expect(line).toHaveText('This day is over. The board counts for you, but in no ranking.')
  await expect(rank).toHaveCount(0)
})
})

test('the way on to a day of another year is whole on a phone, in every language', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName === 'webkit', 'one phone that plays a whole board is enough')
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // January is played, and so are the last days of the year before.
  await live(page, '2027-01-02', played(['2027-01-01', ...until('2026-12-31', 5)]))
  await open(page, '/play/d-2027-01-02-1')
  await fill(page, dayBoard('2027-01-02', 1))
  const next = page.locator('.play-done-next'), faults: string[] = []
  await expect(next).toContainText('26 December 2026')
  // The arrow has the colour of the level to which it leads, and not that of the board which was finished.
  expect(await next.getAttribute('data-zone')).toBe(zoneOf(Number(/Level (\d+)/.exec(await next.innerText())![1])))
  for (const { value: locale } of LOCALES) {
    await page.evaluate(locale => { localStorage.setItem('ag-sudoku:locale', locale) }, locale)
    await page.reload()
    await expect(next).toBeVisible()
    for (const [width, height] of [[320, 568], [360, 640], [390, 844]] as const) {
      await resizeTo(page, width, height)
      faults.push(...(await faultsOf(page, { oneScreen: true })).map(fault => `${locale}, ${width} x ${height}: ${fault}`))
      expect(await next.locator('strong').evaluate(name => { const words = document.createRange(); words.selectNodeContents(name); return words.getClientRects().length }), `${locale}, ${width} x ${height}`).toBe(1)
    }
  }
  expect(faults.filter(fault => !/ in \.ink-big/.test(fault))).toEqual([])
})

/** How the ink of the hub lies in pixels: how many of them stand in the outermost columns and rows of its circle, and how far the middle of what stands in it lies under its own, in px. */
async function hubInPixels(page: Page): Promise<{ flat: number[]; low: number }> {
  const { x, y, width, height } = (await hub(page).boundingBox())!, lab = await page.context().newPage()
  const picture = (await page.screenshot({ clip: { x: Math.floor(x) - 4, y: Math.floor(y) - 4, width: Math.ceil(width) + 8, height: Math.ceil(height) + 8 } })).toString('base64')
  const found = await lab.evaluate(async picture => {
    const image = new Image()
    image.src = `data:image/png;base64,${picture}`
    await image.decode()
    const { width: w, height: h } = image, pen = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!
    pen.drawImage(image, 0, 0)
    const { data } = pen.getImageData(0, 0, w, h)
    /** The dark pixels no further than this from a point, in each column and in each row. */
    function count(cx: number, cy: number, far: number): number[][] {
      const lines = [Array<number>(w).fill(0), Array<number>(h).fill(0)]
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[4 * (y * w + x)]! < 150 && Math.hypot(x - cx, y - cy) < far) { lines[0]![x]!++; lines[1]![y]!++ }
      return lines
    }
    const ends = (line: number[]) => [line.findIndex(Boolean), line.findLastIndex(Boolean)] as const
    // In the corners of the picture stand the first ticks of the ring.
    const all = count(w / 2, h / 2, w / 2), [[left, right], [top, bottom]] = all.map(ends) as [[number, number], [number, number]], cy = (top + bottom) / 2
    const [first, last] = ends(count((left + right) / 2, cy, 0.45 * (right - left))[1]!)
    return { flat: [all[0]![left]!, all[0]![right]!, all[1]![top]!, all[1]![bottom]!], low: (first + last) / 2 - cy }
  }, picture)
  await lab.close()
  return { flat: found.flat, low: found.low / (await page.evaluate(() => devicePixelRatio)) }
}
test('on a phone on its side the hub is a whole circle, with its words in the middle', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'it is a phone')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await live(page, START)
  for (const path of ['/', '/daily']) {
    await open(page, path)
    const { flat } = await hubInPixels(page)
    expect(Math.max(...flat) - Math.min(...flat), `${path}: ${flat}`).toBeLessThan(12)
  }
  await open(page, '/daily/2026-12-29')
  await expect(hub(page)).toContainText('Closed')
  expect(Math.abs((await hubInPixels(page)).low)).toBeLessThan(1.25)
})

test('the settings hold one level for every day, whatever he had chosen for this one before', async ({ page }) => {
  await live(page, START)
  await open(page, '/daily')
  await level(page).getByRole('button', { name: 'Harder' }).click()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 2, chosen')
  await page.locator('.top-marks button').click()
  await page.locator('[data-level=daily]').click()
  const fields = page.getByRole('dialog').getByRole('radio')
  await expect(fields).toHaveCount(13)
  await expect(fields.first()).toHaveAttribute('aria-checked', 'true')
  await fields.nth(7).click()
  await fields.nth(7).press('ArrowDown')
  await expect(fields.nth(8)).toHaveAttribute('aria-checked', 'true')
  await page.locator('.sheet-head > button').first().click()
  await expect(page.locator('[data-level=daily]')).toContainText('Level 8')
  await page.keyboard.press('Escape')
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 8, fixed')
  await page.reload()
  await expect(level(page)).toHaveAttribute('aria-label', 'Level 8, fixed')
})

const PHONES = [[320, 568], [390, 664], [390, 844], [844, 390]] as const, SCREENS = [[768, 1024], [1024, 768], [1440, 900]] as const
for (const { value: locale } of LOCALES)
  test(`the days and the months are whole at every size in ${locale}`, async ({ page, isMobile, allow, browserName }) => {
    test.slow()
    allow(/404/)
    await speak(page.context(), locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await live(page, LATER, played(until('2027-12-26', 300).filter(date => !date.endsWith('4'))))
    const faults: string[] = []
    const look = async (what: string) => {
      for (const [width, height] of isMobile ? PHONES : SCREENS) {
        await resizeTo(page, width, height)
        faults.push(...(await faultsOf(page, { oneScreen: true })).map(fault => `${what}, ${width} x ${height}: ${fault}`))
      }
    }
    await open(page, '/daily')
    // The longest words for a level: one that he has chosen himself.
    for (let i = 0; i < 12; i++) await page.keyboard.press('+')
    await look('chosen')
    await open(page, '/daily/2027-06-14')
    await look('far away')
    await open(page, '/daily/months')
    await look('months')
    await open(page, '/play/d-2027-12-25-9')
    await look('a board')
    await open(page, '/play/d-2027-12-28-1')
    await look('tomorrow')
    if (browserName !== 'webkit') { // which is slow to play a whole board
      // An easy board of a day that is over, for somebody strong: the longest line, and a factor for the level.
      await open(page, '/play/d-2026-12-27-1')
      await fill(page, dayBoard(START, 1))
      await expect(page.locator('.play-done-line')).toBeVisible()
      await expect(page.locator('.play-done-sum > li')).toHaveCount(4)
      await look('the end')
    }
    // A large number is drawn by its ink: the box of its signs is wider.
    expect(faults.filter(fault => !/ in \.ink-big/.test(fault))).toEqual([])
  })
