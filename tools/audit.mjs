// node tools/audit.mjs [base url] [--gates centre,twins,space,edges,type,target] [--sizes 390x844,1440x900] [--langs en,zh,ko]
//                      [--pages /,/daily] [--sheets all | none | settings,sign-in,...] [--theme light,dark] [--out file.json]
// The hard gates of docs/AUDIT.md. It opens every page at rest, measures, prints each fault once and ends with 1 when there
// is one. It changes nothing. What may stand outside a gate is written with its reason in tools/audit-exceptions.json.
// Sheets: the settings from every page that has their mark, and the sign-in from there; every other sheet from one page. With
// --pages alone no sheet is opened. The sheets of a player who is signed in get answers that are made up here.
// A page with a date behind it, as /daily@2027-01-01, is looked at as it stands on that day, and without the sheets.
import { chromium, devices } from '@playwright/test'
import fs from 'node:fs'
import { decode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { newGame, write } from '../src/game/game.ts'
import { pack } from '../src/game/save.ts'

const args = process.argv.slice(2)
const option = (name, value) => { const at = args.indexOf(`--${name}`); return at < 0 ? value : args[at + 1] }
const base = args[0]?.startsWith('http') ? args[0].replace(/\/$/, '') : 'http://localhost:5177'
/** The days are looked at on a first and on a second of a month as well: on the first the way to the last day not played stands beside the needle, and a number of one digit is the narrowest target. */
const PAGES = option('pages', '/,/level/3,/play/1-1,/daily,/daily@2027-01-01,/daily@2027-01-02,/daily/months,/lessons,/lessons/x-wing,/record,/ranking,/history,/about,/open,/certificate').split(',')
const SIZES = option('sizes', '320x568,390x844,768x1024,1280x800,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number))
const LANGS = option('langs', 'en,zh,ko').split(',')
const THEMES = option('theme', 'light').split(',')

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
const GATES = new Set(option('gates', 'centre,twins,space,edges,type,target').split(','))
const RULES = {
  large: 48, near: 40, // a number of this size whose middle lies so close to the axis is meant to stand on it
  scale: [0, 1, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 160], // tokens.css, and 1 px for a printed line
  sideways: 0.75, height: 1, digits: 1.25, tail: 1.5, target: 44, styles: 6, lines: width => (width < 768 ? 4 : 6),
}
const exceptions = fs.existsSync('tools/audit-exceptions.json') ? JSON.parse(fs.readFileSync('tools/audit-exceptions.json', 'utf8')) : []
for (const e of exceptions) if (!e.gate || !e.selector || !e.reason) throw new Error('an exception needs a gate, a selector and a reason: ' + JSON.stringify(e))
const POINTS = 4 // pictures are taken at four pixels per point

function installed() {
  const root = `${process.env.LOCALAPPDATA}/ms-playwright`
  if (!process.env.LOCALAPPDATA || !fs.existsSync(root)) return undefined
  const dir = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)).sort().at(-1)
  const inner = dir && fs.readdirSync(`${root}/${dir}`).find(d => d.startsWith('chrome-'))
  return inner && `${root}/${dir}/${inner}/chrome.exe`
}

