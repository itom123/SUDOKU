import type { Page } from '@playwright/test'
import { boardOf, expect, needle, open, solve, test } from './stand.ts'

/** Everything takes ten times as long, so that a movement can be looked at while it runs. */
const slowly = (page: Page) => page.addInitScript(() => {
  const add = () => { const style = document.createElement('style'); style.textContent = ':root { --ag-fast-02: 1100ms !important; --ag-moderate-01: 1500ms !important; --ag-moderate-02: 2400ms !important; --ag-slow-01: 4000ms !important }'; document.documentElement.append(style) }
  if (document.documentElement) add(); else new MutationObserver((_, eye) => { if (document.documentElement) { eye.disconnect(); add() } }).observe(document, { childList: true })
})
/** The marks of the ring by their kind, and how far the farthest corner of them lies from the middle. */
const marks = (page: Page): Promise<Record<string, number>> => page.evaluate(() => {
  const all: Record<string, number> = {}
  let far = 0
  for (const path of document.querySelectorAll('.instrument-mark')) {
    const d = path.getAttribute('d')!
    all[path.getAttribute('data-is')!] = (d.match(/Z/g) ?? []).length
    for (const [, x, y] of d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) far = Math.max(far, Math.hypot(Number(x), Number(y)))
  }
  return { ...all, far: Math.round(far) }
})
/** Waits until nothing moves by itself, except the mark on the axis, which is no animation. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), { timeout: 15_000 }).toBe(0)
const go = (page: Page, path: string) => page.evaluate(path => { const link = Object.assign(document.createElement('a'), { href: path }); document.body.append(link); link.click(); link.remove() }, path)

test('the ring unfolds from the needle when the player comes, and is whole in the end', async ({ page }) => {
  await slowly(page)
  await open(page, '/')
  const early = await marks(page)
  expect((early.locked ?? 0) + (early.open ?? 0)).toBeLessThan(144)
  await rest(page)
  expect(await marks(page)).toEqual({ locked: 130, open: 14, done: 0, far: 342 })
  await expect(page.locator('.instrument')).not.toHaveAttribute('data-arrive')
})

test('on the way back the ring stands at once', async ({ page }) => {
  await open(page, '/')
  await rest(page)
  const whole = await marks(page)
  await page.locator('button.instrument-big').click()
  await expect(page.locator('main.level')).toBeVisible()
  await rest(page)
  await page.goBack()
  await expect(page.locator('main.home')).toBeVisible()
  expect(await marks(page)).toEqual(whole)
})

test('a turn, a press and another page interrupt the arrival, and nothing is left half done', async ({ page }) => {
  await slowly(page)
  await open(page, '/')
  for (const key of ['ArrowRight', 'ArrowRight', 'End', 'ArrowLeft', 'Home', 'ArrowRight']) await page.keyboard.press(key)
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-2, /)
  for (const path of ['/daily', '/lessons', '/']) await go(page, path)
  await expect(page.locator('main.home')).toBeVisible()
  await rest(page)
  expect(await marks(page)).toMatchObject({ far: 342 })
  await expect(page.locator('main')).toHaveCount(1)
  // Whoever turned the ring finds it as he left it.
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-2, /)
  await expect(page.locator('.instrument-hub-word')).toHaveText('Play')
})

test('over a closed board the hub runs dry, and says its words only once', async ({ page }) => {
  await open(page, '/')
  const hub = page.locator('.instrument-hub')
  await expect(hub).toHaveText(/^Play/)
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect(hub).toHaveAttribute('data-shut')
  await rest(page)
  await expect(hub.locator('.instrument-hub-word')).toHaveText(['Closed'])
  await page.keyboard.press('ArrowLeft')
  await expect(hub).not.toHaveAttribute('data-shut')
  await rest(page)
  await expect(hub.locator('.instrument-hub-word')).toHaveText(['Play'])
})

test('the hub answers a press on it and on the figure, and a pull is no press', async ({ page, isMobile }) => {
  await open(page, '/')
  await rest(page)
  const hub = page.locator('.instrument-hub'), { x, y, width } = (await hub.boundingBox())!, at = [x + width / 2, y + 70] as const
  await page.mouse.move(...at)
  await page.mouse.down()
  await expect(hub).toHaveAttribute('data-pressed')
  await page.mouse.move(at[0] - 60, at[1])
  await expect(hub).not.toHaveAttribute('data-pressed')
  await page.mouse.up()
  await expect(page).toHaveURL(/\/$/)
  if (!isMobile) return // on a wide window the figure lies in the hub
  await rest(page) // a finger that meets a ring on its way only stops it
  await page.waitForTimeout(100) // and what comes at once after a pull still belongs to it
  const figure = (await page.locator('.instrument-figure').boundingBox())!
  await page.mouse.move(figure.x + 40, figure.y + 40)
  await page.mouse.down()
  await expect(hub).toHaveAttribute('data-pressed')
  await page.mouse.up()
  await expect(page).toHaveURL(/\/play\//)
})

test('a board that was finished since the last visit fills its mark in front of the player', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'one browser that plays a whole board is enough')
  test.slow()
  await open(page, '/')
  await rest(page)
  expect(await marks(page)).toMatchObject({ done: 0 })
  await go(page, '/play/1-1')
  await expect(page.locator('main.play')).toBeVisible()
  await solve(page, '1-1')
  await expect(page.locator('.play-done, .play-done-rings').first()).toBeVisible()
  await page.addStyleTag({ content: ':root { --ag-moderate-02: 2400ms !important }' })
  await go(page, '/')
  await expect(page.locator('main.home')).toBeVisible()
  // The ring rises first, and the mark in it is still what it was. Then ink runs into its outline.
  await expect.poll(async () => (await marks(page)).open).toBe(15)
  await rest(page)
  expect(await marks(page)).toMatchObject({ done: 1, open: 14 })
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-2, /)
})

test('a month follows a month in the ring, however fast', async ({ page, allow }) => {
  allow(/404/) // a day after the last file has the boards of an earlier one, and the browser says that it has looked for its own
  await page.clock.setFixedTime(new Date('2027-02-17T10:00:00Z'))
  await open(page, '/daily')
  await rest(page)
  expect(await marks(page)).toMatchObject({ open: 17, locked: 11 })
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(/\/daily\/2027-01$/)
  await expect(needle(page)).toHaveAttribute('aria-valuenow', '31')
  // The keys go on in the other month at once.
  await page.keyboard.press('ArrowLeft')
  await expect(needle(page)).toHaveAttribute('aria-valuenow', '30')
  await rest(page)
  expect(await marks(page)).toMatchObject({ open: 31, locked: 0 })
})

test('the links of a chain draw themselves, the notes that fall are struck, and the picture is as before', async ({ page }) => {
  await open(page, '/lessons/xy-chain')
  await page.locator('.lesson-board svg').first().waitFor()
  const on = page.locator('.lesson-acts > button').last()
  /** The next step, and in the same moment its strokes are held. How many masks lie over the picture then, and over how many of its paths. */
  const step = () => page.evaluate(async () => {
    document.querySelector<HTMLElement>('.lesson-acts > button:last-child')!.click()
    await new Promise(done => setTimeout(done))
    const masks = document.querySelectorAll('.board-picture mask')
    masks.forEach(mask => mask.getAnimations({ subtree: true }).forEach(stroke => stroke.pause()))
    return [masks.length, [...document.querySelectorAll<SVGElement>('.board-link, .board-fall')].filter(path => path.style.mask).length]
  })
  expect(await step()).toEqual([0, 0]) // where to look: nothing is drawn yet
  expect(await step()).toEqual([1, 2]) // the links, strong and weak
  expect(await step()).toEqual([2, 3]) // what falls is struck while the links are still on their way
  await expect(page.locator('.lesson-steps > i[data-on]')).toHaveCount(4)
  await page.evaluate(() => document.getAnimations().forEach(stroke => stroke.finish()))
  await expect(page.locator('.board-picture mask')).toHaveCount(0)
  expect(await page.locator('.board-link, .board-fall').evaluateAll(all => all.filter(path => (path as SVGElement).style.mask).length)).toBe(0)
  // The player's turn: the way on is closed until the answer is there.
  await on.click()
  await expect(on).toHaveAttribute('aria-disabled', 'true')
  await page.locator('.lesson-acts > button').first().click()
  await expect(on).not.toHaveAttribute('aria-disabled')
})

