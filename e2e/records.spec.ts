import type { Page } from '@playwright/test'
import { resizeTo } from './look.ts'
import { expect, open, test } from './stand.ts'

/** Waits until nothing moves by itself. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
/** Five boards of the third level are done, the last of them with help. */
const progress = (page: Page): Promise<unknown> => page.addInitScript(() => {
  if (localStorage.getItem('ag-sudoku:v1:guest')) return
  const records = [1, 2, 3, 4, 5].map(stage => ({ stage: `3-${stage}`, first: stage * 86_400_000, best: 600_000 + stage, clean: stage < 5, plays: 1 }))
  localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null }))
})
/** From the next page on all 144 boards are done, every third with help. `slow`: each of them took more than an hour. */
async function whole(page: Page, slow = false): Promise<void> {
  await page.goto('/')
  await page.evaluate(slow => {
    const records = Array.from({ length: 144 }, (_, i) => ({ stage: `${Math.floor(i / 12) + 1}-${i % 12 + 1}`, first: (i + 1) * 60_000, best: (slow ? 3_600_000 : 600_000) + i * 7000, clean: i % 3 > 0, plays: 1 }))
    localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null }))
  }, slow)
}
/** To another page of the game, as a link leads there. */
async function go(page: Page, path: string): Promise<void> {
  await page.evaluate(path => { const link = Object.assign(document.createElement('a'), { href: path }); document.body.append(link); link.click(); link.remove() }, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}
/** The level is on the page, and its wall with it. */
const onLevel = (page: Page, level: number) => expect(page.locator('main.level h1 > .sr-only')).toHaveText(new RegExp(`^Level ${level}, `))
/** Parts of the page that wait for something, or of which a movement still hides a piece. */
const hidden = (page: Page, parts: string): Promise<string[]> => page.evaluate(parts =>
  [...document.querySelectorAll(parts)].filter(part => getComputedStyle(part).clipPath !== 'none' || part.closest('[data-wait]')).map(part => part.textContent!.trim() || part.className.toString()), parts)

test('the wall of a level stands whole when its ink has come, and the board that came along is marked', async ({ page }) => {
  await progress(page)
  await open(page, '/')
  await page.locator('button.instrument-big').click()
  await expect(page.locator('main.level')).toBeVisible()
  await rest(page)
  expect(await hidden(page, '.tile-face')).toEqual([])
  await expect(page.locator('.level-wall[data-arrive]')).toHaveCount(0)
  await expect(page.locator('.level-wall li')).toHaveCount(12)
  await expect(page.locator('.tile [data-part=figure]')).toHaveCount(1)
  await expect(page.locator('a.tile', { has: page.locator('[data-part=figure]') })).toHaveAttribute('href', '/play/3-6')
})

test('a board of the wall holds its figure, its number and its time, however narrow it is', async ({ page, isMobile }) => {
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const slow of [false, true]) {
    await whole(page, slow)
    await open(page, '/level/9')
    for (const [width, height] of isMobile ? [[844, 390], [932, 430], [667, 375], [640, 400], [568, 320], [390, 844], [360, 640], [320, 568], [280, 653], [260, 563]] as const : [[683, 768], [960, 620], [1100, 500], [1440, 900]] as const) {
      await resizeTo(page, width, height)
      const boards = await page.locator('.tile').evaluateAll(all => all.map(tile => {
        const box = (part: Element) => part.getBoundingClientRect(), words = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect() }
        const at = box(tile), figure = box(tile.querySelector('.tile-figure')!), foot = tile.querySelector('.tile-foot')!, number = words(foot.querySelector('b')!.firstChild!), time = words(foot.lastElementChild!), dot = box(foot.querySelector('i')!), under = time.top > number.bottom - 2
        return {
          off: Math.abs(figure.left + figure.right - at.left - at.right) / 2, side: figure.width, under, dot: dot.width > 0,
          air: Math.min(number.left - at.left, at.right - time.right, at.bottom - time.bottom, figure.top - at.top, Math.min(number.top, time.top) - figure.bottom),
          gap: under ? 99 : time.left - (dot.width ? dot.right : number.right), near: dot.width ? dot.left - number.right : 0,
        }
      })), sides = boards.map(({ side }) => side), where = `${width} x ${height}${slow ? ', hours' : ''}`
      await expect(page.locator('.tile-foot').last()).toContainText(slow ? /\d:\d\d:\d\d$/ : /^12\d\d:\d\d$/)
      // All twelve have one form.
      expect(boards, where).toHaveLength(12)
      expect(Math.max(...sides) - Math.min(...sides), where).toBeLessThan(0.6)
      expect(new Set(boards.map(({ under, dot }) => `${under} ${dot}`)).size, where).toBe(1)
      for (const { off, air, gap, near } of boards) {
        expect(off, where).toBeLessThan(0.6)
        expect(air, where).toBeGreaterThanOrEqual(3)
        // The ring belongs to its number.
        expect(gap, where).toBeGreaterThan(Math.max(5, near))
      }
      // Whether help was needed is told as long as there is room, and with a time under an hour there always is.
      if (!slow) expect(boards[0]!.dot, where).toBe(true)
    }
  }
})

