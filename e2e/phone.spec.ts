import type { BrowserContext, BrowserContextOptions, Page } from '@playwright/test'
import { LOCALES } from '../src/i18n/index.ts'
import { handOn } from './hand.ts'
import { faultsOf, resizeTo } from './look.ts'
import { boardOf, expect, kept, letIn, needle, newPlayer, NO_NETWORK, open, PLAYER, readBoard, signIn, solve, speak, synced, test } from './stand.ts'

// What docs/PHONE.md promises.

// Nobody plays without an account. What is about the sign-in itself begins with a guest.
test.use({ who: 'player' })

const FINGERS = 'only Chromium lets a test move a finger'
const PAGES = ['/', '/level/3', '/play/1-1', '/daily', '/lessons', '/lessons/x-wing', '/ranking', '/record', '/certificate', '/open', '/history', '/about']
const scale = (page: Page) => page.evaluate(() => visualViewport!.scale), marked = (page: Page) => page.evaluate(() => String(getSelection()).trim())
const settings = async (page: Page) => { await page.locator('.top-marks button').click(); await expect(page.getByRole('dialog')).toBeVisible() }
const line = (page: Page, name: string) => page.locator('dialog .sheet-line', { hasText: name })
/** Waits until nothing moves by itself. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
/** The middle of every part of this kind, as a finger meets it. */
const middles = (page: Page, selector: string) => page.locator(selector).evaluateAll(all => all.map(each => { const { x, y, width, height } = each.getBoundingClientRect(); return [x + width / 2, y + height / 2] as const }))
/** Which part of the page is in sight: its left and its upper edge, and how much of its width. */
const seen = (page: Page) => page.evaluate(() => ({ left: Math.round(visualViewport!.pageLeft), top: Math.round(visualViewport!.pageTop), wide: Math.round(visualViewport!.width) }))
/** The board, the day or the lesson that the needle of the ring reads. */
const turnedTo = async (page: Page) => (await needle(page).getAttribute('aria-valuetext'))!
/** The game has an icon of its own, and was opened from there. */
const fromIcon = (page: Page): Promise<unknown> => page.context().addInitScript(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }) })
/** Five boards of the third level are done: by the player, or in this browser before there was one. */
const progress = (page: Page, whose = `p${PLAYER.id}`): Promise<unknown> => page.addInitScript(name => {
  if (localStorage.getItem(name)) return
  const records = [1, 2, 3, 4, 5].map(stage => ({ stage: `3-${stage}`, first: stage * 86_400_000, best: 600_000 + stage, clean: true, plays: 1 }))
  localStorage.setItem(name, JSON.stringify({ records, games: [], settings: null }))
}, `ag-sudoku:v1:${whose}`)
/** A page on another phone, where the player has signed in as well, or where nobody has. */
async function phoneOf(device: (options: BrowserContextOptions) => Promise<BrowserContext>, options: BrowserContextOptions, who: 'player' | 'guest' = 'player'): Promise<Page> {
  const context = await device(options)
  await letIn(context, who)
  return context.newPage()
}
/** Two fingers enlarge what lies on top, and one finger moves it. */
async function enlarges(page: Page, hand: Awaited<ReturnType<typeof handOn>>, what: string): Promise<void> {
  await rest(page)
  await hand.spread(195, 600)
  expect(await scale(page), `two fingers on ${what}`).toBeGreaterThan(1.5)
  const { left } = await seen(page)
  await hand.pull(195, 500, -120, 0)
  expect((await seen(page)).left, `one finger on ${what}, enlarged`).toBeGreaterThan(left + 20)
  await expect(page.getByRole('dialog')).toBeVisible()
}

test.describe('a calm finger', () => {
  test('two fingers and two taps enlarge no page, until the player asks for it', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    test.slow()
    const hand = await handOn(page), where = page.locator('.toast-words', { hasText: 'Zoom with two fingers' }), size = page.viewportSize()!
    // On a large board two fingers open the close view. That is an answer, and no notice comes.
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/play/11-1')
    await rest(page)
    const close = page.locator('.board-scroll[data-close]'), large = await middles(page, '[role=gridcell]')
    await expect(close).toHaveCount(0)
    await hand.spread(195, large[Math.floor(large.length / 2)]![1])
    await expect(close).toHaveCount(1)
    await expect(where).toHaveCount(0)
    await page.setViewportSize(size)
    // Two thumbs that play and roll a little, each its own way.
    await open(page, '/play/1-1')
    await rest(page)
    const cells = await middles(page, '[role=gridcell]'), keys = await middles(page, '.pad-key')
    for (const nth of [0, 1, 2]) {
      const [[x, y], [u, v]] = [cells[nth]!, keys[nth]!]
      await hand.touch('touchStart', [x, y, 1])
      await hand.touch('touchStart', [x, y, 1], [u, v, 2])
      await hand.touch('touchMove', [x, y - 8, 1], [u, v + 8, 2])
      await hand.touch('touchEnd', [x, y - 8, 1])
      await hand.touch('touchEnd', [u, v + 8, 2])
    }
    await expect(where).toHaveCount(0)
    // A hand lies on the phone, and a finger of the other one pulls.
    await open(page, '/about')
    const lies = [60, 330, 1] as const
    await hand.touch('touchStart', lies)
    await hand.touch('touchStart', lies, [120, 330, 2])
    for (let i = 1; i <= 10; i++) await hand.touch('touchMove', lies, [120 + 20 * i, 330, 2])
    await hand.touch('touchEnd', [320, 330, 2])
    await hand.touch('touchEnd', lies)
    await expect(where).toHaveCount(0)
    // Two fingers that want to enlarge the page are told where the switch is: once, and not again on any page.
    await hand.spread(195, 330)
    await expect(where).toHaveText('Zoom with two fingers: Settings, Board')
    await expect(where).toBeVisible()
    for (const path of PAGES) {
      await open(page, path)
      for (const [x, y] of [[195, 30], [195, 330], [195, 600]] as const) { await hand.spread(x, y); expect(await scale(page), `two fingers on ${path} at ${y}`).toBe(1) }
      await expect(where, `told again on ${path}`).toHaveCount(0)
      await hand.tap(195, 330); await hand.tap(195, 330)
      await page.waitForTimeout(350)
      expect(await scale(page), `two taps on ${path}`).toBe(1)
    }
    await open(page, '/')
    await settings(page)
    await hand.spread(195, 400)
    expect(await scale(page)).toBe(1)
    await page.locator('[data-level=board]').click()
    await line(page, 'Zoom with two fingers').getByRole('switch').click()
    // It is a wish of the player, and it holds on every page and from now on. Nobody has to be told of the switch then, even if this device has never said it.
    await page.evaluate(() => localStorage.removeItem('ag-sudoku:spread'))
    for (const path of ['/', '/play/1-1', '/ranking', '/about']) {
      await open(page, path)
      await hand.spread(195, 330)
      expect(await scale(page), `two fingers on ${path}, when they are asked for`).toBeGreaterThan(1.5)
      await expect(where, `told on ${path}, where the zoom is on`).toHaveCount(0)
    }
    // Over a sheet as well.
    for (const way of ['', '[data-level=board]', '[data-level=ranking]', '[data-level=data]']) {
      await open(page, '/')
      await settings(page)
      if (way) await page.locator(way).click()
      await enlarges(page, hand, `the sheet ${way}`)
    }
  })

  test('a finger that rests marks no word and lifts no link, except where something can be taken along', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    const hand = await handOn(page), events: string[] = []
    await page.exposeFunction('told', (what: string) => { events.push(what) })
    await page.addInitScript(() => { for (const kind of ['dragstart', 'pointercancel', 'selectstart']) addEventListener(kind, () => (window as unknown as { told(what: string): void }).told(kind), true) })
    const on = async (selector: string) => { const box = (await page.locator(selector).first().boundingBox())!; return [box.x + Math.min(30, box.width / 2), box.y + Math.min(14, box.height / 2)] as const }
    for (const [path, ...parts] of [['/', '.top-marks a[href="/ranking"]', '.instrument-hub', '.instrument-name'], ['/level/3', '.level-foot a:nth-child(2)', '.level-words', '.level-line a'], ['/history', '.history-text .reading', '.history-plate'], ['/about', '.about-text p']] as const) {
      await open(page, path)
      for (const part of parts) {
        await hand.rest(...await on(part))
        expect([await marked(page), events.splice(0)], `${part} on ${path}`).toEqual(['', []])
      }
    }
    // The time stands where the finger has just written the last digit.
    await open(page, '/play/1-1')
    await solve(page, '1-1')
    await expect(page.locator('.play-done')).toBeVisible()
    for (const part of ['.play-done-time .ink-big', '.play-done-twins b']) {
      await hand.rest(...await on(part))
      expect([await marked(page), events.splice(0)], part).toEqual(['', []])
    }
    // The same finger on words that may be marked: so the gesture above was a real one.
    await open(page, '/history')
    await page.evaluate(() => { const words = document.querySelector<HTMLElement>('.history-text .reading')!; words.style.setProperty('--marks', 'text') })
    await hand.rest(...await on('.history-text .reading'))
    expect(await marked(page)).not.toBe('')
  })

  test('no menu comes up under a finger, but the mouse keeps its own', async ({ page, isMobile }) => {
    const menu = (selector: string, pointerType: string) => page.locator(selector).first().evaluate((at, pointerType) => {
      at.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType, pointerId: 7 }))
      const open = at.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType })), lifts = at.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true }))
      at.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType, pointerId: 7 }))
      return [open, lifts]
    }, pointerType)
    await open(page, '/history')
    for (const part of ['.top-marks a', '.history-text h2 a', '.history-plate svg', '.reading']) {
      expect(await menu(part, 'touch'), part).toEqual([false, false])
      expect(await menu(part, 'mouse'), part).toEqual([true, true])
    }
    // A source is there to be opened, copied and passed on.
    expect(await menu('.history-sources a', 'touch')).toEqual([true, true])
    if (isMobile) return
    // With a real mouse words are marked as on any page.
    const words = (await page.locator('.history-text .reading').first().boundingBox())!
    await page.mouse.move(words.x + 4, words.y + 12)
    await page.mouse.down()
    await page.mouse.move(words.x + 200, words.y + 12, { steps: 4 })
    await page.mouse.up()
    expect((await marked(page)).length).toBeGreaterThan(8)
  })

  test.describe('before anybody has signed in', () => {
    test.use({ who: 'guest' })
    test('two fingers enlarge the sign-in too, for whoever has asked for that', async ({ page, browserName, isMobile }) => {
      test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
      const hand = await handOn(page), ask = async () => { await open(page, '/'); await settings(page); await page.locator('button.settings-account').click(); await expect(page.locator('dialog input[name=password]')).toBeVisible() }
      await ask()
      await rest(page)
      await hand.spread(195, 600)
      expect(await scale(page)).toBe(1)
      await open(page, '/')
      await settings(page)
      await page.locator('[data-level=board]').click()
      await line(page, 'Zoom with two fingers').getByRole('switch').click()
      await ask()
      await enlarges(page, hand, 'the sign-in')
    })

    test('what is written in and what can be taken along can be marked, and no field makes a phone zoom', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      /** Whether a finger marks the words of a part, and how large they are. */
      const of = (selector: string) => page.locator(selector).first().evaluate(at => {
        document.documentElement.setAttribute('data-finger', '')
        const style = getComputedStyle(at) as CSSStyleDeclaration & { webkitUserSelect: string }
        return [style.webkitUserSelect || style.userSelect, parseFloat(style.fontSize)] as const
      })
      const fields = async (...selectors: string[]) => { for (const selector of selectors) { const [marks, size] = await of(selector); expect(marks, selector).toBe('text'); expect(size, selector).toBeGreaterThanOrEqual(16) } }
      await open(page, '/open')
      await fields('.own-signs')
      await open(page, '/certificate')
      await fields('.certificate-tools input')
      await open(page, '/history')
      expect((await of('.history-sources a'))[0]).toBe('text')
      for (const part of ['.reading', 'h2 a', '.top-marks small']) expect((await of(part))[0], part).toBe('none')
      await signIn(page, newPlayer())
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await settings(page)
      await page.locator('[data-level=ranking]').click()
      await fields('.ranking-name input')
      await open(page, '/')
      await settings(page)
      await page.locator('.settings-act').click()
      await page.locator('.sheet-foot > button').last().click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await settings(page)
      await page.locator('button.settings-account').click()
      await fields('input[name=username]', 'input[name=password]')
    })
  })

  test('the mouse marks words in a sheet as it does on a page', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a phone has no mouse')
    await open(page, '/')
    await settings(page)
    await rest(page)
    await page.locator('dialog h2').dblclick()
    expect(await marked(page)).toBe('Settings')
    await open(page, '/about')
    await page.locator('.about-text li button').first().click()
    await rest(page)
    await page.locator('.about-licence').dblclick({ position: { x: 40, y: 12 } })
    expect(await marked(page)).not.toBe('')
  })

  test('fingers that are faster than the eye write every digit, and mark nothing', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    await open(page, '/play/1-1')
    const hand = await handOn(page), { givens, solution } = boardOf('1-1'), empty = [...givens].flatMap((given, cell) => (given === '.' ? [cell] : [])).slice(0, 14)
    const middle = async (selector: string) => { const { x, y, width, height } = (await page.locator(selector).boundingBox())!; return [x + width / 2, y + height / 2] as const }
    const cells = new Map<number, readonly [number, number]>(), keys = new Map<string, readonly [number, number]>()
    for (const cell of empty) cells.set(cell, await middle(`[role=gridcell][data-cell="${cell}"]`))
    for (let digit = 1; digit < 10; digit++) keys.set(String(digit), await middle(`.pad-key >> nth=${digit - 1}`))
    const before = Date.now()
    for (const cell of empty) { await hand.tap(...cells.get(cell)!); await hand.tap(...keys.get(solution[cell]!)!) }
    expect((Date.now() - before) / 28, 'milliseconds from tap to tap').toBeLessThan(120)
    await expect.poll(async () => { const board = await readBoard(page); return empty.map(cell => board[cell]).join('') }).toBe(empty.map(cell => solution[cell]).join(''))
    // The same key again and again: written, taken away, written
    for (let i = 0; i < 9; i++) await hand.tap(...keys.get(solution[empty.at(-1)!]!)!)
    expect([await scale(page), await marked(page)]).toEqual([1, ''])
  })

  test('a pull at the page moves nothing behind it, and a computer still swipes back', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium', 'the WebKit of a computer does not know the rule, and lets no test move a finger')
    /** Under a finger, and then under the mouse or the pad of a computer. */
    const over = () => page.evaluate(() => [true, false].map(finger => { document.documentElement.toggleAttribute('data-finger', finger); const { overscrollBehaviorX: x, overscrollBehaviorY: y } = getComputedStyle(document.documentElement); return `${x} ${y}` }))
    await open(page, '/history')
    expect(await over()).toEqual(['none none', 'auto auto'])
    await open(page, '/')
    expect(await over()).toEqual(['none none', 'none none'])
    if (!isMobile) return
    const hand = await handOn(page)
    for (const path of ['/', '/play/1-1', '/level/3', '/record']) {
      await open(page, path)
      const top = () => page.evaluate(() => [scrollY, visualViewport!.offsetTop, document.querySelector('.app')!.getBoundingClientRect().top])
      await hand.touch('touchStart', [195, 200])
      for (let y = 220; y < 600; y += 40) await hand.touch('touchMove', [195, y])
      expect(await top(), path).toEqual([0, 0, 0])
      await hand.touch('touchEnd')
    }
  })

  test('a pull to the side leads back no page, where a list, a sheet or the close view of a board lies under the finger', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium goes back by such a pull, and lets a test do it')
    test.slow()
    const { touch } = await handOn(page), places: Record<string, () => Promise<unknown>> = {
      '.sheet-body': async () => { await open(page, '/'); await settings(page) },
      '.board-scroll[data-close]': async () => { await open(page, '/'); await open(page, `/open#${boardOf('12-1').givens}`); await page.locator('main button').last().click({ force: true }); await page.locator('.board-scroll').waitFor(); if (!await page.locator('.board-scroll[data-close]').count()) await page.locator('.play-tools > .play-tool').last().click() },
      '.ranking-list': () => open(page, '/ranking'),
    }
    await page.setViewportSize({ width: 375, height: 548 })
    for (const [box, go] of Object.entries(places)) for (const [steps, wait] of [[7, 6], [13, 9]] as const) {
      await open(page, '/about')
      await go()
      await rest(page)
      // Such a box hands the pull on, and the root says no. If it kept it, the browser would ask nobody.
      expect(await page.locator(box).first().evaluate(at => [getComputedStyle(at).overscrollBehaviorX, getComputedStyle(at).overscrollBehaviorY, getComputedStyle(document.documentElement).overscrollBehaviorX]), box).toEqual(['auto', 'contain', 'none'])
      const { x, y, height } = (await page.locator(box).first().boundingBox())!, at = page.url(), from = [x + 60, y + height / 2] as const
      await touch('touchStart', from)
      for (let i = 1; i <= steps; i++) { await touch('touchMove', [from[0] + 220 * i / steps, from[1]]); await page.waitForTimeout(wait) }
      await touch('touchEnd')
      await page.waitForTimeout(500)
      expect(page.url(), `${box}, in ${steps} steps`).toBe(at)
    }
  })

  test('Safari finds no place where two fingers may zoom, and no way back at the edge of a drag', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'this is about WebKit alone')
    // In WebKit a box that scrolls forgets what stands around it. So every place has to say it itself (docs/PHONE.md).
    const loose = () => page.evaluate(() => {
      const found = new Set<string>()
      for (let y = 4; y < innerHeight; y += 12) for (let x = 4; x < innerWidth; x += 12) {
        const at = document.elementFromPoint(x, y)
        if (at && /auto|manipulation|pinch-zoom/.test(getComputedStyle(at).touchAction)) found.add(`${at.nodeName}.${at.getAttribute('class')} ${getComputedStyle(at).touchAction}`)
      }
      return [...found]
    })
    /** Whether the page lets the browser have this event. */
    const lets = (kind: string) => page.evaluate(kind => document.body.dispatchEvent(new Event(kind, { bubbles: true, cancelable: true })), kind)
    for (const path of PAGES) { await open(page, path); expect(await loose(), path).toEqual([]) }
    await open(page, '/')
    expect(await lets('gesturestart')).toBe(false)
    // The WebKit of a computer knows no touches, so this one is made by hand.
    const touch = (selector: string, x: number) => page.locator(selector).first().evaluate((target, clientX) => { const touches = [{ identifier: 0, clientX, clientY: 400, target }]; return target.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true, cancelable: true }), { touches, changedTouches: touches })) }, x)
    expect([await touch('.instrument-ring', 5), await touch('.instrument-ring', 385), await touch('.instrument-ring', 200)]).toEqual([false, false, true])
    // A button at the edge is pressed there, and a refused touch would never become a press.
    expect(await touch('.instrument-hub', 5)).toBe(true)
    await settings(page)
    expect(await loose()).toEqual([])
    await page.locator('[data-level=board]').click()
    await line(page, 'Zoom with two fingers').getByRole('switch').click()
    expect(await lets('gesturestart')).toBe(true)
    await open(page, '/play/1-1')
    expect([await touch('.board-grid', 10), await touch('.board-grid', 200)]).toEqual([false, true])
    expect((await loose()).length).toBeGreaterThan(0)
    // Safari has enlarged the page to twice its size, and nobody has asked for two fingers. Without them there is no way to the rest of it.
    await page.evaluate(() => localStorage.clear())
    await page.setViewportSize({ width: 195, height: 332 })
    await open(page, '/')
    expect(await lets('gesturestart')).toBe(true)
  })
})