test.describe('on a slow line', () => {
  test.use({ serviceWorkers: 'block' }) // it would fetch the file past the hand that holds it back
  test('a lesson draws the figure of its board until the board is there', async ({ page }) => {
    let send: () => void = () => undefined
    const held = new Promise<void>(done => { send = done })
    await page.route(/\/assets\/lessons-[^/]+\.js$/, async route => { await held; await route.continue() })
    await open(page, '/lessons/x-wing')
    await expect(page.locator('.lesson-board > .ink-coming')).toBeVisible()
    await expect(page.locator('.lesson-acts > button').last()).toHaveAttribute('aria-disabled', 'true')
    send()
    await expect(page.locator('.lesson-board .board-picture')).toBeVisible()
    await expect(page.locator('.lesson-board .ink-coming')).toHaveCount(0)
    await expect(page.locator('.lesson-acts > button').last()).not.toHaveAttribute('aria-disabled')
  })
})

test('a board that is pasted fills the hub, opens out of it, and is there again on the way back', async ({ page }) => {
  await open(page, '/open')
  const { givens } = boardOf('3-6'), paste = (text: string) => page.evaluate(text => { const data = new DataTransfer(); data.setData('text', text); document.querySelector('.own-signs')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })) }, text)
  const act = page.getByRole('button', { name: /^Play/ })
  await expect(act).toBeDisabled()
  await paste(givens)
  await expect(act).toBeEnabled()
  // Whatever the window, it can be read once.
  await expect.poll(() => page.getByText('one solution', { exact: true }).evaluateAll(all => all.filter(part => part.getBoundingClientRect().width > 40).length)).toBe(1)
  await expect(page.locator('.own-board .board-figure > rect[data-is=given]')).toHaveCount(givens.replaceAll('.', '').length)
  await act.click()
  await expect(page.locator('.own-game main')).toBeVisible()
  await expect(page.locator('main.own')).toHaveCount(0)
  await page.goBack()
  await expect(page.locator('.own-game')).toHaveCount(0)
  await expect(page.locator('.own-signs')).toHaveValue(givens.replace(/.{9}(?=.)/g, '$&\n'))
  await expect(act).toBeEnabled()
})

