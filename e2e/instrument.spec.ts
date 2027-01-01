import type { Page } from '@playwright/test'
import { STAGES } from '../src/data/boards.ts'
import { LOCALES } from '../src/i18n/index.ts'
import { resizeTo } from './look.ts'
import { boardOf, expect, needle, open, PLAYER, solve, speak, test } from './stand.ts'

test.use({ who: 'player' })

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

/** What the player has done, as his browser keeps it. */
const KEPT = `ag-sudoku:v1:p${PLAYER.id}`
/** He has finished the first boards of the ring, so many. */
const finished = (page: Page, count: number) => page.addInitScript(([name, ids]) => {
  if (!localStorage.getItem(name)) localStorage.setItem(name, JSON.stringify({ records: ids.map((stage, i) => ({ stage, first: 1_798_000_000_000 + i, best: 400_000, clean: true, plays: 1, hints: 0 })), games: [], settings: null }))
}, [KEPT, STAGES.slice(0, count).map(({ id }) => id)] as const)
/** The box of the words in a part, and not that of the part. */
const inkOf = (page: Page, part: string) => page.locator(part).first().evaluate(at => {
  const words = document.createTreeWalker(at, NodeFilter.SHOW_TEXT), range = document.createRange(), boxes: DOMRect[] = []
  while (words.nextNode()) { range.selectNodeContents(words.currentNode); boxes.push(...range.getClientRects()) }
  return { left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)), top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)) }
})
const boxOf = (page: Page, part: string) => page.locator(part).first().evaluate(at => { const { left, right, top, bottom } = at.getBoundingClientRect(); return { left, right, top, bottom } })