test.describe('a press counts', () => {
  test('on the mark in the middle, although it redraws itself under the finger, and the page stays the same one', async ({ page, isMobile }) => {
    /** A letter of the mark. Its exact middle is empty. */
    const letter = () => page.evaluate(() => { const { x, y, width, height } = document.querySelector('.top-marks .ag-mark path')!.getBoundingClientRect(); return [x + width * 0.5, y + height * 0.35] as const })
    const press = (x: number, y: number) => (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)), same = () => page.evaluate(() => 'before' in window)
    await page.clock.install()
    await open(page, '/daily')
    await page.evaluate(() => { Object.assign(window, { before: true }) })
    await press(...await letter())
    await expect(page.locator('main.home')).toBeVisible()
    expect(await same()).toBe(true)
    // The same with any link that exchanges what stands in it.
    await page.evaluate(() => {
      const link = document.createElement('a'), part = () => Object.assign(document.createElement('i'), { style: 'display: block; height: 60px' })
      Object.assign(link, { href: '/daily', style: 'position: fixed; z-index: 9; top: 200px; left: 100px; width: 60px' }).append(part())
      link.addEventListener('click', () => link.replaceChildren(part()))
      document.body.append(link)
    })
    await press(130, 230)
    await expect(page.locator('main.daily')).toBeVisible()
    expect(await same()).toBe(true)
    // And a press that lasts while the mark moves by itself.
    await page.clock.runFor(10_000)
    await expect(page.locator('.top-marks .ag-mark')).toHaveAttribute('data-phase', 'rest')
    await page.mouse.move(...await letter())
    await page.mouse.down()
    for (let i = 0; i < 200 && await page.locator('.top-marks .ag-mark').getAttribute('data-phase') === 'rest'; i++) await page.clock.runFor(50)
    await page.clock.runFor(200)
    await page.mouse.up()
    await expect(page.locator('main.home')).toBeVisible()
  })

  test('two thumbs lose no digit, whichever of them comes or goes first, and neither does a hand that lies on the board', async ({ device, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    test.slow()
    for (const [stage, height] of [['1-1', 664], ['11-1', 844]] as const) {
      const page = await phoneOf(device, { viewport: { width: 390, height } }), { touch, tap } = await handOn(page), { side, givens, solution } = boardOf(stage)
      await open(page, `/play/${stage}`)
      await rest(page)
      const cells = await middles(page, '[role=gridcell]'), keys = await middles(page, '.pad-key'), lies = Math.floor(side / 2) * side
      const empty = [...givens].flatMap((given, cell) => (given === '.' && cell !== lies ? [cell] : [])).slice(0, 16), first = await readBoard(page)
      const on = (cell: number) => [...cells[cell]!, 1] as const, key = (cell: number) => [...keys[parseInt(solution[cell]!, 16) - 1]!, 2] as const
      // The finger leaves the cell before the other one leaves the key, and then after it.
      for (const [i, cell] of empty.slice(0, 8).entries()) {
        const order = i < 4 ? [on(cell), key(cell)] : [key(cell), on(cell)]
        await touch('touchStart', on(cell))
        await touch('touchStart', on(cell), key(cell))
        for (const finger of order) await touch('touchEnd', finger)
      }
      // The next cell is touched before the key is left.
      const row = empty.slice(8, 12)
      await tap(...on(row[0]!))
      for (const [i, cell] of row.entries()) {
        const next = row.slice(i + 1, i + 2).map(on)
        await touch('touchStart', key(cell))
        for (const finger of next) await touch('touchStart', key(cell), finger)
        await touch('touchEnd', key(cell))
        for (const finger of next) await touch('touchEnd', finger)
      }
      // A hand that holds the phone lies on the board all the time.
      const hand = [...cells[lies]!, 3] as const
      await touch('touchStart', hand)
      await page.waitForTimeout(700)
      for (const cell of empty.slice(12)) for (const finger of [on(cell), key(cell)]) { await touch('touchStart', hand, finger); await touch('touchEnd', finger) }
      await touch('touchEnd', hand)
      // All of them stand there, and nothing stands anywhere else.
      await expect.poll(() => readBoard(page), stage).toBe([...first].map((sign, cell) => (empty.includes(cell) ? solution[cell] : sign)).join(''))
      // The chosen cell once more, and from there to a key: it is not let go.
      const cell = empty.at(-1)!, other = keys[solution[cell] === '1' ? 1 : 0]!
      await tap(...other)
      await expect.poll(async () => (await readBoard(page))[cell]).not.toBe(solution[cell])
      await touch('touchStart', on(cell))
      await touch('touchStart', on(cell), key(cell))
      for (const finger of [on(cell), key(cell)]) await touch('touchEnd', finger)
      await expect.poll(async () => (await readBoard(page))[cell]).toBe(solution[cell])
    }
  })

  test('two thumbs that take turns on the board put a digit from the hand into every cell that they meet, and into no other', async ({ device, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    test.slow()
    for (const [stage, height] of [['1-1', 664], ['10-1', 844], ['11-1', 844], ['12-1', 844]] as const) {
      const page = await phoneOf(device, { viewport: { width: 390, height } }), { touch, tap } = await handOn(page), { side, givens, solution } = boardOf(stage)
      // The time stands still but for what these thumbs take: on a slow computer a press would last as long as a hand that rests.
      await page.clock.install()
      await open(page, `/play/${stage}`)
      await expect(page.locator('.pad-key')).toHaveCount(side)
      await page.clock.runFor(1000)
      await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
      // The largest board opens the close view by itself. Here all of it is played on.
      const close = page.locator('.board-scroll[data-close]')
      if (await close.count()) await page.locator('.play-tools > .play-tool').last().click()
      await expect(close).toHaveCount(0)
      await rest(page)
      const cells = await middles(page, '[role=gridcell]'), keys = await middles(page, '.pad-key'), first = await readBoard(page), met: number[] = []
      /** The digits with the most empty cells come first. */
      const digits = Array.from({ length: side }, (_, i) => ({ key: keys[i]!, empty: [...givens].flatMap((given, cell) => (given === '.' && parseInt(solution[cell]!, 16) === i + 1 ? [cell] : [])) })).sort((a, b) => b.empty.length - a.empty.length)
      // Two chains of six, where a thumb comes every 250 ms and stays 325 ms. Then two pairs, where the first one stays 100 ms and the second comes 20 ms before it goes.
      for (const [i, { key, empty }] of digits.slice(0, 4).entries()) {
        const [many, both, alone] = i < 2 ? [6, 75, 175] as const : [2, 20, 80] as const, row = empty.slice(0, many), thumb = (nth: number) => [...cells[row[nth]!]!, 1 + nth % 2] as const
        expect(row, stage).toHaveLength(many)
        met.push(...row)
        await tap(...key)
        for (const nth of row.keys()) {
          const last = nth ? [thumb(nth - 1)] : []
          await touch('touchStart', ...last, thumb(nth))
          await page.clock.runFor(both)
          for (const finger of last) await touch('touchEnd', finger)
          await page.clock.runFor(alone)
        }
        await touch('touchEnd', thumb(row.length - 1))
        await page.clock.runFor(100)
      }
      await expect.poll(() => readBoard(page), stage).toBe([...first].map((sign, cell) => (met.includes(cell) ? solution[cell] : sign)).join(''))
    }
  })

  test('two thumbs lose no digit in Safari either', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'Chromium moves real fingers for this')
    // The time stands still but for what these thumbs take. On a slow computer two frames can last longer than a long press, and a key that is held keeps its digit in the hand.
    await page.clock.install()
    await open(page, '/play/1-1')
    await page.clock.runFor(1000)
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
    await page.evaluate(() => { Element.prototype.setPointerCapture = () => { /* the WebKit of a computer knows no such pointer */ } })
    const { givens, solution } = boardOf('1-1'), cells = [...givens].flatMap((given, cell) => (given === '.' ? [cell] : [])).slice(0, 3), there: { identifier: number; clientX: number; clientY: number }[] = []
    /** It knows no touches either, so these are made by hand, as Safari sends them: the left thumb, 1, on a cell, and the right one, 2, on the key of its digit. */
    const thumb = async (type: 'touchstart' | 'touchend', identifier: 1 | 2, nth: number) => {
      const cell = cells[nth]!, part = identifier === 1 ? page.locator(`[role=gridcell][data-cell="${cell}"]`) : page.locator('.pad-key').nth(Number(solution[cell]) - 1), { x, y, width, height } = (await part.boundingBox())!
      const touch = { identifier, clientX: x + width / 2, clientY: y + height / 2 }, at = there.findIndex(other => other.identifier === identifier)
      if (type === 'touchstart') there.push(touch); else there.splice(at, 1)
      await part.evaluate((target, { type, touch, touches }) => {
        target.dispatchEvent(new PointerEvent(type === 'touchstart' ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 90 + touch.identifier, clientX: touch.clientX, clientY: touch.clientY }))
        target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches, changedTouches: [{ ...touch, target }] }))
      }, { type, touch, touches: there })
      await page.clock.runFor(20)
    }
    // The key is left after the cell; then the next cell is touched before the key is left; and then the key is left before the cell.
    for (const [type, finger, nth] of [
      ['touchstart', 1, 0], ['touchstart', 2, 0], ['touchend', 1, 0], ['touchend', 2, 0],
      ['touchstart', 1, 1], ['touchend', 1, 1], ['touchstart', 2, 1],
      ['touchstart', 1, 2], ['touchend', 2, 1], ['touchstart', 2, 2], ['touchend', 2, 2], ['touchend', 1, 2],
    ] as const) await thumb(type, finger, nth)
    await expect.poll(() => readBoard(page)).toBe([...givens].map((sign, cell) => (cells.includes(cell) ? solution[cell] : sign)).join(''))
  })

  test('while a hand lies on the phone, which presses nothing itself; nor do two fingers that want to enlarge something', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    const { touch, spread } = await handOn(page), hand = [3, 330, 1] as const
    const press = async (selector: string) => { const finger = [...(await middles(page, selector))[0]!, 2] as const; await touch('touchStart', hand, finger); await touch('touchEnd', finger) }
    await open(page, '/play/1-1')
    const digits = await solve(page, '1-1', 1)
    await touch('touchStart', hand)
    await press('.play-tape > button')
    await expect(page.locator('.play-tape-words > b').first()).toHaveText(String(digits - 1))
    await press('.play-head-time')
    await expect(page.locator('.play-pause')).toBeVisible()
    await rest(page)
    await press('.play-pause > .ink-button')
    await expect(page.locator('.play-pause')).toHaveCount(0)
    await press('.play-head-back')
    await expect(page.locator('main.level')).toBeVisible()
    await rest(page)
    await press('.level-home')
    await expect(page.locator('main.home')).toBeVisible()
    await rest(page)
    await press('.instrument-hub-word')
    await expect(page).toHaveURL(/\/play\/1-1$/)
    await touch('touchEnd', hand)
    await open(page, '/')
    await rest(page)
    // It lies on a mark while the other hand does something, and then goes.
    const mark = [...(await middles(page, '.top-marks a[href="/ranking"]'))[0]!, 1] as const, beside = [195, 330, 2] as const
    await touch('touchStart', mark)
    await page.waitForTimeout(600)
    await touch('touchStart', mark, beside)
    for (const finger of [beside, mark]) await touch('touchEnd', finger)
    await spread(...(await middles(page, '.instrument-hub-word'))[0]!)
    await page.waitForTimeout(300)
    await expect(page).toHaveURL(/\/$/)
  })
})

