import type { Locator, Page } from '@playwright/test'
import { decode } from '../src/engine/codec.ts'
import { LOCALES } from '../src/i18n/index.ts'
import { faultsOf, resizeTo } from './look.ts'
import { boardOf, expect, needle, open, readBoard, solve, speak, test } from './stand.ts'

test.use({ who: 'player' })

for (const colorScheme of ['light', 'dark'] as const)
  test(`what the player writes is blue, and what was given is ink, on ${colorScheme} paper`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await open(page, '/play/1-1')
    const { givens, solution } = boardOf('1-1'), cell = givens.indexOf('.')
    await page.locator(`[role=gridcell][data-cell="${cell}"]`).focus()
    await page.keyboard.press(solution[cell]!)
    const colourOf = (sign: string) => page.locator(`svg > .board-sign${sign}`).first().evaluate(one => getComputedStyle(one).fill.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number])
    const [red, green, blue] = await colourOf(`[data-cell="${cell}"]`)
    expect(blue).toBeGreaterThan(Math.max(red, green) + 50)
    expect(await colourOf('[data-given]:not([data-tone])')).toEqual(colorScheme === 'dark' ? [255, 255, 255] : [0, 0, 0])
  })

test('a board is solved with the keyboard, and the next one is offered', async ({ page }) => {
  await open(page, '/play/1-1')
  await expect.poll(() => readBoard(page)).toBe(boardOf('1-1').givens)
  await solve(page, '1-1')
  await expect(page.locator('main')).toContainText(/\d:\d\d/)
  await page.getByRole('button', { name: /1-2/ }).click()
  await expect(page).toHaveURL(/\/play\/1-2$/)
  // The ring has turned to it, and is gone.
  await expect(page.locator('.play-ring')).toHaveCount(0)
  await expect.poll(() => readBoard(page)).toBe(boardOf('1-2').givens)

  await open(page, '/')
  await needle(page).press('Home')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-1, .*done without help/)
})

test('a digit that is typed at once goes into the cell that has the focus', async ({ page, isMobile }) => {
  test.skip(isMobile, 'on a phone no cell has the focus at the start')
  // One of the three boards that are open from the start, with an empty cell in the corner.
  const stage = ['1-1', '1-2', '1-3'].find(id => boardOf(id).givens[0] === '.')!
  await open(page, `/play/${stage}`)
  await expect(page.locator('[role=gridcell]:focus')).toHaveAttribute('data-cell', '0')
  await page.keyboard.press(boardOf(stage).solution[0]!)
  await expect.poll(async () => (await readBoard(page))[0]).toBe(boardOf(stage).solution[0])
})

test('a reload costs nothing', async ({ page }) => {
  await open(page, '/play/1-1')
  await solve(page, '1-1', 3)
  const board = await readBoard(page)
  expect(board).not.toBe(boardOf('1-1').givens)
  await page.reload()
  await expect.poll(() => readBoard(page)).toBe(board)
})

// What lies round the board

const time = (page: Page): Locator => page.locator('.play-head-time'), goOn = (page: Page): Locator => page.locator('.play-pause > .ink-button'), paper = (page: Page): Locator => page.locator('.play-over')
/** Tools and pens by their words, which are the same in every layout. */
const tool = (page: Page, name: string): Locator => page.locator('.play-tools > .play-tool', { hasText: name })
/** The first empty cell of the board is chosen, as a player does it. */
const choose = async (page: Page, stage: string): Promise<number> => { const cell = boardOf(stage).givens.indexOf('.'); await page.locator(`[role=gridcell][data-cell="${cell}"]`).click({ force: true }); return cell }
/** Papers take so long to come, and two thirds of it to go, that a second act surely falls into the first. */
const slowly = (page: Page, ms: number) => page.addStyleTag({ content: `:root { --ag-moderate-02: ${ms}ms !important }` })