test('the head and the foot of a level hold their words in every window', async ({ page, browserName, isMobile }) => {
  test.slow()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/level/1')
  const phones = [[390, 844], [320, 568], [667, 375], [390, 664], [360, 640], [280, 653], [844, 390]] as const
  // WebKit refuses more than a hundred changes of the address in ten seconds.
  for (const [width, height] of isMobile ? phones.slice(0, browserName === 'webkit' ? 3 : undefined) : [[683, 768], [768, 1024], [1024, 768], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    // Round the levels, and back to the first.
    for (const level of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1]) {
      await go(page, `/level/${level}`)
      await onLevel(page, level)
      const found = await page.evaluate(() => {
        const box = (part: string) => document.querySelector(part)!.getBoundingClientRect(), head = box('.level-head'), wall = box('.level-wall'), text = document.querySelector('.level-words > span')!
        const names = [...document.querySelectorAll('.level-foot > a')].slice(1).map(link => { const { left, right, top, bottom } = link.getBoundingClientRect(), words = link.firstElementChild!.getBoundingClientRect(); return { lines: Math.round(words.height / parseFloat(getComputedStyle(link).lineHeight)), free: Math.min(words.left - left, right - words.right, words.top - top, bottom - words.bottom), cut: Math.max(-left, right - innerWidth) } })
        return { chapter: (wall.left > head.left + 10 ? head.bottom : wall.top) - text.getBoundingClientRect().bottom, words: text.textContent!.length, names }
      })
      const where = `level ${level}, ${width} x ${height}`
      expect(found.words, where).toBeGreaterThan(8)
      expect(found.chapter, where).toBeGreaterThanOrEqual(16)
      expect(found.names.length, where).toBeGreaterThan(1)
      for (const { lines, free, cut } of found.names) { expect(lines, where).toBeLessThanOrEqual(2); expect(free, where).toBeGreaterThanOrEqual(7.5); expect(cut, where).toBeLessThanOrEqual(0) }
    }
  }
})

test('in a wide window the chapter of a level does not end in a line of one word', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a wide window')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const level of [12, 7, 9]) {
    await open(page, `/level/${level}`)
    const alone = await page.locator('.level-words > span').evaluate(chapter => {
      const node = chapter.firstChild as Text, range = document.createRange(), last = node.data.trimEnd().lastIndexOf(' ') + 1
      const top = (from: number, to: number) => { range.setStart(node, from); range.setEnd(node, to); return range.getBoundingClientRect().top }
      return top(last, last + 1) > top(last - 2, last - 1) + 4
    })
    expect(alone, `level ${level}`).toBe(false)
  }
})

test('the line under a name of two lines is as wide as its words', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a pointer that hovers')
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/level/3')
  const name = page.locator('.level-foot > a').nth(1)
  await expect(name).toHaveAccessibleName(/^Naked\s+pair$/)
  await name.hover()
  const [line, words, seen] = await name.locator('.ink-line').evaluate(at => [at.getBoundingClientRect().width, Math.max(...[...at.children].map(half => { const range = document.createRange(); range.selectNodeContents(half); return range.getBoundingClientRect().width })), getComputedStyle(at, '::after').borderTopWidth])
  expect(Math.abs(Number(line) - Number(words))).toBeLessThan(0.6)
  expect(seen).toBe('1px')
})