/** Runs in the page: everything that can be read from boxes and styles. */
function measure({ rules, lines, except, gates }) {
  const on = new Set(gates), faults = [], round = v => Math.round(v * 10) / 10
  const free = (e, gate) => except.some(x => x.gate === gate && e.closest(x.selector))
  const seen = e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0 && b.width > 1 && b.height > 1 && !e.closest('.sr-only, [aria-hidden=true] [hidden]') }
  const name = e => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + [...e.classList].slice(0, 2).map(c => `.${c}`).join('')
  const say = e => (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)
  const add = (gate, where, what) => faults.push({ gate, where, what })
  const CONTROL = 'button, a[href], input, select, textarea, [role=radio], [role=switch], [role=slider], [role=tab]'
  // With a sheet open, only the sheet is looked at: the page behind it has had its turn.
  const sheet = document.querySelector('dialog[open]'), scope = sheet ?? document
  const all = [...document.querySelectorAll(sheet ? 'dialog[open] *' : 'main *, .top-marks *')].filter(e => !e.closest('svg, canvas') && seen(e))
  const outside = all.filter(e => !e.closest('[role=grid]'))

  if (on.has('twins')) {
    const same = (list, what, sides) => { for (const side of sides) { const v = list.map(e => round(e.getBoundingClientRect()[side])); if (Math.max(...v) - Math.min(...v) > 0.6) add('twins', what, `${side} ${[...new Set(v)].join(' / ')}`) } }
    for (const g of scope.querySelectorAll('[role=radiogroup]')) { const r = [...g.querySelectorAll('[role=radio], label')].filter(e => seen(e) && !free(e, 'twins')); if (r.length > 1) same(r, `${name(g)} "${say(g)}"`, ['width', 'height']) }
    const switches = [...scope.querySelectorAll('[role=switch]')].filter(e => seen(e) && !free(e, 'twins')); if (switches.length > 1) same(switches.map(e => e.querySelector('[data-track]') ?? e), 'switches', ['width', 'height'])
    const rows = new Map()
    for (const e of outside) if (e.matches('button, a.btn') && !free(e, 'twins')) { const b = e.getBoundingClientRect(), key = [...e.parentElement.classList].join('.') + '|' + Math.round((b.top + b.bottom) / 4) + '|' + (e.classList[0] ?? ''); rows.set(key, [...(rows.get(key) ?? []), e]) }
    for (const list of rows.values()) if (list.length > 1) same(list, `row of ${name(list[0])} in ${name(list[0].parentElement)}`, ['height'])
  }

  if (on.has('space')) {
    const off = v => !rules.scale.some(s => Math.abs(s - v) < 0.6)
    for (const e of outside) {
      if (free(e, 'space')) continue
      const s = getComputedStyle(e)
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) { const v = parseFloat(s[`padding${side}`]); if (off(v)) add('space', name(e), `padding-${side.toLowerCase()} ${round(v)}`) }
      for (const v of new Set([parseFloat(s.rowGap), parseFloat(s.columnGap)])) if (v && off(v)) add('space', name(e), `gap ${round(v)}`)
      // Children that stand one after the other. Space that is left over by centring or by an edge is nobody's measure.
      if (/space-|center|end/.test(s.justifyContent + s.alignContent) || s.position === 'absolute') continue
      const kids = [...e.children].filter(k => seen(k) && !free(k, 'space') && !/absolute|fixed/.test(getComputedStyle(k).position)).map(k => ({ k, b: k.getBoundingClientRect(), m: getComputedStyle(k) }))
      for (let i = 1; i < kids.length; i++) {
        const a = kids[i - 1], b = kids[i], down = b.b.top - a.b.bottom, across = b.b.left - a.b.right, v = down >= 0 ? down : across
        if (/auto/.test(b.k.style.margin) || v > 160 || (s.display.includes('grid') && across >= 0)) continue
        if (v > 0.6 && off(v)) add('space', `${name(a.k)} to ${name(b.k)}`, `${round(v)}`)
      }
    }
  }

  const words = outside.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
  if (on.has('type')) {
    const styles = {}
    for (const e of words) if (!free(e, 'type')) { const s = getComputedStyle(e); (styles[`${s.fontSize}/${s.fontWeight}`] ??= new Set()).add(name(e)) }
    if (Object.keys(styles).length > rules.styles) add('type', 'page', Object.entries(styles).map(([k, v]) => `${k} (${[...v].slice(0, 2).join(', ')})`).join('; '))
  }

  if (on.has('edges')) {
    const axis = innerWidth / 2, found = []
    const put = (x, e) => { const near = found.find(f => Math.abs(f.x - x) < 2); if (near) near.who.push(name(e)); else found.push({ x, who: [name(e)] }) }
    for (const e of words) {
      if (free(e, 'edges') || e.closest('.top-marks, [role=radiogroup], [role=grid], table, .btn, button, kbd')) continue
      const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(), s = getComputedStyle(e)
      if (Math.abs((b.left + b.right) / 2 - axis) < 2) continue
      put(/right|end/.test(s.textAlign) ? b.right : b.left, e)
    }
    if (found.length > lines) add('edges', 'page', `${found.length} lines: ` + found.sort((a, b) => a.x - b.x).map(f => `${Math.round(f.x)} ${f.who[0]}${f.who.length > 1 ? ` +${f.who.length - 1}` : ''}`).join(', '))
  }

  if (on.has('target')) for (const e of outside) {
    if (!e.matches(CONTROL) || free(e, 'target') || e.disabled || e.tabIndex < 0 && !e.matches('[role=radio]')) continue
    if (getComputedStyle(e).display === 'inline' && e.closest('p, li')) continue // a link in running text
    const own = n => n && (e === n || e.contains(n) || n.closest('label')?.contains(e) || n.contains(e) && n.matches('label'))
    e.scrollIntoView({ block: 'center' })
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, reach = (dx, dy) => { let n = 0; while (n < 24 && own(document.elementFromPoint(x + dx * (n + 1), y + dy * (n + 1)))) n++; return n }
    if (!own(document.elementFromPoint(x, y))) continue
    const w = Math.max(b.width, reach(1, 0) + reach(-1, 0) + 1), h = Math.max(b.height, reach(0, 1) + reach(0, -1) + 1)
    if (Math.min(w, h) < rules.target - 0.6) add('target', `${name(e)} "${say(e)}"`, `${round(w)} x ${round(h)}`)
  }
  // What was scrolled to be measured goes back, or the next gate would look at another picture.
  scrollTo(0, 0)
  for (const e of document.querySelectorAll('*')) if (e.scrollTop || e.scrollLeft) e.scrollTo(0, 0)
  return faults
}