/** Waits until nothing moves by itself. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)

test('every control answers the finger in the next frame', async ({ page }) => {
  await open(page, '/play/1-1')
  await solve(page, '1-1', 1)
  const dead = () => page.evaluate(async () => {
    const still: string[] = []
    for (const control of document.querySelectorAll<HTMLElement>(':is(.play-head, .play-lower) :is(a, button)')) {
      if (control.matches('[aria-disabled=true], [inert] *')) continue
      const { left, top, width, height } = control.getBoundingClientRect(), before = getComputedStyle(control).backgroundColor, at = { bubbles: true, pointerId: 1, clientX: left + width / 3, clientY: top + height / 3 }
      control.dispatchEvent(new PointerEvent('pointerdown', at))
      await new Promise(requestAnimationFrame)
      const spot = getComputedStyle(control, '::after')
      if (getComputedStyle(control).backgroundColor === before && !(Number(spot.opacity) > 0.1 && parseFloat(spot.width) > 20)) still.push(control.getAttribute('aria-label') ?? control.textContent!)
      control.dispatchEvent(new PointerEvent('pointercancel', at))
    }
    return still
  })
  expect(await dead()).toEqual([])
  await time(page).click()
  await expect(goOn(page)).toBeVisible()
  expect(await dead()).toEqual([])
})

test('the pause lies over tools and keys, and nobody has to wait until it is gone', async ({ page }) => {
  await open(page, '/play/1-1')
  await solve(page, '1-1', 1)
  const keys = page.locator('.play-keys'), before = await keys.boundingBox()
  await time(page).click()
  await expect(goOn(page)).toBeVisible()
  await expect(keys).toHaveAttribute('inert')
  expect(await keys.boundingBox()).toEqual(before)
  await slowly(page, 30_000)
  await goOn(page).dispatchEvent('click')
  // The paper is on its way for twenty more seconds, and the board takes a digit.
  const cell = boardOf('1-1').givens.indexOf('.', 9), sign = boardOf('1-1').solution[cell]!
  await page.locator(`[role=gridcell][data-cell="${cell}"]`).click({ force: true })
  await page.locator('.pad-key').nth(Number(sign) - 1).click()
  await expect.poll(async () => (await readBoard(page))[cell]).toBe(sign)
  await expect(paper(page)).not.toHaveAttribute('data-open')
  await expect(page.locator('.play-pause')).toHaveCount(1)
})

test('a pause that is called back half-way goes on from where it is', async ({ page }) => {
  await open(page, '/play/1-1')
  await slowly(page, 3000)
  await page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>('.play-over')!, places: [number, number][] = Object.assign(window, { places: [] }).places
    const look = (now: number) => { if (paper.offsetHeight) places.push([now, new DOMMatrixReadOnly(getComputedStyle(paper).transform).m42 / paper.offsetHeight]); requestAnimationFrame(look) }
    requestAnimationFrame(look)
  })
  for (const wait of [500, 250, 400, 120, 700]) { await page.evaluate(() => document.querySelector<HTMLElement>('.play-head-time')!.click()); await page.waitForTimeout(wait) }
  // How far it goes from one picture to the next, as a share of its height, and how much of that is more than its speed. A jump would be a third and more.
  const places = await page.evaluate(() => (window as unknown as { places: [number, number][] }).places)
  const steps = places.slice(1).map(([now, at], i) => ({ far: Math.abs(at - places[i]![1]), ms: now - places[i]![0] }))
  expect(steps.reduce((sum, { far }) => sum + far, 0)).toBeGreaterThan(0.5)
  expect(Math.max(...steps.map(({ far, ms }) => far - 0.004 * ms))).toBeLessThan(0.1)
})

test('a question asked from the pause leads back to it', async ({ page }) => {
  await open(page, '/play/1-1')
  await solve(page, '1-1', 1)
  const board = await readBoard(page)
  await page.keyboard.press('p')
  await expect(goOn(page)).toBeFocused()
  await rest(page)
  await page.locator('.play-pause-acts > .play-tool').nth(3).click()
  const acts = page.locator('.play-panel-foot > .ink-button')
  await expect(acts).toHaveCount(2)
  await rest(page)
  await acts.first().click()
  await expect(goOn(page)).toBeVisible()
  await expect(page.locator('[data-picture]')).toHaveCount(0)
  // Another mode is a choice like every other. While a run goes on it asks first, and only more help is open.
  const modes = page.getByRole('radiogroup').getByRole('radio')
  await expect(modes.nth(0)).toHaveAttribute('aria-disabled', 'true')
  await modes.nth(1).press('ArrowRight')
  await rest(page)
  await acts.last().click()
  await expect(paper(page)).not.toHaveAttribute('data-open')
  await expect(time(page)).toContainText('Guided')
  expect(await readBoard(page)).toBe(board)
})

test('the notes go on and off, and stay as they are', async ({ page, isMobile }) => {
  await open(page, '/play/1-1')
  if (!isMobile) {
    // Beside the board all pens lie open.
    const pens = page.getByRole('radiogroup').getByRole('radio')
    await pens.nth(1).click()
    await expect(pens.nth(1)).toHaveAttribute('aria-checked', 'true')
    await page.reload()
    await expect(pens.nth(1)).toHaveAttribute('aria-checked', 'true')
    return
  }
  const notes = page.locator('.play-tool[aria-haspopup]'), cell = await choose(page, '1-1')
  await notes.click()
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.pad-key').nth(4).click()
  await expect(page.locator(`[role=gridcell][data-cell="${cell}"]`)).toHaveAttribute('aria-label', /5/)
  expect((await readBoard(page))[cell]).toBe('.')
  await page.reload()
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
  await notes.click()
  await expect(notes).toHaveAttribute('aria-pressed', 'false')
})

/** Writes a note into the first empty cell whose digit stands in the same row, column or box already. */
async function noteInVain(page: Page, stage: string) {
  const { shape, grid } = decode(boardOf(stage).givens)!, cell = await choose(page, stage), digit = grid[shape.peers[cell]!.find(peer => grid[peer])!]!
  await page.keyboard.press(`Shift+Digit${digit}`)
  return { digit, cell: page.locator(`[role=gridcell][data-cell="${cell}"]`), struck: page.locator('.board-barred'), barring: page.locator('.board-barring') }
}

