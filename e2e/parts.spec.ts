/** The shared parts, in the built game: what docs/DESIGN.md and docs/MOTION.md say of them is true in a browser. */
import type { Locator, Page } from '@playwright/test'
import { decode } from '../src/engine/codec.ts'
import { newGame, write } from '../src/game/game.ts'
import { joinRun, newRun } from '../src/game/run.ts'
import { pack } from '../src/game/save.ts'
import { LOCALES } from '../src/i18n/index.ts'
import { iconPaths, inkOf, type IconName } from '../src/ui/parts/iconPaths.ts'
import { BETWEEN_WORDS, faultsOf, lineEndsOf, resizeTo } from './look.ts'
import { boardOf, expect, letIn, newPlayer, open, signIn, solve, speak, stands, test } from './stand.ts'

/** The settings, or one of their pages. */
async function settings(page: Page, level?: string): Promise<Locator> {
  await page.locator('.top-marks button').click()
  if (level) await page.locator(`[data-level=${level}]`).click()
  return page.getByRole('dialog')
}
const go = (page: Page, path: string) => page.evaluate(path => { const link = Object.assign(document.createElement('a'), { href: path }); document.body.append(link); link.click(); link.remove() }, path)
/** Everything takes ten times as long, so that a movement can be looked at while it runs. */
const slowly = (page: Page) => page.addStyleTag({ content: ':root { --ag-fast-02: 1100ms !important; --ag-moderate-01: 1500ms !important; --ag-moderate-02: 2400ms !important }' })
/** What moves while a page changes: the part of the picture and the name of its movement. */
const moves = (page: Page) => page.evaluate(() => document.getAnimations().flatMap(a => { const part = (a.effect as KeyframeEffect | null)?.pseudoElement; return part?.startsWith('::view-transition') ? [`${part.slice(18)} ${(a as CSSAnimation).animationName}`] : [] }))
/** Waits until nothing moves by itself, except the mark on the axis, which is no animation. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
/** A finger that only Chromium lets a test move. */
async function finger(page: Page): Promise<(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x?: number, y?: number) => Promise<unknown>> {
  const cdp = await page.context().newCDPSession(page)
  return (type, x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] })
}

test('the word of a page that has come to a halt stands inside its circle, in every window', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await go(page, '/play/d-2020-01-01-3')
  await expect(page.locator('.halt-hub')).toHaveText("Today's board") // the longest word
  for (const [width, height] of [[844, 390], [667, 375], [640, 360], [568, 320], [320, 568], [390, 844], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const free = await page.evaluate(() => {
      const hub = document.querySelector('.halt-hub')!, word = hub.querySelector('strong')!, range = document.createRange(), { left, top, width } = hub.getBoundingClientRect(), r = width / 2
      range.selectNodeContents(word)
      const box = range.getBoundingClientRect(), middle = box.top + box.height / 2 - top - r, high = parseFloat(getComputedStyle(word).fontSize) * 0.37
      const half = Math.sqrt(Math.max(0, r * r - (Math.abs(middle) + high) ** 2))
      return Math.min(box.left - left - r + half, left + r + half - box.right)
    })
    expect(free, `${width} x ${height}`).toBeGreaterThan(8)
  }
})

test('colours that the system forces hide no drawing, whatever theme is chosen, and tell what cannot act', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium forces colours')
  for (const [system, chosen] of [['dark', 'light'], ['light', 'dark']] as const) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: system })
    await page.goto('/')
    await page.evaluate(theme => localStorage.setItem('theme', theme), chosen)
    await open(page, '/')
    const { needle, ground, words } = await page.evaluate(() => {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'forced-color-adjust: none; color: CanvasText; background: Canvas' })), { color, backgroundColor } = getComputedStyle(probe)
      return { needle: getComputedStyle(document.querySelector('.instrument-needle')!).fill, ground: backgroundColor, words: color }
    })
    expect(ground).not.toBe(words)
    // The browser writes a mixed colour as parts of one, and the others as parts of 255.
    expect(needle).toBe(system === 'dark' ? 'color(srgb 1 1 1)' : 'color(srgb 0 0 0)')
  }
  // The first step of a lesson has no way back.
  await open(page, '/lessons/x-wing')
  const back = page.locator('.lesson-acts > button').first()
  await expect(back).toHaveAttribute('aria-disabled', 'true')
  expect(await back.evaluate(field => { const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'forced-color-adjust: none; color: GrayText' })); return getComputedStyle(field).color === getComputedStyle(probe).color })).toBe(true)
})