test.describe('a large number', () => {
  test('has digits of one outline each: no line of it crosses another', async ({ page }) => {
    await open(page, '/')
    // Each digit is drawn as its line alone, and the fields between the lines are counted: the paper round it, its body, and its eyes.
    const fields = await page.evaluate(async () => {
      const font = getComputedStyle(document.querySelector('.gauge-part')!).fontFamily, SIDE = 400, found: Record<string, number> = {}
      await document.fonts.load(`600 100px ${font}`, '0123456789')
      const pen = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }).getContext('2d', { willReadFrequently: true })!
      for (const digit of '0123456789') {
        pen.fillStyle = '#fff'; pen.fillRect(0, 0, SIDE, SIDE)
        pen.font = `600 ${SIDE * 0.9}px ${font}`; pen.lineWidth = SIDE * 0.9 * 0.012; pen.strokeText(digit, SIDE * 0.2, SIDE * 0.85)
        const { data } = pen.getImageData(0, 0, SIDE, SIDE), free = Array.from({ length: SIDE * SIDE }, (_, i) => data[i * 4]! > 200)
        let count = 0
        for (let start = 0; start < free.length; start++) {
          if (!free[start]) continue
          const ways = [start]
          let size = 0
          free[start] = false
          for (let at = ways.pop(); at !== undefined; at = ways.pop()) {
            size++
            for (const next of [at % SIDE ? at - 1 : -1, (at + 1) % SIDE ? at + 1 : -1, at - SIDE, at + SIDE]) if (free[next]) { free[next] = false; ways.push(next) }
          }
          if (size > 3) count++ // a point between two edges is no field
        }
        found[digit] = count
      }
      return found
    })
    expect(fields).toEqual({ 0: 4, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3, 7: 2, 8: 4, 9: 3 })
  })
  test('holds its ink between two rows of dots: what has begun shows, and only what is done is full', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await finished(page, 11)
    await open(page, '/')
    /** Of every number the paper at the head of its digits and the ink at their foot, in pixels. */
    const levels = () => page.locator('.gauge-part:not([data-sign])').evaluateAll(parts => parts.map(part => {
      const style = getComputedStyle(part), size = parseFloat(style.fontSize), free = parseFloat(/\) (-?[\d.]+)px/.exec(style.backgroundImage)![1]!), dot = parseFloat(style.backgroundSize.split(', ')[1]!)
      return { dot, rows: free / dot, paper: free - 0.04 * size, ink: 0.77 * size - free }
    }))
    const reads = (id: string) => expect(needle(page)).toHaveAttribute('aria-valuetext', new RegExp(`^${id}, `))
    await reads('1-12')
    const [eleven, none] = await levels()
    await page.keyboard.press('ArrowLeft')
    await reads('1-11')
    const [, all] = await levels()
    await page.evaluate(name => { const kept = JSON.parse(localStorage.getItem(name)!); kept.records.length = 1; localStorage.setItem(name, JSON.stringify(kept)) }, KEPT)
    await open(page, '/')
    await reads('1-2')
    const [one] = await levels()
    for (const part of [eleven, none, all, one]) { expect(part!.dot).toBe(Math.round(part!.dot)); expect(part!.rows).toBeCloseTo(Math.round(part!.rows), 3) }
    for (const part of [eleven, one]) { expect(part!.paper).toBeGreaterThan(2); expect(part!.ink).toBeGreaterThan(2) }
    expect(none!.ink).toBeLessThanOrEqual(0)
    expect(all!.paper).toBeLessThanOrEqual(0)
  })
  test('is whole in every frame of its change, and its signs reach into no word', async ({ page }) => {
    await open(page, '/')
    await rest(page)
    const frames = await page.evaluate(async () => {
      const seen: { moved: string; shadow: string; signs: string; slip: string }[] = [], until = performance.now() + 700
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame)
        for (const part of document.querySelectorAll('.gauge-part')) { const inner = part.querySelector<HTMLElement>('[data-shown]')!, { transform, textShadow } = getComputedStyle(inner); seen.push({ moved: transform, shadow: textShadow, signs: inner.dataset.shown!, slip: getComputedStyle(part).transform }) }
      }
      return seen
    })
    await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-2, /)
    // A digit that moves by itself leaves its vessel empty; so the vessel slips as one, by 2px to each side.
    expect(new Set(frames.map(({ moved, shadow }) => `${moved} ${shadow}`))).toEqual(new Set(['none none']))
    expect([...new Set(frames.map(({ slip }) => slip))].filter(slip => !/^(none|matrix\(1, 0, 0, 1, -?2, 0\))$/.test(slip))).toEqual([])
    expect([...new Set(frames.map(({ signs }) => signs))].filter(signs => !/^[\d~!#%^-]+$/.test(signs))).toEqual([])
    expect(await page.locator('.gauge-part').evaluateAll(parts => parts.map(part => part.querySelector<HTMLElement>('[data-shown]')!.dataset.shown).join(''))).toBe('1-2')
  })
  test('has small words at both sides with its own middle, whatever it says', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'on a wide window they stand under it')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, '/')
    for (const [width, height] of [[390, 844], [320, 568]] as const) {
      await resizeTo(page, width, height)
      await page.keyboard.press('Home')
      for (let level = 1; level <= 12; level++) {
        if (level > 1) await page.keyboard.press('ArrowUp')
        await expect(needle(page)).toHaveAttribute('aria-valuetext', new RegExp(`^${level}-1, `))
        const number = await boxOf(page, '.instrument-big > .ink-big'), left = await inkOf(page, '.instrument-twin[data-side=left]'), right = await inkOf(page, '.instrument-twin[data-side=right]'), at = `level ${level}, ${width} x ${height}`
        for (const twin of [left, right]) expect(Math.abs(twin.top + twin.bottom - number.top - number.bottom) / 2, at).toBeLessThan(1)
        expect([left.left, width - right.right].map(Math.round), at).toEqual([16, 16])
        expect(Math.min(number.left - left.right, right.left - number.right), at).toBeGreaterThan(0) // and a large digit has an empty side beyond that
      }
    }
  })
  test('keeps its small words beside it on an upright tablet, on the edges of the figure', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a tablet')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await finished(page, 143)
    for (const path of ['/', '/lessons', '/daily', '/daily/months'] as const) for (const [width, height] of [[768, 1024], [600, 960]] as const) {
      await resizeTo(page, width, height)
      await open(page, path)
      const figure = await boxOf(page, '.instrument-figure'), left = await inkOf(page, '.instrument-twin[data-side=left]'), right = await inkOf(page, '.instrument-twin[data-side=right]')
      expect(Math.abs(left.right - figure.left), `${path} at ${width}`).toBeLessThan(1)
      expect(Math.abs(right.left - figure.right), `${path} at ${width}`).toBeLessThan(1)
      if (path !== '/') continue
      const number = await boxOf(page, '.instrument-big > .ink-big') // 12-12, the longest one
      expect(Math.min(number.left - left.right, right.left - number.right), `${path} at ${width}`).toBeGreaterThan(0)
    }
  })
})