/**
 * Runs in the page: the controls whose contents are meant to stand in the middle, with the part of them that can be seen; and the
 * large numbers on the axis of the window. The block of a choice carries the words of the chosen field in paper: a copy, and
 * that is what is seen.
 */
function centred({ except, large, near }) {
  const free = e => except.some(x => x.gate === 'centre' && e.closest(x.selector)), out = [], scope = document.querySelector('dialog[open]') ?? document
  let i = 0
  for (const e of scope.querySelectorAll('button:not([role=switch]), a[class], .btn, [role=radio], [data-copy] > *, [data-centre]')) {
    // A button that only lies over words of the page holds nothing. What would be measured in it is whatever stands there.
    if (!e.childNodes.length && ['::before', '::after'].every(part => /none|normal/.test(getComputedStyle(e, part).content))) continue
    const s = getComputedStyle(e), b = e.getBoundingClientRect()
    if (s.visibility !== 'visible' || b.width < 9 || b.height < 9 || e.closest('[role=grid], .sr-only') || free(e)) continue
    const middle = s.textAlign === 'center' && !/start|end|between/.test(s.justifyContent) || /center/.test(/flex/.test(s.display) ? s.justifyContent : /grid/.test(s.display) ? s.justifyContent + s.justifyItems : '')
    if (!middle) continue
    let box = { l: 0, t: 0, r: innerWidth, b: innerHeight }
    for (let p = e.parentElement; p; p = p.parentElement) if (/hidden|clip|auto|scroll/.test(getComputedStyle(p).overflow)) { const q = p.getBoundingClientRect(); box = { l: Math.max(box.l, q.left), t: Math.max(box.t, q.top), r: Math.min(box.r, q.right), b: Math.min(box.b, q.bottom) } }
    if (b.left < box.l - 0.5 || b.top < box.t - 0.5 || b.right > box.r + 0.5 || b.bottom > box.b + 0.5) continue // cut off on purpose, or below the window
    e.dataset.audit = String(i++)
    out.push({ name: e.tagName.toLowerCase() + [...e.classList].slice(0, 2).map(c => `.${c}`).join(''), text: (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28), shown: (e.textContent || '').trim(), x: b.x, y: b.y, w: b.width, h: b.height,
      // A line under a word hangs below it like the tail of a g. A column that begins at the top is not in the middle of the height on purpose.
      tail: /underline/.test(s.textDecorationLine), column: /grid/.test(s.display) && /start/.test(s.alignContent) })
  }
  // Parts of one number stand side by side on one line. Their ink together is what has to stand on the axis.
  const parts = [...scope.querySelectorAll('main *, dialog[open] *')].filter(e => !e.closest('svg, [role=grid], .sr-only') && !free(e) && parseFloat(getComputedStyle(e).fontSize) >= large && [...e.childNodes].some(n => n.nodeType === 3 && /[\d:–-]/.test(n.textContent)))
    .map(e => { const words = document.createRange(); words.selectNodeContents(e); return { e, b: words.getBoundingClientRect() } }).filter(({ b }) => b.width > 1 && b.height > 1).sort((a, b) => a.b.x - b.b.x)
  const lines = []
  for (const { e, b } of parts) {
    const line = lines.find(l => Math.abs((l.top + l.bottom) / 2 - (b.top + b.bottom) / 2) < b.height / 2 && b.left - l.right < b.height / 2)
    if (line) { line.right = Math.max(line.right, b.right); line.text += e.textContent.trim(); line.all.push(e) } else lines.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, text: e.textContent.trim(), all: [e] })
  }
  for (const { left, right, top, bottom, text, all } of lines) {
    const slack = (bottom - top) * 0.15
    if (Math.abs((left + right) / 2 - innerWidth / 2) > near || top < 0 || bottom > innerHeight) continue
    all.forEach(e => { e.dataset.auditLarge = '' })
    out.push({ name: `large ${all[0].closest('[class]')?.classList[0] ?? ''}`, text, shown: text, axis: innerWidth / 2, x: Math.max(0, left - slack), y: top, w: Math.min(innerWidth, right + slack) - Math.max(0, left - slack), h: bottom - top })
  }
  return out
}