test.describe('for other eyes', () => {
  // A browser on a phone makes words larger by making its window narrower: 390 at 140 percent are 279. The others are the outer screens of phones that fold.
  for (const [width, height] of [[280, 653], [260, 563]] as const)
    test(`a window that is only ${width} wide loses nothing`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a window of a phone')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const faults: string[] = []
      for (const [path, oneScreen] of [['/', true], ['/daily', true], ['/daily/months', true], ['/lessons', true], ['/lessons/als-xz', true], ['/lessons/hidden-single-line', true], ['/open', true], ['/level/3', true], ['/level/7', true], ['/level/12', true], ['/record', true], ['/certificate', false], ['/history', false], ['/about', false]] as const) {
        await open(page, path)
        await stands(page)
        await resizeTo(page, width, height)
        faults.push(...(await faultsOf(page, { oneScreen })).map(fault => `${path}: ${fault}`))
      }
      for (const level of [undefined, 'board', 'data'] as const) {
        await open(page, '/')
        await settings(page, level)
        faults.push(...(await faultsOf(page)).map(fault => `${level ?? 'settings'}: ${fault}`))
      }
      expect(faults).toEqual([])
    })
  test('small words follow the size of text that is set in the browser, as far as there is room', async ({ page }) => {
    await open(page, '/')
    await settings(page)
    const sizes = () => page.evaluate(() => ['.top-marks small', '.sheet-line small'].map(part => parseFloat(getComputedStyle(document.querySelector(part)!).fontSize)))
    expect(await sizes()).toEqual([11, 12])
    await page.addStyleTag({ content: ':root { font-size: 20px }' })
    expect(await sizes()).toEqual([13.75, 15])
    await page.addStyleTag({ content: ':root { font-size: 40px !important }' })
    await page.setViewportSize({ width: 430, height: 932 })
    expect(await sizes()).toEqual([16, 16])
  })
  test('and even then the five marks and the days are whole on the smallest phone', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const faults: string[] = []
    for (const path of ['/', '/daily', '/daily/months']) {
      await open(page, path)
      await page.addStyleTag({ content: ':root { font-size: 40px }' })
      await resizeTo(page, 320, 568)
      faults.push(...(await faultsOf(page, { oneScreen: true })).map(fault => `${path}: ${fault}`))
    }
    // A large number is drawn by its ink: the box of its signs is wider.
    expect(faults.filter(fault => !/ in \.ink-big/.test(fault))).toEqual([])
  })
  test('with more room between lines, words and letters every act can still be reached', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    // The four settings of WCAG 1.4.12.
    const spaced = () => page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }' })
    await open(page, '/record')
    await spaced()
    const act = page.locator('.record-acts > *').last()
    await act.scrollIntoViewIfNeeded()
    await expect(act).toBeInViewport({ ratio: 1 })
    await open(page, '/level/3')
    await spaced()
    // The large number stays where it is and covers no way.
    expect(await page.evaluate(() => { const way = document.querySelector('.level-line > a')!, { left, width, top, height } = way.getBoundingClientRect(); return way.contains(document.elementFromPoint(left + width / 2, top + height / 2)) })).toBe(true)
    expect(await page.evaluate(() => document.querySelector('.level-number')!.getBoundingClientRect().top - document.querySelector('.level-line')!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(0)
  })
})