test('on a wide window what belongs to the reading stands under it, and the count has only words of its own', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a wide window')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  /** The lines under a large number, without the number itself. */
  const under = (part: string) => page.locator(`${part} > :not(.instrument-big, .instrument-count)`).evaluateAll(all => all.map(line => [...(line.childElementCount ? line.children : [line])].map(word => (word instanceof HTMLElement ? word.innerText.trim() : '')).join(' ').trim()).filter(Boolean))
  await open(page, '/')
  expect(await under('.instrument-reading')).toEqual(['Lo Shu', 'Medium 9 × 9', '165 BCE China'])
  expect(await under('.instrument-score')).toEqual([])
  await open(page, '/lessons')
  expect(await under('.instrument-reading')).toEqual(['Hidden single in a box', 'Singles', 'Lesson 1 of 36', '1.2 rating'])
  expect(await under('.instrument-score')).toEqual([])
  // The count of the days has a name, and that is not said twice. On the first of a month the day before is on no scale, so the way to it stands there, with an arrow that is no word.
  for (const [date, ways] of [['2026-12-27', []], ['2027-01-01', ['not played']]] as const) {
    await page.clock.setFixedTime(new Date(`${date}T10:00:00Z`))
    await open(page, '/daily')
    await expect(needle(page)).toHaveAttribute('aria-valuenow', String(Number(date.slice(8))))
    expect((await under('.instrument-score'))[0], date).toBe('days played')
    expect((await under('.instrument-reading')).filter(line => /played/.test(line)), date).toEqual(ways)
  }
})

test('the words that a page has laid a link over stand under that link, also on an upright tablet', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a tablet')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [width, height] of [[600, 960], [768, 1024], [1024, 1366]] as const) {
    await resizeTo(page, width, height)
    await open(page, '/daily')
    const words = await inkOf(page, '.instrument-twin[data-side=right] > span')
    await page.mouse.click((words.left + words.right) / 2, (words.top + words.bottom) / 2)
    await expect(page, `${width} x ${height}`).toHaveURL(/\/daily\/months\/\d{4}-\d\d$/)
  }
})

test('in a low window the line of the hub has room under the reading, and is as large as the words over it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 844, height: 390 })
  await open(page, '/')
  // The second board of the second level is closed, and the way that opens it is the longest line that stands there.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.instrument-say')).toHaveText(/^Finish \d+ more boards of level 1, or solve 2-1$/)
  const size = (part: string) => page.locator(part).first().evaluate(at => getComputedStyle(at).fontSize)
  for (const [width, height] of [[844, 390], [667, 375], [640, 360], [568, 320]] as const) {
    await resizeTo(page, width, height)
    expect(height - (await inkOf(page, '.instrument-say')).bottom, `${width} x ${height}`).toBeGreaterThanOrEqual(16)
    if (width > 600) expect(await size('.instrument-say')).toBe(await size('.instrument-reading > .instrument-twin'))
  }
})

test('the line of the needle ends at the scale, and strikes no number of the ring', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the wide ring has no such line')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/')
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(needle(page)).toHaveAttribute('aria-valuetext', /^1-6, /)
  const line = await boxOf(page, '.instrument-hair'), number = await boxOf(page, '.instrument-group[data-on]')
  expect(Math.abs((number.left + number.right - line.left - line.right) / 2)).toBeLessThan(12) // it stands under the needle
  expect(line.bottom).toBeLessThanOrEqual(number.top)
})

test('a closed board turns into an open one cell by cell, and never stands there in full ink', async ({ page }) => {
  await open(page, '/')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await rest(page)
  /** What each cell is, and its tone. Where the whole ring is seen, the figure stands on both grounds of the hub while the ink runs. */
  const cells = () => page.locator('.board-figure').evaluateAll(all => all.map(figure => [...figure.querySelectorAll('rect')].map(cell => ({ is: cell.dataset.is!, tone: Number(getComputedStyle(cell).opacity) }))))
  const [before = []] = await cells(), grey = before.flatMap(({ is }, i) => (is === 'closed' ? [i] : []))
  expect(grey.length).toBeGreaterThan(20)
  for (const i of grey) expect(before[i]!.tone).toBe(0.24)
  await page.addStyleTag({ content: ':root { --ag-fast-02: 3000ms !important; --ag-moderate-02: 3000ms !important }' })
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.board-figure [data-is=given]').first()).toBeAttached()
  // In the first moment every grey cell is still grey, whatever it will be.
  for (const now of await cells()) expect(grey.filter(i => now[i]!.tone > 0.5)).toEqual([])
  await rest(page)
  expect(new Set((await cells()).at(-1)!.filter(({ is }) => is !== 'empty').map(({ is, tone }) => `${is} ${tone}`))).toEqual(new Set(['given 1']))
})

test('in a lesson the steps of the player begin empty', async ({ page }) => {
  await open(page, '/lessons/xy-chain')
  await page.locator('.lesson-board svg').first().waitFor()
  const on = page.locator('.lesson-acts > button').last(), full = () => page.locator('.lesson-steps > i').evaluateAll(steps => steps.map(step => getComputedStyle(step, '::after').clipPath))
  for (let i = 0; i < 3; i++) await on.click()
  await rest(page)
  expect(await full()).toEqual(['inset(0px)', 'inset(0px)', 'inset(0px)', 'inset(0px)'])
  await page.addStyleTag({ content: ':root { --ag-fast-02: 3000ms !important }' })
  await on.click()
  await expect(page.locator('.lesson-steps > span')).toHaveText('1 / 3')
  expect(new Set(await full())).toEqual(new Set(['inset(0px 100% 0px 0px)']))
})

