// node tools/audit.mjs [base url] [--gates centre,twins,space,edges,type,target,line,cover] [--sizes 390x844,1440x900] [--langs en,zh,ko]
//                      [--pages none | /,/daily] [--sheets all | none | settings,sign-in,...] [--states all | none | hint,ranking,...] [--theme light,dark] [--out file.json] [--pictures folder]
// The hard gates of docs/AUDIT.md (audit-gates.mjs has the measures). It opens every page at rest, measures, prints each fault once and
// ends with 1 when there is one. It changes nothing. What may stand outside a gate is written with its reason in audit-exceptions.json.
// Sheets: the settings from every page that has their mark, and the sign-in from there; every other sheet from one page. States: what shows
// only after an act, as a hint, or to somebody who has come far (audit-states.mjs), at the two sizes of the drawings. With --pages alone there
// are neither sheets nor states, and with --sheets alone no states. What needs a player who is signed in gets answers that are made up.
// A page with a date behind it, as /daily@2027-01-01, is looked at as it stands on that day, and without the sheets.
import { chromium, devices } from '@playwright/test'
import fs from 'node:fs'
import { decode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { newGame, write } from '../src/game/game.ts'
import { pack } from '../src/game/save.ts'
import { GATES as ALL_GATES, faultsIn } from './audit-gates.mjs'
import { STATES, build } from './audit-states.mjs'

const args = process.argv.slice(2)
const option = (name, value) => { const at = args.indexOf(`--${name}`); return at < 0 ? value : args[at + 1] }
const base = args[0]?.startsWith('http') ? args[0].replace(/\/$/, '') : 'http://localhost:5177'
/** The days are looked at on a first and on a second of a month as well: on the first the way to the last day not played stands beside the needle, and a number of one digit is the narrowest target. */
const PAGES = option('pages', '/,/level/3,/play/1-1,/daily,/daily@2027-01-01,/daily@2027-01-02,/daily/months,/lessons,/lessons/x-wing,/record,/ranking,/history,/about,/open,/certificate').split(',').filter(path => path !== 'none')
const SIZES = option('sizes', '320x568,390x844,768x1024,1280x800,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number))
const LANGS = option('langs', 'en,zh,ko').split(',')
const THEMES = option('theme', 'light').split(',')
/** The two windows of the drawings, a phone and a desktop: there the states are opened, and long pages looked at to their end. */
const DRAWN = args.includes('--sizes') ? SIZES : [[390, 844], [1440, 900]]

const PLAYER = { id: 'audit', username: 'mira', displayName: 'Mira Featherstone' }
const { shape, grid } = decode(JSON.parse(fs.readFileSync(new URL('../src/data/boards/campaign.json', import.meta.url), 'utf8')).levels[0].stages[0].givens)
const free = [...grid.keys()].filter(cell => !grid[cell]), { solution } = solverFor(shape)(grid), last = free.at(-1)
/** Board 1-1 with so many digits of the player's own in it, right or wrong. */
function copyOf(digits, elapsed, at, right = false) {
  const game = free.slice(0, digits).reduce((all, cell, i) => write(all, [cell], right ? solution[cell] : i % shape.n + 1), newGame({ stage: '1-1', shape, givens: grid, solution: new Uint8Array(shape.size) }))
  return { stage: '1-1', state: pack(game), elapsed, at }
}
const settings = page => page.click('.top-marks button'), deeper = level => async page => { await settings(page); await page.click(`[data-level=${level}]`) }
const leave = async page => { await settings(page); await page.click('.settings-act') }
/** Writes the last digit of a board that is nearly done. */
const finish = async page => { await page.locator(`[role=gridcell][data-cell="${last}"]`).click({ force: true }); await page.keyboard.press(String(solution[last])); await page.locator('.play-done').waitFor() }
const toIcon = async page => { await settings(page); await page.click('dialog button.sheet-line:not([data-level], .settings-account)'); await page.locator('.icon-step').first().waitFor() }
const FINGER = { hasTouch: true, isMobile: true }, IPHONE = { userAgent: devices['iPhone 15'].userAgent }, UPRIGHT = [[320, 568], [390, 844]]
/**
 * The ways to the sheets that are opened from one page. `player`: somebody is signed in. `other`: his account has another copy of a
 * board that he has here. `cut`: nothing that he has done reaches his account. `nearly`: he has done a board, and another one but for its
 * last digit. `guest`: a board was done here before anybody had signed in. `phone`: the browser, where it is not the one of a computer. `bare`: no sheet opens, the
 * page itself has something else to show. `sizes`: where this can be seen, if that is not everywhere. On its side such a page has two
 * columns, and the lines and the axis of these gates belong to one; e2e/phone.spec.ts looks at it there.
 */
const WAYS = {
  board: { go: deeper('board') },
  daily: { go: deeper('daily') },
  data: { go: deeper('data') },
  erase: { go: async page => { await deeper('data')(page); await page.locator('dialog button.sheet-line').last().click() } },
  account: { player: true, go: settings },
  ranking: { player: true, go: deeper('ranking') },
  'sign-out': { player: true, go: leave },
  'sign-out-loses': { player: true, cut: true, go: async page => { await leave(page); await page.locator('.sheet-foot > [data-crit]').waitFor() } },
  copies: { player: true, other: true, go: page => page.waitForSelector('dialog .copies') },
  wrong: { go: async page => { await settings(page); await page.click('button.settings-account'); await page.click('dialog button[type=submit]') } },
  keys: { path: '/play/1-1', player: true, go: async page => { await page.locator('[role=gridcell]').first().waitFor(); await page.keyboard.press('?') } },
  'day-keys': { path: '/daily', go: async page => { await page.locator('[role=slider]').first().waitFor(); await page.keyboard.press('?') } },
  closed: { path: '/level/3', go: page => page.locator('button.tile').first().click() },
  licence: { path: '/about', go: page => page.locator('.about-text li button').first().click() },
  // A finger has lines of its own in the settings, and an iPhone is shown how the game gets an icon.
  finger: { phone: FINGER, player: true, go: settings },
  'finger-board': { phone: FINGER, player: true, go: deeper('board') },
  icon: { phone: IPHONE, player: true, go: toIcon },
  'icon-behind': { phone: IPHONE, guest: true, go: toIcon },
  // On a phone the pause has the whole screen among its acts, and the finished board offers it, or asks before it begins the board anew.
  pause: { phone: FINGER, player: true, bare: true, sizes: UPRIGHT, path: '/play/1-1', go: async page => { await page.locator('.play-head-time').click(); await page.locator('.play-pause').waitFor() } },
  offer: { phone: FINGER, player: true, nearly: true, bare: true, sizes: UPRIGHT, path: '/play/1-1', go: async page => { await finish(page); await page.locator('.play-done-hear').waitFor() } },
  again: { phone: FINGER, player: true, nearly: true, bare: true, sizes: UPRIGHT, path: '/play/1-1', go: async page => { await finish(page); await page.locator('.play-done-top > button').nth(1).click(); await page.locator('.play-done-hear > button').nth(1).waitFor() } },
}
const wanted = option('sheets', args.includes('--pages') ? 'none' : 'all'), ALL = ['settings', 'sign-in', ...Object.keys(WAYS)]
const SHEETS = new Set(wanted === 'all' ? ALL : wanted === 'none' ? [] : wanted.split(','))
for (const name of SHEETS) if (!ALL.includes(name)) throw new Error(`there is no sheet ${name}: ${ALL.join(', ')}`)
async function serve(context, { player, other, cut, guest, nearly }) {
  const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }), now = Date.now()
  await context.route('**/api/**', route => {
    const url = new URL(route.request().url()), path = url.pathname.slice(5)
    if (path === 'me') return route.fulfill(json({ player: player ? PLAYER : null }))
    if (cut) return route.abort()
    if (path === 'sync') return route.fulfill(json({ cursor: 1, records: [], games: [], conflicts: other ? [{ ...copyOf(11, 754_000, now - 86_400_000), rev: 3 }] : [] }))
    return route.fulfill(json(path === 'ranking' ? { span: url.searchParams.get('span'), of: 0, rows: [], until: null, mine: { shown: true, name: null } } : { ok: true }))
  })
  const done = stage => [{ stage, first: now, best: 321_000, clean: true, plays: 1 }]
  if (player) await context.addInitScript(([who, records, games]) => {
    localStorage.setItem('ag-sudoku:v1:who', JSON.stringify(who))
    localStorage.setItem(`ag-sudoku:v1:p${who.id}`, JSON.stringify({ records, games, settings: null }))
    localStorage.removeItem('ag-sudoku:offered')
  }, [PLAYER, nearly ? done('1-2') : [], nearly ? [copyOf(free.length - 1, 321_000, now - 3_600_000, true)] : other || cut ? [copyOf(6, 321_000, now - 3_600_000)] : []])
  if (guest) await context.addInitScript(kept => { localStorage.setItem('ag-sudoku:v1:guest', kept) }, JSON.stringify({ records: done('1-1'), games: [], settings: null }))
}
const shown = option('states', args.includes('--pages') || args.includes('--sheets') ? 'none' : 'all'), SHOWN = shown === 'all' ? Object.keys(STATES) : shown === 'none' ? [] : shown.split(',')
for (const name of SHOWN) if (!STATES[name]) throw new Error(`there is no state ${name}: ${Object.keys(STATES).join(', ')}`)
const GATES = option('gates', ALL_GATES.join(',')).split(',')
for (const gate of GATES) if (!ALL_GATES.includes(gate)) throw new Error(`there is no gate ${gate}: ${ALL_GATES.join(', ')}`)
const exceptions = fs.existsSync('tools/audit-exceptions.json') ? JSON.parse(fs.readFileSync('tools/audit-exceptions.json', 'utf8')) : []
for (const e of exceptions) if (!e.gate || !e.selector || !e.reason) throw new Error('an exception needs a gate, a selector and a reason: ' + JSON.stringify(e))

