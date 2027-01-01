// What a page shows only after an act, or to somebody who has come far: the states that tools/audit.mjs opens beside the pages and the sheets.
// Each way begins in a fresh browser, and its steps follow each other on one page. Players, runs and answers of the server are made up here, and it is
// always the same day, so that two rounds see the same.
import fs from 'node:fs'
import { decode, symbol } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'
import { erase, newGame, note, undo, withTime, write } from '../src/game/game.ts'
import { follow, joinRun, newRun } from '../src/game/run.ts'
import { pack } from '../src/game/save.ts'
import { iconPaths } from '../src/ui/parts/iconPaths.ts'
import { sampleCard, sampleRanking } from '../src/ui/ranking/sample.ts'

/** A day whose boards lie in daily/, the second of its month; and one that is late enough for an archive of six months. */
const DAY = '2027-01-02', LATE = '2027-05-16', noon = day => Date.parse(`${day}T12:00:00Z`)
const PLAYER = { id: 'audit', username: 'mira', displayName: 'Mira Featherstone' }

const read = path => JSON.parse(fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')), { levels } = read('src/data/boards/campaign.json')
/** A board of the campaign, or one of a day. */
function boardOf(stage) {
  const [, day, rung] = /^d-(.+)-(\d+)$/.exec(stage) ?? [], { givens } = day ? read(`daily/${day.slice(0, 4)}/${day}.json`).boards[rung - 1] : levels.flatMap(level => level.stages).find(({ id }) => id === stage)
  const { shape, grid } = decode(givens), { solution } = solverFor(shape)(grid), free = [...grid.keys()].filter(cell => !grid[cell])
  return { stage, shape, givens: grid, solution, free }
}
/**
 * A board that is under way, written here and there as a player does it: `digits` of them, or all but `left`, one every `each` ms. Of these the
 * first `slips` were wrong once, and the last `wrong` are wrong still. After them come `notes` cells with two notes, and `undone` steps are taken back.
 */
function begun(stage, { digits = 0, left, each = 9000, mode = 'classic', slips = 0, wrong = 0, notes = 0, undone = 0 }) {
  const board = boardOf(stage), { shape, free, solution } = board, count = left === undefined ? digits : free.length - left, other = cell => solution[cell] % shape.n + 1
  const order = free.map((cell, i) => [cell, (i * 7919 + 13) % free.length]).sort((a, b) => a[1] - b[1]).map(([cell]) => cell)
  let game = newGame(board), run = newRun(mode, '00000000-0000-4000-8000-000000000000'), at = 4000
  const act = next => { const after = withTime(next, at); run = follow(run, game, after); game = after; at += each }
  order.slice(0, count).forEach((cell, i) => {
    if (i < slips) { act(write(game, [cell], other(cell))); act(erase(game, [cell])) }
    act(write(game, [cell], i >= count - wrong ? other(cell) : solution[cell]))
  })
  for (const cell of order.slice(count, count + notes)) for (const digit of [solution[cell], other(cell)]) act(note(game, [cell], digit, 'corner'))
  for (let i = 0; i < undone; i++) game = undo(game)
  return { game: { stage, state: joinRun(pack(game), run), elapsed: game.elapsed, at: noon(DAY) - 60_000 }, slips, rest: order.slice(count).map(cell => [cell, symbol(solution[cell]).toLowerCase()]) }
}
const record = (stage, first, best, clean = true) => ({ stage, first, best, clean, plays: 1, hints: 0 })
/** Somebody has finished every board of the campaign before this one, some of them with a slip. */
const upTo = (level, stage) => Array.from({ length: (level - 1) * 12 + stage - 1 }, (_, i) => record(`${Math.floor(i / 12) + 1}-${i % 12 + 1}`, noon(DAY) - (144 - i) * 7_000_000, 300_000 + i * 5000, i % 3 > 0))
/** And of the days before this one two out of three, and one month whole. */
const daysBefore = day => Array.from({ length: (noon(day) - noon('2026-12-21')) / 86_400_000 }, (_, i) => new Date(noon('2026-12-21') + i * 86_400_000).toISOString().slice(0, 10)).filter((date, i) => i % 3 || date.startsWith('2027-02')).map((date, i) => record(`d-${date}-${i % 7 + 2}`, noon(date), 400_000 + i * 9000))

/* ----- the acts. A button is known by its sign, whatever its word is in this language. */
const sign = name => `button:has(path[d="${iconPaths[name]}"])`, stands = (page, what) => page.locator(what).first().waitFor()
const choose = cell => async page => { await page.locator(`[role=gridcell][data-cell="${cell}"]`).click({ force: true }) }
const pause = async page => { await page.click('.play-head-time'); await stands(page, '.play-pause') }
const askHint = page => page.click(`.play-tools > ${sign('lightbulb')}`), quiet = page => page.locator('.play-panel-foot > button').first().click()
const hint = step => async page => { await (step > 1 ? page.locator('.play-panel-foot > button').last().click() : askHint(page)); await stands(page, `.play-panel-steps > i:nth-child(${step}) > b`) }
const finish = async (page, { rest }) => { for (const [cell, key] of rest) { await page.locator(`[role=gridcell][data-cell="${cell}"]`).focus(); await page.keyboard.press(key) } await stands(page, '.play-done') }
const view = nth => async page => { await page.locator('.ranking-spans [role=radio]').nth(nth).click(); await stands(page, '.ranking-list > li') }
const goTo = (path, what) => async (page, _, base) => { await page.goto(base + path, { waitUntil: 'networkidle', timeout: 20_000 }); await stands(page, what) }

const MID = { digits: 14, notes: 5, undone: 3 }, FAR = upTo(7, 3)
/**
 * Each way: where it begins, what the browser of the player holds (`records`, `game`, `settings`, and `view`: how his ranking stood last), and its
 * steps by name. A step that gives back false is not there in this window.
 */
export const STATES = {
  game: {
    path: '/play/7-3', records: FAR, game: ['7-3', MID],
    steps: {
      'under way': choose(40),
      pause,
      question: async page => { await page.click('.play-pause > .ink-button'); await askHint(page); await stands(page, '.play-panel-sentence') },
      // Beside the board the pens lie open all the time.
      notes: async page => { await quiet(page); if (!await page.locator('.play-tool[aria-haspopup]').count()) return false; await page.locator('.play-tool[aria-haspopup]').click({ button: 'right' }); await stands(page, '.play-tools > .shutter[data-open]') },
    },
  },
  hint: {
    path: '/play/7-3', records: FAR, game: ['7-3', { ...MID, mode: 'guided' }],
    steps: { 'hint 1': hint(1), 'hint 2': hint(2), 'hint 3': hint(3), notice: async page => { await quiet(page); await pause(page); await page.click(`.play-pause-acts > ${sign('check')}`); await stands(page, '.toast') } },
  },
  mistake: { path: '/play/7-3', records: FAR, game: ['7-3', { ...MID, mode: 'guided', wrong: 2, undone: 0 }], steps: { mistake: async page => { await askHint(page); await stands(page, '.play-panel-foot[data-even]') } } },
  large: { path: '/play/12-2', records: upTo(12, 2), game: ['12-2', { digits: 19, notes: 9, undone: 2 }], steps: { 'large board': choose(112) } },
  finished: { path: '/play/3-6', records: upTo(3, 6), game: ['3-6', { left: 1, each: 13_300, slips: 2 }], steps: { finished: finish } },
  // The very first board, which the player is offered to hear. Then he is asked whether the sound shall stay.
  first: { path: '/play/1-1', game: ['1-1', { left: 1, each: 5200 }], steps: { 'finished first': finish, 'finished, heard': async page => { await page.click('.play-done-hear > button'); await stands(page, '.play-done-hear > button + button') } } },
  halt: { path: '/play/5-9', steps: { 'closed board': page => stands(page, '.halt-hub') } },
  ranking: {
    path: '/ranking', view: 'all',
    steps: {
      'all time': page => stands(page, '.ranking-list > li'), today: view(1),
      // One with a long name.
      card: async page => { await page.evaluate(() => { location.hash = 'p6' }); await stands(page, '.player-card .instrument-hub:enabled') },
      comparison: async page => { await page.click('.player-card .instrument-hub'); await stands(page, '.player-card[data-compare]') },
    },
  },
  // Asked of a player without a name, and then refused.
  name: { path: '/', nameless: true, steps: { 'ranking name': page => stands(page, '#ranking-name'), 'no name': async page => { await page.click('.sheet-foot > [data-ink]'); await stands(page, '.name-message > .message') } } },
  day: { path: '/daily', records: [...FAR, ...daysBefore(DAY)], game: [`d-${DAY}-6`, { digits: 19, notes: 3 }], settings: { daily: 6 }, steps: { 'day under way': page => stands(page, '.instrument-hub:enabled') } },
  months: { path: '/daily/months', day: LATE, records: daysBefore(LATE), steps: { archive: page => stands(page, '.month-figure') } },
  far: { path: '/', records: FAR, game: ['7-3', MID], steps: { 'dial of 7-3': page => stands(page, '.instrument-hub:enabled'), 'level under way': goTo('/level/7', '.tile'), 'record of 74': goTo('/record', '.record-board') } },
}

/** Fills the browser of this way, and answers for its server. Gives what its steps need. */
export async function build(context, { records = [], game, view, settings = {}, day = DAY, nameless = false }) {
  const made = game && begun(...game), now = noon(day), slip = made?.slips ? 0.89 : 1, many = { players: 23, me: 5, reach: 0.8, now }
  await context.clock.setFixedTime(now)
  await context.addInitScript(([who, entry, view]) => {
    localStorage.setItem('ag-sudoku:v1:who', JSON.stringify(who))
    localStorage.setItem(`ag-sudoku:v1:p${who.id}`, JSON.stringify(entry))
    if (view) localStorage.setItem('ag-sudoku:span', view)
    // The question for a name comes once at a visit, and every size is looked at as a visit of its own.
    sessionStorage.removeItem('ag-sudoku:invited')
    // A notice goes after some seconds, and whoever measures it needs longer.
    const later = window.setTimeout
    window.setTimeout = (act, ms, ...rest) => later(act, ms >= 4000 && ms < 10_000 ? 60_000 : ms, ...rest)
  }, [PLAYER, { records, games: made ? [made.game] : [], settings: { value: settings, at: 1 } }, view])
  const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await context.route('**/api/**', route => {
    const url = new URL(route.request().url()), ask = name => url.searchParams.get(name)
    switch (url.pathname.slice(5)) {
      case 'me': return route.fulfill(json({ player: PLAYER }))
      case 'sync': return route.fulfill(json({ cursor: 1, records: [], games: [], conflicts: [] }))
      case 'run': return route.fulfill(json({ score: { total: Math.round(2240 * slip), board: 2000, tempo: 1.12, slips: slip, mode: 1, hints: 1, bare: 1, again: 1, fit: 1 }, rank: { before: 7, after: 5, of: 23 }, best: true }))
      case 'ranking': { const all = sampleRanking(ask('span'), { ...many, ...(ask('day') && { day: ask('day') }) }); return route.fulfill(json(nameless ? { ...all, rows: all.rows.map(row => (row.me ? { ...row, name: '' } : row)) } : all)) }
      case 'player': { const card = sampleCard(ask('id'), many); return route.fulfill(card ? json(card) : json({ error: { code: 'not_found' } }, 404)) }
      default: return route.fulfill(json({ ok: true }))
    }
  })
  return made
}
