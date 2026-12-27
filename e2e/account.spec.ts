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

test('a wrong password says so, and the player stays a guest', async ({ page, allow }) => {
  allow(/401/)
  await open(page, '/')
  await signIn(page, newPlayer(), 'not this one')
  await expect(page.getByRole('dialog').getByRole('alert')).not.toBeEmpty()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(await account(page)).not.toContainText('Test Player')
})