test.describe('for ears', () => {
  test('a switch has a name and a description, a question its sentence, and a closed board its number', async ({ page }) => {
    await open(page, '/')
    const dialog = await settings(page, 'board'), notes = dialog.getByRole('switch', { name: 'Corner notes', exact: true })
    await expect(notes).toHaveAccessibleDescription('Off: play without notes, × 1.1')
    await dialog.locator('.sheet-head > button').first().click()
    await page.locator('[data-level=data]').click()
    await dialog.locator('.sheet-line').last().click()
    await expect(page.getByRole('dialog', { name: 'Delete my data' })).toHaveAccessibleDescription(/permanently deletes|cannot be undone/)
    await open(page, '/level/3')
    await page.locator('.level-wall li').nth(4).locator('button').click()
    await expect(page.getByRole('dialog', { name: '3-5' })).toHaveAccessibleDescription(/3-1/)
    await go(page, '/play/5-9')
    await expect(page.locator('main.halt h1')).toHaveAccessibleName(/^5-9, closed\. Finish /)
    await expect(page).toHaveTitle(/^5-9, closed\./)
  })
  test('a notice covers no mark that has the focus', async ({ page }) => {
    await open(page, '/')
    // With the keyboard: the settings, their data, everything deleted. Then the focus is back on the mark of the settings.
    const press = async (part: Locator) => { await part.focus(); await page.keyboard.press('Enter') }
    await page.keyboard.press('Tab')
    await press(page.locator('.top-marks button'))
    await press(page.locator('[data-level=data]'))
    await expect(page.locator('[data-level=data]')).toHaveCount(0)
    await press(page.locator('dialog .sheet-line').last())
    await press(page.locator('.sheet-foot button').last())
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.top-marks button')).toBeFocused()
    await expect(page.locator('.toast')).toBeVisible()
    await rest(page) // it comes in from above
    expect(await page.evaluate(() => { const mark = document.activeElement!.getBoundingClientRect(), band = document.querySelector('.toast')!.getBoundingClientRect(); return Math.max(0, Math.min(mark.bottom, band.bottom) - Math.max(mark.top, band.top)) })).toBe(0)
  })
})

test('a switch takes its press at once, and hears the next one when a finger was taken away', async ({ page, browserName, isMobile }) => {
  await open(page, '/')
  const one = (await settings(page, 'board')).getByRole('switch', { name: 'Highlight same digit' }), knob = () => one.evaluate(part => part.querySelector('.switch-knob')!.getBoundingClientRect().width)
  await rest(page)
  await slowly(page)
  const box = (await one.boundingBox())!, x = box.x + 28, y = box.y + 12
  await page.mouse.move(x, y)
  await page.mouse.down()
  expect(await knob()).toBe(20)
  await page.mouse.up()
  await expect(one).toHaveAttribute('aria-checked', 'false')
  if (browserName !== 'chromium' || !isMobile) return
  const touch = await finger(page)
  await touch('touchStart', x, y)
  for (const by of [6, 12, 16]) await touch('touchMove', x + by, y)
  await touch('touchCancel')
  await expect(one).toHaveAttribute('aria-checked', 'false')
  await one.press('Space')
  await expect(one).toHaveAttribute('aria-checked', 'true')
})

