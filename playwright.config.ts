/**
 * Browser tests of the built game: `npm run build`, then `npx playwright test`. They build nothing themselves.
 * e2e/serve.ts serves ./dist with the real server code, a test library and an empty database.
 * E2E_DIST names another folder.
 */
import { existsSync, readdirSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'
import { freePort } from './e2e/port.ts'

/** Every worker reads this file again, and has to find the port that the first one chose. */
process.env.E2E_PORT ??= String(await freePort())
const port = Number(process.env.E2E_PORT), dist = process.env.E2E_DIST ?? 'dist'
if (!existsSync(`${dist}/index.html`)) throw new Error(`There is no game in ${dist}. Build it first: npm run build`)

/** The Chromium that is on this PC, which may be older than the one that this version of Playwright would load. */
function chromium(): string | undefined {
  const root = `${process.env.LOCALAPPDATA}/ms-playwright`
  const newest = existsSync(root) ? readdirSync(root).filter(name => /^chromium-\d+$/.test(name)).sort().at(-1) : undefined
  return newest && `${root}/${newest}/chrome-win64/chrome.exe`
}
const executablePath = chromium(), chrome = { browserName: 'chromium', launchOptions: executablePath ? { executablePath } : { args: ['--font-render-hinting=none'] } } as const
/** The visible part of an iPhone 15 and of most Android phones, with the bars of the browser showing. */
const phone = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } as const

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  forbidOnly: true,
  fullyParallel: true,
  workers: process.env.CI ? 4 : 2, // others work on the PC of the makers too
  timeout: 40_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, locale: 'en-GB', timezoneId: 'Europe/London', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'phone', use: { ...chrome, ...phone, userAgent: devices['Pixel 7'].userAgent } },
    { name: 'desktop', use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    { name: 'webkit-phone', use: { browserName: 'webkit', ...phone, userAgent: devices['iPhone 15'].userAgent } },
  ],
  webServer: {
    command: 'node e2e/serve.ts',
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
    timeout: 20_000,
    stderr: 'pipe',
  },
})