test.describe('the second of two quick taps', () => {
  const press = (page: Page, [x, y]: readonly [number, number], isMobile = true) => (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  /** Taps one place twice, so many ms apart, however busy the computer is: the clock of the page stands still, and `there` is what has come up in between. */
  async function twice(page: Page, at: readonly [number, number], there: () => Promise<unknown>, { gap = 200, isMobile = true } = {}): Promise<void> {
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
    await press(page, at, isMobile)
    await there()
    await page.clock.runFor(gap)
    await press(page, at, isMobile)
    await page.clock.resume()
    await page.waitForTimeout(150)
  }
  const middle = async (page: Page, selector: string) => (await middles(page, selector))[0]!
  const stood = (page: Page) => page.locator('.pad-key').nth(8).waitFor(), empty = (stage: string) => [...boardOf(stage).givens].flatMap((given, cell) => (given === '.' ? [cell] : []))
  /** Chooses a cell and writes its digit, as a thumb does. */
  async function write(page: Page, cell: number): Promise<void> {
    await press(page, await middle(page, `[role=gridcell][data-cell="${cell}"]`))
    await press(page, await middle(page, `.pad-key >> nth=${Number(boardOf('1-1').solution[cell]) - 1}`))
    await expect.poll(async () => (await readBoard(page))[cell]).toBe(boardOf('1-1').solution[cell])
  }

  test('presses nothing that has come up under the finger meanwhile', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone has a key where the finger is')
    test.slow()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    const cells = empty('1-1'), held = page.locator('.pad-key[aria-pressed=true]'), paper = page.locator('.play-over[data-open]')
    for (const gap of [100, 250, 400]) {
      await open(page, '/')
      await page.evaluate(() => localStorage.removeItem('ag-sudoku:v1:pe2e'))
      await open(page, '/')
      // "Play": a key lies where the hub was. No digit is in the hand, so the first one goes where it is meant to go.
      await twice(page, await middle(page, '.instrument-hub-word'), () => stood(page), { gap })
      await expect(held).toHaveCount(0)
      for (const cell of cells.slice(0, 3)) await write(page, cell)
      // "Continue" on the dial: the last cell is still chosen, and keeps its digit.
      const board = await readBoard(page)
      await open(page, '/')
      await twice(page, await middle(page, '.instrument-hub-word'), () => stood(page), { gap })
      expect(await readBoard(page), `Continue on the dial, ${gap} ms`).toBe(board)
      // "Continue" in the pause, over an empty cell, and the acts of a question
      await press(page, await middle(page, `[role=gridcell][data-cell="${cells[5]}"]`))
      await press(page, await middle(page, '.play-head-time'))
      await twice(page, await middle(page, '.play-pause > .ink-button'), () => expect(paper).toHaveCount(0), { gap })
      expect(await readBoard(page), `Continue in the pause, ${gap} ms`).toBe(board)
      await press(page, await middle(page, '.play-tools > .play-tool >> nth=2'))
      await twice(page, await middle(page, '.play-panel-foot > button'), () => expect(paper).toHaveCount(0), { gap })
      expect(await readBoard(page), `Not now, ${gap} ms`).toBe(board)
      await expect(page.locator('.board-cell[data-chosen]')).toHaveCount(1)
    }
  })

  test('does not take the last step of a hint before its words are read, and closing one writes nothing', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone has a key where the finger is')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    await open(page, '/play/1-1')
    await write(page, empty('1-1')[0]!)
    const board = await readBoard(page), act = '.play-panel-foot > button >> nth=1', steps = page.locator('.play-panel-steps b'), paper = page.locator('.play-over[data-open]')
    const hint = async () => press(page, await middle(page, '.play-tools > .play-tool >> nth=2'))
    await hint()
    await press(page, await middle(page, act))
    await expect(steps).toHaveCount(1)
    await page.waitForTimeout(600)
    await press(page, await middle(page, act))
    await expect(steps).toHaveCount(2)
    await twice(page, await middle(page, act), () => expect(steps).toHaveCount(3))
    await expect(steps).toHaveCount(3)
    expect(await readBoard(page)).toBe(board)
    await expect(page.locator(act)).toHaveText('Do it')
    await twice(page, await middle(page, '.play-panel-foot > button'), () => expect(paper).toHaveCount(0))
    expect(await readBoard(page)).toBe(board)
    // Whoever plays with keys keeps his place on the button, whatever it says. The hint comes back at its second step.
    await hint()
    await page.locator(act).focus()
    await page.keyboard.press('Enter')
    await expect(steps).toHaveCount(3)
    await expect(page.locator(act)).toBeFocused()
    // "Do it" does it once, and where it stood nothing is pressed.
    await twice(page, await middle(page, act), () => expect(paper).toHaveCount(0))
    expect([...await readBoard(page)].filter((sign, cell) => sign !== board[cell])).toHaveLength(1)
  })

  test('changes no setting, and opens nothing again that it has closed', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    const kept = () => page.evaluate(() => JSON.stringify((JSON.parse(localStorage.getItem('ag-sudoku:v1:pe2e') ?? '{}') as { settings?: object }).settings ?? null)), title = page.locator('dialog h2')
    for (const [level, name] of [['board', 'Board'], ['daily', 'Daily board'], ['ranking', 'Ranking'], ['data', 'Data']] as const) for (const [width, height] of [[390, 664], [375, 548]] as const) {
      await page.setViewportSize({ width, height })
      await open(page, '/')
      await settings(page)
      const before = await kept()
      await twice(page, await middle(page, `[data-level=${level}]`), () => expect(title).toHaveText(name))
      await expect(title, `${level}, ${width} x ${height}`).toHaveText(name)
      expect(await kept(), level).toBe(before)
    }
    // On the smallest iPhone of today the way out lies over the mark of the settings.
    await open(page, '/')
    await settings(page)
    await page.waitForTimeout(600)
    await twice(page, await middle(page, '.sheet-head > h2 + button'), () => expect(page.getByRole('dialog')).toHaveCount(0))
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // And the mark itself opens them: the paper of the page behind the sheet is not pressed.
    await page.waitForTimeout(600)
    await twice(page, await middle(page, '.top-marks button'), () => expect(page.getByRole('dialog')).toHaveCount(1))
    await expect(page.getByRole('dialog')).toHaveCount(1)
  })

  test('leads back once: to where the player came from, and not out of the game', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    await open(page, '/about')
    await page.locator('.top-marks a').nth(2).click()
    await page.locator('.instrument-hub').click()
    await stood(page)
    await twice(page, await middle(page, '.play-head-back'), () => page.locator('main.home').waitFor(), { isMobile })
    await expect(page).toHaveURL(/\/$/)
    // So quickly that the page has not gone yet. The browser would go back twice.
    for (const [path, arrow] of [['/play/1-1', '.play-head-back'], ['/lessons/x-wing', '.lesson-back'], ['/record', '.top-marks > a']] as const) {
      await page.evaluate(path => { document.body.append(Object.assign(document.createElement('a'), { href: path, id: 'way' })); document.getElementById('way')!.click(); document.getElementById('way')!.remove() }, path)
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await page.locator(arrow).first().waitFor()
      await page.evaluate(arrow => { for (let i = 0; i < 3; i++) document.querySelector<HTMLElement>(arrow)?.click() }, arrow)
      await expect(page.locator('main.home'), path).toBeVisible()
      await page.waitForTimeout(200)
      await expect(page, path).toHaveURL(/\/$/)
    }
  })

  test('is not heard at all: no key lights up, no cell is chosen, and a digit in the hand is not written', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    await open(page, '/play/1-1')
    await press(page, await middle(page, '.pad-key >> nth=2'))
    await expect(page.locator('.pad-key').nth(2)).toHaveAttribute('aria-pressed', 'true')
    const board = await readBoard(page)
    await page.evaluate(() => {
      const lit: string[] = []
      Object.assign(window, { lit })
      new MutationObserver(all => { for (const { target } of all) if (target instanceof HTMLElement && target.matches('.pad-key[data-pressed]')) lit.push(target.ariaLabel ?? '') }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-pressed'] })
    })
    await press(page, await middle(page, '.play-head-time'))
    await twice(page, await middle(page, '.play-pause > .ink-button'), () => expect(page.locator('.play-over[data-open]')).toHaveCount(0))
    expect(await page.evaluate(() => (window as unknown as { lit: string[] }).lit)).toEqual([])
    // From the wall of a level the finger comes down on a cell.
    await open(page, '/level/1')
    await twice(page, await middle(page, '.level-wall a'), () => stood(page))
    expect(await readBoard(page)).toBe(board)
    await expect(page.locator('.board-cell[data-chosen]')).toHaveCount(0)
    await expect(page.locator('.pad-key').nth(2)).toHaveAttribute('aria-pressed', 'true')
  })

  test.describe('on a slow line', () => {
    test.use({ serviceWorkers: 'block' })
    test('also when the page has taken its time, and the thumb has become impatient', async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      let send = () => {}
      const held = new Promise<void>(done => { send = done })
      await page.route(/\/assets\/GameTable-[^/]+\.js$/, async route => { await held; await route.continue() })
      await open(page, '/')
      const at = await middle(page, '.instrument-hub-word')
      // It comes down again in the first frame in which the board stands there.
      await page.evaluate(([x, y]) => new MutationObserver((_, eye) => {
        if (!document.querySelector('.pad-key')) return
        eye.disconnect()
        requestAnimationFrame(() => {
          const on = document.elementFromPoint(x, y)!, how = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, detail: 1 }
          for (const kind of ['pointerdown', 'pointerup']) on.dispatchEvent(new PointerEvent(kind, { ...how, pointerType: 'touch', pointerId: 9 }))
          on.dispatchEvent(new MouseEvent('click', how))
          Object.assign(window, { again: on.closest('button')?.className })
        })
      }).observe(document.body, { subtree: true, childList: true }), at)
      await press(page, at)
      await page.waitForTimeout(700)
      send()
      await stood(page)
      await expect.poll(() => page.evaluate(() => (window as unknown as { again?: string }).again)).toContain('pad-key')
      await expect(page.locator('.pad-key[aria-pressed=true]')).toHaveCount(0)
      // A moment later the key is a key.
      await page.waitForTimeout(600)
      await press(page, at)
      await expect(page.locator('.pad-key[aria-pressed=true]')).toHaveCount(1)
    })
  })

  test('counts when nothing has changed there: for whoever has missed a button, and for whoever walks through the levels', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    if (!isMobile) { // for a finger that has missed a button by so little the browser itself finds it
      await open(page, '/')
      const { x, y, width, height } = (await page.locator('.top-marks a[href="/ranking"]').boundingBox())!
      await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
      await press(page, [x + width / 2, y + height + 5], isMobile)
      await page.clock.runFor(200)
      await expect(page).toHaveURL(/\/$/)
      await press(page, [x + width / 2, y + height - 6], isMobile)
      await expect(page).toHaveURL(/\/ranking$/)
      await page.clock.resume()
    }
    await open(page, '/level/3')
    const next = await middle(page, '.level-line > a:last-child > .icon')
    await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
    for (const level of [4, 5, 6]) { await press(page, next, isMobile); await expect(page.locator('main.level h1')).toContainText(`Level ${level}`); await page.clock.runFor(150) }
  })
})

