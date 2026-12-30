import { readFileSync } from 'node:fs'
import { FAMILIES, isLesson } from '../src/data/lessons.ts'
import { parse } from '../src/ui/app/router.ts'
import { expect, test } from './stand.ts'

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'files are the same in every browser')
const read = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url))
const sizeOf = (png: Buffer) => `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
/** The pictures in an .ico file: first a list of their lengths and places, then a PNG at each place. */
const inside = (name: string): Buffer[] => {
  const file = read(name)
  return Array.from({ length: file.readUInt16LE(4) }, (_, index) => { const line = 6 + 16 * index, from = file.readUInt32LE(line + 12); return file.subarray(from, from + file.readUInt32LE(line + 8)) })
}

test('the sitemap names every page that anyone can read', () => {
  const paths = [...read('sitemap.xml').toString().matchAll(/<loc>https:\/\/sudoku\.a-v-a-n-t-g-a-r-d-e\.com(\/[^<]*)<\/loc>/g)].map(match => match[1]!)
  expect(new Set(paths).size).toBe(paths.length)
  expect(paths.filter(path => parse(path).page === 'missing')).toEqual([])
  const lessons = paths.filter(path => path.startsWith('/lessons/')).map(path => path.slice(9))
  expect(lessons.filter(id => !isLesson(id))).toEqual([])
  expect(FAMILIES.flatMap(family => [...family.lessons]).filter(id => !lessons.includes(id))).toEqual([])
  for (let level = 1; level <= 12; level++) expect(paths).toContain(`/level/${level}`)
})

test('the icons have the sizes that the manifest names, and its shortcuts lead to pages', () => {
  interface Icon { src: string; sizes: string }
  const manifest = JSON.parse(read('manifest.webmanifest').toString()) as { icons: Icon[]; shortcuts: { url: string; icons: Icon[] }[] }
  for (const { src, sizes } of [...manifest.icons, ...manifest.shortcuts.flatMap(shortcut => shortcut.icons)]) {
    expect(sizeOf(read(src.slice(1))), src).toBe(sizes)
    // An installed game asks for its icon again only when the file has a new name. Under /icon-192.png it has the one of before.
    expect(src).toMatch(/^\/icon-overlap-/)
  }
  for (const { url } of manifest.shortcuts) expect(parse(url).page).not.toBe('missing')
  expect(sizeOf(read('apple-touch-icon.png'))).toBe('180x180')
  expect(sizeOf(read('share.png'))).toBe('1200x630')
})

test('a tab shows the day, and in the dark the night, with a picture for each of its sizes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/')
    const links = await page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel=icon]')].map(({ href, media, sizes, type }) => ({ file: new URL(href).pathname, fits: !media || matchMedia(media).matches, sizes: sizes.value, type })))
    // Chromium takes the last one whose media fits. Firefox and Safari look at no media: they get the drawing, or the last one of all.
    expect(links.filter(({ fits }) => fits).at(-1)!.file).toBe(colorScheme === 'dark' ? '/favicon-dark.ico' : '/favicon.ico')
    expect(links.at(-1)!.file).toBe('/favicon.ico')
    expect(links.filter(({ type }) => type === 'image/svg+xml').map(({ file }) => file)).toEqual(['/favicon.svg'])
    for (const { file, sizes } of links) if (file.endsWith('.ico')) expect(inside(file.slice(1)).map(sizeOf).join(' '), file).toBe(sizes)
  }
})

test('every icon has the colours of the board, 0.618 of it is painted, and no phone cuts a digit', async ({ page }) => {
  type Scheme = 'light' | 'dark'
  const pictures: { name: string; png: Buffer; scheme: Scheme }[] = [
    ...['apple-touch-icon.png', 'icon-overlap-192.png', 'icon-overlap-512.png', 'icon-overlap-maskable-512.png'].map(name => ({ name, png: read(name), scheme: 'light' as const })),
    ...inside('favicon.ico').map(png => ({ name: `favicon.ico ${sizeOf(png)}`, png, scheme: 'light' as const })),
    ...inside('favicon-dark.ico').map(png => ({ name: `favicon-dark.ico ${sizeOf(png)}`, png, scheme: 'dark' as const })),
  ]
  // The drawing turns to the night by itself, and has digits of its own for a small tab.
  for (const scheme of ['light', 'dark'] as const) for (const side of [16, 64]) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: side, height: side })
    await page.goto('/favicon.svg')
    pictures.push({ name: `favicon.svg ${side} ${scheme}`, png: await page.screenshot(), scheme })
  }
  const board = {} as Record<Scheme, { paper: string; ink: string; own: string }>
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/')
    board[scheme] = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement), easel = new OffscreenCanvas(1, 1).getContext('2d')!
      const read = (name: string) => { easel.fillStyle = style.getPropertyValue(name); return easel.fillStyle } // as #rrggbb, however it is written
      return { paper: read('--ag-paper'), ink: read('--ag-ink'), own: read('--ag-own') }
    })
  }
  expect(board.light.own).not.toBe(board.dark.own)

  for (const { name, png, scheme } of pictures) {
    const { paper, ink, own } = board[scheme], other = board[scheme === 'light' ? 'dark' : 'light'].own
    const seen = await page.evaluate(async ([source, colours]) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const side = image.width, end = side - 1, middle = side / 2, canvas = new OffscreenCanvas(side, side).getContext('2d')!
      canvas.drawImage(image, 0, 0)
      const { data } = canvas.getImageData(0, 0, side, side), rgb = colours.map(colour => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)))
      const pixel = (x: number, y: number) => [...data.subarray(4 * (y * side + x), 4 * (y * side + x) + 3)], hex = (x: number, y: number) => `#${pixel(x, y).map(value => value.toString(16).padStart(2, '0')).join('')}`
      let painted = 0, reach = 0
      for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
        // At an edge two colours mix. Such a pixel counts for the one that it is nearer to.
        const far = rgb.map(colour => Math.hypot(...pixel(x, y).map((value, at) => value - colour[at]!)))
        if (far.indexOf(Math.min(...far)) > 0) painted++
        const ground = x < middle && y < middle ? hex(0, 0) : x >= middle && y >= middle ? hex(end, end) : null
        if (ground && hex(x, y) !== ground) reach = Math.max(reach, Math.hypot(x + 0.5 - middle, y + 0.5 - middle) / side)
      }
      return { points: [hex(0, 0), hex(end, 0), hex(0, end), hex(end, end), hex(middle, middle)], painted: painted / side ** 2, reach }
    }, [`data:image/png;base64,${png.toString('base64')}`, [paper, ink, own, other]] as const)
    // The four corners and the shared piece. After a change of --ag-own: the same in tools/icon.ts, then `node tools/make-icons.mjs`.
    expect(seen.points, name).toEqual([own, paper, paper, ink, other])
    expect(Math.abs(seen.painted - 0.618), `${name}: ${seen.painted} is painted`).toBeLessThan(0.02)
    if (name.includes('maskable')) expect(seen.reach, 'a phone may cut everything outside of 0.4').toBeLessThanOrEqual(0.4)
  }
})

test('a phone can install the game', async ({ page }) => {
  await page.goto('/')
  const cdp = await page.context().newCDPSession(page)
  expect((await cdp.send('Page.getAppManifest')).errors).toEqual([])
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  expect(installabilityErrors.map(error => error.errorId).filter(id => id !== 'in-incognito')).toEqual([])
})

test('a file that is gone is not kept as something else', async ({ request }) => {
  // While a release goes online, a browser may ask for a file that this server does not have. When it gets the page
  // instead and may keep it for a year, the game stays broken there. The page itself is always asked for anew.
  for (const path of ['/assets/index-gone1234.js', '/fonts/gone.woff2']) {
    const answer = await request.get(path)
    if (answer.status() !== 404) expect(answer.headers()['cache-control'] ?? '', path).not.toMatch(/immutable|max-age=[1-9]/)
  }
})
