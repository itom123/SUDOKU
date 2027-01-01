import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { decode, encode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { account, boardOf, expect, nameless, needle, newPlayer, open, readBoard, signIn, solve, synced, test } from './stand.ts'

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

test.describe('whoever comes without an account', () => {
  test.use({ who: 'stranger' })
  test('is asked to sign in at once, and plays no board before', async ({ page }) => {
    const sheet = page.getByRole('dialog'), name = sheet.locator('input[name=username]')
    await open(page, '/')
    await expect(page.getByRole('dialog')).toContainText('shared account')
    await expect(page.getByRole('dialog')).not.toContainText(/library\.a-v-a-n-t-g-a-r-d-e|waitlist|invitation/i)
    await expect(name).toBeVisible()
    // He may look round, and is not asked on every page.
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await page.reload()
    await expect(page.locator('main.home')).toBeVisible()
    await expect(sheet).toHaveCount(0)
    // A board asks again. Without an account the way leads home.
    await open(page, '/play/1-1')
    await expect(name).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('main.home')).toBeVisible()
    await expect(sheet).toHaveCount(0)
    // Who signs in there plays there.
    await open(page, '/play/1-1')
    await expect(name).toBeVisible()
    await signIn(page, newPlayer())
    await expect(sheet).toHaveCount(0)
    await expect(page).toHaveURL(/\/play\/1-1$/)
    await solve(page, '1-1', 1)
    expect((await readBoard(page)).slice(0, 9)).toBe(boardOf('1-1').solution.slice(0, 9))
  })
  for (const purpose of ['register', 'recover'] as const) test(`${purpose} checks the e-mail and returns to sign-in without a session`, async ({ page, allow, baseURL }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 320, height: 480 })
    const register = purpose === 'register', username = `u_${randomUUID().slice(0, 8)}`
    const email = `${username}@example.org`, code = '12345678', password = 'a new password for play'
    const sent: unknown[] = []
    allow(/400/)
    if (!register) {
      const origin = new URL(baseURL!).origin
      const post = (step: string, data: object) => page.request.post(`/api/account/${step}`, { headers: { Origin: origin }, data })
      expect((await post('start', { email, purpose: 'register', turnstileToken: 'ok' })).status()).toBe(202)
      expect((await post('finish', { email, purpose: 'register', username, password: 'original password', code })).status()).toBe(200)
    }
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.pathname.startsWith('/api/account/')) sent.push([url.origin === new URL(page.url()).origin, request.method(), url.pathname, request.postDataJSON()])
    })
    await open(page, '/')
    const sheet = page.getByRole('dialog'), submit = sheet.locator('button[type=submit]'), secret = sheet.locator('input[name=password]')
    await secret.fill('not the new password')
    await sheet.getByRole('button', { name: register ? 'Create account' : 'Forgot password?' }).click()
    await sheet.getByLabel('E-mail', { exact: true }).fill(email)
    await submit.click()
    const field = sheet.getByLabel('E-mail code')
    await expect(field).toHaveAttribute('autocomplete', 'one-time-code')
    await expect(secret).toHaveValue('')
    await field.fill('11111111')
    if (register) {
      const user = sheet.getByLabel('User name', { exact: true })
      await user.fill('Bad Name')
      await submit.click()
      await expect(user).toHaveAttribute('aria-invalid', 'true')
      await user.fill(username)
    } else await expect(sheet.locator('input[name=username]')).toHaveCount(0)
    await secret.fill(password)
    await submit.click()
    await expect(sheet.getByRole('alert')).toContainText('Check the code')
    await field.fill(code)
    await submit.click()
    await expect(sheet).toHaveAccessibleName('Sign in')
    await expect(sheet.locator('input[name=username]')).toHaveValue(register ? username : email)
    await expect(secret).toHaveValue('')
    await expect(secret).toHaveAttribute('type', 'password')
    const details = { email, purpose, password, ...(register && { username }) }
    expect(sent).toEqual([
      [true, 'POST', '/api/account/start', { email, purpose, turnstileToken: 'ok' }],
      [true, 'POST', '/api/account/finish', { ...details, code: '11111111' }],
      [true, 'POST', '/api/account/finish', { ...details, code }],
    ])
  })
  test('is asked by a board that is opened by hand as well', async ({ page }) => {
    await open(page, '/')
    await page.keyboard.press('Escape')
    await open(page, `/open#${boardOf('3-6').givens}`)
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(page.getByRole('dialog').locator('input[name=username]')).toBeVisible()
  })
})