test.describe('a slow or a clumsy thumb', () => {
  const chosen = (page: Page) => page.locator('.board-cell[data-chosen]').evaluateAll(all => all.map(cell => Number((cell as HTMLElement).dataset.cell)))
  const { givens, solution } = boardOf('1-1'), cells = [...givens].flatMap((given, cell) => (given === '.' ? [cell] : [])), without = (more: Record<number, string>) => [...givens].map((sign, cell) => more[cell] ?? sign).join('')

  test('writes one digit with a key that is held down, into the chosen cell, which stays chosen; without a cell the digit stays in the hand', async ({ page, browserName, isMobile }) => {
    await open(page, '/play/1-1')
    const hand = browserName === 'chromium' && isMobile ? await handOn(page) : null, at = await middles(page, '[role=gridcell]'), keys = await middles(page, '.pad-key'), more: Record<number, string> = {}
    /** A real finger where a test has one, else the mouse. */
    const holds = async ([x, y]: readonly [number, number], ms: number) => { if (hand) await hand.touch('touchStart', [x, y]); else { await page.mouse.move(x, y); await page.mouse.down() } await page.waitForTimeout(ms); if (hand) await hand.touch('touchEnd'); else await page.mouse.up() }
    for (const [i, ms] of [420, 700, 1300].entries()) {
      const cell = cells[i + 1]! // where there is a keyboard the first one is chosen already
      await holds(at[cell]!, 40)
      await holds(keys[Number(solution[cell]) - 1]!, ms)
      more[cell] = solution[cell]!
      await expect.poll(() => readBoard(page), `${ms} ms`).toBe(without(more))
      expect(await chosen(page), `${ms} ms`).toEqual([cell])
    }
    await page.locator('.play-tape > button').first().click()
    await expect(page.locator('.play-tape-words > b').first()).toHaveText('2') // each of them was one step
    // Beside the board the cell goes, and then the digit comes first.
    await page.locator('.play-tape > button').first().click()
    await page.evaluate(() => document.querySelector('.play-board')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    expect(await chosen(page)).toEqual([])
    await holds(keys[4]!, 700)
    await expect(page.locator('.pad-key').nth(4)).toHaveAttribute('aria-pressed', 'true')
  })

  test('chooses the one cell that it has met: by coming back, by two quick taps, by resting, and by rolling over a line', async ({ page, browserName, isMobile }) => {
    test.skip(!isMobile, 'the mouse is exact')
    test.slow()
    await open(page, '/play/1-1')
    const at = await middles(page, '[role=gridcell]'), keys = await middles(page, '.pad-key'), more: Record<number, string> = {}, tap = (place: readonly [number, number]) => page.touchscreen.tap(...place)
    const hand = browserName === 'chromium' ? await handOn(page) : null, side = (await page.locator('.board-cell').first().boundingBox())!.width
    const meets: Record<string, (cell: number) => Promise<unknown>> = {
      'comes back to make sure': async cell => { await tap(at[cell]!); await page.waitForTimeout(900); await tap(at[cell]!) },
      'taps twice': async cell => { await tap(at[cell]!); await page.waitForTimeout(80); await tap(at[cell]!) },
      ...(hand && {
        rests: async (cell: number) => { await hand.touch('touchStart', at[cell]!); await page.waitForTimeout(750); await hand.touch('touchEnd') },
        'rolls over the line': async (cell: number) => { const [x, y] = at[cell]!, edge = x + side / 2; await hand.touch('touchStart', [edge - 3, y]); for (const by of [-1, 2, 4]) await hand.touch('touchMove', [edge + by, y]); await hand.touch('touchEnd') },
        'rolls down over the line': async (cell: number) => { const [x, y] = at[cell]!, edge = y + side / 2; await hand.touch('touchStart', [x, edge - 4]); for (const by of [-1, 2, 5]) await hand.touch('touchMove', [x, edge + by]); await hand.touch('touchEnd') },
      }),
    }
    // Five of a kind first: a double tap on one of them would have chosen them all, and the next press would have changed them.
    const fives = cells.filter(cell => solution[cell] === '5')
    for (const cell of fives) { await tap(at[cell]!); await tap(keys[4]!); more[cell] = '5' }
    await expect.poll(() => readBoard(page)).toBe(without(more))
    const rest = cells.filter(cell => solution[cell] !== '5')
    for (const [i, [how, meet]] of Object.entries(meets).entries()) for (const [cell, digit] of [[rest[2 * i]!, solution[rest[2 * i]!]!], [fives[0]!, i % 2 ? '5' : '3']] as const) {
      await page.waitForTimeout(450)
      await meet(cell)
      expect(await chosen(page), `${how}, cell ${cell}`).toEqual([cell])
      await tap(keys[Number(digit) - 1]!)
      more[cell] = digit
      await expect.poll(() => readBoard(page), `${how}, cell ${cell}`).toBe(without(more))
    }
    // Further than it rolls it drags, as ever.
    if (!hand) return
    const [x, y] = at[cells[0]!]!
    await page.waitForTimeout(450)
    await hand.pull(x, y, side, 0)
    expect((await chosen(page)).length).toBe(2)
  })

  test('presses what it has met, also when it rolls: the hub and its figure, a switch, and the steps back', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    test.slow()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { touch } = await handOn(page)
    const roll = async ([x, y]: readonly [number, number], dx: number, dy: number) => { await touch('touchStart', [x, y]); for (const part of [1 / 3, 2 / 3, 1]) { await page.waitForTimeout(12); await touch('touchMove', [x + dx * part, y + dy * part]) } await touch('touchEnd') }
    for (const part of ['.instrument-hub-word', '.instrument-figure']) for (const [dx, dy] of [[8, 0], [0, 8], [-6, 6]] as const) {
      await open(page, '/')
      await roll((await middles(page, part))[0]!, dx, dy)
      await expect(page, `${part}, ${dx}, ${dy}`).toHaveURL(/\/play\/1-1$/)
    }
    // A pull still turns the ring.
    await open(page, '/')
    const board = await turnedTo(page)
    await roll([195, 330], -60, 0)
    await expect.poll(() => turnedTo(page)).not.toBe(board)
    await page.waitForTimeout(500) // the browser takes the first touch after a flick for one that stops it
    await settings(page)
    const one = line(page, 'Sound').getByRole('switch'), at = (await middles(page, 'dialog .switch'))[1]!
    expect(await one.evaluate((part, [x, y]) => part.contains(document.elementFromPoint(x, y)), at)).toBe(true)
    for (const by of [5, -5, 7, -7, 9, -9, 12, -12]) {
      const before = await one.getAttribute('aria-checked')
      await roll(at, by, 0)
      await expect(one, `by ${by}, from ${before}`).toHaveAttribute('aria-checked', String(before !== 'true'))
      await page.waitForTimeout(80)
      await expect(one, `by ${by}, a moment later`).toHaveAttribute('aria-checked', String(before !== 'true'))
    }
    // After a pull its line is pressed as ever.
    const before = await one.getAttribute('aria-checked')
    await roll(at, before === 'true' ? -20 : 20, 0)
    await line(page, 'Sound').locator('span').first().tap()
    await expect(one).toHaveAttribute('aria-checked', before!)
    // The drawing of the steps back takes a press all along, but for its end, and a roll to the side is no way forward as long as there is none.
    await open(page, '/play/1-1')
    const digits = await solve(page, '1-1', 1), steps = page.locator('.play-tape-words > b').first(), tape = (await page.locator('.play-tape').boundingBox())!
    await expect(steps).toHaveText(String(digits))
    for (const share of [0.05, 0.4, 0.55, 0.68]) for (const by of [0, 9]) {
      await roll([tape.x + tape.width * share, tape.y + tape.height / 2], by, 0)
      await expect(steps, `at ${share}, by ${by}`).toHaveText(String(digits - 1))
      await page.locator('.play-tape > button').last().click()
      await expect(steps).toHaveText(String(digits))
      await page.keyboard.press('1'); await page.keyboard.press('1') // something new is written, so there is nothing to bring again
      await expect(steps).toHaveText(String(digits + 2))
      await page.locator('.play-tape > button').first().click(); await page.locator('.play-tape > button').first().click()
      await expect(steps).toHaveText(String(digits))
    }
  })
})