test('finished boards stand from the first frame when the game opens with their wall, and only their ink rises', async ({ page }) => {
  await whole(page)
  // So slow that the movement stands still.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>:root { --ag-moderate-01: 60s !important; --ag-moderate-02: 60s !important; --ag-slow-01: 60s !important }</style>')))
  await open(page, '/level/3')
  await expect(page.locator('.level-wall[data-arrive]')).toHaveCount(1)
  expect(await hidden(page, '.tile-face, .tile-figure, .tile-foot')).toEqual([])
  const last = await page.locator('.tile').last().evaluate(tile => { const face = tile.querySelector('.tile-face')!, figure = tile.querySelector('.tile-figure')!; return [Number(getComputedStyle(face).getPropertyValue('--share')), getComputedStyle(figure).mixBlendMode, face.getAnimations().map(a => (a as CSSAnimation).animationName).join()] })
  expect(last).toEqual([0, 'difference', 'ink-fill'])
  // From one level to the next the edge is the movement.
  await go(page, '/level/4')
  await onLevel(page, 4)
  await expect(page.locator('.level-wall[data-arrive]')).toHaveCount(0)
})

test('a closed board says how it is opened, and the board that opens it is one press away', async ({ page }) => {
  await open(page, '/level/3')
  await page.locator('.level-wall li').nth(4).locator('button').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('3-1')
  await sheet.locator('button').filter({ hasText: 'Cancel' }).click()
  await expect(sheet).toHaveCount(0)
  await page.locator('.level-wall li').nth(4).locator('button').click()
  await sheet.locator('.sheet-foot button').last().click()
  await expect(page).toHaveURL(/\/play\/3-1$/)
})

test('who reads the history sees each year and each square, also while they move', async ({ page }) => {
  await open(page, '/history')
  await rest(page)
  expect(await hidden(page, '#level-1 .history-year > *')).toEqual([])
  for (const level of [2, 5, 12]) {
    for (const part of ['.history-year', '.history-plate']) {
      await page.locator(`#level-${level} ${part}`).scrollIntoViewIfNeeded()
      await expect.poll(() => hidden(page, `#level-${level} ${part} > *`)).toEqual([])
    }
  }
  await open(page, '/about')
  await rest(page)
  expect(await hidden(page, '.about > section:first-of-type .about-count > *')).toEqual([])
})

test('the record counts what is done, and each of its rows leads to its level', async ({ page }) => {
  await progress(page)
  await open(page, '/record')
  await rest(page)
  await expect(page.locator('.record-big')).toContainText('5')
  const row = page.locator('.record-board a').nth(2)
  await expect(row).toHaveAccessibleName(/5 of 12/)
  await expect(row.locator('text')).toHaveCount(5)
  // Only what is new turns over: the sign of 3-5, which was finished last.
  await expect(page.locator('.record-board .ink-flip')).toHaveCount(1)
  await expect(row.locator('text').nth(4)).toHaveClass('ink-flip')
  await row.click()
  await expect(page).toHaveURL(/\/level\/3$/)
})