test('what was played here before there was an account goes into it', async ({ page, device }) => {
  const player = newPlayer()
  await page.addInitScript(() => {
    if (localStorage.getItem('ag-sudoku:v1:who')) return
    const records = [{ stage: '1-1', first: Date.now() - 60_000, best: 400_000, clean: true, plays: 1, hints: 0 }]
    localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records, games: [], settings: null }))
  })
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
  await expect(page.locator('.ranking-list > [data-me]')).toContainText(/Test Player\s+level\s1/)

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

test('the key after the name leads on to the password and scolds nobody, and the eye leaves the hand on the keyboard', async ({ page, isMobile }) => {
  await open(page, '/')
  await account(page).then(line => line.click())
  const sheet = page.getByRole('dialog'), name = sheet.locator('input[name=username]'), secret = sheet.locator('input[name=password]'), alert = sheet.getByRole('alert'), player = newPlayer()
  await name.fill(player)
  await name.press('Enter')
  await expect(secret).toBeFocused()
  await expect(alert).toBeEmpty()
  await expect(sheet.locator('[data-wrong]')).toHaveCount(0)
  await page.keyboard.type('password')
  const eye = sheet.locator('.sign-in-secret > button')
  for (const kind of ['text', 'password']) {
    await (isMobile ? eye.tap() : eye.click())
    await expect(secret).toHaveAttribute('type', kind)
    await expect(secret).toBeFocused()
    await page.keyboard.type('!')
  }
  await expect(secret).toHaveValue('password!!')
  // Whoever has written no password, or no name, and wants to go in, is told so.
  await secret.fill('')
  await secret.press('Enter')
  await expect(alert).toHaveText('Please enter your password.')
  await name.fill('')
  await name.press('Enter')
  await expect(alert).toHaveText('Please enter your user name or e-mail.')
  await expect(name).toBeFocused()
  // From the name one can go in as well, once both are there.
  await name.fill(player)
  await secret.fill(`password of ${player}`)
  await name.press('Enter')
  await expect(sheet).toHaveCount(0)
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

test.describe('what cannot be undone', () => {
  test.use({ who: 'guest' })
  test('two quick presses on the line that deletes everything only ask', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // a sheet stands at once
    await page.addInitScript(() => {
      if (sessionStorage.getItem('kept')) return
      sessionStorage.setItem('kept', '1')
      localStorage.setItem('ag-sudoku:v1:guest', JSON.stringify({ records: [1, 2, 3].map(n => ({ stage: `1-${n}`, first: 1, best: 300_000, clean: true, plays: 1 })), games: [], settings: null }))
    })
    await page.clock.install()
    await open(page, '/')
    const records = () => page.evaluate(() => (JSON.parse(localStorage.getItem('ag-sudoku:v1:guest') ?? '{}') as { records?: object[] }).records?.length ?? 0)
    const last = page.locator('dialog button.sheet-line').last(), red = page.locator('dialog .sheet-foot > [data-crit]')
    const ask = async () => { await page.locator('.top-marks button').click(); await page.locator('[data-level=data]').click(); await expect(last).toHaveText('Delete my data') }
    // The question comes up over the line. Where the two cover each other, a finger meets first the one and then the other.
    await ask()
    const line = (await last.boundingBox())!
    await last.click({ position: { x: 20, y: 20 } })
    const button = (await red.boundingBox())!, x = Math.max(line.x, button.x) + 30, y = (Math.max(line.y, button.y) + Math.min(line.y + line.height, button.y + button.height)) / 2
    test.skip(y <= button.y || x >= line.x + line.width, 'the button does not come up over the line here')
    await page.keyboard.press('Escape')
    /** Two presses in one place, so many ms apart however busy the computer is: the clock of the page stands still, and the question has come up in between. */
    const twice = async (wait: number) => {
      await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000)
      await page.mouse.click(x, y)
      await expect(red).toBeVisible()
      await page.clock.runFor(wait)
      await page.mouse.click(x, y)
      await page.clock.resume()
      await page.waitForTimeout(100)
    }
    for (const wait of [0, 120, 300, 450]) {
      await ask()
      await twice(wait)
      await expect(red, `after ${wait} ms`).toBeVisible()
      expect(await records(), `after ${wait} ms`).toBe(3)
      await page.keyboard.press('Escape')
    }
    // Whoever has read the question deletes with one press.
    await ask()
    await twice(600)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await records()).toBe(0)
  })
})

