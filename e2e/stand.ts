import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test as base, expect, type Browser, type BrowserContext, type BrowserContextOptions, type Locator, type Page } from '@playwright/test'
import { decode, encode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import type { Locale } from '../src/i18n/area.ts'

export { expect }
/** The name of a player whom nobody else has; e2e/serve.ts lets him in. */
export const newPlayer = (): string => `player-${randomUUID()}`
/** And one who has no display name. */
export const nameless = (): string => `player-nameless-${randomUUID().slice(0, 8)}`

/** Errors that the test expects. */
type Allow = (error: RegExp) => void
/**
 * Who opens the game. `guest`: nobody is signed in, and the tab has asked for it already. `stranger`: the same, and it has not.
 * `player`: he has signed in before, and the server does not answer, so that he plays with what lies in this browser alone.
 */
type Who = 'guest' | 'stranger' | 'player'
/** The one that `player` stands for. */
export const PLAYER = { id: 'e2e', username: 'e2e', displayName: 'Test Player' }
/** Lets somebody in, from the next page on. Whoever opens another device with `device` is a stranger there until this is called. */
export async function letIn(context: BrowserContext, who: Who): Promise<void> {
  if (who !== 'stranger') await context.addInitScript(([who, player]) => {
    try {
      sessionStorage.setItem('ag-sudoku:asked', '1')
      if (who !== 'player') return
      if (!localStorage.getItem('ag-sudoku:v1:who')) localStorage.setItem('ag-sudoku:v1:who', JSON.stringify(player))
      const real = window.fetch
      window.fetch = (input, init) => (String(input instanceof Request ? input.url : input).startsWith('/api/') ? Promise.reject(new TypeError('No answer')) : real.call(window, input, init))
    } catch { /* an empty page has no storage */ }
  }, [who, PLAYER] as const)
}
export const test = base.extend<{ allow: Allow; who: Who; enter: void; device: (options?: BrowserContextOptions) => Promise<BrowserContext> }>({
  who: ['guest', { option: true }],
  enter: [async ({ context, who }, use) => { await letIn(context, who); await use() }, { auto: true }],
  /** No page may write an error to the console or throw one. This holds for every test, asked for or not. */
  allow: [async ({ context }, use) => {
    const errors = watch(context), allowed: RegExp[] = []
    await use(error => { allowed.push(error) })
    expect(errors.filter(error => !allowed.some(pattern => pattern.test(error))), 'errors in the console').toEqual([])
  }, { auto: true }],
  /** Another browser, on another computer. It has nothing of the first one. */
  device: async ({ browser, contextOptions }, use) => {
    const open: [BrowserContext, string[]][] = []
    await use(async options => { const context = await (browser as Browser).newContext({ ...contextOptions, ...options }); open.push([context, watch(context)]); return context })
    for (const [context, errors] of open) { expect(errors, 'errors in the console of the other device').toEqual([]); await context.close() }
  },
})
function watch(context: BrowserContext): string[] {
  const errors: string[] = []
  context.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`) })
  context.on('weberror', error => { const { name, message, stack } = error.error(); errors.push(`${name}: ${message} on ${error.page()?.url()}\n${stack ?? ''}`) })
  return errors
}
/** What a browser says when it has no network. */
export const NO_NETWORK = /ERR_INTERNET_DISCONNECTED|ERR_FAILED|internal error|Load failed|Failed to fetch|not connect/i

/** The game speaks this language from the next page on. */
export const speak = (context: BrowserContext, locale: Locale): Promise<unknown> =>
  context.addInitScript(kept => { if (!localStorage.getItem('ag-sudoku:locale')) localStorage.setItem('ag-sudoku:locale', kept) }, locale)

/** Opens a page and waits until it stands: its title is there, and its fonts are. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await expect(page.locator('main h1').first()).toBeAttached()
  await page.evaluate(async () => { await document.fonts.ready })
}

/** A page of the game is there, and it is not the one that says that something is missing or broken. */
export async function stands(page: Page): Promise<void> {
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('main.halt')).toHaveCount(0)
}

/** Signs in as a player does: in the sheet that has opened by itself, or through the settings. On localhost the sheet asks for no Turnstile. */
export async function signIn(page: Page, player: string, password = `password of ${player}`): Promise<void> {
  const sheet = page.getByRole('dialog')
  if (!await sheet.locator('input[name=username]').isVisible()) {
    await page.locator('.top-marks button').click()
    await page.locator('button.settings-account').click()
  }
  await sheet.locator('input[name=username]').fill(player)
  await sheet.locator('input[name=password]').fill(password)
  await sheet.locator('button[type=submit]').click()
}
/** The first line of the settings: the name of the player, or the way to sign in. */
export async function account(page: Page): Promise<Locator> {
  await page.locator('.top-marks button').click()
  return page.locator('.settings-account')
}
/** Waits until the server has taken in something about this board. Ask for it before the last move. */
export const synced = (page: Page, stage: string): Promise<unknown> =>
  page.waitForResponse(response => response.url().endsWith('/api/sync') && response.ok() && (response.request().postData() ?? '').includes(`"${stage}"`))

interface Board { side: number; givens: string; solution: string }
const campaign = JSON.parse(readFileSync(new URL('../src/data/boards/campaign.json', import.meta.url), 'utf8')) as { levels: { stages: { id: string; givens: string }[] }[] }
/** A board of the campaign with its solution, as signs from the top left to the bottom right. */
export function boardOf(stage: string): Board {
  const { givens } = campaign.levels.flatMap(level => level.stages).find(({ id }) => id === stage)!
  const { shape, grid } = decode(givens)!
  return { side: shape.n, givens, solution: encode(solverFor(shape)(grid).solution!) }
}
/** Writes the solution with the keyboard, row by row. `rows` stops early. Gives the number of signs that were written. */
export async function solve(page: Page, stage: string, rows = Infinity): Promise<number> {
  const { side, givens, solution } = boardOf(stage)
  let written = 0
  await expect(page.locator('[role=gridcell]').first()).toBeAttached()
  await page.locator('[role=gridcell]').first().focus()
  await page.keyboard.press('Control+Home') // the first cell is chosen, whatever was before
  for (let row = 0; row < Math.min(rows, side); row++) {
    if (row) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('Home') }
    for (let col = 0; col < side; col++) {
      if (col) await page.keyboard.press('ArrowRight')
      const cell = row * side + col
      if (givens[cell] === '.') { await page.keyboard.press(solution[cell]!.toLowerCase()); written++ }
    }
  }
  return written
}
/** What stands on the board, read from the names of its cells: a sign, or a dot for an empty cell. */
export const readBoard = (page: Page): Promise<string> =>
  page.locator('[role=gridcell]').evaluateAll(cells => cells.map(cell => /^[1-9A-F](?=$|[,，])/.exec(cell.getAttribute('aria-label') ?? '')?.[0] ?? '.').join(''))

/** What stands under the needle of the ring, in the words of a screen reader: "1-2, Lo Shu, Medium, in progress, 3:20". */
export const needle = (page: Page): Locator => page.getByRole('slider')

/** The service worker has everything and answers for this page. */
export const kept = (page: Page): Promise<void> => page.evaluate(async () => {
  const { serviceWorker } = navigator
  await serviceWorker.ready
  if (!serviceWorker.controller) await new Promise(done => serviceWorker.addEventListener('controllerchange', done, { once: true }))
})