test('the line round a switch is one line, also where a point is no whole number of pixels, as on most Android phones', async ({ device, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'Android phones')
  for (const [deviceScaleFactor, width, height] of [[2.625, 412, 732], [2.75, 393, 727], [2.8125, 384, 700], [3.5, 412, 785]] as const) {
    const context = await device({ deviceScaleFactor, viewport: { width, height } })
    await letIn(context, 'guest')
    const page = await context.newPage()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/')
    const all = (await settings(page, 'board')).getByRole('switch'), off = await all.evaluateAll(switches => switches.flatMap(one => { const { x, y, width, height } = one.getBoundingClientRect(); return one.ariaChecked === 'false' && y + height < innerHeight ? [{ x, y, width, height }] : [] }))
    expect(off.length).toBeGreaterThan(2)
    const picture = (await page.screenshot({ type: 'png' })).toString('base64')
    // The rows of pixels at the upper and at the lower edge, under the rim of the knob at the left, and far from it at the right
    const steps = await page.evaluate(async ({ picture, off, scale }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${picture}`
      await image.decode()
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      pen.drawImage(image, 0, 0)
      const grey = (x: number, y: number) => pen.getImageData(Math.round(x * scale), y, 1, 1).data[1]!
      return off.flatMap(({ x, y, width, height }) => [[y - 1, y + 2.5], [y + height - 2.5, y + height + 1]].flatMap(([from, to]) => {
        const rows = Array.from({ length: Math.ceil((to! - from!) * scale) }, (_, i) => Math.round(from! * scale) + i)
        return rows.map(row => Math.abs(grey(x + 2, row) - grey(x + width - 6, row)))
      }))
    }, { picture, off, scale: deviceScaleFactor })
    expect(Math.max(...steps), `${deviceScaleFactor} pixels for a point`).toBeLessThan(30)
  }
})

test('every sign is as wide as its ink, so that none is cut at the edge on which it stands', async ({ page }) => {
  const wrong = await page.evaluate(signs => {
    const drawing = document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg')), path = drawing.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'))
    return signs.flatMap(({ name, d, left, right }) => {
      path.setAttribute('d', d)
      const { x, width } = path.getBBox(), air = [x - 0.75 - left, right - x - width - 0.75] // half the stroke
      return Math.min(...air) < -0.01 || Math.max(...air) > 0.3 ? [`${name}: ${air.map(at => at.toFixed(2)).join(' and ')}`] : []
    })
  }, (Object.keys(iconPaths) as IconName[]).map(name => { const [left, right] = inkOf(name); return { name, d: iconPaths[name], left, right } }))
  expect(wrong).toEqual([])
})

test('the sign for playing again stands in the middle of its frame, because its button holds nothing else', async ({ page }) => {
  const [x, y] = await page.evaluate(d => {
    const drawing = document.body.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg')), path = drawing.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'))
    path.setAttribute('d', d)
    const box = path.getBBox()
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }, iconPaths.refresh)
  // The frame reaches from 2 to 22, and is drawn with one pixel for a unit
  expect(Math.abs(x - 12)).toBeLessThan(0.5)
  expect(Math.abs(y - 12)).toBeLessThan(0.5)
})

test('the choices of a sheet are twins, and no word touches the edge of its block', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const { value: locale } of LOCALES) {
    await open(page, '/')
    await page.evaluate(locale => localStorage.setItem('ag-sudoku:locale', locale), locale)
    await open(page, '/')
    await settings(page)
    for (const [width, height] of isMobile ? [[320, 568], [390, 844], [667, 375], [844, 390]] as const : [[640, 400], [1440, 900]] as const) {
      await resizeTo(page, width, height)
      const found = await page.locator('dialog').getByRole('radiogroup').evaluateAll(all => all.map(choice => ({
        wide: Math.round(choice.getBoundingClientRect().width),
        free: Math.min(...[...choice.querySelectorAll('[role=radio]')].map(field => { const range = document.createRange(); range.selectNodeContents(field); return (field.getBoundingClientRect().width - range.getBoundingClientRect().width) / 2 })),
      })))
      expect(found.length).toBeGreaterThan(1)
      expect(new Set(found.map(({ wide }) => wide)).size, `${locale}, ${width} x ${height}`).toBe(1)
      for (const { free } of found) expect(free, `${locale}, ${width} x ${height}`).toBeGreaterThanOrEqual(8)
    }
  }
})

test('two copies of a board stand each in the middle of its half', async ({ page }) => {
  /** The first board with so many digits, as it is kept. */
  const copy = (digits: number, elapsed: number) => {
    const { shape, grid } = decode(boardOf('1-1').givens)!, cells = [...grid.keys()].filter(cell => !grid[cell]).slice(0, digits)
    return { stage: '1-1', state: joinRun(pack(cells.reduce((game, cell) => write(game, [cell], 1), newGame({ stage: '1-1', shape, givens: grid, solution: grid }))), newRun('classic')), elapsed, at: 1_798_000_000_000 }
  }
  const player = { id: '41', username: 'sample', displayName: 'Sample' }, json = (body: unknown) => ({ contentType: 'application/json', body: JSON.stringify(body) })
  await page.addInitScript(([player, games]) => {
    localStorage.setItem('ag-sudoku:v1:who', JSON.stringify(player))
    localStorage.setItem('ag-sudoku:v1:p41', JSON.stringify({ records: [], games, settings: null }))
  }, [player, [copy(5, 321_000)]] as const)
  await page.route('**/api/me', route => route.fulfill(json({ player })))
  await page.route('**/api/sync', route => route.fulfill(json({ cursor: 1, records: [], games: [], conflicts: [{ ...copy(9, 754_000), rev: 3 }] })))
  await open(page, '/')
  await expect(page.locator('.copies > button')).toHaveCount(2)
  for (const [width, height] of [[844, 390], [667, 375], [568, 320], [390, 844], [320, 568], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const off = await page.locator('.copies > button').evaluateAll(all => all.map(copy => {
      const parts = [...copy.children].map(part => { if (part instanceof SVGElement) return part.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(part); return range.getBoundingClientRect() }), { left, right } = copy.getBoundingClientRect()
      return Math.abs(Math.min(...parts.map(part => part.left)) + Math.max(...parts.map(part => part.right)) - left - right) / 2
    }))
    for (const by of off) expect(by, `${width} x ${height}`).toBeLessThan(0.6)
  }
})

test('a sheet that fills the window ends under the bar of the phone, and its words keep free of the notch', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test set the insets')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const cdp = await page.context().newCDPSession(page), insets = (top: number, side: number, bottom: number) => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, left: side, leftMax: side, right: side, rightMax: side, bottom, bottomMax: bottom } })
  await open(page, '/')
  await settings(page, 'board')
  await insets(59, 0, 34)
  await resizeTo(page, 390, 560)
  expect((await page.locator('.sheet').boundingBox())!.y).toBe(59)
  await insets(0, 59, 21)
  await resizeTo(page, 844, 390)
  const beyond = await page.evaluate(() => [...document.querySelectorAll('dialog .sheet-line > *, dialog .sheet-head > button > svg')].filter(part => { const { left, right } = part.getBoundingClientRect(); return left < 58 || right > innerWidth - 58 }).map(part => part.textContent))
  expect(beyond).toEqual([])
})

test('a field answers the focus in ink, and what is chosen or filled in stands on paper', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  await (await settings(page)).locator('button.settings-account').click()
  const field = page.locator('#sign-in-name'), line = () => page.locator('.ink-field').first().evaluate(at => [getComputedStyle(at.querySelector('input')!).borderBottomColor, getComputedStyle(at, '::after').clipPath])
  await field.blur()
  const [rest, shut] = await line()
  expect(rest).toBe('color(srgb 0.42 0.42 0.42)')
  expect(shut).toBe('inset(0px 50%)')
  await field.focus()
  expect((await line())[1]).toBe('inset(0px)')
  // The eye ends where the line of its field does.
  const [eye, edge] = await page.evaluate(() => { const drawing = document.querySelector<SVGSVGElement>('.eye')!, { left, width } = drawing.getBoundingClientRect(), { x, width: units } = drawing.viewBox.baseVal; return [left + (20 + 0.6 - x) * width / units, document.querySelector('.sign-in-secret')!.getBoundingClientRect().right] })
  expect(Math.abs(eye! - edge!)).toBeLessThan(0.6)
  if (browserName !== 'chromium') return
  expect(await field.evaluate(input => { const { color, backgroundColor } = getComputedStyle(input, '::selection'); return [color, backgroundColor] })).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)'])
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument'), { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#sign-in-name' })
  await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['autofill'] })
  expect(await field.evaluate(input => getComputedStyle(input).boxShadow)).toBe('rgb(255, 255, 255) 0px 0px 0px 99px inset')
})

test('the two acts of a foot part it one to two, under a line of ink', async ({ page }) => {
  await open(page, '/')
  await (await settings(page, 'data')).locator('.sheet-line').last().click()
  const foot = page.locator('.sheet-foot'), [less, more] = await foot.locator('button').evaluateAll(all => all.map(act => act.getBoundingClientRect().width))
  expect(Math.abs(more! / less! - 2)).toBeLessThan(0.02)
  expect(await foot.evaluate(at => getComputedStyle(at).borderTopColor)).toBe('rgb(0, 0, 0)')
})

test('the wide pages have one margin', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a wide window')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [width, edge] of [[1440, 64], [1280, 48], [1024, 32]] as const) {
    await resizeTo(page, width, width / 1.6)
    for (const [path, part] of [['/', '.instrument-name'], ['/daily', '.instrument-name'], ['/lessons', '.instrument-name'], ['/record', '.record-big']] as const) {
      await open(page, path)
      expect(Math.round((await page.locator(part).first().boundingBox())!.x), `${path} at ${width}`).toBe(edge)
    }
  }
})

test.describe('for whoever is signed in and can play', () => {
test.use({ who: 'player' })
test('over a wide game a notice stands in the free paper, and cuts neither the board nor its name', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a wide window')
  // The last one is a board of one's own, which lies over a page with marks.
  for (const [width, height, path] of [[1440, 900, '/play/1-1'], [1280, 800, '/play/1-1'], [1366, 768, '/play/1-1'], [1440, 900, `/open#${boardOf('3-6').givens}`]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.evaluate(() => localStorage.clear())
    await open(page, path)
    if (path.startsWith('/open')) await page.getByRole('button', { name: /^Play/ }).click()
    // "Correct so far"
    await page.locator('[role=gridcell]').first().focus()
    await page.keyboard.press('k')
    await page.locator('.play-panel-foot button').last().click()
    await expect(page.locator('.toast')).toBeVisible()
    await rest(page) // it comes in from above
    const at = await page.evaluate(() => { const box = (part: string) => document.querySelector(part)!.getBoundingClientRect(); return { free: Math.min(box('.play-board .board').top, box('.play-head-back span').top) - box('.toast').bottom, lost: box('.toast-words').height - box('.toast').height } })
    expect(at.free, `${width} x ${height}`).toBeGreaterThanOrEqual(0)
    expect(at.lost, `${width} x ${height}`).toBeLessThanOrEqual(0)
  }
})
test('the last digit stands whole in the picture that a board leaves, however low the window makes it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/play/1-1')
  await solve(page, '1-1')
  await expect(page.locator('.play-done')).toBeVisible()
  for (const height of [55, 58, 64, 70, 80, 95, 110, 200]) {
    const { over, under, beside } = await page.evaluate(async height => {
      const picture = document.querySelector<HTMLElement>('.play-done-picture')!, square = document.querySelector('.rings-last')!
      Object.assign(picture.style, { flex: 'none', minHeight: '0', height: `${height}px` })
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      const room = picture.getBoundingClientRect(), { top, bottom, left, right } = square.getBoundingClientRect()
      return { over: top - room.top, under: room.bottom - bottom, beside: Math.min(left - room.left, room.right - right) }
    }, height)
    expect(Math.min(over, under, beside), `${height} high`).toBeGreaterThanOrEqual(0)
    if (height < 60) expect(Math.abs(over - under), `${height} high`).toBeLessThanOrEqual(5) // and in its middle, as far as the dots allow
  }
})
test('a question stands on the foot of every sheet, and its Chinese lines end between two words, as those of the ranking do', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'beside a wide board the acts stand one under the other')
  await speak(page.context(), 'zh')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/play/1-1')
  await solve(page, '1-1', 1)
  await page.locator('.play-head-time').click()
  await page.locator('.play-pause-acts > .play-tool').nth(3).click()
  const foot = page.locator('.play-panel > .ink-foot'), ends: string[] = []
  for (const [width, height] of [[390, 844], [320, 568]] as const) {
    await resizeTo(page, width, height)
    const [less, more] = await foot.locator('button').evaluateAll(all => all.map(act => act.getBoundingClientRect().width))
    expect(Math.abs(more! / less! - 2), `at ${width}`).toBeLessThan(0.02)
    ends.push(...await lineEndsOf(page, '.play-panel-sentence [data-places]'))
  }
  expect(ends).toHaveLength(2)
  // Nobody answers here, so the ranking says that there is no connection.
  await open(page, '/ranking')
  await expect(page.locator('.ranking-said')).toBeVisible()
  ends.push(...await lineEndsOf(page, '.ranking-said > [data-places]'))
  expect(ends).toHaveLength(3)
  for (const end of ends) expect(end).toMatch(BETWEEN_WORDS)
})
})