/** Runs in an empty page: compares the picture with and without the contents and finds the ink of each control. */
async function ink([a, b, boxes, s]) {
  const load = async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height) }
  const [p, q] = [await load(a), await load(b)]
  return boxes.map(({ x, y, w, h, axis }) => {
    const x0 = Math.ceil(x * s) + 2, y0 = Math.ceil(y * s) + 2, x1 = Math.floor((x + w) * s) - 2, y1 = Math.floor((y + h) * s) - 2
    let l = 1e9, r = -1, t = 1e9, u = -1
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const k = (j * p.width + i) * 4
      if (Math.abs(p.data[k] - q.data[k]) + Math.abs(p.data[k + 1] - q.data[k + 1]) + Math.abs(p.data[k + 2] - q.data[k + 2]) > 120) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); u = Math.max(u, j) }
    }
    return r < 0 ? null : { dx: (l + r + 1) / 2 / s - (axis ?? x + w / 2), dy: axis ? 0 : (t + u + 1) / 2 / s - (y + h / 2) }
  })
}
const HIDE = '[data-audit] > *, [data-audit]::before, [data-audit]::after, [data-audit-large] { visibility: hidden !important } [data-audit] { color: transparent !important; -webkit-text-stroke-color: transparent !important }'

const browser = await chromium.launch({ executablePath: installed() })
const faults = new Map()
let controls = 0, opened = 0
const jobs = [
  ...PAGES.map(page => { const [path, day] = page.split('@'); return { path, day, steps: [['', null], ...(!day && (SHEETS.has('settings') || SHEETS.has('sign-in')) ? [['settings', settings], ['sign-in', page => page.click('button.settings-account')]] : [])] } }),
  ...Object.entries(WAYS).filter(([name]) => SHEETS.has(name)).map(([name, way]) => ({ path: way.path ?? '/', world: way, steps: [[name, way.go]] })),
].flatMap(job => LANGS.flatMap(lang => THEMES.map(theme => ({ ...job, lang, theme }))))
async function look(page, lab, width, note) {
  for (const f of await page.evaluate(measure, { rules: { ...RULES, lines: 0 }, lines: RULES.lines(width), except: exceptions, gates: [...GATES] })) note(f.gate, f.where, f.what)
  if (!GATES.has('centre')) return
  const first = await offCentre(page, lab)
  controls += first.looked
  if (!first.off.length) return
  // A sign that a busy computer has not drawn yet makes a word look crooked. What is really off is off a second time as well.
  await page.waitForTimeout(500)
  const { off } = await offCentre(page, lab)
  for (const [where, what] of off) if (first.off.some(([before]) => before === where)) note('centre', where, what)
}
/** The controls whose contents do not stand in the middle. */
async function offCentre(page, lab) {
  const boxes = await page.evaluate(centred, { except: exceptions, large: RULES.large, near: RULES.near }), off = []
  if (!boxes.length) return { looked: 0, off }
  const picture = async () => (await page.screenshot({ type: 'png' })).toString('base64')
  const full = await picture(), hide = await page.addStyleTag({ content: HIDE })
  await page.waitForTimeout(60)
  const found = await lab.evaluate(ink, [full, await picture(), boxes, POINTS])
  await hide.evaluate(style => { style.remove(); document.querySelectorAll('[data-audit], [data-audit-large]').forEach(e => { delete e.dataset.audit; delete e.dataset.auditLarge }) })
  boxes.forEach((b, i) => {
    const f = found[i]
    if (!f) return
    const tail = b.tail || /[gjpqy,;()]/.test(b.shown), digits = !b.axis && /^[\d.:]+$/.test(b.shown) && b.shown.length < 3
    if (Math.abs(f.dx) > (digits ? RULES.digits : RULES.sideways) || !b.column && Math.abs(f.dy) > RULES.height + (tail ? RULES.tail : 0)) off.push([`${b.name} "${b.text}"`, `x ${f.dx.toFixed(1)}  y ${f.dy.toFixed(1)}`])
  })
  return { looked: boxes.length, off }
}
async function work() {
  for (let job; (job = jobs.shift());) {
    const { path, day, lang, theme, world, steps } = job, name = day ? `${path}@${day}` : path
    const context = await browser.newContext({ deviceScaleFactor: POINTS, reducedMotion: 'reduce', colorScheme: theme, viewport: { width: SIZES[0][0], height: SIZES[0][1] }, serviceWorkers: 'block', ...world?.phone })
    await context.addInitScript(l => { try { localStorage.setItem('ag-sudoku:locale', l) } catch { /* no storage */ } }, lang)
    // The development server loads a page anew when somebody saves a file. Not one that is being measured.
    await context.routeWebSocket(/.*/, () => {})
    if (day) await context.clock.setFixedTime(new Date(`${day}T12:00:00`))
    // The sign-in that opens by itself has its turn as a sheet. A board opens only for somebody who is signed in.
    await context.addInitScript(() => { try { sessionStorage.setItem('ag-sudoku:asked', '1') } catch { /* no storage */ } })
    if (world || path.startsWith('/play')) await serve(context, world ?? { player: true })
    const page = await context.newPage(), lab = await context.newPage()
    for (const [width, height] of world?.sizes ?? SIZES) {
      await page.setViewportSize({ width, height })
      const at = `${width}${lang === 'en' ? '' : ' ' + lang}${theme === 'light' ? '' : ' ' + theme}`
      const noteOn = where => (gate, what, fault) => { const key = `${gate}|${where}|${what}|${fault}`, f = faults.get(key) ?? { gate, path: where, where: what, what: fault, at: [] }; if (!f.at.includes(at)) f.at.push(at); faults.set(key, f) }
      // On a busy computer a page comes late, and once in many rounds the browser never says that its last request has ended. Then the page is
      // opened once more. One that is not there yet has no faults, and must never pass for that.
      const comes = async () => { await page.goto(base + path, { waitUntil: 'load' }); await page.locator('main').waitFor({ state: 'attached', timeout: 20_000 }); await page.waitForLoadState('networkidle', { timeout: 20_000 }) }
      const stands = await comes().catch(comes).then(() => true, () => false)
      if (!stands) { noteOn(name)('stands', 'page', 'it did not come within 20 seconds, and not at the second time either'); continue }
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(200)
      for (const [sheet, go] of steps) {
        const note = noteOn(sheet ? `${name} ${sheet}` : name)
        if (go) {
          // A page with a line of its own has no marks, and so no way to the settings.
          if (!world && !await page.locator('.top-marks button').count()) break
          await go(page)
          if (!world?.bare) await page.locator('dialog[open]').waitFor()
          await page.mouse.move(0, 0)
          await page.waitForTimeout(120)
          opened++
        }
        if (!sheet || SHEETS.has(sheet)) await look(page, lab, width, note)
      }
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
console.log(`${PAGES.length} pages, ${SIZES.length} sizes, ${LANGS.length} languages, ${opened} sheets opened, ${controls} controls looked at: ${list.length} faults` + (list.length ? ' (' + [...new Set(list.map(f => f.gate))].map(g => `${g} ${list.filter(f => f.gate === g).length}`).join(', ') + ')' : ''))
process.exitCode = list.length ? 1 : 0