test.describe('the whole screen', () => {
  const isFull = (page: Page) => page.evaluate(() => document.fullscreenElement === document.documentElement)
  const act = (page: Page) => page.locator('.play-pause-acts').getByRole('button', { name: 'Full screen' })

  test('comes with one act in the pause, stays from board to page to board, shows sheets and notices, and goes back', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only a phone with Chromium gives it to a page')
    await open(page, '/play/1-1')
    await page.locator('.play-head-time').click()
    await expect(act(page)).toHaveAttribute('aria-pressed', 'false')
    await act(page).click()
    await expect.poll(() => isFull(page)).toBe(true)
    await expect(act(page)).toHaveAttribute('aria-pressed', 'true')
    await page.locator('.play-pause > .ink-button').click()
    await solve(page, '1-1')
    await page.locator('.play-done-next').click()
    await expect(page).toHaveURL(/\/play\/1-2$/)
    expect(await isFull(page)).toBe(true)
    // The phone is turned, and back
    const hand = await handOn(page)
    for (const [width, height, layout] of [[844, 390, 'low'], [390, 844, 'stack']] as const) { await hand.turn(width, height); await expect(page.locator('main.play')).toHaveAttribute('data-layout', layout); expect(await isFull(page)).toBe(true) }
    await page.locator('.play-head-back').click()
    await expect(page.locator('main.level')).toBeVisible()
    await page.locator('.level-home').click()
    await settings(page)
    const whole = line(page, 'Full screen').getByRole('switch')
    await expect(whole).toHaveAttribute('aria-checked', 'true')
    /** What a finger would meet in the middle of a part. */
    const seen = (selector: string) => page.evaluate(selector => { const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2)?.closest(selector) !== null }, selector)
    expect(await seen('dialog .sheet-line')).toBe(true)
    await whole.click()
    await expect.poll(() => isFull(page)).toBe(false)
    await expect(whole).toHaveAttribute('aria-checked', 'false')
    // Out of the sheet itself: it stays on top, and so does a notice.
    await whole.click()
    await expect.poll(() => isFull(page)).toBe(true)
    await rest(page)
    expect(await seen('dialog .sheet-line')).toBe(true)
    await page.locator('[data-level=data]').click()
    await page.locator('dialog input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
    await expect(page.locator('.toast')).toBeVisible()
    await rest(page)
    expect(await page.evaluate(() => { const { x, y, width, height } = document.querySelector('.toast')!.getBoundingClientRect(); return [document.querySelector('.toasts')!.matches(':popover-open'), y, width, height >= 48, x] })).toEqual([true, 0, await page.evaluate(() => innerWidth), true, 0])
  })

  test('comes back with the next press when the browser has ended it, and not when the player has', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only a phone with Chromium gives it to a page')
    await open(page, '/')
    await settings(page)
    await line(page, 'Full screen').getByRole('switch').click()
    await expect.poll(() => isFull(page)).toBe(true)
    // Another app comes to the front: Chrome ends the whole screen, and the page is hidden while it does.
    const hidden = (on: boolean) => page.evaluate(on => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')) }, on)
    await hidden(true)
    await page.evaluate(() => document.exitFullscreen())
    await hidden(false)
    expect(await isFull(page)).toBe(false)
    await page.keyboard.press('Escape')
    await page.locator('.top-marks a').first().click()
    await expect(page).toHaveURL(/\/daily$/)
    await expect.poll(() => isFull(page)).toBe(true)
    // A fresh page has lost it too.
    await page.reload()
    await expect(page.locator('main.daily')).toBeVisible()
    expect(await isFull(page)).toBe(false)
    await page.locator('.top-marks a').nth(1).click()
    await expect.poll(() => isFull(page)).toBe(true)
    // The gesture of the system ends it as the page sees it here. That was the player.
    await page.waitForTimeout(1100)
    await page.evaluate(() => document.exitFullscreen())
    await expect.poll(() => isFull(page)).toBe(false)
    await page.locator('.top-marks a').first().click()
    await expect(page.locator('main.daily')).toBeVisible()
    await page.waitForTimeout(300)
    expect(await isFull(page)).toBe(false)
  })

  test('the press that brings it back still belongs to what was pressed: a result is passed on at once', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only a phone with Chromium gives it to a page')
    // The sheet of the phone comes only for a press, as the standard says, and a press counts once.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async () => { if (!navigator.userActivation.isActive) throw new DOMException('no press', 'NotAllowedError'); Object.assign(window, { shared: true }) } }))
    await open(page, '/')
    await settings(page)
    await line(page, 'Full screen').getByRole('switch').click()
    await expect.poll(() => isFull(page)).toBe(true)
    await open(page, '/play/1-1') // a fresh page has lost it
    await solve(page, '1-1')
    await expect(page.locator('.play-done')).toBeVisible()
    expect(await isFull(page)).toBe(false)
    await page.locator('.play-done-top > button').last().tap()
    await expect.poll(() => isFull(page)).toBe(true)
    expect(await page.evaluate(() => 'shared' in window)).toBe(true)
  })

  test('is offered once under a finished board, in few words, and never again', async ({ page, isMobile, browserName }) => {
    test.slow()
    await progress(page)
    const finish = async (stage: string) => { await open(page, `/play/${stage}`); await solve(page, stage); await expect(page.locator('.play-done')).toBeVisible() }
    const offer = page.locator('.play-done-hear')
    await finish('1-1')
    if (!isMobile) { await expect(offer).toHaveCount(0); return } // a computer has a key for that
    await expect(offer).toHaveText('Full screen')
    // Sign and word stand in the middle together, so the ink of the sign begins where its box begins
    expect(await offer.locator('svg').evaluate((sign: SVGSVGElement) => sign.querySelector('path')!.getBBox().x - 0.75 - sign.viewBox.baseVal.x)).toBeLessThan(0.5)
    await offer.locator('button').click()
    await expect(offer).toHaveCount(0)
    if (browserName === 'chromium') await expect.poll(() => isFull(page)).toBe(true); else { await expect(page.getByRole('dialog')).toContainText('Add to Home Screen'); await page.keyboard.press('Escape') }
    await finish('1-2')
    await expect(offer).toHaveCount(0)
  })

  test('the browser\'s own question is kept, and asked only when the player wants it', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium', 'only Chromium asks')
    await open(page, '/')
    const sent = () => page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { (window as unknown as { asked: number }).asked = ((window as unknown as { asked?: number }).asked ?? 0) + 1 } })
      return dispatchEvent(event) // false: the page has stopped the banner of the browser
    })
    await settings(page)
    await expect(line(page, 'Add to Home Screen')).toHaveCount(0)
    expect(await sent()).toBe(!isMobile)
    if (!isMobile) { await expect(line(page, 'Add to Home Screen')).toHaveCount(0); return } // a computer has no home screen
    await line(page, 'Add to Home Screen').click()
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1)
    await expect(line(page, 'Add to Home Screen')).toHaveCount(0)
  })

  test('an iPhone shows the two steps with the signs of its own version, and what an icon does not bring along', async ({ page, browserName, device }) => {
    test.skip(browserName !== 'webkit', 'this is about iPhones')
    const steps = async (on: Page) => { await open(on, '/'); await settings(on); await line(on, 'Full screen').click(); await expect(on.getByRole('heading', { name: 'Full screen' })).toBeVisible(); return on.locator('.icon-step') }
    const says = (on: Page) => on.locator('dialog .sheet-text'), acts = (on: Page) => on.locator('dialog .sheet-foot > button')
    const all = await steps(page)
    await expect(all).toHaveText(['1Share', '2Add to Home Screen'])
    await expect(all.first().locator('svg')).toHaveCount(3) // the menu, a small arrow, and the sign for sharing
    // The account has the boards. Only an older iPhone does not take the sign-in along.
    await expect(says(page)).toHaveText('There you may have to sign in once more.')
    await expect(acts(page)).toHaveCount(0)
    // Nobody has signed in, and nothing is there that could stay behind.
    const guest = await phoneOf(device, {}, 'guest')
    await steps(guest)
    await expect(says(guest)).toHaveCount(0)
    await expect(acts(guest)).toHaveCount(0)
    // But there may be boards from the time before an account was needed.
    const before = await phoneOf(device, {}, 'guest')
    await progress(before, 'guest')
    await steps(before)
    await expect(says(before)).toHaveText('Sign in here first, or your boards stay behind.')
    await acts(before).click()
    await expect(before.locator('dialog input[name=password]')).toBeVisible()
    // The pause of a board leads to the same steps, in the place where other phones have the whole screen at once.
    const playing = await phoneOf(device, {}), act = playing.locator('.play-pause-acts > .play-tool').nth(1)
    await open(playing, '/play/1-1')
    await playing.locator('.play-head-time').click()
    await expect(act).toHaveText('Full screen')
    await act.click()
    await expect(playing.locator('.icon-step')).toHaveText(['1Share', '2Add to Home Screen'])
    await playing.keyboard.press('Escape')
    await expect(playing.getByRole('dialog')).toHaveCount(0)
    await expect(playing.locator('.play-pause')).toBeVisible()
    const agent = await page.evaluate(() => navigator.userAgent)
    await expect((await steps(await phoneOf(device, { userAgent: agent.replace(/Version\/[\d.]+/, 'Version/18.5') }))).first().locator('svg')).toHaveCount(1)
    // A window inside another app has no icons to give. It leads to a browser. NAVER calls itself Safari as well.
    for (const userAgent of [`${agent.replace(/ (?:Version|Safari)\/[\d.]+/g, '')} MicroMessenger/8.0.50`, `${agent} NAVER(inapp; search; 720; 10.25.0; 11PRO)`])
      await expect(await steps(await phoneOf(device, { userAgent }))).toHaveText(['1Menu of this app', '2Open in Safari'])
  })
})