test('a note that a digit rules out shakes its head, is struck for a moment, and stays', async ({ page }) => {
  await open(page, '/play/1-1')
  await slowly(page, 3000)
  const { digit, cell, struck, barring } = await noteInVain(page, '1-1')
  await expect(struck).toHaveText(String(digit))
  await expect(barring).toHaveAttribute('d', /^M/)
  expect(await struck.evaluate(note => getComputedStyle(note).animationName)).toBe('ink-shake')
  await expect(page.locator('.play > [role=status]')).toContainText(`Note ${digit} added. Conflicts with`)
  await expect(struck).toHaveCount(0)
  await expect(barring).toHaveAttribute('d', '')
  await expect(cell).toHaveAttribute('aria-label', new RegExp(`notes ${digit}`))
})

test('a digit that clashes shakes its head, is struck, and stays in red; its key still waits for it', async ({ page }) => {
  await open(page, '/play/1-1')
  await slowly(page, 3000)
  const { shape, grid } = decode(boardOf('1-1').givens)!, cell = await choose(page, '1-1'), digit = grid[shape.peers[cell]!.find(peer => grid[peer])!]!
  const key = page.locator('.pad-key').nth(digit - 1), left = key.locator('.pad-left'), before = 9 - grid.filter(given => given === digit).length
  await expect(left).toHaveText(String(before))
  await page.keyboard.press(`Digit${digit}`)
  const wrong = page.locator('.board-wrong'), sign = page.locator(`svg > .board-sign[data-cell="${cell}"]`)
  await expect(wrong).toHaveText(String(digit))
  expect(await wrong.evaluate(sign => getComputedStyle(sign).animationName)).toBe('ink-shake')
  // The digits like the chosen one are inverted, so those that rule it out stand on red
  await expect(page.locator('.board-same[data-bad]')).toHaveAttribute('d', /^M/)
  await expect(wrong).toHaveCount(0)
  await expect(sign).toBeVisible()
  await expect(sign).toHaveAttribute('data-tone', 'bad')
  await expect(left).toHaveText(String(before))
  await expect(key).toHaveAttribute('aria-label', `${digit}, ${before} left`)
})

test('the strict mode says nothing of a note that a digit rules out', async ({ page }) => {
  await open(page, '/play/1-1')
  await time(page).click()
  await page.getByRole('radio', { name: /Strict/ }).click()
  await goOn(page).click()
  await expect(page.locator('.play-pause')).toHaveCount(0)
  const { digit, cell, struck } = await noteInVain(page, '1-1')
  await expect(cell).toHaveAttribute('aria-label', new RegExp(`notes ${digit}`))
  await expect(page.locator('.play > [role=status]')).toHaveText(`Note ${digit} added.`)
  await expect(struck).toHaveCount(0)
})

