import type { Locator, Page } from '@playwright/test'
import { decode } from '../src/engine/codec.ts'
import { newGame, withTime, write } from '../src/game/game.ts'
import { follow, joinRun, newRun } from '../src/game/run.ts'
import { pack } from '../src/game/save.ts'
import { LOCALES } from '../src/i18n/index.ts'
import { faultsOf, resizeTo } from './look.ts'
import { boardOf, expect, needle, open, PLAYER, readBoard, solve, speak, test } from './stand.ts'

test.use({ who: 'player' })

for (const colorScheme of ['light', 'dark'] as const)
  test(`what the player writes is ${colorScheme === 'dark' ? 'yellow' : 'blue'}, and what was given is ink, on ${colorScheme} paper`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await open(page, '/play/1-1')
    const { givens, solution } = boardOf('1-1'), cell = givens.indexOf('.')
    await page.locator(`[role=gridcell][data-cell="${cell}"]`).focus()
    await page.keyboard.press(solution[cell]!)
    const colourOf = (sign: string) => page.locator(`svg > .board-sign${sign}`).first().evaluate(one => getComputedStyle(one).fill.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number])
    const [red, green, blue] = await colourOf(`[data-cell="${cell}"]`)
    if (colorScheme === 'dark') expect(red).toBeGreaterThan(200), expect(green).toBeGreaterThan(180), expect(blue).toBeLessThan(160)
    else expect(blue).toBeGreaterThan(Math.max(red, green) + 50)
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
    const paper = document.querySelector<HTMLElement>('.play-over > .shutter-paper')!, places: [number, number][] = Object.assign(window, { places: [] }).places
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
  const room = await paper(page).boundingBox()
  await page.locator('.play-pause-acts > .play-tool').nth(3).click()
  const acts = page.locator('.play-panel-foot > .ink-button')
  await expect(acts).toHaveCount(2)
  await rest(page)
  // One paper takes the place of the other, so both are equally high, or one of them would be cut on its way.
  expect(await paper(page).boundingBox()).toEqual(room)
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
  await page.locator(`[role=gridcell][data-cell="${[...boardOf('1-1').givens].findIndex(given => given !== '.')}"]`).click({ force: true })
  await page.keyboard.press('5')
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

// For other eyes and hands: with the keyboard, for ears, in low windows.

/** This run is guided from its first digit on, so a hint asks nothing. */
async function guided(page: Page): Promise<void> {
  await time(page).click()
  await page.getByRole('radio', { name: /Guided/ }).click()
  await goOn(page).click()
  await expect(page.locator('.play-pause')).toHaveCount(0)
}
/** The frame of the chosen cell, as it is drawn. */
const frame = (page: Page): Locator => page.locator('.play-board .board-chosen')

test('while a hint is read the board has its frames alone, and the keyboard still sees where it is', async ({ page }) => {
  await open(page, '/play/1-1')
  await guided(page)
  // Not the first ones: where there is a mouse a board opens with its first empty cell chosen, and one more press would let that go
  const [cell, other] = [...boardOf('1-1').givens].flatMap((given, at) => (given === '.' && at > 40 ? [page.locator(`[role=gridcell][data-cell="${at}"]`)] : []))
  await cell!.click({ force: true })
  await expect(frame(page)).toHaveAttribute('d', /^M/)
  await page.keyboard.press('h')
  await expect(page.locator('.play-panel-steps b')).toHaveCount(1)
  await expect(frame(page)).toHaveAttribute('d', '')
  await page.keyboard.press('ArrowRight')
  await expect(frame(page)).toHaveAttribute('d', '')
  const line = () => page.evaluate(() => { const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!); return [document.activeElement!.getAttribute('role'), outlineStyle, outlineWidth] })
  expect(await line()).toEqual(['gridcell', 'solid', '2px'])
  await page.keyboard.press('h'); await page.keyboard.press('h')
  // The cell that takes the digit has a frame, and no square of the step before sticks out of it
  await expect(page.locator('.play-panel-steps b')).toHaveCount(3)
  await expect(page.locator('.play-board .board-next')).toHaveAttribute('d', /^M/)
  await expect(page.locator('.play-board .board-corner')).toHaveAttribute('d', '')
  await other!.click({ force: true })
  await expect(frame(page)).toHaveAttribute('d', /^M/)
})