test('in half a window no sentence of a lesson runs under the acts, and no name past its head', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a window of a desktop')
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const { value } of LOCALES) {
    await speak(page.context(), value)
    await open(page, '/lessons')
    await page.evaluate(value => localStorage.setItem('ag-sudoku:locale', value), value)
    // The longest sentences and the longest names.
    for (const id of ['als-xz', 'skyscraper', 'hidden-single-line']) {
      await open(page, `/lessons/${id}`)
      await page.locator('.lesson-board .board-picture').waitFor()
      for (const [width, height] of [[683, 768], [640, 700], [720, 800], [768, 1024]] as const) {
        await resizeTo(page, width, height)
        const at = `${value} ${id} ${width} x ${height}`, words = await boxOf(page, '.lesson-sentence'), acts = await boxOf(page, '.lesson-acts'), name = await inkOf(page, '.lesson-top > h1'), head = await boxOf(page, '.lesson-top'), way = await boxOf(page, '.lesson-back > svg')
        expect(acts.top - words.bottom, at).toBeGreaterThanOrEqual(8)
        expect(acts.bottom, at).toBeLessThanOrEqual(height)
        expect(name.right, at).toBeLessThanOrEqual(head.right)
        expect(name.left, at).toBeGreaterThan(way.right)
        expect(Math.abs(name.left + name.right - width) / 2, at).toBeLessThan(1.5)
      }
    }
  }
})

test('beside a wide board no sentence of a lesson ends in a line of one word', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a wide window')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of ['x-wing', 'hidden-single-line', 'als-xz']) {
    await open(page, `/lessons/${id}`)
    await page.locator('.lesson-board .board-picture').waitFor()
    // All sentences of the lesson keep their room, so all of them can be measured.
    const lonely = await page.locator('.lesson-room-for > span').evaluateAll(all => all.flatMap(sentence => {
      const node = sentence.firstChild as Text, range = document.createRange(), start = node.data.trimEnd().lastIndexOf(' ')
      const top = (from: number, to: number) => { range.setStart(node, from); range.setEnd(node, to); return range.getBoundingClientRect().top }
      return start > 0 && top(start + 1, start + 2) > top(start - 1, start) + 4 ? [node.data] : []
    }))
    expect(lonely, id).toEqual([])
  }
})

test('on a phone on its side no word, no number and no board stands under the camera', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test set the insets')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, topMax: 0, left: 59, leftMax: 59, right: 59, rightMax: 59, bottom: 21, bottomMax: 21 } })
  for (const path of ['/', '/lessons', '/lessons/x-wing', '/open'] as const) {
    await page.setViewportSize({ width: 844, height: 390 })
    await open(page, path)
    const under = await page.evaluate(() => [...document.querySelectorAll('main *')].flatMap(part => {
      const words = [...part.childNodes].some(node => node.nodeType === 3 && node.nodeValue!.trim())
      if (!(words || part.matches('.board, .own-board, .board-figure')) || part.closest('.sr-only, .instrument-ring') || !part.checkVisibility({ visibilityProperty: true })) return []
      const range = document.createRange()
      range.selectNodeContents(part)
      const { left, right } = words ? range.getBoundingClientRect() : part.getBoundingClientRect(), free = part.closest('.ink-big') ? 0.09 * parseFloat(getComputedStyle(part).fontSize) : 1 // a large digit stands on the edge by its ink, and beside that its box is empty
      return left < 59 - free || right > innerWidth - 59 + free ? [`${part.getAttribute('class')} ${Math.round(left)} to ${Math.round(right)}`] : []
    }))
    expect(under, path).toEqual([])
    // Both margins are alike, so the axis stays in the middle.
    if (path === '/') { const hub = await boxOf(page, '.instrument-hub'); expect((hub.left + hub.right) / 2).toBe(422) }
  }
})

test('where the colours are forced one still sees where the next sign goes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium forces colours')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await open(page, '/open')
  await page.locator('.own-signs').click({ position: { x: 20, y: 20 } })
  await expect(page.locator('.own-next')).toBeVisible()
  // A browser cuts what is left of a pixel off an outline, so the frame has whole ones: here 3 and not 2.79.
  await resizeTo(page, 390, 844)
  const [thick, cell] = await page.locator('.own-next').evaluate(at => [parseFloat(getComputedStyle(at).outlineWidth), at.getBoundingClientRect().width])
  expect(thick).toBe(Math.max(2, Math.round(cell! * 0.08)))
  const board = page.locator('.own-board'), before = await board.screenshot()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  expect((await board.screenshot()).equals(before)).toBe(false)
})
