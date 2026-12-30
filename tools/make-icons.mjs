// node tools/make-icons.mjs   draws the icons from tools/icon.ts, the launch pictures for iPhones from the official mark, and the share picture from tools/share/.
import { chromium } from '@playwright/test'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { createServer } from 'vite'
import { AG_MARK_A, AG_MARK_G, AG_MARK_HEIGHT, AG_MARK_WIDTH } from '../src/ui/brand/agMark.ts'
import { drawing, icon, MASKABLE, TAB_SIZES } from './icon.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const kept = `${process.env.LOCALAPPDATA}/ms-playwright`
const newest = process.platform === 'win32' && fs.readdirSync(kept).filter(name => /^chromium-\d+$/.test(name)).sort().at(-1)
const browser = await chromium.launch(newest ? { executablePath: `${kept}/${newest}/chrome-win64/chrome.exe` } : {})

async function photo(size, options) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<body style="margin:0">${icon(size, options)}`)
  const picture = await page.screenshot()
  await page.close()
  return picture
}
/** One file with a picture for each size of a tab. Of single files Chromium would take the one of 32 pixels everywhere, and shrink it. */
async function tab(options) {
  const pictures = [], list = Buffer.alloc(6 + 16 * TAB_SIZES.length)
  list.writeUInt16LE(1, 2); list.writeUInt16LE(TAB_SIZES.length, 4)
  let at = list.length
  for (const [index, size] of TAB_SIZES.entries()) {
    const picture = await photo(size, options), line = list.subarray(6 + 16 * index)
    line[0] = size; line[1] = size; line.writeUInt16LE(1, 4); line.writeUInt16LE(32, 6); line.writeUInt32LE(picture.length, 8); line.writeUInt32LE(at, 12)
    pictures.push(picture); at += picture.length
  }
  return Buffer.concat([list, ...pictures])
}
// An installed game asks for its icon again only when the file has a new name, so a new drawing for the home screen needs one (docs/DESIGN.md).
const icons = {
  'favicon.svg': drawing(), 'favicon.ico': await tab(), 'favicon-dark.ico': await tab({ night: true }),
  'apple-touch-icon.png': await photo(180), 'icon-overlap-192.png': await photo(192), 'icon-overlap-512.png': await photo(512), 'icon-overlap-maskable-512.png': await photo(512, { share: MASKABLE }),
}
for (const [name, content] of Object.entries(icons)) fs.writeFileSync(`${root}public/${name}`, content)

/**
 * What an iPhone shows while the game starts from its icon: the first picture of the page (src/ui/app/First.vue) at the same place, so
 * that nothing jumps. Points across and down, pixels to a point, and the height of the status bar, under which the page begins. A
 * phone finds its picture by the width and the pixels alone, because version 27 of iOS asks with a wrong height (WebKit 326500). It
 * takes no picture that a script has made (WebKit 280262), so they are files. The last two are the outer and the inner screen of the Duo.
 */
const PHONES = [
  [320, 568, 2, 20], [320, 693, 3, 47], [375, 667, 2, 20], [375, 812, 3, 50], [390, 844, 3, 47], [393, 852, 3, 59], [402, 874, 3, 62], [414, 896, 2, 48],
  [414, 896, 3, 44], [420, 912, 3, 68], [428, 926, 3, 47], [430, 932, 3, 59], [440, 956, 3, 62], [466, 678, 3, 59], [626, 890, 3, 82],
]
/** Sixteen greys are enough for the edge of a circle, and make half a file. */
function png(width, height, grey) {
  const wide = 1 + Math.ceil(width / 2), rows = Buffer.alloc(wide * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rows[y * wide + 1 + (x >> 1)] |= Math.round(grey[y * width + x] / 17) << (x % 2 ? 0 : 4)
  const chunk = (name, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length); out.write(name, 4); data.copy(out, 8); out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + data.length)), 8 + data.length); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head[8] = 4
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
fs.rmSync(`${root}public/splash`, { recursive: true, force: true })
fs.mkdirSync(`${root}public/splash`)
const easel = await browser.newPage(), links = []
for (const [w, h, pixels, bar] of PHONES) for (const dark of [false, true]) {
  const drawn = await easel.evaluate(({ w, h, pixels, bar, dark, paths, wide, high }) => {
    const canvas = new OffscreenCanvas(w * pixels, h * pixels), g = canvas.getContext('2d'), [paper, ink, wall] = dark ? ['#000', '#fff', '#2e2e2e'] : ['#fff', '#000', '#d1d1d1']
    g.scale(pixels, pixels)
    g.fillStyle = paper; g.fillRect(0, 0, w, h)
    // The hub and the line of the ring, as Instrument.vue places them
    const s = Math.min(w / 390, (h - bar - 60) * 0.43 / 300, 1.9), round = r => { g.beginPath(); g.arc(w / 2, h + 56 * s, r, 0, 7) }
    round(246 * s - 0.5); g.strokeStyle = wall; g.lineWidth = 1; g.stroke()
    round(204 * s); g.fillStyle = ink; g.fill()
    // The mark, 46 wide with the air round it
    const k = 46 / (wide + 24)
    g.translate(w / 2 - wide * k / 2, bar + 32 - high * k / 2); g.scale(k, k)
    for (const path of paths) g.fill(new Path2D(path))
    const { data } = g.getImageData(0, 0, canvas.width, canvas.height), grey = new Uint8Array(data.length / 4)
    for (let i = 0; i < grey.length; i++) grey[i] = data[4 * i]
    let text = ''
    for (let i = 0; i < grey.length; i += 32768) text += String.fromCharCode(...grey.subarray(i, i + 32768))
    return btoa(text)
  }, { w, h, pixels, bar, dark, paths: [AG_MARK_A, AG_MARK_G], wide: AG_MARK_WIDTH, high: AG_MARK_HEIGHT })
  const name = `splash/${w}-${pixels}${dark ? '-dark' : ''}.png`
  fs.writeFileSync(`${root}public/${name}`, png(w * pixels, h * pixels, Buffer.from(drawn, 'base64')))
  links.push(`    <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (-webkit-device-pixel-ratio: ${pixels}) and (orientation: portrait) and (prefers-color-scheme: ${dark ? 'dark' : 'light'})" href="/${name}">`)
}
await easel.close()
/** The list stands in the page itself: a phone reads it without any script. */
const FROM = '    <!-- What an iPhone shows while the game starts from its icon. tools/make-icons.mjs draws and lists it. -->\n', TO = '    <!-- So far. -->\n', page0 = fs.readFileSync(`${root}index.html`, 'utf8'), at = page0.indexOf(FROM), end = page0.indexOf(TO)
if (at < 0 || end < at) throw new Error('index.html has no place for the launch pictures')
fs.writeFileSync(`${root}index.html`, page0.slice(0, at) + FROM + links.join('\n') + '\n' + page0.slice(end))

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
for (const name of [...Object.keys(icons), 'share.png']) console.log(name.padEnd(24), fs.statSync(`${root}public/${name}`).size)