test.describe('a new player who comes by a link to a board', () => {
  test.use({ who: 'stranger' })
  test('reads its first sentence whole, under the notice that he is signed in, which covers all of the line on top', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const [width, height] of isMobile ? [[390, 664], [320, 568], [375, 548]] as const : [[768, 1024], [600, 900]] as const) {
      await page.setViewportSize({ width, height })
      await open(page, '/play/1-1')
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
      await page.context().clearCookies()
      await open(page, '/play/1-1')
      await signIn(page, newPlayer())
      await expect(page.locator('.play-says')).toContainText('1 to 9 once')
      await expect(page.locator('.toast')).toBeInViewport({ ratio: 1 }) // it has come down
      const { band, sentence, line } = await page.evaluate(() => {
        // What the letters need of their line: a fifth is empty over them, and a tenth under them.
        const inkOf = (part: string) => { const nodes = document.createTreeWalker(document.querySelector(part)!, NodeFilter.SHOW_TEXT), range = document.createRange(), boxes: DOMRect[] = []; while (nodes.nextNode()) if (nodes.currentNode.nodeValue!.trim() && !nodes.currentNode.parentElement!.closest('.sr-only')) { range.selectNodeContents(nodes.currentNode); boxes.push(...range.getClientRects()) } return { top: Math.min(...boxes.map(({ top, height }) => top + height * 0.2)), bottom: Math.max(...boxes.map(({ bottom, height }) => bottom - height * 0.1)) } }
        return { band: document.querySelector('.toast')!.getBoundingClientRect().bottom, sentence: inkOf('.play-says').top, line: inkOf('.play-head').bottom }
      })
      expect(band, `${width} x ${height}`).toBeLessThan(sentence)
      expect(band, `${width} x ${height}`).toBeGreaterThan(line)
    }
  })
})

