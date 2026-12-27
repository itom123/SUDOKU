import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { decode, encode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { account, boardOf, expect, needle, newPlayer, open, readBoard, signIn, solve, synced, test } from './stand.ts'

test('a board that was left on one device goes on on another', async ({ page, device }) => {
  const player = newPlayer()
  await open(page, '/')
  await signIn(page, player)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(await account(page)).toContainText('Test Player')

  await open(page, '/play/1-2')
  await solve(page, '1-2', 4)
  const board = await readBoard(page)
  expect(board.slice(0, 36)).toBe(boardOf('1-2').solution.slice(0, 36))
  // The player closes the tab at once and waits for nothing. The last moves are sent while the page goes.
  await page.close()

  const other = await (await device()).newPage()
  await open(other, '/')
  await signIn(other, player)
  await expect(needle(other)).toHaveAttribute('aria-valuetext', /^1-2, .*in progress/)
  await open(other, '/play/1-2')
  await expect.poll(() => readBoard(other)).toBe(board)
})

test('what a guest has played goes into the account', async ({ page, device }) => {
  const player = newPlayer()
  await open(page, '/play/1-1')
  await solve(page, '1-1')
  await expect(page.getByRole('button', { name: /1-2/ })).toBeVisible()
  await open(page, '/')
  const stored = synced(page, '1-1')
  await signIn(page, player)
  await stored

  const other = await (await device()).newPage()
  await open(other, '/')
  await signIn(other, player)
  await expect(needle(other)).toHaveAttribute('aria-valuetext', /^1-2, /)
  await needle(other).press('ArrowLeft')
  await expect(needle(other)).toHaveAttribute('aria-valuetext', /^1-1, .*done without help/)
})

/** Fills the board that lies on the table, whatever board it is, row by row with the keyboard, and with a clock on which a second passes for each digit: nobody writes faster than half of that, and such a run would not count. */
async function solveHere(page: Page): Promise<void> {
  await expect(page.locator('[role=gridcell]').first()).toBeAttached()
  const signs = await readBoard(page), { shape, grid } = decode(signs)!, solution = encode(solverFor(shape)(grid, { limit: 1 }).solution!)
  await page.locator('[role=gridcell]').first().focus()
  await page.keyboard.press('Control+Home')
  for (let cell = 0; cell < shape.size; cell++) {
    if (cell % shape.n) await page.keyboard.press('ArrowRight'); else if (cell) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('Home') }
    if (signs[cell] === '.') { await page.clock.fastForward(1000); await page.keyboard.press(solution[cell]!.toLowerCase()) }
  }
}
test('the ranking of today invites to its board, and whoever has finished it stands there with its level', async ({ page, device }) => {
  test.slow() // a whole board, and then a second player
  await page.clock.install()
  await open(page, '/ranking')
  await signIn(page, newPlayer())
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('radio', { name: /^Today/ }).click()
  // Others may have played already. Then his own row leads there, and without anybody the act at the foot.
  await page.locator('.ranking-page a[href^="/play/d-"]').first().click()
  await expect(page).toHaveURL(/\/play\/d-\d{4}-\d\d-\d\d-1$/)
  // The finished board shows his rank of the day, and leads to the ranking of the day whatever was looked at last.
  await page.evaluate(() => localStorage.setItem('ag-sudoku:span', 'week'))
  await solveHere(page)
  await page.locator('.play-done-rank').click()
  await expect(page).toHaveURL(/\/ranking$/)
  await expect(page.getByRole('radio', { name: /^Today/ })).toBeChecked()
  await expect(page.locator('.ranking-list > [data-me]')).toContainText(/Test Player\s+level 1/)

  // Another player looks at his card. It knows the campaign alone, of which he has played nothing, so it says so and shows no page of zeros.
  const name = `Day ${randomUUID().slice(0, 8)}`
  expect(await page.evaluate(async name => (await fetch('/api/ranking/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shown: true, name }) })).ok, name)).toBe(true)
  const other = await (await device()).newPage(), row = other.locator('.ranking-row', { hasText: name }), card = other.locator('.player-card')
  await open(other, '/ranking')
  await signIn(other, newPlayer())
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await other.getByRole('radio', { name: /^Today/ }).click()
  await row.click()
  await expect(card.locator('.instrument-name')).toHaveText(name)
  await expect(card.locator('.instrument-heading')).toHaveText('Only ranked on daily boards so far.')
  await other.locator('.instrument-hub').click()
  await expect(card).toHaveCount(0)
  await expect(row).toBeFocused()
})

test('a wrong password says so, and the player stays a guest', async ({ page, allow }) => {
  allow(/401/)
  await open(page, '/')
  await signIn(page, newPlayer(), 'not this one')
  await expect(page.getByRole('dialog').getByRole('alert')).not.toBeEmpty()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(await account(page)).not.toContainText('Test Player')
})
