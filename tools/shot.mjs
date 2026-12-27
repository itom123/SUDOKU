// node tools/shot.mjs <url> <out.png> [width] [height] [dark] [script]: one picture of a page.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
const [url, out, width = 1440, height = 900, dark = '', script = ''] = process.argv.slice(2)
const root = `${process.env.LOCALAPPDATA}/ms-playwright`
const dir = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort().at(-1)
const inner = fs.readdirSync(`${root}/${dir}`).find(d => d.startsWith('chrome-'))
const browser = await chromium.launch({ executablePath: `${root}/${dir}/${inner}/chrome.exe` })
const page = await browser.newPage({ viewport: { width: +width, height: +height }, colorScheme: dark === 'dark' ? 'dark' : 'light', deviceScaleFactor: 1, reducedMotion: 'reduce' })
page.on('console', m => m.type() === 'error' && console.log('console:', m.text()))
page.on('pageerror', e => console.log('error:', e.message))
await page.goto(url, { waitUntil: 'networkidle' })
if (script) await page.evaluate(script)
await page.waitForTimeout(300)
await page.screenshot({ path: out, fullPage: true })
await browser.close()
