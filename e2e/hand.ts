import type { Page } from '@playwright/test'

/** A finger has a number of its own where more than one plays; else they are counted. */
type Point = readonly [x: number, y: number, id?: number]
/** The hand of a player on a phone. The browser makes the gestures itself out of these touches, as it does on a real one. Only Chromium lets a test do that. */
export async function handOn(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Point[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id], i) => ({ x, y, id: id ?? i })) })
  /** Two fingers side by side change their distance from the middle. */
  async function two(x: number, y: number, from: number, to: number) {
    await touch('touchStart', [x - from, y], [x + from, y])
    for (let i = 1; i <= 10; i++) { const far = from + (to - from) * i / 10; await touch('touchMove', [x - far, y], [x + far, y]) }
    await touch('touchEnd')
    await page.waitForTimeout(150)
  }
  return {
    touch,
    async tap(...at: Point) { await touch('touchStart', at); await touch('touchEnd') },
    two,
    /** Two fingers go apart, to six times their distance. */
    spread: (x: number, y: number) => two(x, y, 20, 120),
    /** One finger pulls, comes to rest and lifts. */
    async pull(x: number, y: number, dx: number, dy: number) {
      await touch('touchStart', [x, y])
      for (let i = 1; i <= 12; i++) { await touch('touchMove', [x + dx * i / 12, y + dy * i / 12]); await page.waitForTimeout(10) }
      await page.waitForTimeout(80)
      await touch('touchEnd')
      await page.waitForTimeout(250)
    },
    /** A finger rests. The browser takes it from a mouse that is held, and answers for that only when it is let go; so nobody waits for the answer. */
    async rest(x: number, y: number, ms = 1000) {
      await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' })
      const mouse = (type: 'mousePressed' | 'mouseReleased') => void cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }).catch(() => { /* the page has gone */ })
      mouse('mousePressed')
      await page.waitForTimeout(ms)
      mouse('mouseReleased')
      await page.waitForTimeout(100)
      await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false })
    },
    /** The phone is turned. Playwright's own way resizes the window of the browser as well, and nobody can do that in full screen. */
    async turn(width: number, height: number) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 3, mobile: true })
      await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    },
    /** What the phone takes away at its edges: the bar below, the camera at the side. */
    async bars({ top = 0, bottom = 0, left = 0, right = 0 }) {
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, topMax: top, bottom, bottomMax: bottom, left, leftMax: left, right, rightMax: right } })
    },
  }
}