test('the words of a hint hang from the board', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'beside the board they stand over their acts')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/play/1-1')
  await guided(page)
  await tool(page, 'Hint').click()
  for (const [width, height, most] of [[320, 568, 24], [390, 664, 24], [390, 844, 40]] as const) {
    await resizeTo(page, width, height)
    const far = await page.evaluate(() => document.querySelector('.play-panel-words')!.firstElementChild!.getBoundingClientRect().top - document.querySelector('.play-board .board-window')!.getBoundingClientRect().bottom)
    expect(far, `${width} x ${height}`).toBeGreaterThan(8)
    expect(far, `${width} x ${height}`).toBeLessThanOrEqual(most)
  }
})

test('a tool that is switched on shows the focus as well', async ({ page }) => {
  await open(page, '/play/1-1')
  await guided(page)
  const hint = tool(page, 'Hint')
  await hint.click()
  await expect(page.locator('.play-panel-steps b')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.play-panel')).toHaveCount(0)
  await expect(hint).toHaveAttribute('aria-pressed', 'true')
  await hint.focus()
  await rest(page)
  const seen = await hint.screenshot()
  await hint.blur()
  expect(seen.equals(await hint.screenshot())).toBe(false)
})

test('the pens take the focus from their tool, and give it back; the arrows belong to the board', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'beside the board all pens lie open')
  await open(page, '/play/1-1')
  const notes = page.locator('.play-tool[aria-haspopup]'), pens = page.locator('.play-tools .play-pens').getByRole('radio')
  await notes.focus()
  await notes.dispatchEvent('contextmenu') // what the menu key sends
  await expect(pens.nth(0)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(pens.nth(1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(notes).toHaveAttribute('aria-expanded', 'false')
  await expect(notes).toHaveAttribute('aria-pressed', 'true')
  await expect(notes).toBeFocused()
  await notes.dispatchEvent('contextmenu')
  await expect(pens.nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(notes).toBeFocused()
  // So nothing here may be called a toolbar, whose arrows would go from tool to tool
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Tools' })).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[role=gridcell]:focus')).toHaveCount(1)
})

test('the way back is called what one reads on it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'on a phone it is an arrow alone')
  await open(page, '/play/1-1')
  const back = page.locator('.play-head-back')
  await expect(back).toHaveAccessibleName(`Back, ${(await back.innerText()).trim()}`)
})

test('a list of keys that is longer than its room is a stop with a name, and its frame is seen whole', async ({ page }) => {
  await open(page, '/play/1-1')
  await resizeTo(page, 390, 480)
  await page.keyboard.press('?')
  const list = page.getByRole('region', { name: 'Keys' })
  await list.focus()
  await expect(list).toBeFocused()
  await page.keyboard.press('End')
  await expect.poll(() => list.evaluate(room => room.scrollTop)).toBeGreaterThan(0)
  expect(await list.evaluate(room => getComputedStyle(room).outlineOffset)).toBe('-2px')
  // Where all of it is seen there is nothing to stop for
  await resizeTo(page, 1440, 1100)
  await expect(page.getByRole('dialog', { name: 'Keys' })).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('both sides of the head stand on the same two lines', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a wide window the head has no lines')
  await open(page, '/play/1-1')
  for (const [width, height] of [...PHONES, [844, 390], [768, 1024]] as const) {
    await resizeTo(page, width, height)
    const [id, left, name, word] = await page.evaluate(() => ['.play-head-id b', '.play-head-count b', '.play-head-id h1 > span:last-child', '.play-head-count p > span:last-child'].map(part => { const words = document.createRange(); words.selectNodeContents(document.querySelector(part)!); return words.getBoundingClientRect().bottom }))
    expect(Math.abs(id! - left!) + Math.abs(name! - word!), `${width} x ${height}`).toBeLessThan(0.1)
  }
})

/** The line on which the last letters of this part stand. */
const lineOf = (page: Page, part: string): Promise<number> => page.locator(part).first().evaluate(words => {
  const end = Object.assign(document.createElement('i'), { style: 'display:inline-block' })
  words.append(end)
  const { bottom } = end.getBoundingClientRect()
  end.remove()
  return bottom
})
test('the time stands on the middle of the small words beside it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a wide window the head has no lines')
  await open(page, '/play/1-1')
  for (const [width, height] of PHONES) {
    await resizeTo(page, width, height)
    // Digits are 0.73 of their size high.
    const [time, id] = await Promise.all(['.play-head-time > b', '.play-head-id b'].map(async part => await lineOf(page, part) - 0.365 * await page.locator(part).evaluate(words => parseFloat(getComputedStyle(words).fontSize))))
    expect(Math.abs(time! - id!), `${width} x ${height}`).toBeLessThan(0.6)
  }
})