test.describe('a page', () => {
  test.use({ who: 'player' }) // a board is among them
  test('passes behind an edge of ink, and the parts that both have keep their paper', async ({ page, isMobile }) => {
    await open(page, '/')
    await slowly(page)
    await page.locator('.top-marks a').nth(1).click()
    await expect(page.locator('main.lessons')).toBeVisible()
    const found = await moves(page)
    expect(found).toEqual(expect.arrayContaining(['old(root) ink-cover-right', 'new(root) ink-uncover-right']))
    // Both follow one curve, and 2px of ink are free between them.
    const keys = await page.evaluate(() => document.getAnimations().flatMap(a => { const effect = a.effect as KeyframeEffect; return /root/.test(effect.pseudoElement ?? '') ? [effect.getKeyframes().map(key => key.clipPath)] : [] }))
    expect(keys.flat()).toEqual(expect.arrayContaining(['inset(0px 0px 0px 2px)', 'inset(0px 100% 0px 0px)']))
    expect(await page.evaluate(() => getComputedStyle(document.documentElement, '::view-transition-image-pair(root)').backgroundColor)).toBe('rgb(0, 0, 0)')
    // A figure goes along between two dials, and not from a board to a wide dial.
    await go(page, '/play/1-1')
    await expect(page.locator('main.play')).toBeVisible()
    await go(page, '/')
    await expect(page.locator('main.home')).toBeVisible()
    expect((await moves(page)).some(part => part.includes('ink-figure'))).toBe(isMobile)
    await expect(page.locator('html')).not.toHaveAttribute('data-shrinks')
  })
  test('opens out of a hub whose ink is the rim', async ({ page }) => {
    await open(page, '/')
    await slowly(page)
    const hub = await page.locator('.instrument-hub').evaluate(at => { const { left, top, width } = at.getBoundingClientRect(); return [left + width / 2, top + width / 2, width / 2].map(Math.round) })
    await page.locator('.instrument-hub').click({ position: { x: hub[2]!, y: 40 } })
    await expect(page.locator('main.play')).toBeVisible()
    expect(await moves(page)).toEqual(expect.arrayContaining(['group(ink-hub) ink-rim', 'new(root) ink-open']))
    expect(await page.evaluate(() => ['x', 'y', 'from'].map(name => Math.round(parseFloat(document.documentElement.style.getPropertyValue(`--open-${name}`)))))).toEqual(hub)
    // The page for a board of one's own opens it by itself, and in the same way.
    await open(page, '/open')
    await page.evaluate(text => { const data = new DataTransfer(); data.setData('text', text); document.querySelector('.own-signs')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })) }, boardOf('3-6').givens)
    const act = page.getByRole('button', { name: /^Play/ }), { width, height } = (await act.boundingBox())!
    await expect(act).toBeEnabled()
    await rest(page)
    await slowly(page)
    await act.click({ position: { x: width / 2, y: Math.min(40, height / 2) } })
    const rim = page.locator('.ink-rim')
    await expect(rim).toHaveCount(1)
    expect(await rim.evaluate(part => (part.getAnimations()[0] as CSSAnimation).animationName)).toBe('ink-rim')
    expect((await rim.boundingBox())!.height).toBeGreaterThanOrEqual(Math.floor(height))
    await expect(rim).toHaveCount(0)
    await expect(page.locator('.own-game main')).toBeVisible()
  })
  test('that is chosen while a sheet sinks takes the sheet along, and no part jumps in front of it', async ({ page }) => {
    await open(page, '/')
    await settings(page)
    await slowly(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('.sheet-room')).toHaveCount(1)
    await page.locator('.top-marks a').first().evaluate(mark => (mark as HTMLElement).click())
    await expect(page.locator('main.daily')).toBeVisible()
    expect((await moves(page)).filter(part => /ink-(marks|number|name|figure)/.test(part) && !part.includes('root'))).toEqual([])
    await expect(page.locator('.sheet-room')).toHaveCount(0)
  })
  test('unfolds only when the game opens with it; behind an edge it stands', async ({ page }) => {
    await open(page, '/')
    await slowly(page)
    for (const [path, name] of [['/daily', 'daily'], ['/record', 'record'], ['/level/3', 'level'], ['/lessons', 'lessons']] as const) {
      await go(page, path)
      await expect(page.locator(`main.${name}`)).toBeVisible()
      expect(await page.locator('main [data-arrive], main[data-arrive]').count(), path).toBe(0)
    }
    await open(page, '/level/3')
    await expect(page.locator('.level-wall[data-arrive]')).toHaveCount(1)
  })
  test('has marks that are never empty', async ({ page }) => {
    await open(page, '/')
    const high = () => page.locator('.top-marks a').nth(3).locator('.ink-rise').evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().height)), whole = await high()
    await slowly(page)
    await page.locator('.top-marks a').nth(3).click()
    await expect(page.locator('.top-marks a').nth(3)).toHaveAttribute('data-arrive')
    for (const [i, now] of (await high()).entries()) expect(now / whole[i]!).toBeGreaterThan(0.3)
  })
})