test('whoever signs in without a name is asked for one, may put it off, and stands in the ranking under it', async ({ page, device }) => {
  const player = nameless(), sheet = page.getByRole('dialog'), field = page.locator('#ranking-name'), act = page.locator('.ranking-act')
  await open(page, '/')
  await signIn(page, player)
  await expect(field).toBeVisible()
  // The name for signing in is private, so it is not offered.
  await expect(field).toHaveValue(''); await expect(sheet).not.toContainText(player)
  await sheet.locator('.sheet-foot > button').first().click()
  await expect(sheet).toHaveCount(0)
  // Not again in this visit, but the ranking has a way to it. Settings say what the others read.
  await open(page, '/ranking')
  await page.waitForTimeout(600)
  await expect(sheet).toHaveCount(0)
  await page.locator('.top-marks button').click()
  await page.locator('[data-level=ranking]').click()
  await expect(page.locator('.ranking-name input')).toBeEnabled()
  await expect(page.locator('.ranking-name input')).toHaveAttribute('placeholder', 'Player')
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  // The next visit asks. Over a board it waits until he has left it.
  await page.evaluate(() => sessionStorage.removeItem('ag-sudoku:invited'))
  await open(page, '/play/1-1')
  await page.waitForTimeout(600)
  await expect(sheet).toHaveCount(0)
  await page.evaluate(() => history.back())
  await expect(field).toBeVisible()
  await sheet.locator('.sheet-foot > [data-ink]').click()
  await expect(sheet.locator('.message')).toHaveText('Please enter a name.'); await expect(field).toBeFocused()
  await field.fill('  Kestrel  ')
  await page.keyboard.press('Enter')
  await expect(sheet).toHaveCount(0)
  await open(page, '/ranking')
  await expect(page.locator('.ranking-list')).toBeVisible()
  await expect(act).not.toHaveText('Add your name')
  expect(await page.evaluate(async () => { const { rows, mine } = await (await fetch('/api/ranking?span=all')).json(); return [mine, rows.find((row: { me: boolean }) => row.me).name] })).toEqual([{ shown: true, name: 'Kestrel' }, 'Kestrel'])

  // On another device nobody asks him any more.
  const other = await (await device()).newPage()
  await open(other, '/')
  await signIn(other, player)
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await other.waitForTimeout(600)
  await expect(other.getByRole('dialog')).toHaveCount(0)
})

test('whoever does not want to be seen leaves the ranking there, and needs no name', async ({ page }) => {
  await open(page, '/')
  await signIn(page, nameless())
  const sheet = page.getByRole('dialog')
  await expect(page.locator('#ranking-name')).toBeVisible()
  await sheet.getByRole('switch').click()
  await expect(page.locator('#ranking-name')).toBeDisabled()
  await sheet.locator('.sheet-foot > [data-ink]').click()
  await expect(sheet).toHaveCount(0)
  expect(await page.evaluate(async () => (await (await fetch('/api/ranking?span=all')).json()).mine)).toEqual({ shown: false, name: null })
  await page.evaluate(() => sessionStorage.removeItem('ag-sudoku:invited'))
  await page.reload()
  await page.waitForTimeout(800)
  await expect(sheet).toHaveCount(0)
})