for (const { value: locale } of LOCALES)
  test(`the first words beside the tools share their line, and no tool moves when the tape takes their place, in ${locale}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'beside a wide board the tape has a line to itself')
    await speak(page.context(), locale)
    await open(page, '/play/1-1')
    const sizes = [[320, 568], [375, 548], [390, 844], [768, 1024]] as const, lines: number[] = []
    for (const [width, height] of sizes) {
      await resizeTo(page, width, height)
      lines.push(await lineOf(page, '.play-tool-face > span'))
      expect(await lineOf(page, '.play-tools-begin'), `${width} x ${height}`).toBeCloseTo(lines.at(-1)!, 1)
    }
    await solve(page, '1-1', 1)
    await expect(page.locator('.play-tools-begin')).toHaveCount(0)
    for (const [i, [width, height]] of sizes.entries()) { await resizeTo(page, width, height); expect(await lineOf(page, '.play-tool-face > span'), `${width} x ${height}`).toBeCloseTo(lines[i]!, 1) }
  })

test('a number of steps never stands without its word before the next tool', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a wide tape has room for all its words')
  await open(page, '/play/1-1')
  await solve(page, '1-1', 1)
  await page.keyboard.press('u'); await page.keyboard.press('u')
  const redo = page.locator('.play-tape > button').last()
  await resizeTo(page, 430, 932)
  expect((await redo.innerText()).trim()).toMatch(/^2\s*Redo$/)
  await resizeTo(page, 320, 568)
  expect((await redo.innerText()).trim()).toBe('')
  await expect(redo).toHaveAccessibleName('Redo, 2 steps')
})

test('a paper that is on its way has a line for its edge, and is no part of the page before it has come', async ({ page }) => {
  await open(page, '/play/1-1')
  // Nobody scrolls into empty paper: the page ends where its last part does
  for (const [width, height] of [[844, 340], [667, 331], [320, 460], [320, 200], [390, 844], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const beyond = await page.evaluate(() => {
      const main = document.querySelector('main')!, app = document.querySelector('.app')!, from = main.getBoundingClientRect().top - main.scrollTop
      const foot = Math.max(main.clientHeight, ...[...document.querySelectorAll('.play-board, .play-tools, .play-keys')].map(part => part.getBoundingClientRect().bottom - from))
      return Math.max(main.scrollHeight - foot, app.scrollHeight - app.clientHeight)
    })
    expect(beyond, `${width} x ${height}`).toBeLessThanOrEqual(1)
  }
  await resizeTo(page, 390, 844)
  const edge = () => page.evaluate(() => { const room = document.querySelector('.play-over')!, own = room.firstElementChild!, line = getComputedStyle(own, '::before'); return { from: own.getBoundingClientRect().top - room.getBoundingClientRect().top, line: [line.content, line.borderTopWidth, line.top], cut: getComputedStyle(room).overflowY } })
  await slowly(page, 30_000)
  await time(page).dispatchEvent('click')
  await expect(paper(page)).toHaveAttribute('data-open')
  await page.waitForTimeout(300)
  const way = await edge()
  expect(way.from).toBeGreaterThan(20)
  expect(way.line).toEqual(['""', '2px', '-2px'])
  // Once it lies in its place the line is over the edge of the window, which cuts it off
  await page.evaluate(() => { for (const running of document.getAnimations()) running.finish() })
  await expect.poll(async () => (await edge()).from).toBe(0)
  expect((await edge()).cut).toMatch(/clip|hidden/)
})

test('a large board grows and shrinks round its cell when the view changes', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a large screen the whole board is close enough')
  await open(page, `/open#${boardOf('12-1').givens}`)
  await page.locator('main button').last().click({ force: true })
  await expect(page.locator('.pad-key')).toHaveCount(15)
  // The built style sheet writes 0.24s where the source says 240ms, and that is the same time
  const zoom = () => page.evaluate(async () => {
    [...document.querySelectorAll<HTMLElement>('.play-tools > .play-tool')].at(-1)!.click()
    for (let i = 0; i < 20; i++) { await new Promise(requestAnimationFrame); const [move] = document.querySelector('.board-ground')!.getAnimations(); if (move) return move.effect!.getComputedTiming().duration }
    return 0
  })
  await expect(tool(page, 'Zoom')).toBeVisible()
  await page.waitForTimeout(900) // a board that needs the close view opens it by itself
  const first = await zoom()
  await rest(page)
  expect([first, await zoom()]).toEqual([240, 240])
})

