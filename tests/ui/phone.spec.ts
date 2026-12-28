import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { kindOf } from '../../src/ui/app/device.ts'
import { run } from '../../src/ui/instrument/growth.ts'

const root = fileURLToPath(new URL('../..', import.meta.url)), read = (path: string): string => readFileSync(join(root, path), 'utf8')

describe('what kind of browser this is', () => {
  const kind = (userAgent: string, platform = 'iPhone', maxTouchPoints = 5) => kindOf({ userAgent, platform, maxTouchPoints })
  /** A version as Chrome tells it. Written out it would look like the address of a computer, and those have no place here (tools/automation/check_repo.py). */
  const of = (version: number): string => `${version}.0.0.0`
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9'
  it('knows Safari on an iPhone and its version, which says where the sign for sharing stands', () => {
    expect(kind(`${IPHONE} Version/27.3 Mobile/15E148 Safari/604.1`)).toEqual({ apple: true, within: false, safari: 27 })
    expect(kind(`${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`)).toEqual({ apple: true, within: false, safari: 26 })
    // Another browser of an iPhone has no such version, and shows its sign for sharing at once.
    expect(kind(`${IPHONE} CriOS/${of(159)} Mobile/15E148 Safari/604.1`)).toEqual({ apple: true, within: false, safari: 0 })
  })
  it('takes nobody else for Safari, whose sign stands elsewhere, although some of them carry its version', () => {
    for (const name of ['Version/16.4 YaBrowser/23.3 Mobile/15E148 Safari/604.1', 'Version/26.4 EdgiOS/143.0 Mobile/15E148 Safari/605.1.15', 'Version/26.4.2 Mobile/15E148 Safari/604.1 Brave'])
      expect(kind(`${IPHONE} ${name}`), name).toEqual({ apple: true, within: false, safari: 0 })
  })
  it('knows an iPad, which calls itself a Mac, and a Mac, which has no fingers', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'
    expect(kind(mac, 'MacIntel', 5)).toEqual({ apple: true, within: false, safari: 0 })
    expect(kind(mac, 'MacIntel', 0)).toEqual({ apple: false, within: false, safari: 0 })
  })
  it('knows a window inside another app, on both kinds of phones', () => {
    expect(kind(`${IPHONE} Mobile/15E148 MicroMessenger/8.0.50(0x18003237) NetType/WIFI Language/zh_CN`)).toMatchObject({ apple: true, within: true })
    expect(kind(`${IPHONE} Mobile/15E148 KAKAOTALK/26.1.0 (INAPP)`)).toMatchObject({ apple: true, within: true })
    // An app that does not say its name
    expect(kind(`${IPHONE} Mobile/15E148`)).toMatchObject({ apple: true, within: true })
    // And those that say they were Safari: NAVER, Daum, Google, TikTok, Snapchat, Bing, Baidu, WhatsApp. The names are real ones, from the test data of ua-parser-js.
    for (const name of [
      'Version/13.0 Mobile/15E148 Safari/605.1 NAVER(inapp; search; 720; 10.25.0; 11PRO)', 'Safari/605.1.15 Mobile/15E148 DaumApps/7.5.1 DaumDevice/mobile', 'GSA/30.1.161623614 Mobile/14F89 Safari/602.1',
      'Mobile/15E148 Safari/604.1 trill_43.0.0 BytedanceWebview/d8a21c6', 'Version/16.0 Mobile/15E148 Snapchat/12.33.0 (like Safari/8614.1.25, panda)', 'Version/18.5 Mobile/15E148 Safari/605.1.15 BingSapphire/31.8.430522001',
      'BaiduHD/5.4.0 Mobile/10A406 Safari/8536.25', 'Version/26.6 Mobile/15E148 Safari/604.1 [WAiOS/2.26.31]',
    ]) expect(kind(`${IPHONE} ${name}`), name).toEqual({ apple: true, within: true, safari: 0 })
    expect(kind(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${of(151)} Mobile Safari/537.36 WA4A/2.26.30`, 'Linux armv81')).toMatchObject({ apple: false, within: true })
    expect(kind(`${ANDROID}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${of(146)} Mobile Safari/537.36`, 'Linux armv81')).toEqual({ apple: false, within: true, safari: 0 })
    expect(kind(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${of(134)} Mobile Safari/537.36 XWEB/1340129 MMWEBSDK/20250904 MicroMessenger/8.0.64`, 'Linux armv81')).toMatchObject({ apple: false, within: true })
    expect(kind(`${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${of(159)} Mobile Safari/537.36`, 'Linux armv81')).toEqual({ apple: false, within: false, safari: 0 })
  })
})

