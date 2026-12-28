import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { writeWorker } from '../src/sw/plugin.ts'
import { startDev } from '../worker/test/dev.ts'
import { freePort } from './port.ts'
import { expect, kept, open, solve, stands, test as base } from './stand.ts'

const DIST = process.env.E2E_DIST ?? 'dist'

/** The built game as another release: every file in /assets/ has another name, and the page says which release it is. After a `step` of the calibration the factors are others, and nothing else. */
async function make(folder: string, number: number, step: boolean): Promise<void> {
  cpSync(DIST, folder, { recursive: true })
  const names = readdirSync(`${folder}/assets`), next = (name: string) => name.replace(/[\w-]{2}([\w-]{6})(?=\.\w+$)/, `r${number}$1`)
  const rename = (text: string) => names.reduce((all, name) => all.replaceAll(name, next(name)), text)
  for (const name of names) {
    if (/\.(?:js|css)$/.test(name)) writeFileSync(`${folder}/assets/${name}`, rename(readFileSync(`${folder}/assets/${name}`, 'utf8')))
    renameSync(`${folder}/assets/${name}`, `${folder}/assets/${next(name)}`)
  }
  const html = rename(readFileSync(`${folder}/index.html`, 'utf8')).replace('</head>', `<meta name="release" content="${number}"></head>`)
  writeFileSync(`${folder}/index.html`, html)
  if (step) writeFileSync(`${folder}/calibration.js`, readFileSync(`${folder}/calibration.js`, 'utf8').replace(/factors:\{[^}]*\}/, 'factors:{"9-5":1.0471}'))
  await writeWorker(folder, /<script type="module"[^>]* src="([^"]+)"/.exec(html)![1]!)
}

/** A site of its own for each test. `publish` puts a release online, and what was there before is gone. */
const test = base.extend<{ site: { origin: string; publish(number: number, step?: boolean): Promise<void> } }>({
  site: async ({}, use, info) => {
    const online = info.outputPath('online')
    const publish = async (number: number, step = false) => {
      const release = info.outputPath(`release-${number}${step ? '-step' : ''}`)
      await make(release, number, step)
      if (existsSync(online)) unlinkSync(online)
      symlinkSync(release, online, 'junction')
    }
    mkdirSync(info.outputPath(), { recursive: true })
    await publish(1)
    const server = await startDev({ port: await freePort(), dist: online, log: () => {} })
    await use({ origin: server.origin, publish })
    await server.close()
  },
})
const releaseOf = (page: Page) => page.locator('meta[name=release]').getAttribute('content')
/** Asks for the new release now, as the game does at every start, and waits until its files are here and those of all but the last one are gone. */
const fetchRelease = (page: Page, releases: string[]) => expect.poll(() => page.evaluate(async () => {
  await (await navigator.serviceWorker.getRegistration())!.update()
  // The boards of the days have a store of their own, which belongs to no release.
  const pages = await Promise.all((await caches.keys()).filter(name => name.startsWith('ag-sudoku ')).map(async name => (await (await caches.open(name)).match('/', { ignoreSearch: true }))?.text()))
  return pages.map(html => /name="release" content="(\d)"/.exec(html ?? '')?.[1])
})).toEqual(releases)
/** What a browser says about a file that is gone. */
const GONE = /Failed to (?:load|fetch)|importing a module|not a valid JavaScript MIME|MIME type|Unable to preload|Load failed/i
/** Soon after the start every page is there. But the lessons are a file of their own, and their page asks for it only now. */
const goOn = (page: Page) => page.locator('a[href="/lessons"]').first().click()

test('a new release comes with the next start and leaves an open page alone', async ({ page, site }) => {
  await open(page, site.origin)
  await kept(page)
  await site.publish(2)
  await fetchRelease(page, ['1', '2'])
  await goOn(page)
  await expect(page).toHaveURL(/\/lessons$/)
  await stands(page)
  expect(await releaseOf(page)).toBe('1')
  await open(page, `${site.origin}/lessons`)
  expect(await releaseOf(page)).toBe('2')
})

test.describe('for whoever plays', () => {
test.use({ who: 'player' })
test('a game with an icon of its own is not closed for days: it gets the new release between two boards, and never on one', async ({ page, site }) => {
  test.slow()
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }) })
  await open(page, site.origin)
  await kept(page)
  await open(page, `${site.origin}/play/1-1`)
  await site.publish(2)
  await fetchRelease(page, ['1', '2'])
  await solve(page, '1-1')
  await expect(page.locator('.play-done')).toBeVisible()
  expect(await releaseOf(page)).toBe('1')
  await page.locator('.play-done-next').click()
  await expect.poll(() => releaseOf(page).catch(() => null)).toBe('2')
  await expect(page).toHaveURL(/\/play\/1-2$/)
  await stands(page)
  // That was all: the next page comes as always, and the board that was done is kept.
  await page.evaluate(() => { document.documentElement.id = 'same' })
  await page.locator('.play-head-back').click()
  await expect(page.locator('.level-title strong')).toHaveText('1 / 12')
  await expect(page.locator('html#same')).toHaveCount(1)
})
})

test('after a step of the calibration only the factors and the list of the files are loaded again', async ({ page, site, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium tells what a service worker asks for')
  await open(page, site.origin)
  await kept(page)
  await site.publish(1, true)
  const asked: string[] = []
  page.context().on('request', request => { if (request.serviceWorker()) asked.push(new URL(request.url()).pathname) })
  await fetchRelease(page, ['1', '1'])
  await open(page, site.origin)
  expect(await page.evaluate(() => fetch('/calibration.js').then(answer => answer.text()))).toContain('1.0471')
  // The boards of the days are looked after at every start
  expect([...new Set(asked)].filter(path => !path.startsWith('/daily/')).sort()).toEqual(['/calibration.js', '/sw.js'])
})

test('a page that is two releases old starts again by itself', async ({ page, site, allow, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can forget the files that it has loaded')
  allow(GONE)
  await open(page, site.origin)
  await kept(page)
  await site.publish(2)
  await fetchRelease(page, ['1', '2'])
  await site.publish(3)
  await fetchRelease(page, ['2', '3'])
  await (await page.context().newCDPSession(page)).send('Network.clearBrowserCache')
  await goOn(page)
  await expect.poll(() => releaseOf(page).catch(() => null)).toBe('3')
  await expect(page).toHaveURL(/\/lessons$/)
  await stands(page)
})

test.describe('without a service worker', () => {
  test.use({ serviceWorkers: 'block' })
  test('a page that was kept from a release with fewer tags, and whose first script is gone, loads itself once more', async ({ page, site, allow }) => {
    allow(GONE)
    let asked = 0
    await page.route(`${site.origin}/`, async route => {
      const answer = await route.fetch()
      if (asked++) return route.fulfill({ response: answer })
      const body = (await answer.text()).replace(/<meta name="(?:color-scheme|theme-color)"[^>]*>/g, '').replace(/(<script type="module"[^>]* src=")[^"]+/, '$1/assets/gone.js')
      return route.fulfill({ response: answer, body })
    })
    await page.goto(`${site.origin}/`)
    await stands(page)
    expect(asked).toBe(2)
  })
  test('a page that is older than the server starts again by itself', async ({ page, site, allow }) => {
    allow(GONE)
    await open(page, site.origin)
    await site.publish(2)
    await goOn(page)
    await expect.poll(() => releaseOf(page).catch(() => null)).toBe('2')
    await expect(page).toHaveURL(/\/lessons$/)
    await stands(page)
  })
})
