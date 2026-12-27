import type { Page } from '@playwright/test'
import { expect, open, test } from './stand.ts'

/** Waits until nothing moves by itself. */
const rest = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
/** Five boards of the third level are done, the last of them with help. */
const progress = (page: Page): Promise<unknown> => page.addInitScript(() => {
  if (localStorage.getItem('ag-sudoku:v1:guest')) return
  const records = [1, 2, 3, 4, 5].map(stage => ({ stage: `3-${stage}`, first: stage * 86_400_000, best: 600_000 + stage, clean: stage < 5, plays: 1 }))
  localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null }))
})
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
  await row.click()
  await expect(page).toHaveURL(/\/level\/3$/)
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