test('every row of the great board takes a press, and stands clear of the acts, in every window', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await whole(page)
  await open(page, '/record')
  for (const [width, height] of isMobile ? [[844, 390], [667, 375], [640, 400], [568, 320], [390, 844], [320, 568]] as const : [[720, 450], [1024, 768], [1440, 900]] as const) {
    await resizeTo(page, width, height)
    const deaf = await page.locator('.record-board a').evaluateAll(rows => rows.flatMap((row, i) => {
      row.scrollIntoView({ block: 'nearest' })
      const { left, right, top, bottom } = row.getBoundingClientRect(), middle = (top + bottom) / 2
      return [0.25, 0.5, 0.75].every(at => row.contains(document.elementFromPoint(left + (right - left) * at, middle))) ? [] : [i + 1]
    }))
    expect(deaf, `${width} x ${height}`).toEqual([])
    const near = await page.evaluate(() => {
      const words = (part: Element) => { const range = document.createRange(); range.selectNodeContents(part); const { left, right, top, bottom, height } = range.getBoundingClientRect(); return { left, right, top: top + height * 0.2, bottom: bottom - height * 0.2 } }
      const acts = [...document.querySelectorAll('.record-acts > *')].map(words), row = [...document.querySelectorAll('.record-board li:last-child :is(.record-level, .record-count)')].map(words)
      return Math.min(...acts.flatMap(a => row.map(b => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom))))
    })
    expect(near, `${width} x ${height}`).toBeGreaterThanOrEqual(4)
    for (const act of await page.locator('.record-acts > *').all()) expect(await act.evaluate(at => { at.scrollIntoView({ block: 'nearest' }); const { left, top, width, height } = at.getBoundingClientRect(); return at.contains(document.elementFromPoint(left + width / 2, top + height / 2)) }), `${width} x ${height}`).toBe(true)
  }
})

test('nothing of these pages lies beside the camera of a phone, and they keep their axis', async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'only Chromium lets a test set the insets')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await progress(page)
  const cdp = await page.context().newCDPSession(page)
  await page.setViewportSize({ width: 844, height: 390 })
  for (const [left, right] of [[59, 59], [40, 0]] as const) {
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left, leftMax: left, right, rightMax: right, bottom: 21, bottomMax: 21 } })
    for (const [path, part] of [['/record', '.record-board svg'], ['/certificate', '.certificate-view'], ['/level/3', '.level-home']] as const) {
      await open(page, path)
      const { beyond, axis } = await page.evaluate(([part, left, right]) => {
        const words = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT), range = document.createRange(), beyond: string[] = [], { left: from, width } = document.querySelector(part)!.getBoundingClientRect()
        for (let node = words.nextNode(); node; node = words.nextNode()) {
          if (!node.nodeValue!.trim() || node.parentElement!.closest('.sr-only, .certificate-sheet') || !node.parentElement!.checkVisibility()) continue
          range.selectNodeContents(node)
          // The box of a large digit begins before its ink.
          const at = range.getBoundingClientRect(), slack = node.parentElement!.closest('.ink-big') ? parseFloat(getComputedStyle(node.parentElement!).fontSize) * 0.09 : 1
          if (at.left < left - slack || at.right > innerWidth - right + 1 || at.bottom - at.height * 0.2 > innerHeight - 21 + 1) beyond.push(`${node.nodeValue!.trim()}: ${Math.round(at.left)} to ${Math.round(at.right)}, ${Math.round(innerHeight - at.bottom)} over the edge`)
        }
        return { beyond, axis: from + width / 2 - innerWidth / 2 }
      }, [part, left, right] as const)
      expect(beyond, `${path}, ${left} and ${right}`).toEqual([])
      expect(Math.abs(axis), path).toBeLessThan(1)
    }
  }
})

test('the certificate takes a name and the size of the paper', async ({ page }) => {
  await open(page, '/certificate')
  const sheet = page.locator('.certificate-sheet'), high = () => sheet.evaluate(element => Math.round(parseFloat(getComputedStyle(element).height)))
  await page.getByRole('radio', { name: 'A4' }).click()
  expect(await high()).toBe(1123)
  await page.getByRole('radio', { name: 'Letter' }).click()
  expect(await high()).toBe(1056)
  const field = page.locator('.certificate-tools input')
  await field.fill('Mira Featherstone')
  await field.blur()
  await expect(sheet).toContainText('Mira Featherstone')
  await page.reload()
  await expect(sheet).toContainText('Mira Featherstone')
})

test('the certificate is a white sheet with black ink, whatever colours the system forces', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium forces colours')
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' })
  await progress(page)
  await open(page, '/certificate')
  const [paper, name, done, sign] = await page.evaluate(() => { const style = (part: string) => getComputedStyle(document.querySelector(part)!); return [style('.certificate-sheet').backgroundColor, style('.certificate-words').color, style('path.certificate-done').fill, style('.certificate-sign').fill] })
  expect([paper, name, done, sign]).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'])
})