function installed() {
  const root = `${process.env.LOCALAPPDATA}/ms-playwright`
  if (!process.env.LOCALAPPDATA || !fs.existsSync(root)) return undefined
  const dir = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort().at(-1)
  const inner = dir && fs.readdirSync(`${root}/${dir}`).find(d => d.startsWith('chrome-'))
  return inner && `${root}/${dir}/${inner}/chrome.exe`
}

const PICTURES = option('pictures', '')
// Left to itself, Chromium gives every sign on Linux a width in whole pixels, which nobody who plays sees. playwright.config.ts starts it in the same way.
const begin = performance.now(), browser = await chromium.launch({ executablePath: installed(), args: ['--font-render-hinting=none'] })
const faults = new Map()
let controls = 0, opened = 0
const all = [
  ...PAGES.map(page => { const [path, day] = page.split('@'); return { path, day, steps: [['', null], ...(!day && (SHEETS.has('settings') || SHEETS.has('sign-in')) ? [['settings', settings], ['sign-in', page => page.click('button.settings-account')]] : [])] } }),
  ...Object.entries(WAYS).filter(([name]) => SHEETS.has(name)).map(([name, way]) => ({ path: way.path ?? '/', world: way, steps: [[name, way.go]] })),
  ...SHOWN.map(name => ({ path: STATES[name].path, state: STATES[name], sizes: DRAWN, steps: Object.entries(STATES[name].steps) })),
]
const jobs = LANGS.flatMap(lang => THEMES.flatMap(theme => all.map(job => ({ ...job, lang, theme }))))
// Black paper changes no place and no size. So it is looked at once: in English, on a phone.
if (!args.includes('--theme') && !args.includes('--sizes') && LANGS.includes('en')) jobs.push(...all.map(job => ({ ...job, lang: 'en', theme: 'dark', sizes: DRAWN.slice(0, 1) })))
async function work() {
  // An empty page in a window of its own. In the same window it would lie over the one that is looked at, and Chrome takes its time over a page that is not in front.
  const lab = await (await browser.newContext()).newPage()
  for (let job; (job = jobs.shift());) {
    const { path, day, lang, theme, world, state, sizes = world?.sizes ?? SIZES, steps } = job, name = day ? `${path}@${day}` : path
    const context = await browser.newContext({ deviceScaleFactor: 4, reducedMotion: 'reduce', colorScheme: theme, viewport: { width: sizes[0][0], height: sizes[0][1] }, serviceWorkers: 'block', ...world?.phone })
    await context.addInitScript(l => { try { localStorage.setItem('ag-sudoku:locale', l) } catch { /* no storage */ } }, lang)
    // The development server loads a page anew when somebody saves a file. Not one that is being measured.
    await context.routeWebSocket(/.*/, () => {})
    if (day) await context.clock.setFixedTime(new Date(`${day}T12:00:00`))
    // The sign-in that opens by itself has its turn as a sheet. A board opens only for somebody who is signed in.
    await context.addInitScript(() => { try { sessionStorage.setItem('ag-sudoku:asked', '1') } catch { /* no storage */ } })
    if (world || path.startsWith('/play')) await serve(context, world ?? { player: true })
    const made = state && await build(context, state)
    const page = await context.newPage()
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const at = `${width}${lang === 'en' ? '' : ' ' + lang}${theme === 'light' ? '' : ' ' + theme}`
      const noteOn = where => ({ gate, where: what, what: fault }) => { const key = `${gate}|${where}|${what}|${fault}`, f = faults.get(key) ?? { gate, path: where, where: what, what: fault, at: [] }; if (!f.at.includes(at)) f.at.push(at); faults.set(key, f) }
      let here = name
      const round = async () => {
        here = name
        await page.goto(base + path, { waitUntil: 'load' })
        await page.locator('main').waitFor({ state: 'attached', timeout: 20_000 })
        await page.waitForLoadState('networkidle', { timeout: 20_000 })
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(200)
        for (const [step, go] of steps) {
          if (step) here = `${name} ${step}`
          if (go) {
            // A page with a line of its own has no marks, and so no way to the settings.
            if (!world && !state && !await page.locator('.top-marks button').count()) break
            if (await go(page, made, base) === false) continue
            if (!state && !world?.bare) await page.locator('dialog[open]').waitFor()
            await page.mouse.move(-9, -9)
            await page.waitForTimeout(120)
            opened++
          }
          if (step && !state && !SHEETS.has(step)) continue
          if (PICTURES) await page.screenshot({ path: `${PICTURES}/${[name.slice(1) || 'dial', step, `${width}x${height}`, lang, theme].filter(Boolean).join(' ').replace(/[/@]/g, '-')}.png` })
          const { faults: found, looked } = await faultsIn(page, lab, { width, except: exceptions, gates: GATES, further: DRAWN.some(([w]) => w === width) })
          controls += looked
          found.forEach(noteOn(here))
        }
      }
      // On a busy computer a page comes late, and once in many rounds the browser never says that its last request has ended. Then the round is gone once more. What is
      // not there at the second time either has no faults, and must never pass for that.
      await round().catch(round).catch(error => noteOn(here)({ gate: 'stands', where: 'page', what: `it did not come, and not at the second time either: ${error.message.split('\n')[0]}` }))
    }
    await context.close()
  }
}
await Promise.all(Array.from({ length: process.env.CI ? 4 : 2 }, work)) // others work on the PC of the makers too
await browser.close()

const list = [...faults.values()].sort((a, b) => a.gate.localeCompare(b.gate) || a.path.localeCompare(b.path) || b.at.length - a.at.length)
const out = option('out', '')
if (out) { fs.mkdirSync(out.replace(/[^/]*$/, '') || '.', { recursive: true }); fs.writeFileSync(out, JSON.stringify(list, null, 1)) }
for (const f of list) console.log(`${f.gate.padEnd(7)} ${f.path.padEnd(17)} ${f.where.slice(0, 66).padEnd(67)} ${f.what.slice(0, 160)}  @${f.at.length > 4 ? `${f.at.slice(0, 3).join(', ')} and ${f.at.length - 3} more` : f.at.join(', ')}`)
console.log(`${PAGES.length} pages, ${SIZES.length} sizes, ${LANGS.length} languages, ${opened} sheets and states opened, ${controls} controls looked at in ${Math.round((performance.now() - begin) / 1000)} s: ${list.length} faults` + (list.length ? ' (' + [...new Set(list.map(f => f.gate))].map(g => `${g} ${list.filter(f => f.gate === g).length}`).join(', ') + ')' : ''))
process.exitCode = list.length ? 1 : 0
