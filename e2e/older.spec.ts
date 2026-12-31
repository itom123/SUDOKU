/**
 * The game in a browser that is a few years old. A tablet often stays on the system that it was sold with, and what came later is
 * missing there. This takes it away again: everything here is younger than Safari 15.4.
 */
import type { Page } from '@playwright/test'
import { expect, open, stands, test } from './stand.ts'

test.use({ who: 'player' })
test.beforeEach(({ context }) => context.addInitScript(() => {
  const drop = (from: object, ...names: string[]) => { for (const name of names) Reflect.deleteProperty(from, name) }
  drop(Element.prototype, 'checkVisibility', 'getHTML', 'setHTMLUnsafe', 'moveBefore')
  drop(HTMLElement.prototype, 'showPopover', 'hidePopover', 'togglePopover', 'popover')
  drop(Document.prototype, 'startViewTransition')
  drop(Array.prototype, 'toSorted', 'toReversed', 'toSpliced', 'with')
  drop(Object.getPrototypeOf(Uint8Array.prototype) as object, 'toSorted', 'toReversed', 'with')
  drop(Set.prototype, 'union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom')
  drop(Object, 'groupBy'); drop(Map, 'groupBy'); drop(Array, 'fromAsync')
  drop(Promise, 'withResolvers', 'try'); drop(URL, 'canParse', 'parse'); drop(AbortSignal, 'any')
}))
const board = async (page: Page, path: RegExp) => {
  await expect(page).toHaveURL(path)
  await expect(page.locator('[role=gridcell]').first()).toBeVisible()
}

test('the hub opens the board, on the dial and on the days, and so does the figure over it', async ({ page, isMobile }) => {
  for (const [path, to] of [['/', /\/play\/1-1$/], ['/daily', /\/play\/d-\d{4}-/]] as const) {
    await open(page, path)
    await expect(page.locator('.instrument-hub')).toBeEnabled()
    await page.locator('.instrument-hub-word').first().click()
    await board(page, to)
  }
  if (!isMobile) return // on a wide window the figure lies in the hub
  await open(page, '/')
  await page.locator('.instrument-figure').click()
  await board(page, /\/play\/1-1$/)
})

test('the number leads to the level, a board of its wall opens, and the way back leads home', async ({ page }) => {
  await open(page, '/')
  await page.locator('button.instrument-big').click()
  await expect(page.locator('main.level')).toBeVisible()
  await page.locator('.level-wall a').nth(1).click()
  await board(page, /\/play\/1-2$/)
  for (const main of ['level', 'home']) { await page.goBack(); await expect(page.locator(`main.${main}`)).toBeVisible() }
})

test('every page stands, and the settings open', async ({ page }) => {
  for (const path of ['/daily/months', '/lessons', '/lessons/x-wing', '/record', '/ranking', '/open', '/history', '/']) { await open(page, path); await stands(page) }
  await page.locator('.top-marks button').click()
  await expect(page.locator('dialog[open] .settings-account')).toBeVisible()
})