test('holding the notes opens the pens, and lifting the finger chooses none', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test hold a finger')
  await open(page, '/play/1-1')
  const notes = page.locator('.play-tool[aria-haspopup]'), pens = page.locator('.play-tools .play-pens').getByRole('radio'), box = (await notes.boundingBox())!, cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] })
  await expect(notes).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(300)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(300)
  await expect(notes).toHaveAttribute('aria-expanded', 'true')
  await expect(pens.nth(0)).toHaveAttribute('aria-checked', 'true')
  await pens.nth(2).tap()
  await expect(notes).toHaveAttribute('aria-expanded', 'false')
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
  await expect(notes).toContainText('Centre')
  // The pen that is taken already closes them as well.
  await notes.dispatchEvent('contextmenu')
  await expect(notes).toHaveAttribute('aria-expanded', 'true')
  await pens.nth(2).tap()
  await expect(notes).toHaveAttribute('aria-expanded', 'false')
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
})

test('a board that is opened elsewhere opens on the page that has waited for it', async ({ page, context }) => {
  await open(page, '/play/1-4')
  await expect(page.locator('main.halt')).toBeVisible()
  const other = await context.newPage()
  await open(other, '/play/1-1')
  await solve(other, '1-1')
  await expect(other.locator('.play-done')).toBeVisible()
  await page.bringToFront()
  await expect(page.locator('[role=gridcell]')).toHaveCount(81)
  await expect(page.locator('main.halt')).toHaveCount(0)
})

test('who asks for no movement gets none round the board', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/play/1-1')
  await page.evaluate(() => { const seen: string[] = Object.assign(window, { seen: [] }).seen; const look = () => { for (const a of document.getAnimations()) if ((a.effect?.getComputedTiming().activeDuration as number) > 1) seen.push(`${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'script'} on ${(a.effect as KeyframeEffect).target?.className}`); requestAnimationFrame(look) }; look() })
  // The mark on a wrong note is no movement, so it is there all the same
  await expect((await noteInVain(page, '1-1')).struck).toBeVisible()
  await solve(page, '1-1', 1)
  await time(page).click()
  await page.locator('.play-pause-acts > .play-tool').nth(3).click()
  await page.locator('.play-panel-foot > .ink-button').first().click()
  await goOn(page).click()
  await expect(page.locator('.play-pause')).toHaveCount(0)
  await tool(page, 'Hint').click()
  await page.locator('.play-panel-foot > .ink-button').last().click()
  await expect(page.locator('.play-panel-steps b')).toHaveCount(1)
  await page.waitForTimeout(600) // a second press at once would not count: nobody has read the first words by then
  await page.locator('.play-panel-foot > .ink-button').last().click()
  await expect(page.locator('.play-panel-steps b')).toHaveCount(2)
  await page.locator('.play-panel-foot > .ink-button').first().click()
  await expect(page.locator('.play-panel')).toHaveCount(0)
  expect(await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)])).toEqual([])
})

/** Controls of which a part lies under something else: a finger that comes down there would mean another thing. */
const covered = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.play :is(a, button)')].flatMap(control => {
  if (control.closest('[inert], .sr-only, [role=grid]') || getComputedStyle(control).visibility !== 'visible') return []
  const { x, y, width, height } = control.getBoundingClientRect()
  const over = [0.1, 0.5, 0.9].flatMap(right => [0.1, 0.5, 0.9].map(down => document.elementFromPoint(x + width * right, y + height * down))).find(at => at && !control.contains(at))
  return over ? [`${control.getAttribute('aria-label') ?? control.textContent} lies under ${over.localName}.${over.className}`] : []
}))

/** What overlaps or is cut off round the board: the tools and their words, the keys, and on each key the digit, the number and the map. */
const crowded = (page: Page): Promise<string[]> => page.evaluate(() => {
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter(part => part.getBoundingClientRect().width && getComputedStyle(part).visibility === 'visible'), out: string[] = []
  const meet = (a: DOMRect, b: DOMRect, air: number) => a.left < b.right + air && b.left < a.right + air && a.top < b.bottom + air && b.top < a.bottom + air
  /** The words themselves, which may be higher than their paragraph. */
  const boxOf = (part: Element) => { if (!part.matches('p')) return part.getBoundingClientRect(); const words = document.createRange(); words.selectNodeContents(part); return words.getBoundingClientRect() }
  const tools = all('.play-tools > :not(.shutter)'), keys = all('.pad-key'), inks = keys.map(key => [...key.querySelectorAll('.pad-sign, .pad-left, .key-map')].map(boxOf).filter(({ width }) => width))
  for (const tool of tools) for (const other of [...all('.board-window, .lens-window, .play-note-line'), ...keys]) if (meet(boxOf(tool), boxOf(other), -1)) out.push(`${tool.className} over ${other.className}`)
  keys.forEach((key, i) => {
    const { left, right, top, bottom } = key.getBoundingClientRect()
    inks[i]!.forEach((ink, a) => {
      if (ink.left < left || ink.right > right || ink.top < top - 0.5 || ink.bottom > bottom + 0.5) out.push(`${key.ariaLabel} does not fit its key`)
      if (inks[i]!.some((other, b) => b > a && meet(ink, other, -0.5))) out.push(`${key.ariaLabel} overlaps itself`)
      if (inks.some((others, j) => j > i && others.some(other => meet(ink, other, 6)))) out.push(`${key.ariaLabel} touches the next key`)
    })
  })
  for (const words of all('.play-says')) if (words.scrollWidth > words.clientWidth) out.push(`cut off: ${words.textContent}`)
  return [...new Set(out)]
})

