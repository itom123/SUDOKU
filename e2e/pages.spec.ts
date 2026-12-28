import type { Page } from '@playwright/test'
import { LOCALES } from '../src/i18n/index.ts'
import { faultsOf, resizeTo, shiftsOf, strangeFontsOf, watchShifts } from './look.ts'
import { account, expect, needle, open, speak, stands, test } from './stand.ts'

/** The sizes of docs/DESIGN.md, and 1280 x 720 for small laptops. */
const PHONES = [[320, 568], [360, 640], [390, 664], [390, 844], [430, 932], [844, 390]] as const
const SCREENS = [[768, 1024], [1024, 768], [1280, 720], [1440, 900]] as const
/** History, About and the certificate are pages to read; everything else fits the screen. Levels 6, 8 and 11 have the longest and the shortest names of techniques at their foot. */
const PAGES = { '/': true, '/level/3': true, '/level/6': true, '/level/8': true, '/level/11': true, '/play/1-1': true, '/daily': true, '/daily/months': true, '/lessons': true, '/lessons/x-wing': true, '/ranking': true, '/record': true, '/open': true, '/history': false, '/about': false, '/certificate': false }

/** Looks at a page in several sizes. Each fault comes once, with the sizes in which it shows. */
async function faultsIn(page: Page, sizes: readonly (readonly [number, number])[], oneScreen: boolean): Promise<string[]> {
  const where = new Map<string, string[]>()
  for (const [width, height] of sizes) {
    await resizeTo(page, width, height)
    for (const fault of await faultsOf(page, { oneScreen })) where.set(fault, [...where.get(fault) ?? [], `${width} x ${height}`])
  }
  return [...where].map(([fault, at]) => `${fault}  [${at.length === sizes.length ? 'every size' : at.join(', ')}]`)
}

for (const [path, oneScreen] of Object.entries(PAGES)) for (const { value: locale } of LOCALES) test.describe(() => {
  // A board opens only for somebody who is signed in.
  test.use({ who: path.startsWith('/play') ? 'player' : 'guest' })
  test(`${path} in ${locale}`, async ({ page, browserName, isMobile }) => {
    await speak(page.context(), locale)
    if (browserName === 'chromium') await watchShifts(page)
    await open(page, path)
    await stands(page)
    // What loads a moment later must have had its place from the start.
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(700)
    const faults = browserName === 'chromium' ? [...await shiftsOf(page), ...await strangeFontsOf(page)] : []
    faults.push(...await faultsIn(page, isMobile ? PHONES : SCREENS, oneScreen))
    // The dark paper changes no place, only what can be read.
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveClass(/dark/)
    await page.waitForTimeout(300) // colours glide
    faults.push(...(await faultsOf(page, { oneScreen })).filter(fault => fault.includes('pale')).map(fault => `dark: ${fault}`))
    expect(faults).toEqual([])
  })
})

for (const { value: locale } of LOCALES)
  test(`the longest names on the ring in ${locale}`, async ({ page, isMobile }) => {
    await speak(page.context(), locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/')
    await needle(page).focus()
    await page.keyboard.press('End') // 12-12
    const faults: string[] = []
    for (let level = 12; level; level--) {
      faults.push(...(await faultsIn(page, isMobile ? [[320, 568], [390, 664], [844, 390]] : [[768, 1024], [1024, 768]], true)).map(fault => `level ${level}: ${fault}`))
      for (let stage = 12; stage; stage--) await page.keyboard.press('ArrowLeft')
    }
    expect(faults).toEqual([])
  })

for (const { value: locale } of LOCALES)
  test(`settings and sign-in in ${locale}`, async ({ page, isMobile }) => {
    await speak(page.context(), locale)
    await page.emulateMedia({ reducedMotion: 'reduce' }) // a sheet stands at once
    await open(page, '/')
    const sizes = isMobile ? PHONES : SCREENS, faults: string[] = []
    const settings = await account(page)
    await expect(settings).toBeVisible()
    faults.push(...(await faultsIn(page, sizes, false)).map(fault => `settings: ${fault}`))
    await settings.click()
    await expect(page.locator('dialog input[name=username]')).toBeVisible()
    faults.push(...(await faultsIn(page, sizes, false)).map(fault => `sign-in: ${fault}`))
    expect(faults).toEqual([])
  })

test('the ways to the levels beside are open from the chevron to the last letter', async ({ page, isMobile }) => {
  await open(page, '/level/5')
  for (const [width, height] of isMobile ? PHONES : SCREENS) {
    await resizeTo(page, width, height)
    // What a finger meets there. The large number of the level reaches under this line, and must not take the press.
    const taken = await page.evaluate(() => [...document.querySelectorAll('.level-line > a')].flatMap(link => [...link.children].flatMap(part => {
      const { left, right, top, bottom } = part.getBoundingClientRect(), found: string[] = []
      for (let x = left + 1; x < right; x += 5) { const hit = document.elementFromPoint(x, (top + bottom) / 2); if (!link.contains(hit)) found.push(`${Math.round(x)}: ${hit?.closest('[class]')?.getAttribute('class')}`) }
      return found
    })))
    expect(taken, `${width} x ${height}`).toEqual([])
  }
  const chevron = (await page.locator('.level-line svg').first().boundingBox())!, x = chevron.x + chevron.width / 2, y = chevron.y + chevron.height / 2
  if (isMobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y)
  await expect(page).toHaveURL(/\/level\/4$/)
})

test.describe('on a slow line', () => {
  test.use({ serviceWorkers: 'block' }) // it would fetch the file by itself, past the hand that holds it back
  /** Holds the file of a page back until the function that it gives is called. */
  async function hold(page: Page, name: string): Promise<() => void> {
    let send: () => void = () => undefined
    const held = new Promise<void>(done => { send = done })
    await page.route(new RegExp(`/assets/${name}-[^/]+\\.js$`), async route => { await held; await route.continue() })
    return send
  }
  test('a press is answered while its page is still on the way', async ({ page }) => {
    const send = await hold(page, 'LevelPage')
    await open(page, '/')
    await expect(page.locator('.coming')).toHaveCount(0)
    await page.locator('button.instrument-big').click()
    await expect(page).toHaveURL(/\/level\/1$/)
    await expect(page.locator('.coming')).toHaveCount(1)
    await expect(page.locator('main.home')).toBeVisible()
    send()
    await expect(page.locator('main.level')).toBeVisible()
    await expect(page.locator('.coming')).toHaveCount(0)
  })
  test('the hub of the first picture stands where that of the page will stand', async ({ page }) => {
    const all = await hold(page, '[^/]+'), send = await hold(page, 'HomePage'), hub = async (part: string) => Object.values((await page.locator(part).boundingBox())!).map(Math.round)
    await page.goto('/', { waitUntil: 'commit' })
    await expect(page.locator('.first-hub')).toBeVisible()
    const drawn = await hub('.first-hub') // by index.html, before any script
    all()
    await expect(page.locator('.top-marks')).toBeVisible()
    expect(await hub('.first-hub')).toEqual(drawn) // by the shell
    send()
    await expect(page.locator('main.home')).toBeVisible()
    expect(await hub('.instrument-hub')).toEqual(drawn)
  })
})

test('what is no page says so, and leads home', async ({ page, allow }) => {
  allow(/404/) // the server says it too, and the browser writes that down
  await open(page, '/level/13')
  await page.locator('main.halt a').click()
  await expect(page).toHaveURL(/\/$/)
  await stands(page)
})
