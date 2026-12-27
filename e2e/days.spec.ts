import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { dayAfter } from '../src/game/records.ts'
import { startDev } from '../worker/test/dev.ts'
import { freePort } from './port.ts'
import { expect, kept, NO_NETWORK, open, test as base } from './stand.ts'

const DIST = process.env.E2E_DIST ?? 'dist'
/** What a browser says about a day that it cannot get. */
const NOTHING = new RegExp(`${NO_NETWORK.source}|Fetch API cannot load`, 'i')
/** In UTC. Where the player is, it may be the day before or the day after. */
const TODAY = new Date().toISOString().slice(0, 10)

/** A site of its own for each test, with days around today, whenever this runs. `write` puts another board on the first rung of a day; `effort` tells it from the others. */
const test = base.extend<{ site: { origin: string; write(date: string, effort: number): void } }>({
  site: async ({}, use, info) => {
    const folder = info.outputPath('site'), days = `${folder}/daily`
    mkdirSync(folder, { recursive: true })
    cpSync(DIST, folder, { recursive: true })
    const some = JSON.parse(readFileSync(`${days}/${readdirSync(days).sort()[0]}`, 'utf8')) as { boards: object[] }
    rmSync(days, { recursive: true })
    mkdirSync(days)
    const write = (date: string, effort: number) => writeFileSync(`${days}/${date}.json`, JSON.stringify({ ...some, date, boards: some.boards.map((board, i) => (i ? board : { ...board, effort })) }))
    for (let by = -9; by <= 9; by++) write(dayAfter(TODAY, by), 60)
    writeFileSync(`${days}/index.json`, JSON.stringify({ first: dayAfter(TODAY, -9), last: dayAfter(TODAY, 9), gaps: [] }))
    const server = await startDev({ port: await freePort(), dist: folder, log: () => {} })
    await use({ origin: server.origin, write })
    await server.close()
  },
})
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
