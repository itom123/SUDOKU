// node tools/shot-ranking.mjs <out.png> <yesterday | day | week | all> [width] [height] [dark] [card]: the ranking page with invented players (src/ui/ranking/sample.ts).
import { chromium } from '@playwright/test'
import fs from 'node:fs'
const [out, span = 'all', width = 390, height = 844, dark = '', card = ''] = process.argv.slice(2)
const root = `${process.env.LOCALAPPDATA}/ms-playwright`, dir = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort().at(-1), inner = fs.readdirSync(`${root}/${dir}`).find(d => d.startsWith('chrome-'))
const browser = await chromium.launch({ executablePath: `${root}/${dir}/${inner}/chrome.exe` })
const page = await browser.newPage({ viewport: { width: +width, height: +height }, colorScheme: dark === 'dark' ? 'dark' : 'light', reducedMotion: 'reduce' })
page.on('pageerror', e => console.log('error:', e.message))
const base = 'http://localhost:5177', helper = await browser.newPage()
await helper.goto(`${base}/scratch/proto/index.html`)
const sample = (name, ...args) => helper.evaluate(async ([name, args]) => (await import('/src/ui/ranking/sample.ts'))[name](...args), [name, args])
const options = { players: 23, me: 5, reach: 0.8, now: Date.now() }
const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
await page.route('**/api/**', async route => {
  const url = new URL(route.request().url())
  if (url.pathname === '/api/me') return route.fulfill(json({ player: { id: 'me', username: 'me', displayName: 'You' } }))
  if (url.pathname === '/api/ranking') return route.fulfill(json(await sample('sampleRanking', url.searchParams.get('span'), { ...options, ...(url.searchParams.has('day') && { day: url.searchParams.get('day') }) })))
  if (url.pathname === '/api/player') return route.fulfill(json(await sample('sampleCard', url.searchParams.get('id'), options)))
  if (url.pathname === '/api/sync') return route.fulfill(json({ cursor: 1, records: [], games: [], conflicts: [] }))
  return route.fulfill(json({ ok: true }))
})
await page.goto(`${base}/ranking`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
if (span !== 'all') { await page.getByRole('radio').nth(['yesterday', 'day', 'week', 'all'].indexOf(span)).click().catch(e => console.log(e.message.slice(0, 200))); await page.waitForTimeout(700) }
if (card) { await page.locator('main li button, main li a, main [data-row]').nth(1).click({ timeout: 3000 }).catch(e => console.log('card', e.message.slice(0, 200))); await page.waitForTimeout(800) }
await page.screenshot({ path: out })
await browser.close()
