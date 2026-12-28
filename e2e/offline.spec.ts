import { LOCALES } from '../src/i18n/index.ts'
import { strangeFontsOf } from './look.ts'
import { expect, kept, NO_NETWORK, open, readBoard, solve, speak, stands, test } from './stand.ts'

for (const { value: locale } of LOCALES)
  test(`after one visit every page opens without a network, in ${locale}`, async ({ page, context, allow, browserName }) => {
    allow(NO_NETWORK)
    await speak(context, locale)
    await open(page, '/')
    await kept(page)
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(500) // the fonts of the language come last
    await context.setOffline(true)
    // The daily boards and the lessons are files of their own that the first visit has not asked for.
    for (const path of ['/', '/level/3', '/daily', '/lessons', '/lessons/x-wing', '/record', '/history', '/about']) {
      await open(page, path)
      await stands(page)
      if (browserName === 'chromium') expect(await strangeFontsOf(page), path).toEqual([])
    }
  })

test.describe('who has signed in before', () => {
  test.use({ who: 'player' })
  test('plays a board without a network, and nothing is lost', async ({ page, context, allow }) => {
    allow(NO_NETWORK)
    await open(page, '/')
    await kept(page)
    await context.setOffline(true)
    await open(page, '/play/1-1')
    await solve(page, '1-1', 2)
    const board = await readBoard(page)
    await page.close()
    const next = await context.newPage()
    await open(next, '/play/1-1')
    await expect.poll(() => readBoard(next)).toBe(board)
  })
})

test('answers of the server are never kept', async ({ page }) => {
  await open(page, '/')
  await kept(page)
  await page.reload()
  await page.waitForLoadState('networkidle')
  const paths = await page.evaluate(async () => {
    const all: string[] = []
    for (const name of await caches.keys()) for (const { url } of await (await caches.open(name)).keys()) all.push(new URL(url).pathname)
    return all
  })
  expect(paths).toContain('/')
  expect(paths.filter(path => path.startsWith('/api'))).toEqual([])
})