test.describe('the words of the language', () => {
  test.use({ serviceWorkers: 'block' })
  // The digits of the large numbers are for every language.
  const DIGITS = 'jetbrains-mono-digits'
  for (const [tag, fonts] of [['zh-CN', ['ag-han', 'ag-han-names', DIGITS]], ['ko-KR', ['ag-hangul', 'ag-hangul-names', DIGITS]], ['en-GB', [DIGITS]]] as const)
    test(`have asked for their fonts before the game is here: ${tag}`, async ({ device }) => {
      const page = await (await device({ locale: tag })).newPage(), asked: string[] = []
      page.on('request', request => { const font = /\/fonts\/(ag-[a-z-]+|jetbrains-mono-digits)\.woff2/.exec(request.url()); if (font) asked.push(font[1]!) })
      let send: () => void = () => undefined
      const held = new Promise<void>(done => { send = done })
      await page.route(/\/assets\/[^/]+\.js$/, async route => { await held; await route.continue() })
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('.first-hub')).toBeVisible()
      await expect.poll(() => [...asked].sort()).toEqual(fonts)
      send()
      await expect(page.locator('main.home')).toBeVisible()
      await page.evaluate(async () => { await document.fonts.ready })
      // The style sheet means the same files: none of them comes twice.
      expect(new Set(asked).size).toBe(asked.length)
    })
  test('break in Chinese between two words, and no line begins with a comma', async ({ page }) => {
    await speak(page.context(), 'zh')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    let lines = 0
    for (const [width, height] of [[390, 844], [320, 568]] as const) for (const [path, act] of [['/level/9'], ['/level/7'], ['/lessons/x-wing'], ['/open'], ['/', 'sign-in'], ['/', 'erase'], ['/play/5-9']] as const) {
      await page.setViewportSize({ width, height })
      await open(page, path)
      if (act === 'sign-in') await (await settings(page)).locator('button.settings-account').click()
      if (act === 'erase') await (await settings(page, 'data')).locator('.sheet-line').last().click()
      const found = await lineEndsOf(page, act ? 'dialog [data-places]' : 'main [data-places]')
      lines += found.length
      for (const end of found) expect(end, `${act ?? path} at ${width}`).toMatch(BETWEEN_WORDS)
    }
    expect(lines).toBeGreaterThan(12)
    // The places are for the lines alone. The name of the tab, here that of a closed board, has none.
    await expect(page).toHaveTitle(/^5-9，未解锁。[^\u200b]+$/)
  })
})