test('a given that is to be changed shakes its head like every other digit', async ({ page }) => {
  await open(page, '/play/1-1')
  await slowly(page, 3000)
  const cell = [...boardOf('1-1').givens].findIndex(given => given !== '.'), sign = page.locator(`svg > .board-sign[data-cell="${cell}"]`)
  await page.locator(`[role=gridcell][data-cell="${cell}"]`).click({ force: true })
  await page.keyboard.press('5')
  await expect(sign).toHaveClass(/ink-shake/)
  const at = () => sign.evaluate(part => { const [move] = part.getAnimations(); return [(move as CSSAnimation).animationName, Number(move!.currentTime)] as const })
  await page.waitForTimeout(500)
  const [name, before] = await at()
  expect(name).toBe('ink-shake')
  // Another try is another answer
  await page.keyboard.press('5')
  expect((await at())[1]).toBeLessThan(before)
  await expect(sign).not.toHaveClass(/ink-shake/)
})

test('the end of a board is whole in a low window, and up to its edges', async ({ page }) => {
  test.slow() // a whole board, and a dozen windows
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/play/1-1')
  await solve(page, '1-1')
  await expect(page.locator('.play-done')).toBeVisible()
  const next = page.locator('.play-done-next'), top = () => page.evaluate(() => { document.querySelector('main')!.scrollTop = 0 }), gaps: number[] = []
  // A window at 400 percent: nothing lies on anything, and the page scrolls to its last act
  for (const [width, height] of [[320, 200], [320, 256], [480, 270], [640, 360], [568, 320]] as const) {
    await resizeTo(page, width, height)
    await top()
    const air = await page.evaluate(() => { const box = (part: string) => document.querySelector(part)!.getBoundingClientRect(), acts = box('.play-done-top'), time = box('.play-done-time > .ink-big'); return { over: time.top, beside: time.left >= acts.right ? 0 : time.top - acts.bottom, all: document.querySelector('.play-done')!.scrollHeight - document.querySelector('.play-done')!.clientHeight } })
    expect(Math.min(air.over, air.beside), `${width} x ${height}`).toBeGreaterThanOrEqual(0)
    expect(air.all, `${width} x ${height}`).toBeLessThanOrEqual(1)
    // Where the run has no room, the line that says why nothing counts comes right after other words
    gaps.push(...await page.evaluate(() => { const [twins, run, line] = ['twins', 'code', 'line'].map(part => document.querySelector(`.play-done-${part}`)!), words = document.createRange(); words.selectNodeContents(line!); return run!.checkVisibility() ? [] : [words.getBoundingClientRect().top - twins!.getBoundingClientRect().bottom] }))
    await next.scrollIntoViewIfNeeded()
    await expect(next, `${width} x ${height}`).toBeInViewport({ ratio: 0.99 }) // it may end on a part of a pixel
  }
  expect(gaps.length).toBeGreaterThan(0)
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(8)
  // Another run has more to say, as six factors and two sentences. Then the page begins with its time all the same, wherever the columns of the game stood
  const more = (room: string) => page.evaluate(room => { document.querySelector<HTMLElement>('.play-done-twins')!.style.paddingBottom = room }, room)
  await more('160px')
  for (const [width, height] of [[568, 320], [640, 360], [667, 375], [320, 200]] as const) {
    await resizeTo(page, width, height)
    await top()
    expect(await page.evaluate(() => document.querySelector('.play-done-time > .ink-big')!.getBoundingClientRect().top), `${width} x ${height}, with much to say`).toBeGreaterThanOrEqual(0)
    await next.scrollIntoViewIfNeeded()
    await expect(next, `${width} x ${height}, with much to say`).toBeInViewport({ ratio: 0.99 })
  }
  await more('')
  // The digit in the picture is a whole square, however little height is left for it, or it is not there. Only whole rows of dots are shown, 10px each
  for (const [width, height] of [[320, 568], [360, 560], [360, 640], [390, 664], [390, 844], [960, 500], [480, 270]] as const) {
    await resizeTo(page, width, height)
    const cut = await page.evaluate(() => { const [heart, field] = ['.rings-last', '.rings'].map(part => document.querySelector(part)!.getBoundingClientRect()) as [DOMRect, DOMRect], from = field.top + 5; return heart.height ? Math.max(from - heart.top, heart.bottom - from - Math.floor((field.height - 5) / 10) * 10) : 0 })
    expect(cut, `${width} x ${height}, the square is cut by`).toBeLessThanOrEqual(0)
  }
  // The last bar of the run ends where everything else does
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const over = await page.evaluate(() => { const drawing = document.querySelector('.play-barcode')!, { right } = drawing.getBoundingClientRect(); return Math.max(...[...drawing.querySelectorAll('path')].map(part => part.getBoundingClientRect().right - right)) })
    expect(over, `${width} x ${height}`).toBeLessThanOrEqual(0.01)
  }
})