/** 375 x 548 is the smallest iPhone of today with the bars of Safari, and 414 x 622 an older one that is large. */
const PHONES = [[320, 568], [360, 640], [375, 548], [390, 664], [414, 622], [390, 844], [430, 932]] as const, SCREENS = [[768, 1024], [1024, 768], [1280, 720], [1440, 900]] as const
for (const { value: locale } of LOCALES)
  test(`tools and keys have their room beside every board in ${locale}`, async ({ page, isMobile }) => {
    test.slow() // four boards in up to six windows
    await speak(page.context(), locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const faults: string[] = []
    for (const stage of ['1-1', '10-1', '11-1', '12-1']) {
      // The later levels are closed, so their boards come in by hand. Nobody has written a digit yet: the page says the rule and how to begin.
      if (stage === '1-1') await open(page, '/play/1-1')
      else { await open(page, '/'); await open(page, `/open#${boardOf(stage).givens}`); await page.locator('main button').last().click({ force: true }) }
      await expect(page.locator('.pad-key')).toHaveCount(boardOf(stage).side)
      for (const [width, height] of isMobile ? [...PHONES, [844, 390] as const] : SCREENS) {
        await resizeTo(page, width, height)
        faults.push(...(await crowded(page)).map(fault => `${stage}, ${width} x ${height}: ${fault}`))
      }
    }
    expect(faults).toEqual([])
  })
for (const { value: locale } of LOCALES)
  test(`the pause, a question and the end of a board in ${locale}`, async ({ page, isMobile }) => {
    await speak(page.context(), locale)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const faults: string[] = []
    // The modes say on a second line what they mean, and a large number is drawn by its ink: the box of its signs is wider.
    const look = async (what: string) => {
      for (const [width, height] of isMobile ? PHONES : SCREENS) {
        await resizeTo(page, width, height)
        faults.push(...[...(await faultsOf(page, { oneScreen: true })).filter(fault => !/lines in \.play-mode|in \.ink-big/.test(fault)), ...(await covered(page))].map(fault => `${what}, ${width} x ${height}: ${fault}`))
      }
    }
    // A board of 10 x 10 has only two rows of keys, and so the lowest place for all this. It is closed, and comes in by hand.
    await open(page, '/')
    await open(page, `/open#${boardOf('10-1').givens}`)
    await page.locator('main button').last().click({ force: true })
    await expect(page.locator('.pad-key')).toHaveCount(10)
    await time(page).click()
    await look('pause of 10 x 10')
    await open(page, '/play/1-1')
    await time(page).click()
    await look('pause')
    await goOn(page).click()
    // All but the last cell, so that there is something to start again with
    const { givens, solution } = boardOf('1-1'), last = givens.lastIndexOf('.')
    for (const [cell, given] of [...givens].entries()) if (given === '.' && cell < last) { await page.locator(`[role=gridcell][data-cell="${cell}"]`).focus(); await page.keyboard.press(solution[cell]!) }
    await time(page).click()
    await page.locator('.play-pause-acts > .play-tool').nth(3).click()
    await look('question')
    await page.locator('.play-panel-foot > .ink-button').first().click()
    await goOn(page).click()
    await page.locator(`[role=gridcell][data-cell="${last}"]`).focus()
    await page.keyboard.press(solution[last]!)
    await expect(page.locator('.play-done')).toBeVisible()
    await look('end')
    expect(faults).toEqual([])
    // Whoever finishes the first board of all may hear it. The question that follows is there at once, whatever the sound needs to begin.
    const offer = page.locator('.play-done-hear > button')
    await offer.click()
    await expect(offer).toHaveCount(2)
    await offer.last().click()
    await expect(offer).toHaveCount(0)
  })