test.describe('with an icon of its own', () => {
  test('there is no line for the whole screen, and every page shows a way back', async ({ page }) => {
    await fromIcon(page)
    await open(page, '/')
    await settings(page)
    await expect(line(page, 'Full screen')).toHaveCount(0)
    await page.locator('dialog a[href="/about"]').click()
    await expect(page.locator('main.about')).toBeVisible()
    const back = page.locator('.top-marks a').first()
    await expect(back).toHaveAccessibleName('Back')
    await back.click()
    await expect(page.locator('main.home')).toBeVisible()
    await expect(back).toHaveAccessibleName(/^Daily board/)
    // Opened by its address there is nothing of ours before it. Then it leads to the page above.
    for (const [path, above] of [['/certificate', '/record'], ['/record', '/ranking'], ['/open', '/'], ['/history', '/']] as const) {
      await open(page, path)
      await page.locator('.top-marks a').first().click()
      await expect(page).toHaveURL(new RegExp(`${above}$`))
    }
  })

  test('the way back stays in sight on the long pages, and hides nothing that a link leads to', async ({ page, isMobile }) => {
    await fromIcon(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const marks = page.locator('.top-marks'), back = marks.locator('a').first(), sides = isMobile ? [[390, 664], [844, 390]] as const : [[1440, 900]] as const
    for (const [width, height] of sides) for (const path of ['/history', '/about']) {
      await page.setViewportSize({ width, height })
      await open(page, path)
      await page.evaluate(() => scrollTo(0, 1e6))
      if (isMobile) await expect(back, `${path}, ${width} x ${height}`).toBeInViewport({ ratio: 1 }); else { await expect(marks).not.toBeInViewport(); continue } // a computer has a way back of its own
      // Paper lies under the marks: none of the words that go by there can be seen or pressed.
      const met = await page.evaluate(() => { const { bottom } = document.querySelector('.top-marks')!.getBoundingClientRect(); return [8, innerWidth / 2 + 40, innerWidth - 8].flatMap(x => [2, bottom / 2, bottom - 2].map(y => document.elementFromPoint(x, y)?.closest('.top-marks') !== null)) })
      expect(new Set(met), path).toEqual(new Set([true]))
      await back.click()
      await expect(page).toHaveURL(/\/$/)
    }
    if (!isMobile) return
    await page.setViewportSize({ width: 390, height: 664 })
    await open(page, '/history#level-7')
    const { year, foot } = await page.evaluate(() => ({ year: document.querySelector('#level-7')!.getBoundingClientRect().top, foot: document.querySelector('.top-marks')!.getBoundingClientRect().bottom }))
    expect(Math.abs(year - foot)).toBeLessThan(2)
  })

  test('the arrow of a lesson leads back to the board or the level that has opened it', async ({ page }) => {
    await fromIcon(page)
    const arrow = page.locator('.lesson-back')
    await open(page, '/level/3')
    await page.locator('.level-foot a').nth(1).click()
    await expect(page).toHaveURL(/\/lessons\/.+/)
    await expect(arrow).toHaveAccessibleName('Back')
    await arrow.click()
    await expect(page).toHaveURL(/\/level\/3$/)
    // The hint of a board names what it has used, and that name leads to its lesson.
    await open(page, '/play/1-1')
    await solve(page, '1-1', 1)
    const board = await readBoard(page), lesson = page.locator('.play-panel-name > a'), steps = page.locator('.play-panel-steps b'), words = page.locator('.play-panel-sentence')
    await page.getByRole('button', { name: 'Hint' }).first().click()
    for (let press = 0; press < 3 && !await lesson.count(); press++) { await page.locator('.play-panel-foot > button').last().click(); await rest(page); await page.waitForTimeout(600) }
    for (const step of [2, 3]) {
      if (await steps.count() < step) await page.locator('.play-panel-foot > button').last().click()
      await expect(steps).toHaveCount(step)
      const read = await words.textContent()
      await lesson.click()
      await expect(page.locator('main.lesson')).toBeVisible()
      await arrow.click()
      await expect(page).toHaveURL(/\/play\/1-1$/)
      await expect.poll(() => readBoard(page)).toBe(board)
      // And the hint stands where it stood, with the same words.
      await expect(steps).toHaveCount(step)
      await expect(words).toHaveText(read!)
    }
    // Whoever leaves the board and comes to it by another way begins with the board.
    await page.waitForTimeout(600) // its arrow lies where that of the lesson was
    await page.locator('.play-head-back').click()
    await expect(page.locator('main.play')).toHaveCount(0)
    await page.evaluate(() => { document.body.append(Object.assign(document.createElement('a'), { href: '/play/1-1', id: 'way' })); document.getElementById('way')!.click(); document.getElementById('way')!.remove() })
    await expect(page.locator('.pad-key').first()).toBeVisible()
    await expect(page.locator('.play-panel')).toHaveCount(0)
    // Opened by its address there is nothing before it.
    await open(page, '/lessons/x-wing')
    await arrow.click()
    await expect(page).toHaveURL(/\/lessons$/)
  })

  test('whoever was signed in when he made it is not asked for his password there, although an iPhone brings nothing else along', async ({ device, browserName }) => {
    test.skip(browserName !== 'webkit', 'this is about iPhones')
    // Without a service worker, which would ask the server past the delay below.
    const context = await device({ serviceWorkers: 'block' }), safari = await context.newPage(), player = newPlayer()
    await open(safari, '/')
    await signIn(safari, player)
    await expect(safari.getByRole('dialog')).toHaveCount(0)
    await safari.close()
    // The icon has a store of its own. The phone has copied the cookie of the sign-in into it, and the server takes a moment to say whose that is.
    const icon = await context.newPage(), asked = () => icon.evaluate(() => 'asked' in window)
    await icon.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })
      if (!sessionStorage.length) localStorage.clear()
      new MutationObserver(() => { if (document.querySelector('dialog input[name=password]')) Object.assign(window, { asked: true }) }).observe(document, { subtree: true, childList: true })
    })
    let late = 400
    await icon.route('**/api/me*', async route => { await new Promise(done => setTimeout(done, late)); await route.continue() })
    await open(icon, '/')
    await settings(icon)
    await expect(icon.locator('.settings-account strong')).toHaveText('Test Player')
    expect(await asked()).toBe(false)
    // Nobody waits for a server that does not answer. When it does, the question goes by itself.
    late = 2500
    await icon.evaluate(() => { sessionStorage.clear() })
    await open(icon, '/')
    await expect.poll(asked).toBe(true)
    await expect(icon.getByRole('dialog')).toHaveCount(0)
    await settings(icon)
    await expect(icon.locator('.settings-account strong')).toHaveText('Test Player')
  })

  test('no page of ours opens in a window of its own, and other sites open outside', async ({ page }) => {
    for (const path of ['/about', '/history']) {
      await open(page, path)
      const links = await page.locator('main a[href]').evaluateAll(all => (all as HTMLAnchorElement[]).map(({ origin, target, rel, href }) => ({ ours: origin === location.origin, target, rel, href })))
      expect(links.filter(({ ours, target }) => ours && target), path).toEqual([])
      expect(links.filter(({ ours, target, rel }) => !ours && !(target === '_blank' && rel.includes('noopener'))), path).toEqual([])
    }
    await open(page, '/about')
    await page.getByRole('button', { name: 'JetBrains Mono' }).click()
    await expect(page.getByRole('dialog')).toContainText('SIL OPEN FONT LICENSE')
    await expect(page).toHaveURL(/\/about$/)
  })

  test('the page that was left is there again, and the dial under it; a finished board is not', async ({ page, context }) => {
    test.slow()
    await fromIcon(page)
    const phone = await context.newPage()
    await phone.route('**/icon', route => route.fulfill({ contentType: 'text/html', body: '<link rel="icon" href="data:,">' }))
    await phone.goto('/icon')
    /** The phone opens the game in a window that has shown nothing before. One that a test opens itself has an empty page behind it. */
    const start = async () => { const [next] = await Promise.all([context.waitForEvent('page'), phone.evaluate(() => { window.open('/', '_blank', 'noopener') })]); await expect(next.locator('main h1').first()).toBeAttached(); return next }
    /** It has ended the game to have more room, and the player presses the icon again. */
    const again = async (before: Page) => { await before.close(); return start() }
    await open(page, '/play/1-1')
    await solve(page, '1-1', 2)
    const board = await readBoard(page), next = await again(page)
    await expect(next).toHaveURL(/\/play\/1-1$/)
    await expect.poll(() => readBoard(next)).toBe(board)
    await next.locator('.play-head-back').click()
    await expect(next.locator('main.home')).toBeVisible()
    await open(next, '/history')
    await next.locator('#level-7').scrollIntoViewIfNeeded()
    const left = await next.evaluate(() => Math.round(scrollY)), third = await again(next)
    await expect(third).toHaveURL(/\/history$/)
    await expect.poll(() => third.evaluate(() => Math.round(scrollY))).toBe(left)
    await open(third, '/play/1-2')
    await solve(third, '1-2')
    await expect(third.locator('.play-done')).toBeVisible()
    const fourth = await again(third)
    await expect(fourth).toHaveURL(/\/$/)
    await expect(needle(fourth)).toHaveAttribute('aria-valuetext', /^1-1, /)
    // A day later it begins with the dial, as any morning.
    await open(fourth, '/about')
    await fourth.close()
    await expect.poll(() => phone.evaluate(() => localStorage.getItem('ag-sudoku:left')), 'another page of WebKit hears of it a moment later').toContain('/about')
    await phone.evaluate(() => { const kept = JSON.parse(localStorage.getItem('ag-sudoku:left')!) as { path: string; at: number }; localStorage.setItem('ag-sudoku:left', JSON.stringify({ ...kept, at: kept.at - 90_000_000 })); return kept.path })
    await expect((await start()).locator('main.home')).toBeVisible()
  })

  test('in a browser a visit begins where its address says', async ({ page, context }) => {
    await open(page, '/about')
    await page.close()
    const next = await context.newPage()
    await next.goto('/')
    await expect(next.locator('main.home')).toBeVisible()
    await expect(next).toHaveURL(/\/$/)
  })

  test('the bar over the page has the colour of what lies under it, on paper and on ink, light and dark', async ({ page }) => {
    await fromIcon(page)
    const top = () => page.evaluate(() => [document.querySelector('meta[name=theme-color]')!.getAttribute('content'), getComputedStyle(document.documentElement).backgroundColor, document.querySelector('meta[name=color-scheme]')!.getAttribute('content')])
    const WHITE = 'rgb(255, 255, 255)', BLACK = 'rgb(0, 0, 0)'
    await open(page, '/play/1-1')
    expect(await top()).toEqual(['#ffffff', WHITE, 'light'])
    await solve(page, '1-1')
    await expect(page.locator('.play-done')).toBeVisible()
    await expect.poll(async () => (await top()).slice(0, 2)).toEqual(['#000000', BLACK])
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(async () => (await top()).slice(0, 2)).toEqual(['#ffffff', WHITE])
    await page.locator('.play-done-next').click()
    await expect(page).toHaveURL(/1-2$/)
    await expect.poll(async () => (await top()).slice(0, 2)).toEqual(['#000000', BLACK])
    await page.reload()
    expect(await top()).toEqual(['#000000', BLACK, 'dark'])
  })

  test.describe('for the first time', () => {
    test.use({ who: 'guest' })
    test('the sign-in works there, with the check of Cloudflare inside the page', async ({ page, baseURL, allow }) => {
      // On localhost the sheet asks for no check, so here the game has another name, and a browser says that such a name is not a safe one. The widget is a made-up one that does what the real one
      // does: a script of that site, which draws a frame into the page and gives a token. The real one is never asked by a test.
      const NAME = 'http://sudoku.test', opened: string[] = []
      allow(/Cross-Origin-Opener-Policy/)
      await page.route(`${NAME}/**`, async route => {
        const request = route.request(), answer = await route.fetch({ url: request.url().replace(NAME, baseURL!), headers: { ...request.headers(), ...(request.method() === 'POST' && { origin: baseURL! }) } })
        await route.fulfill({ response: answer })
      })
      await page.route('https://challenges.cloudflare.com/**', route => route.fulfill({ contentType: 'text/javascript', body: `window.turnstile = { render(seat, options) { seat.append(Object.assign(document.createElement('iframe'), { width: 300, height: 65, title: 'check' })); setTimeout(() => options.callback('ok'), 50); return '1' }, reset() {}, remove() {} }` }))
      page.on('popup', popup => opened.push(popup.url()))
      await fromIcon(page)
      await open(page, `${NAME}/`)
      const player = newPlayer()
      await settings(page)
      await page.locator('button.settings-account').click()
      await expect(page.locator('dialog .check[data-state=ready] iframe')).toBeVisible()
      await page.locator('dialog input[name=username]').fill(player)
      await page.locator('dialog input[name=password]').fill(`password of ${player}`)
      await page.locator('dialog button[type=submit]').click()
      await expect(page.locator('.toast')).toContainText('Signed in')
      expect(opened).toEqual([])
    })
  })

  test('a visit from the icon waits with the first picture until the phone has given the page its height', async ({ page, browserName, isMobile }) => {
    test.skip(!isMobile, 'this is about phones')
    test.skip(browserName !== 'webkit', 'only iPhones do that')
    await fromIcon(page)
    await page.addInitScript(() => { Object.defineProperty(screen, 'height', { get: () => 664 }) }) // as high as the window: the page has not got its real height yet
    await page.goto('/', { waitUntil: 'commit' })
    await expect(page.locator('html')).toHaveAttribute('data-first', '')
    await page.setViewportSize({ width: 390, height: 617 })
    await expect(page.locator('html')).toHaveAttribute('data-first', 'ring')
    await expect(page.locator('main.home')).toBeVisible()
  })
})

test.describe('for whoever needs it larger', () => {
  test('the larger words of the system make the whole game larger, as far as it has room', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test set the size of the words')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const cdp = await page.context().newCDPSession(page), wide = () => page.evaluate(() => [innerWidth, document.documentElement.dataset.larger ?? '1'])
    /** How large the smallest words are to the eye. */
    const small = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.top-marks small')!).fontSize) * Number(document.documentElement.dataset.larger ?? 1))
    await open(page, '/')
    expect(await wide()).toEqual([390, '1'])
    expect(await small()).toBe(11)
    await cdp.send('Emulation.setEmulatedOSTextScale', { scale: 1.15 })
    await open(page, '/')
    expect(await wide()).toEqual([Math.round(390 / 1.15), '1.150'])
    expect(await small()).toBeCloseTo(11 * 1.15, 1)
    // The page has room for 1.169 of this, and the rest goes to the words alone.
    await cdp.send('Emulation.setEmulatedOSTextScale', { scale: 1.3 })
    await open(page, '/')
    expect((await wide())[1]).toBe((664 / 568).toFixed(3))
    expect(await small()).toBeCloseTo(11 * 1.3, 1)
    // Twice as large would leave less than the smallest phone. 664 high, it can grow by 664 / 568.
    await cdp.send('Emulation.setEmulatedOSTextScale', { scale: 2 })
    for (const path of ['/', '/play/1-1', '/ranking', '/record', '/lessons/x-wing']) {
      await open(page, path)
      expect((await wide())[1]).toBe((664 / 568).toFixed(3))
      expect(await faultsOf(page, { oneScreen: true }), path).toEqual([])
    }
    // It is no zoom: the board is played as always, and two fingers do nothing.
    await open(page, '/play/1-1')
    await expect(page.locator('.board-grid')).toHaveAttribute('data-gesture', 'gather')
    await (await handOn(page)).spread(166, 300)
    expect(await scale(page)).toBeCloseTo(664 / 568, 2)
  })

  test('whoever has enlarged the page in the browser itself is not locked in', async ({ device, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    test.slow()
    // 125, 150, 175 and 200 percent on a phone of 390, and the outer window of a phone that folds.
    for (const [width, height] of [[312, 531], [260, 443], [223, 379], [195, 332], [280, 653]] as const) {
      const page = await phoneOf(device, { viewport: { width, height } }), hand = await handOn(page), at = `${width} wide`
      await open(page, '/')
      await rest(page)
      const needs = await page.evaluate(() => document.documentElement.scrollWidth), board = await turnedTo(page)
      const zoom = async (y: number, from: number, to: number, enough: (wide: number) => boolean) => { for (let i = 0; i < 4 && !enough((await seen(page)).wide); i++) await hand.two(width / 2, height * y, width * from, width * to) }
      const whole = (wide: number) => wide > needs - 2
      await hand.pull(width * 0.7, height * 0.4, -width * 0.4, 0)
      // What is out of sight comes in under one finger. When that is only empty paper, the ring turns.
      if (needs - width > 16) { expect(await turnedTo(page), at).toBe(board); expect((await seen(page)).left, at).toBeGreaterThan(20) } else expect(await turnedTo(page), at).not.toBe(board)
      if (needs === width) continue
      // Two fingers make the page so small that all of it is seen, and then one turns the ring again.
      await zoom(0.6, 0.45, 0.15, whole)
      // Two fingers have to be 170 px apart for Chromium. A real phone has that room at 200 percent as well, but this window has not.
      if (width < 200) { expect((await seen(page)).wide, at).toBeGreaterThan(width * 1.1); continue }
      expect(whole((await seen(page)).wide), at).toBe(true)
      const first = await turnedTo(page)
      await hand.pull(width * 0.3, height * 0.4, width * 0.4, 0)
      expect(await turnedTo(page), at).not.toBe(first)
      await zoom(0.6, 0.1, 0.45, wide => !whole(wide))
      expect(whole((await seen(page)).wide), at).toBe(false)
      await open(page, '/')
      await page.evaluate(() => document.querySelector<HTMLElement>('.top-marks button')!.click()) // its middle is out of sight
      await expect(page.getByRole('dialog')).toBeVisible()
      await rest(page)
      await zoom(0.8, 0.45, 0.15, whole)
      expect(whole((await seen(page)).wide), `the settings, ${at}`).toBe(true)
    }
  })

  test('one finger moves what two have enlarged, the dial and a board that opens there too', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    const hand = await handOn(page), cdp = await page.context().newCDPSession(page), enlarge = async (pageScaleFactor: number) => { await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor }); await page.waitForTimeout(200) }
    await open(page, '/')
    await settings(page)
    await page.locator('[data-level=board]').click()
    await line(page, 'Zoom with two fingers').getByRole('switch').click()
    for (const path of ['/', '/daily']) {
      await open(page, path)
      await enlarge(2)
      const board = await turnedTo(page)
      await hand.pull(195, 500, 0, -200)
      await hand.pull(300, 330, -200, 0)
      const { left, top } = await seen(page)
      expect([left > 100, top > 100, await turnedTo(page)], path).toEqual([true, true, board])
      await enlarge(1)
      await hand.pull(120, 330, 120, 0)
      expect(await turnedTo(page), `${path} at its own size`).not.toBe(board)
    }
    await open(page, '/')
    await enlarge(2)
    await page.evaluate(() => document.querySelector<HTMLElement>('.instrument-hub')!.click())
    await expect(page.locator('.board-grid')).toHaveAttribute('data-gesture', 'page')
    await rest(page)
    await hand.pull(200, 420, 0, -200)
    expect([(await seen(page)).top > 100, await page.locator('.board-cell[data-chosen]').count()]).toEqual([true, 0])
  })

  test('when two apps share the screen, a dial scrolls up and down, and its ring turns to the side', async ({ device, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, FINGERS)
    const page = await phoneOf(device, { viewport: { width: 390, height: 400 } }), hand = await handOn(page)
    // Late in a month the pull below ends on another day of it. In the first week it goes over the end of the ring.
    await page.clock.setFixedTime(new Date('2026-12-27T10:00:00Z'))
    for (const path of ['/', '/daily', '/lessons']) {
      await open(page, path)
      await rest(page)
      const mark = await turnedTo(page)
      for (const x of [195, 60]) {
        await page.evaluate(() => scrollTo(0, 0))
        await hand.pull(x, 330, 0, -250)
        expect([await page.evaluate(() => scrollY), await turnedTo(page)], `${path} from ${x}`).toEqual([80, mark])
      }
      // On the ring itself. Over it stand controls that keep a finger to themselves.
      await hand.pull(path === '/daily' ? 120 : 270, 330, path === '/daily' ? 120 : -150, 0)
      expect([await page.evaluate(() => scrollY), await turnedTo(page) === mark], path).toEqual([80, false])
    }
    // On the first of a month the same pull leads to the month before. That is a new page, and it begins at its top.
    await page.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'))
    await open(page, '/daily')
    await rest(page)
    await page.evaluate(() => scrollTo(0, 80))
    await hand.pull(120, 330, 120, 0)
    await expect(page).toHaveURL(/\/daily\/2026-12$/)
    await expect(needle(page)).toHaveAttribute('aria-valuetext', /^31 December/)
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  })
})