test('on a phone on its side every word beside the numbers has its room', async ({ page }) => {
  for (const [width, height] of [[568, 320], [667, 331], [844, 340]] as const) {
    await page.setViewportSize({ width, height })
    await open(page, '/')
    expect(await page.evaluate(() => document.querySelector('.instrument-over')!.getBoundingClientRect().top - document.querySelector('main')!.getBoundingClientRect().top), `${width} x ${height}`).toBeGreaterThanOrEqual(0)
    await open(page, '/open')
    const at = await page.evaluate(() => {
      const box = (name: string) => document.querySelector(name)!.getBoundingClientRect()
      return { page: box('main').top, number: box('.instrument-count > .ink-big').top, name: box('.instrument-score > .instrument-name').bottom, from: box('.own-says').top, to: box('.own-says').bottom, act: box('.own-act').top }
    })
    expect(at.number, `${width} x ${height}`).toBeGreaterThanOrEqual(at.page)
    expect(at.from, `${width} x ${height}`).toBeGreaterThanOrEqual(at.name)
    expect(at.act - at.to, `${width} x ${height}`).toBeGreaterThanOrEqual(8)
  }
})

test('whoever asks for no movement finds every end at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  expect(await marks(page)).toMatchObject({ far: 342, open: 14 })
  await page.keyboard.press('End')
  await expect(page.locator('.instrument-hub-word')).toHaveText(['Closed'])
  await go(page, '/lessons/xy-chain')
  await page.locator('.lesson-board svg').first().waitFor()
  for (let i = 0; i < 3; i++) await page.locator('.lesson-acts > button').last().click()
  await expect(page.locator('.board-picture mask')).toHaveCount(0)
  await expect(page.locator('.board-fall')).not.toHaveAttribute('d', '')
  expect(await page.evaluate(() => document.getAnimations().filter(a => Number(a.effect?.getComputedTiming().activeDuration) > 1).length)).toBe(0)
})
