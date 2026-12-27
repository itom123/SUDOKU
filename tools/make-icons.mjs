// node tools/make-icons.mjs   draws the icons from the official mark and the share picture from tools/share/.
import { chromium } from '@playwright/test'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { AG_MARK_A, AG_MARK_G, AG_MARK_HEIGHT, AG_MARK_WIDTH } from '../src/ui/brand/agMark.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const kept = `${process.env.LOCALAPPDATA}/ms-playwright`
const newest = process.platform === 'win32' && fs.readdirSync(kept).filter(name => /^chromium-\d+$/.test(name)).sort().at(-1)
const browser = await chromium.launch(newest ? { executablePath: `${kept}/${newest}/chrome-win64/chrome.exe` } : {})

/** `share` is the width of the mark in its square. Phones cut a maskable icon to a circle of four fifths; the mark stays inside. */
async function icon(name, size, share, ground, ink) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  const width = size * share, height = width * AG_MARK_HEIGHT / AG_MARK_WIDTH
  await page.setContent(`<body style="margin:0;background:${ground}"><svg viewBox="0 0 ${AG_MARK_WIDTH} ${AG_MARK_HEIGHT}" width="${width}" height="${height}" fill="${ink}"
    style="position:absolute;left:${(size - width) / 2}px;top:${(size - height) / 2}px"><path d="${AG_MARK_A}"/><path d="${AG_MARK_G}"/></svg>`)
  await page.screenshot({ path: `${root}public/${name}` })
  await page.close()
}
await icon('icon-192.png', 192, 0.78, '#000', '#fff')
await icon('icon-512.png', 512, 0.78, '#000', '#fff')
await icon('icon-maskable-512.png', 512, 0.62, '#000', '#fff')
await icon('apple-touch-icon.png', 180, 0.7, '#000', '#fff')

// A server of its own, with a store of its own: the one that a developer has open is not disturbed.
const store = fs.mkdtempSync(join(tmpdir(), 'share-'))
const server = await createServer({
  configFile: false, root, cacheDir: store, logLevel: 'error', plugins: [vue()], optimizeDeps: { entries: ['tools/share/index.html'] }, server: { port: 24680, hmr: false, watch: null },
})
await server.listen()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
page.on('pageerror', error => { console.error(error.message); process.exitCode = 1 })
await page.goto(`${server.resolvedUrls.local[0]}tools/share/`)
await page.locator('.board-figure').waitFor()
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: `${root}public/share.png` })
await browser.close()
await server.close()
fs.rmSync(store, { recursive: true, force: true })
for (const name of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'share.png']) console.log(name.padEnd(24), fs.statSync(`${root}public/${name}`).size)