/** Board 3-6 but for its last digit, played no faster than a hand can. It is the sixth of its level, so its end has a line that says what it opens. */
function nearlyDone(mode: 'classic' | 'strict') {
  const { givens, solution } = boardOf('3-6'), { shape, grid } = decode(givens)!, right = decode(solution)!.grid, free = [...grid.keys()].filter(cell => !grid[cell]), last = free.pop()!
  let game = newGame({ stage: '3-6', shape, givens: grid, solution: right }), run = newRun(mode)
  for (const [i, cell] of free.entries()) { const after = withTime(write(game, [cell], right[cell]!), (i + 1) * 9000); run = follow(run, game, after); game = after }
  const records = Array.from({ length: 29 }, (_, i) => ({ stage: `${Math.floor(i / 12) + 1}-${i % 12 + 1}`, first: 1_798_000_000_000 + i, best: 400_000, clean: true, plays: 1, hints: 0 }))
  return { last, key: solution[last]!, kept: { records, games: [{ stage: '3-6', state: joinRun(pack(game), run), elapsed: game.elapsed, at: 1_798_000_001_000 }], settings: null } }
}
for (const { value: locale } of LOCALES) for (const [mode, factors] of [['classic', 4], ['strict', 5]] as const)
  test(`on a short phone the picture of a finished board keeps its height while something is asked under it, ${mode} in ${locale}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await speak(page.context(), locale)
    const { last, key, kept } = nearlyDone(mode)
    await page.addInitScript(([name, kept]) => { if (!localStorage.getItem(name)) localStorage.setItem(name, kept) }, [`ag-sudoku:v1:p${PLAYER.id}`, JSON.stringify(kept)] as const)
    await open(page, '/play/3-6')
    await page.locator(`[role=gridcell][data-cell="${last}"]`).focus()
    await page.keyboard.press(key)
    await expect(page.locator('.play-done')).toBeVisible()
    // Five factors take a second line
    await expect(page.locator('.play-done-sum > li')).toHaveCount(factors)
    await expect(page.locator('.play-done-line')).toBeVisible()
    const faults: string[] = []
    const look = async (what: string) => {
      for (const [width, height] of [[375, 548], [375, 553], [360, 560], [320, 568], [375, 600]] as const) {
        await resizeTo(page, width, height)
        const found = await page.evaluate(() => {
          const main = document.querySelector('main')!, out: string[] = [], size = parseFloat(getComputedStyle(document.querySelector('.play-done-time > .ink-big')!).fontSize)
          const parts = ['top', 'picture', 'hear', 'time > .ink-big', 'twins', 'code', 'worth', 'sum', 'line', 'next'].flatMap(name => { const part = document.querySelector(`.play-done-${name}`); return part?.checkVisibility() ? [{ name, box: part.getBoundingClientRect() }] : [] })
          const picture = parts.find(({ name }) => name === 'picture')!.box, next = parts.at(-1)!
          if (picture.height < 63.9) out.push(`the picture is ${picture.height.toFixed(1)}px high`)
          if (size < 63.9) out.push(`the time has ${size.toFixed(1)}px`)
          if (next.name !== 'next' || next.box.height < 63.9 || next.box.bottom > innerHeight + 0.5) out.push('the way to the next board is not whole')
          if (main.scrollHeight > main.clientHeight + 1) out.push(`it is ${main.scrollHeight - main.clientHeight}px longer than the window`)
          parts.slice(1).forEach(({ name, box }, i) => { if (box.top < parts[i]!.box.bottom - 0.5) out.push(`${name} lies on ${parts[i]!.name}`) })
          return out
        })
        // A large number is drawn by its ink: the box of its signs is wider.
        faults.push(...[...found, ...(await faultsOf(page, { oneScreen: true })).filter(fault => !/ in \.ink-big/.test(fault))].map(fault => `${what}, ${width} x ${height}: ${fault}`))
      }
    }
    await look('at its end')
    await page.locator('.play-done-top > button').nth(1).click()
    await expect(page.locator('.play-done-hear > button')).toHaveCount(2)
    await look('with the question')
    expect(faults).toEqual([])
  })