test.describe('the screen stays on', () => {
  test('while the clock of a board runs, and no longer than five minutes after the last touch', async ({ page }) => {
    await page.clock.install()
    await page.addInitScript(() => {
      const locks = { held: 0, asked: 0 }
      Object.assign(window, { locks })
      Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ async request() { locks.held++; locks.asked++; const lock = Object.assign(new EventTarget(), { released: false, async release() { if (!lock.released) { lock.released = true; locks.held-- } } }); return lock } }) })
    })
    const held = () => page.evaluate(() => (window as unknown as { locks: { held: number } }).locks.held)
    await open(page, '/')
    expect(await held()).toBe(0)
    await open(page, '/play/1-1')
    await expect.poll(held).toBe(1)
    await rest(page)
    await page.locator('.play-head-time').click()
    await expect.poll(held).toBe(0)
    await page.locator('.play-pause > .ink-button').click()
    await expect.poll(held).toBe(1)
    await page.clock.fastForward('04:50')
    await page.locator('.board-window').click({ position: { x: 40, y: 40 } })
    await page.clock.fastForward('04:50')
    expect(await held()).toBe(1)
    await page.clock.fastForward('00:20')
    await expect.poll(held).toBe(0)
    // The next touch brings it back, and there is never more than one.
    await page.locator('.board-window').click({ position: { x: 40, y: 80 } })
    await expect.poll(held).toBe(1)
    await page.locator('.play-head-back').click()
    await expect(page.locator('main.play')).toHaveCount(0)
    await expect.poll(held).toBe(0)
  })
})

test.describe('what cannot be undone', () => {
  test.use({ who: 'guest' })

  test('nobody signs out by one touch that was meant for something else', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/')
    await signIn(page, newPlayer())
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await settings(page)
    await page.locator('.settings-act').click()
    await expect(page.getByRole('heading', { name: 'Sign out' })).toBeVisible()
    await page.locator('.sheet-foot > button').first().click()
    await settings(page)
    await expect(page.locator('.settings-account')).toContainText('Test Player')
    await page.locator('.settings-act').click()
    await page.locator('.sheet-foot > button').last().click()
    await expect(page.locator('.toast')).toHaveText('Signed out')
  })

  test.describe('on a slow line', () => {
    // In WebKit a page asks through the service worker, and that would go past a test that holds an answer back.
    test.use({ serviceWorkers: 'block' })
    test('whoever cancels while his last digits are on their way stays signed in and loses nothing; once the server knows, the sheet waits for its answer', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await open(page, '/')
      await signIn(page, newPlayer())
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await open(page, '/play/1-1')
      /** The line is slow: this call is answered only when the test lets it go. */
      const hold = async (path: string) => {
        let go = () => {}
        const free = new Promise<void>(done => { go = done }), asked: string[] = []
        await page.route(path, async route => { asked.push(route.request().url()); await free; await route.continue().catch(() => { /* the page has gone on */ }) })
        return { go, asked }
      }
      const saves = await hold('**/api/sync'), out = await hold('**/api/logout'), dialog = page.getByRole('dialog'), [stay, leave] = [page.locator('.sheet-foot > button').first(), page.locator('.sheet-foot > button').last()]
      const ask = async () => { await page.locator('.play-head-time').click(); await page.locator('.play-pause-acts button').nth(2).click(); await page.locator('.settings-act').click(); await expect(stay).toBeVisible() }
      await solve(page, '1-1', 1)
      await ask()
      await leave.click()
      await expect.poll(() => saves.asked.length).toBeGreaterThan(0)
      await stay.click()
      await expect(dialog).toHaveCount(0)
      await page.locator('.play-pause > .ink-button').click()
      saves.go()
      await solve(page, '1-1', 2)
      await synced(page, '1-1')
      await expect(dialog).toHaveCount(0)
      expect(out.asked).toEqual([])
      // Now he means it. When the server has been told, a digit that he writes would be lost, so there is no way back to the board.
      await ask()
      await leave.click()
      await expect.poll(() => out.asked.length).toBe(1)
      await expect(stay).toHaveAttribute('aria-disabled', 'true')
      await stay.click({ force: true })
      await page.keyboard.press('Escape')
      await expect(stay).toBeVisible()
      out.go()
      await expect(page.locator('.toast')).toHaveText('Signed out')
    })
  })

  test('the question before signing out says what is true: that all is saved, or what would be lost', async ({ page, allow }) => {
    allow(NO_NETWORK)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/')
    await signIn(page, newPlayer())
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const words = page.locator('dialog .sheet-text'), leave = async () => { await settings(page); await page.locator('.settings-act').click() }
    await leave()
    await expect(words).toHaveText('Your progress stays in your account.')
    await page.keyboard.press('Escape')
    // Some digits cannot reach the account any more.
    await kept(page)
    await page.context().setOffline(true)
    await page.locator('.instrument-hub').click()
    await expect(page).toHaveURL(/play/)
    await solve(page, '1-1', 1)
    await page.locator('.play-head-back').click()
    await expect(page.locator('.top-marks button .top-marks-attention')).toBeVisible()
    await leave()
    await expect(words).toHaveText('Some of your progress has not reached your account yet. It is lost if you sign out now.')
    await expect(page.locator('.sheet-foot > button').last()).toHaveAttribute('data-crit', '')
    // The network is back while the sheet is open.
    await page.context().setOffline(false)
    await page.evaluate(() => dispatchEvent(new Event('online')))
    await expect(words).toHaveText('Your progress stays in your account.')
    await page.locator('.sheet-foot > button').last().click()
    await expect(page.locator('.toast')).toHaveText('Signed out')
  })

  test('two copies of a board come up by themselves, and what was meant for the board chooses none of them', async ({ page, device, allow }) => {
    allow(NO_NETWORK)
    const player = newPlayer(), other = await (await device()).newPage(), cells = [...boardOf('1-1').givens].flatMap((given, cell) => (given === '.' ? [cell] : []))
    const enter = async (on: Page) => { await on.emulateMedia({ reducedMotion: 'reduce' }); await open(on, '/'); await signIn(on, player); await expect(on.getByRole('dialog')).toHaveCount(0); await open(on, '/play/1-1') }
    const write = async (on: Page, cell: number, digit: string) => { await on.locator(`[role=gridcell][data-cell="${cell}"]`).focus(); await on.keyboard.press(digit) }
    // He goes on with a board on both of his devices, and one of them has no network.
    await enter(page)
    await page.context().setOffline(true)
    await write(page, cells[0]!, '1')
    await enter(other)
    const sent = synced(other, '1-1')
    await write(other, cells[1]!, '2')
    await sent
    // The network is back. The sheet comes up while the thumb is on its way to a key.
    await page.evaluate(() => new MutationObserver((_, eye) => { const copy = document.querySelector<HTMLElement>('dialog .copies > button:last-child'); if (copy) { eye.disconnect(); copy.click(); Object.assign(window, { pressed: true }) } }).observe(document.body, { subtree: true, childList: true }))
    await page.context().setOffline(false)
    await page.evaluate(() => dispatchEvent(new Event('online')))
    const copies = page.locator('dialog .copies > button')
    await expect(copies).toHaveCount(2)
    expect(await page.evaluate(() => 'pressed' in window)).toBe(true)
    await page.waitForTimeout(600)
    await expect(copies).toHaveCount(2)
    // Whoever has read it chooses with one press.
    await copies.first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect((await readBoard(page))[cells[0]!]).toBe('1')
  })

  test.describe('while something is on its way', () => {
    test.use({ serviceWorkers: 'block' }) // it would send the digits past the hand that holds them back
    test('that question says it too when something was on its way as it came up, and does not get there', async ({ page, allow }) => {
      allow(/503/)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await open(page, '/')
      await signIn(page, newPlayer())
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.locator('.instrument-hub').click()
      await expect(page).toHaveURL(/play/)
      // The server takes its time, and then it takes nothing.
      let answer = () => {}
      const late = new Promise<void>(done => { answer = done })
      await page.route('**/api/sync', async route => { await late; await route.fulfill({ status: 503 }) })
      await solve(page, '1-1', 1)
      await page.locator('.play-head-back').click()
      await settings(page)
      await page.locator('.settings-act').click()
      const words = page.locator('dialog .sheet-text')
      await expect(words).toHaveText('Saving')
      // A thumb is on its way to the button while that becomes the one which gives the digits up. It was not meant.
      await page.evaluate(() => new MutationObserver((_, eye) => { const red = document.querySelector<HTMLElement>('.sheet-foot > [data-crit]'); if (red) { eye.disconnect(); red.click(); Object.assign(window, { pressed: true }) } }).observe(document.querySelector('dialog')!, { subtree: true, childList: true }))
      answer()
      const lost = 'Some of your progress has not reached your account yet. It is lost if you sign out now.'
      await expect(words).toHaveText(lost)
      expect(await page.evaluate(() => 'pressed' in window)).toBe(true)
      await page.waitForTimeout(600)
      await expect(words).toHaveText(lost)
      // Whoever has read it can still go.
      await page.locator('.sheet-foot > [data-crit]').click()
      await expect(page.locator('.toast')).toHaveText('Signed out')
    })
  })
})