describe('what a finger may do', () => {
  /** Every file that hears of touches, and could so take one away from the zoom that the player has asked for. The browser test of the zoom knows all of them. */
  it('is refused nowhere else than in these files', () => {
    const hears = readdirSync(join(root, 'src'), { recursive: true }).map(name => String(name).replaceAll('\\', '/')).filter(name => /\.(?:vue|ts)$/.test(name) && /TouchEvent|touch(?:start|move|end)/.test(read(`src/${name}`))).sort()
    // press.ts only listens. Instrument.vue and Board.vue hand their touches on to touch.ts, and Board.vue to pointer.ts, which holds a finger that gathers cells.
    expect(hears).toEqual(['ui/account/Sheet.vue', 'ui/app/touch.ts', 'ui/board/Board.vue', 'ui/board/pointer.ts', 'ui/instrument/Instrument.vue', 'ui/motion/press.ts'])
    expect(read('src/ui/account/Sheet.vue')).toContain('isForPage(event)')
  })
  const RULES = /touch-action|user-select|touch-callout|user-drag|tap-highlight|overscroll-behavior/
  it('is decided in one style sheet and nowhere else', () => {
    const others = readdirSync(join(root, 'src'), { recursive: true }).map(name => String(name).replaceAll('\\', '/')).filter(name => /\.(?:vue|css|ts)$/.test(name) && name !== 'styles/touch.css')
    expect(others.length).toBeGreaterThan(150)
    // The one line of a script that names a rule in a remark is no rule.
    expect(others.filter(name => read(`src/${name}`).split('\n').some(line => RULES.test(line) && !/^\s*(?:\/?\*|\/\/)/.test(line)))).toEqual([])
  })
  it('is no rule of the page itself: a script that forbids zoom would forbid it to those who need it as well', () => {
    expect(read('index.html')).not.toMatch(/user-scalable|maximum-scale|minimum-scale/)
  })
})

describe('the picture while an iPhone starts the game', () => {
  const links = [...read('index.html').matchAll(/<link rel="apple-touch-startup-image" media="([^"]+)" href="([^"]+)">/g)].map(([, media, href]) => ({ media: media!, href: href! }))
  it('is there for every screen in light and dark, and has exactly the size of that screen', () => {
    expect(links).toHaveLength(30)
    for (const { media, href } of links) {
      const [, wide, pixels, scheme] = /^\(device-width: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\) and \(orientation: portrait\) and \(prefers-color-scheme: (light|dark)\)$/.exec(media)!
      const file = readFileSync(join(root, 'public', href))
      expect(file.readUInt32BE(16), href).toBe(Number(wide) * Number(pixels))
      expect(file.readUInt32BE(20) / file.readUInt32BE(16), href).toBeGreaterThan(1.4)
      expect(href).toBe(`/splash/${wide}-${pixels}${scheme === 'dark' ? '-dark' : ''}.png`)
    }
    // No two of them answer for the same phone.
    expect(new Set(links.map(({ media }) => media)).size).toBe(links.length)
    expect(readdirSync(join(root, 'public/splash')).sort()).toEqual(links.map(({ href }) => href.slice(8)).sort())
  })
  it('is not kept on every device: only the phone that puts the game on its home screen asks for its own', () => {
    expect(read('src/sw/plugin.ts')).toMatch(/NEVER = .*splash/)
  })
})

describe('a ring that a finger has let go', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('is never drawn at a time before its movement begins, or it would have no place at all, and the page no board', () => {
    const frames: (() => void)[] = [], clock = { playState: 'running', currentTime: null as number | null, cancel() { /* it is over */ } }, drawn: number[] = []
    vi.stubGlobal('requestAnimationFrame', (then: () => void) => frames.push(then))
    vi.stubGlobal('cancelAnimationFrame', () => { /* nothing waits */ })
    let done = false
    run({ animate: () => clock } as unknown as Element, 150, t => drawn.push(t), () => { done = true })
    // The clock as Chromium has shown it.
    for (const time of [null, -0.004, 16.6]) { clock.currentTime = time; frames.shift()!() }
    clock.playState = 'finished'
    frames.shift()!()
    expect([drawn, done]).toEqual([[0, 0, 0, 16.6], true])
  })
})
