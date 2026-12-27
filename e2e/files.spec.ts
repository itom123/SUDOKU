import { readFileSync } from 'node:fs'
import { FAMILIES, isLesson } from '../src/data/lessons.ts'
import { parse } from '../src/ui/app/router.ts'
import { expect, test } from './stand.ts'

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'files are the same in every browser')
const read = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url))

test('the sitemap names every page that anyone can read', () => {
  const paths = [...read('sitemap.xml').toString().matchAll(/<loc>https:\/\/sudoku\.a-v-a-n-t-g-a-r-d-e\.com(\/[^<]*)<\/loc>/g)].map(match => match[1]!)
  expect(new Set(paths).size).toBe(paths.length)
  expect(paths.filter(path => parse(path).page === 'missing')).toEqual([])
  const lessons = paths.filter(path => path.startsWith('/lessons/')).map(path => path.slice(9))
  expect(lessons.filter(id => !isLesson(id))).toEqual([])
  expect(FAMILIES.flatMap(family => [...family.lessons]).filter(id => !lessons.includes(id))).toEqual([])
  for (let level = 1; level <= 12; level++) expect(paths).toContain(`/level/${level}`)
})

test('the icons have the sizes that the manifest names, and its shortcuts lead to pages', () => {
  interface Icon { src: string; sizes: string }
  const manifest = JSON.parse(read('manifest.webmanifest').toString()) as { icons: Icon[]; shortcuts: { url: string; icons: Icon[] }[] }
  const sizeOf = (name: string) => { const png = read(name); return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}` }
  for (const { src, sizes } of [...manifest.icons, ...manifest.shortcuts.flatMap(shortcut => shortcut.icons)]) expect(sizeOf(src.slice(1)), src).toBe(sizes)
  for (const { url } of manifest.shortcuts) expect(parse(url).page).not.toBe('missing')
  expect(sizeOf('apple-touch-icon.png')).toBe('180x180')
  expect(sizeOf('share.png')).toBe('1200x630')
})

test('a phone can install the game', async ({ page }) => {
  await page.goto('/')
  const cdp = await page.context().newCDPSession(page)
  expect((await cdp.send('Page.getAppManifest')).errors).toEqual([])
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.map(error => error.errorId).filter(id => id !== 'in-incognito')).toEqual([])
})

test('a file that is gone is not kept as something else', async ({ request }) => {
  // While a release goes online, a browser may ask for a file that this server does not have. When it gets the page
  // instead and may keep it for a year, the game stays broken there. The page itself is always asked for anew.
  for (const path of ['/assets/index-gone1234.js', '/fonts/gone.woff2']) {
    const answer = await request.get(path)
    if (answer.status() !== 404) expect(answer.headers()['cache-control'] ?? '', path).not.toMatch(/immutable|max-age=[1-9]/)
  }
})
