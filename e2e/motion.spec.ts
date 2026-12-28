import type { Page } from '@playwright/test'
import { shiftsOf, watchShifts } from './look.ts'
import { expect, needle, open, test } from './stand.ts'

/** Sheets and pages take three seconds, so that a second act surely falls into the first. */
const slowly = (page: Page) => page.addStyleTag({ content: ':root { --ag-moderate-02: 3000ms !important }' })
const settings = async (page: Page) => { await page.locator('.top-marks button').click(); await expect(page.getByRole('dialog')).toBeVisible() }
/** Waits until nothing moves by itself, except the mark on the axis, which is no animation. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
async function press(page: Page, x: number, y: number, isMobile: boolean): Promise<void> { if (isMobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y) }

test('a switch turns by a press, by its line, by the space bar and by a pull, and stays as it is', async ({ page }) => {
  await open(page, '/')
  await settings(page)
  await page.locator('[data-level=board]').click()
  await rest(page)
  const line = page.locator('label.sheet-line', { has: page.getByRole('switch') }).first(), one = line.getByRole('switch')
  await expect(one).toHaveAttribute('aria-checked', 'false')
  await one.click()
  await expect(one).toHaveAttribute('aria-checked', 'true')
  await line.locator('span').first().click()
  await expect(one).toHaveAttribute('aria-checked', 'false')
  await one.press('Space')
  await expect(one).toHaveAttribute('aria-checked', 'true')
  const box = (await one.boundingBox())!, pull = async (from: number, to: number) => { await page.mouse.move(box.x + from, box.y + 12); await page.mouse.down(); await page.mouse.move(box.x + (from + to) / 2, box.y + 12); await page.mouse.move(box.x + to, box.y + 12); await page.mouse.up() }
  await pull(30, 8)
  await expect(one).toHaveAttribute('aria-checked', 'false')
  // A pull that comes back turns nothing.
  await pull(10, 20)
  await expect(one).toHaveAttribute('aria-checked', 'true')
  await pull(30, 10)
  await expect(one).toHaveAttribute('aria-checked', 'false')
  await page.mouse.move(box.x + 10, box.y + 12); await page.mouse.down()
  for (const x of [16, 24, 30, 20, 11]) await page.mouse.move(box.x + x, box.y + 12)
  await page.mouse.up()
  await expect(one).toHaveAttribute('aria-checked', 'false')
  await pull(10, 40)
  await expect(one).toHaveAttribute('aria-checked', 'true')
  await page.reload()
  await settings(page)
  await page.locator('[data-level=board]').click()
  await expect(one).toHaveAttribute('aria-checked', 'true')
})

test('a choice goes by a press and by the arrows, and its fields are twins', async ({ page }) => {
  await open(page, '/')
  await settings(page)
  const theme = page.getByRole('radiogroup').nth(1), fields = theme.getByRole('radio')
  await fields.nth(2).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(fields.nth(2)).toHaveAttribute('aria-checked', 'true')
  await fields.nth(2).press('ArrowRight')
  await expect(fields.nth(0)).toBeFocused()
  await fields.nth(0).press('ArrowRight')
  await expect(fields.nth(1)).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  const wide = await fields.evaluateAll(all => all.map(field => Math.round(field.getBoundingClientRect().width * 10)))
  expect(new Set(wide).size).toBe(1)
})

test('a sheet follows the finger, comes back after a small pull, and goes when it is thrown', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test move a finger')
  await open(page, '/')
  await settings(page)
  await rest(page)
  const cdp = await page.context().newCDPSession(page), sheet = page.locator('.sheet'), top = async () => Math.round((await sheet.boundingBox())!.y), still = await top()
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y }] })
  await finger('touchStart', still + 120)
  for (let by = 10; by <= 80; by += 10) await finger('touchMove', still + 120 + by)
  expect(await top()).toBeGreaterThan(still + 50)
  await page.waitForTimeout(200)
  await finger('touchEnd')
  await expect.poll(top).toBe(still)
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await finger('touchStart', still + 20)
  for (let by = 30; by <= 150; by += 30) await finger('touchMove', still + 20 + by)
  await finger('touchEnd')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a page of the sheet and the way back, however fast', async ({ page, browserName }) => {
  await open(page, '/')
  await settings(page)
  for (const level of ['data', 'board', 'data']) {
    await page.locator(`[data-level=${level}]`).click()
    await page.locator('.sheet-head > button').first().click()
    await expect(page.locator(`[data-level=${level}]`)).toBeFocused()
  }
  await rest(page)
  await expect(page.locator('[data-picture]')).toHaveCount(0)
  // Who picks no file after all is still in the settings: the field says "cancel" too, and its word rises to the sheet.
  await page.locator('[data-level=data]').click()
  await page.locator('dialog input[type=file]').dispatchEvent('cancel', { bubbles: true })
  await expect(page.getByRole('dialog')).toHaveCount(1)
  // Escape goes one step out, to where the player came from, and the next one leaves.
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-level=data]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet-room')).toHaveCount(0)
  // Safari gives a button no focus when it is pressed, and so there is none to give back.
  if (browserName !== 'webkit') await expect(page.locator('.top-marks button')).toBeFocused()
})

test('a press in the middle of a page change meets what stands there now', async ({ page, isMobile }) => {
  await open(page, '/')
  await slowly(page)
  const number = (await page.locator('button.instrument-big').boundingBox())!
  await press(page, number.x + number.width / 2, number.y + number.height / 2, isMobile)
  await expect(page.locator('main.level')).toBeVisible()
  const next = await page.evaluate(() => { const { left, top, width, height } = document.querySelector('.level-line > a:last-child')!.getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 } })
  await press(page, next.x, next.y, isMobile)
  await expect(page).toHaveURL(/\/level\/2$/)
})

test('the keys turn the ring while its page is still being uncovered', async ({ page }) => {
  await open(page, '/')
  await slowly(page)
  await page.locator('.top-marks a').nth(1).click()
  await expect(page.locator('main.lessons')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(needle(page)).toHaveAttribute('aria-valuenow', '2')
})

// WebKit has crashed here: a page that scrolls after one that fits the window.
test('a long page follows a short one, and the sheet that has led there is gone', async ({ page }) => {
  await open(page, '/')
  await settings(page)
  await page.locator('dialog a[href="/about"]').click()
  await expect(page.locator('main.about')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.top-marks a').nth(2).click()
  await expect(page.locator('main.home')).toBeVisible()
  await page.goBack()
  await expect(page.locator('main.about')).toBeVisible()
  await page.locator('a[href="/history"]').click()
  await expect(page.locator('main.history')).toBeVisible()
  await rest(page)
  await expect(page.locator('html')).not.toHaveAttribute('data-way')
})

// With a window that changes whether it can scroll, WebKit loses every twentieth of these pages (src/ui/motion/transition.ts).
test.describe('with a board among the pages', () => {
  test.use({ who: 'player' })
  test('who hurries through the pages and the sheets loses nothing', async ({ page }) => {
    await open(page, '/')
    await page.waitForTimeout(1700) // by then the files of all pages are here
    const paths = ['/daily', '/level/7', '/about', '/lessons', '/history', '/ranking', '/', '/record', '/play/1-1', '/certificate']
    for (let turn = 0; turn < 48; turn++) {
      const act = turn % 5 === 2 ? 'sheet' : turn % 7 === 3 ? 'back' : paths[(turn * 3) % paths.length]!
      await page.evaluate(act => {
        if (act === 'back') { history.back(); return }
        if (act === 'sheet') { document.querySelector<HTMLElement>('.top-marks button')?.click(); return }
        const link = Object.assign(document.createElement('a'), { href: act })
        document.body.append(link)
        link.click()
        link.remove()
      }, act)
      await page.waitForTimeout([20, 120, 60, 200][turn % 4]!)
    }
    await rest(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('main')).toHaveCount(1)
    await expect(page.locator('.sheet-room')).toHaveCount(0)
    await expect(page.locator('html')).not.toHaveAttribute('data-way')
  })
})

test('on the way back a page stands where it was left', async ({ page }) => {
  await open(page, '/history')
  // Its link in the middle of the window, where nothing lies over it: else the test itself would move the page once more.
  const left = await page.locator('#level-7 h2 a').evaluate(link => { link.scrollIntoView({ block: 'center' }); return Math.round(scrollY) })
  expect(left).toBeGreaterThan(500)
  await page.locator('#level-7 h2 a').click()
  await expect(page.locator('main.level')).toBeVisible()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.goBack()
  await expect(page.locator('main.history')).toBeVisible()
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(left)
})

test('who asks for no movement gets none, and misses nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await page.evaluate(() => { const seen: string[] = Object.assign(window, { seen: [] }).seen; const look = () => { for (const a of document.getAnimations()) if ((a.effect?.getComputedTiming().activeDuration as number) > 1) seen.push(`${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'script'} on ${(a.effect as KeyframeEffect).target?.className}`); requestAnimationFrame(look) }; look() })
  await settings(page)
  await page.locator('[data-level=board]').click()
  await page.getByRole('switch').first().click()
  await page.locator('.sheet-head > button').first().click()
  await page.keyboard.press('Escape')
  await page.locator('.top-marks a').first().click()
  await expect(page.locator('main.daily')).toBeVisible()
  await page.goBack()
  await expect(page.locator('main.home')).toBeVisible()
  expect(await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)])).toEqual([])
})

test('nothing shifts while sheets open and pages change', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium measures shifts')
  await watchShifts(page)
  await open(page, '/')
  await settings(page)
  await page.locator('[data-level=data]').click()
  await page.locator('.sheet-head > button').first().click()
  await page.locator('button.settings-account').click()
  await page.getByRole('dialog').locator('button[type=submit]').click()
  await page.keyboard.press('Escape')
  await page.locator('.top-marks a').first().click()
  await expect(page.locator('main.daily')).toBeVisible()
  await page.goBack()
  await expect(page.locator('main.home')).toBeVisible()
  await rest(page)
  // A shift within half a second of a press is not counted by the browser; here it is.
  expect(await page.evaluate(() => performance.getEntriesByType('layout-shift').length)).toBe(0)
  expect(await shiftsOf(page)).toEqual([])
})