test.describe('one hand', () => {
  test('a finished board is not taken away by one touch: beside the sign for sharing stands the one that begins it anew', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/play/1-1')
    await solve(page, '1-1')
    await page.getByRole('button', { name: 'Play again' }).click()
    await expect(page.locator('.play-done-hear')).toContainText('Play it again?')
    // Its words stand on the axis, however much wider an answer is for the finger.
    const [left, right] = await page.locator('.play-done-hear > *').evaluateAll(parts => { const boxes = parts.map(part => { const range = document.createRange(); range.selectNodeContents(part); return range.getBoundingClientRect() }); return [Math.min(...boxes.map(box => box.left)), Math.max(...boxes.map(box => box.right))] }) as [number, number]
    expect(Math.abs((left + right - await page.evaluate(() => innerWidth)) / 2)).toBeLessThan(1)
    for (const { width, height } of await page.locator('.play-done-hear > button').evaluateAll(all => all.map(one => one.getBoundingClientRect()))) expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
    await page.locator('.play-done-hear > button').last().click()
    await expect(page.locator('.play-done')).toBeVisible()
    await page.getByRole('button', { name: 'Play again' }).click()
    await page.locator('.play-done-hear > button').first().click()
    await expect.poll(() => readBoard(page)).toBe(boardOf('1-1').givens)
  })

  test('whoever plays with keys, or listens, is led to the question under a finished board and back', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/play/1-1')
    await solve(page, '1-1')
    const button = (name: string) => page.locator('.play-done').getByRole('button', { name, exact: true }), asked = page.locator('.play-done-hear').getByRole('alert')
    await button('Play again').press('Enter')
    await expect(asked).toHaveText('Play it again?')
    await expect(button('Yes')).toBeFocused()
    await button('No').press('Enter')
    await expect(button('Play again')).toBeFocused()
    // Esc is one step out: first of the question, and then of the board.
    await page.keyboard.press('Enter')
    await expect(button('Yes')).toBeFocused()
    await page.waitForTimeout(500)
    await page.keyboard.press('Escape')
    await expect(button('Play again')).toBeFocused()
    // The first board of all asks about the sound in the same line.
    await button('Hear this board').press('Enter')
    await expect(asked).toHaveText('Keep the sound on?')
    await expect(button('Yes')).toBeFocused()
    await button('No').press('Enter')
    await expect(page.locator('.play-done-time')).toBeFocused()
  })

  test('the settings show every line at once, also with the bars of the browser, on its side, and while it asks for an icon', async ({ page, browserName, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    test.slow()
    const hand = browserName === 'chromium' ? await handOn(page) : null
    const sizes = [[390, 664, true], [412, 732, true], [360, 640, true], [320, 568, false], [844, 390, true], [800, 360, true], [667, 375, true]] as const
    // The lowest windows have no pixel to spare, so there each language is looked at.
    const lowest = LOCALES.flatMap(({ value }) => [[360, 560, true, value], [375, 548, false, value]] as const)
    await open(page, '/')
    for (const [width, height, asks, locale] of [...sizes.map(size => [...size, 'en'] as const), ...lowest]) {
      await page.setViewportSize({ width, height })
      await hand?.bars(width === 844 ? { left: 59, right: 59, bottom: 21 } : {})
      await page.evaluate(value => localStorage.setItem('ag-sudoku:locale', value), locale)
      await open(page, '/')
      if (asks) await page.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => { /* it asks */ } })))
      await settings(page)
      const at = `${width} x ${height} in ${locale}`, lines = page.locator('dialog .sheet-line'), last = lines.last()
      if (locale === 'en') for (const name of ['Ranking', 'Language', 'Open a board', 'About', ...asks ? ['Add to Home Screen'] : []]) await expect(line(page, name), `${name} at ${at}`).toBeInViewport({ ratio: 1 })
      await expect(last, at).toHaveAttribute('href', '/about')
      await expect(last, at).toBeInViewport({ ratio: 1 })
      // And above the bar of the phone.
      expect(height - (await last.boundingBox())!.y - (await last.boundingBox())!.height, at).toBeGreaterThanOrEqual(hand && width === 844 ? 21 : 0)
      expect(await page.locator('dialog .sheet-body').evaluate(body => body.scrollHeight - body.clientHeight), `what is out of sight at ${at}`).toBe(0)
      expect(await lines.evaluateAll(all => all.filter(one => one.getBoundingClientRect().height < 43.9).map(one => one.textContent)), `lower than a finger at ${at}`).toEqual([])
      // Two that share a line are parted by a hair, and no word of them is cut or broken.
      expect(await faultsOf(page), at).toEqual([])
      expect(await page.locator('dialog .sheet-line[data-half]').evaluateAll(all => all.filter(one => one.getBoundingClientRect().height > 50).map(one => one.textContent)), `in two lines at ${at}`).toEqual([])
      expect(await lines.evaluateAll(all => all.filter(one => one.getBoundingClientRect().height > 70).map(one => one.textContent)), at).toEqual([])
    }
  })

  test('a window that is a little low for a board cannot be pulled up into empty paper', async ({ page, browserName, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/play/1-1')
    const hand = browserName === 'chromium' && isMobile ? await handOn(page) : null
    // So many px are really missing: the game is longer than the window by that, and it can be moved so far.
    for (const [width, height, missing] of [[375, 547, 0], [412, 540, 0], [320, 540, 0], [360, 512, 22], [314, 527, 7]] as const) {
      await resizeTo(page, width, height)
      const at = `${width} x ${height}`
      expect(await page.evaluate(() => { const game = document.querySelector('.play')!; return game.scrollHeight - game.clientHeight }), at).toBeLessThanOrEqual(missing)
      if (!hand) continue
      await hand.pull(width / 2, height - 60, 0, -220)
      expect(await page.evaluate(() => Math.round(document.querySelector('.play')!.scrollTop)), at).toBeLessThanOrEqual(missing)
      await page.evaluate(() => { document.querySelector('.play')!.scrollTop = 0 })
    }
  })

  test('a press on the clock pauses, also when its second changes under the finger', async ({ page }) => {
    await open(page, '/play/1-1')
    const clock = page.locator('.play-head-time > b'), { x, y, width, height } = (await clock.boundingBox())!, before = (await clock.textContent())!
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await expect(clock).not.toHaveText(before)
    await page.mouse.up()
    await expect(page.locator('.play-pause')).toBeVisible()
  })

  test('beside a board the buttons of a lesson and of a question are as wide as their words, also in the narrowest column', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    test.slow()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const faults: string[] = []
    /** From the first letter to the last, with 3px of air on both sides. */
    const cut = (what: string) => page.locator(what).evaluateAll(all => all.flatMap(button => {
      const words = document.createTreeWalker(button, NodeFilter.SHOW_TEXT), range = document.createRange(), room = button.getBoundingClientRect(), text = button.textContent!.trim()
      let node = words.nextNode()
      while (node && !node.nodeValue!.trim()) node = words.nextNode()
      if (!node) return []
      range.selectNodeContents(node)
      const { left, right } = range.getBoundingClientRect()
      return left < room.left + 3 || right > room.right - 3 ? [`"${text}" has ${Math.round(right - left)} of ${Math.round(room.width)} px`] : []
    }))
    // Only a board on which something stands asks before it begins again.
    await open(page, '/play/1-1')
    await solve(page, '1-1', 1)
    for (const { value: locale } of LOCALES) {
      await page.evaluate(value => localStorage.setItem('ag-sudoku:locale', value), locale)
      for (const [path, what] of [['/lessons/x-wing', '.lesson-acts > button'], ['/play/1-1', '.play-panel-foot > button']] as const) {
        await resizeTo(page, 844, 390)
        await open(page, path)
        if (path !== '/lessons/x-wing') { await page.locator('.play-head-time').click(); await page.locator('.play-pause-acts button').nth(3).click() }
        await expect(page.locator(what)).toHaveCount(2)
        for (const [width, height] of [[844, 390], [740, 360], [667, 375], [640, 360], [568, 320], [800, 600]] as const) {
          await resizeTo(page, width, height)
          faults.push(...(await cut(what)).map(fault => `${path} at ${width} x ${height} in ${locale}: ${fault}`))
        }
      }
    }
    expect(faults).toEqual([])
  })

  test('the pause of a phone on its side has room for every sign and every word, also on the lowest one', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test put bars on a phone')
    test.slow()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const hand = await handOn(page), faults: string[] = []
    /** Lines of words and signs that stand on each other or out of their control. A letter leaves a fifth of its line empty over and under it. */
    const crowded = () => page.evaluate(() => {
      const parts: { what: string; left: number; right: number; top: number; bottom: number; control: Element | null }[] = [], out: string[] = [], range = document.createRange()
      const nodes = document.createTreeWalker(document.querySelector('.play-pause')!, NodeFilter.SHOW_TEXT)
      for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
        const at = node.parentElement!
        if (!node.nodeValue!.trim() || at.closest('[aria-hidden=true], [data-copy], .segments-copy')) continue
        range.selectNodeContents(node)
        for (const { left, right, top, bottom, height } of range.getClientRects()) parts.push({ what: `"${node.nodeValue!.trim()}"`, left, right, top: top + height * 0.2, bottom: bottom - height * 0.2, control: at.closest('button') })
      }
      for (const sign of document.querySelectorAll('.play-ruler svg, .play-pause-acts svg')) {
        const { left, right, top, bottom } = sign.getBoundingClientRect(), control = sign.closest('button')
        if (!sign.closest('[aria-hidden=true][data-copy]')) parts.push({ what: control ? `the sign of "${control.textContent!.trim()}"` : 'the ruler', left, right, top, bottom, control })
      }
      for (const { what, left, right, control } of parts) { const room = control?.getBoundingClientRect(); if (room && (left < room.left - 0.5 || right > room.right + 0.5)) out.push(`${what} is wider than its place`) }
      parts.forEach((a, i) => { for (const b of parts.slice(i + 1)) if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) out.push(`${a.what} stands on ${b.what}`) })
      return parts.length > 15 ? out : [`only ${parts.length} parts were found`]
    })
    await open(page, '/play/1-1')
    for (const { value: locale } of LOCALES) {
      await page.evaluate(value => localStorage.setItem('ag-sudoku:locale', value), locale)
      await page.setViewportSize({ width: 844, height: 390 })
      await open(page, '/play/1-1')
      await page.locator('.play-head-time').click()
      await expect(page.locator('.play-pause-acts')).toBeVisible()
      // The last but one is an iPhone with a small screen that shows everything larger, and the last one is as low as a phone was ever.
      for (const [width, height, bars] of [[932, 430, { left: 59, right: 59, bottom: 21 }], [844, 390, { left: 47, right: 47, bottom: 21 }], [667, 375, {}], [640, 360, {}], [693, 320, { left: 47, right: 47, bottom: 21 }], [568, 320, {}]] as const) {
        await hand.bars(bars)
        await resizeTo(page, width, height)
        faults.push(...(await crowded()).map(fault => `${width} x ${height} in ${locale}: ${fault}`))
      }
    }
    expect(faults).toEqual([])
  })

  for (const { value: locale } of LOCALES)
    test(`no word and no sign lies under the bar of the phone or beside its camera, in ${locale}`, async ({ page, device, browserName, isMobile }) => {
      test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test put bars on a phone')
      test.slow()
      const guest = await phoneOf(device, {}, 'guest'), phones = [page, guest], hands = await Promise.all(phones.map(handOn)), faults: string[] = []
      for (const phone of phones) { await speak(phone.context(), locale); await phone.emulateMedia({ reducedMotion: 'reduce' }) }
      /** What stands there of the page, or of the sheet that is open. What lies below the end of something that scrolls is pulled up from there. */
      const covered = (on: Page, bars: { left?: number; right?: number; bottom?: number }) => on.evaluate(({ left, right, bottom }) => {
        const root = document.querySelector('dialog[open]') ?? document.querySelector('.app')!, out = new Set<string>(), words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange()
        const scrolls = (box: Element | null) => box !== null && box.scrollHeight > box.clientHeight + 1
        const look = (what: string, at: Element, box: DOMRect) => {
          if (box.width < 2 || !at.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || at.closest('.sr-only, .app-skip, .instrument-ring, .ranking-list, [inert]')) return
          const low = box.bottom - box.height * 0.2 > innerHeight - bottom + 1 && !scrolls(at.closest('.sheet-body') ?? document.documentElement)
          // The place of a large digit begins before its ink, and ends after it.
          const free = at.closest('.ink-big') ? 0.09 * parseFloat(getComputedStyle(at).fontSize) : 1
          if (box.left < left - free || box.right > innerWidth - right + free || low) out.add(`${what} stands at ${Math.round(box.left)} to ${Math.round(box.right)}, ${Math.round(innerHeight - box.bottom)} above the edge`)
        }
        for (let node = words.nextNode(); node; node = words.nextNode()) if (node.nodeValue!.trim()) { range.selectNodeContents(node); look(`"${node.nodeValue!.trim().slice(0, 20)}"`, node.parentElement!, range.getBoundingClientRect()) }
        for (const sign of root.querySelectorAll('button svg, a svg')) if (!sign.closest('.instrument')) { const control = sign.closest('button, a')!; look(`the sign of "${(control.getAttribute('aria-label') ?? control.textContent!).trim().slice(0, 20)}"`, sign, sign.getBoundingClientRect()) }
        return [...out]
      }, { left: 0, right: 0, bottom: 0, ...bars })
      const STATES: readonly (readonly [name: string, go: () => Promise<unknown>, on?: Page])[] = [
        ['the pause', async () => { await open(page, '/play/1-1'); await page.locator('.play-head-time').click() }],
        ['a finished board', async () => { await open(page, '/play/1-1'); await solve(page, '1-1'); await expect(page.locator('.play-done')).toBeVisible() }],
        ['its question', () => page.locator('.play-done-top > button').nth(1).click()],
        ['the settings', async () => { await open(page, '/'); await settings(page) }],
        ['those of the board', () => page.locator('[data-level=board]').click()],
        ['the sign-in', async () => { await open(guest, '/'); await settings(guest); await guest.locator('button.settings-account').click() }, guest],
      ]
      // At 693 x 320 the game and the record are longer than the window, on purpose. 568 x 320 is the lowest phone of all, and has no camera there.
      for (const [width, height, bars] of [[390, 797, { bottom: 34 }], [360, 640, { bottom: 24 }], [844, 390, { left: 59, right: 59, bottom: 21 }], [693, 320, { left: 47, right: 47, bottom: 21 }], [568, 320, {}]] as const) {
        for (const phone of phones) await phone.setViewportSize({ width, height })
        for (const hand of hands) await hand.bars(bars)
        // On the first of a month the way to the day before stands under the level, whatever day it is today.
        if (width !== 568) for (const path of ['/', '/level/3', '/play/1-1', '/daily', '/daily/2027-01-01', '/lessons', '/lessons/x-wing', '/ranking', '/record', '/open']) {
          await open(page, path)
          await page.waitForTimeout(150)
          faults.push(...[...await covered(page, bars), ...width === 693 ? [] : await faultsOf(page, { oneScreen: true })].map(fault => `${path}, ${width} x ${height}: ${fault}`))
        }
        if (width !== 360) for (const [name, go, on = page] of STATES) {
          await go()
          await on.waitForTimeout(150)
          // The question stands under the picture, and on a phone on its side it has no more room than that.
          const cut = await on.locator('.play-done-hear > *').evaluateAll(parts => parts.flatMap(part => { const { left, right } = part.getBoundingClientRect(), room = part.closest('.play-done-field')!.getBoundingClientRect(); return left < room.left || right > room.right || part.scrollWidth > part.clientWidth + 1 ? [`"${part.textContent}" is cut`] : [] }))
          // Every line of a sheet begins at the same edge, and where two share a row there is one edge more. On its side a phone has two columns of such lines.
          const edges = await on.locator('dialog .sheet-line').evaluateAll(lines => [...new Set(lines.map(line => Math.round(line.getBoundingClientRect().left + parseFloat(getComputedStyle(line).paddingLeft))))])
          if (edges.length > (width > height ? 4 : 2)) cut.push(`its lines begin at ${edges.join(', ')}`)
          faults.push(...[...await covered(on, bars), ...cut].map(fault => `${name}, ${width} x ${height}: ${fault}`))
        }
      }
      expect(faults).toEqual([])
    })
})
