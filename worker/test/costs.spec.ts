/**
 * What each request costs: the rows that D1 reads and writes for it, counted by the D1 of Cloudflare on this computer. The free plan
 * gives 5 million rows read and 100,000 rows written a day. Nothing here talks to Cloudflare.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import type { Skill } from '../../src/game/skill.ts'
import { createApp } from '../src/app.ts'
import type { Database, Env, Result, Statement } from '../src/env.ts'
import type { RunAnswer } from '../src/ranking-wire.ts'
import { digest } from '../src/session.ts'
import type { SyncAnswer, SyncRequest } from '../src/wire.ts'
import { browser, limiter, type Browser } from './local.ts'
import { halfway, play, record } from './play.ts'
import { DAY, openAssets, ORIGIN } from './world.ts'

/** So many others stand in every ranking: a rank is counted out, so a run and a look at a ranking read some rows for each of them. */
const OTHERS = 150
/** Two boards on each day of three years. */
const BOARDS = 2200
const TODAY = 'd-2027-01-04-5', now = Date.UTC(2027, 0, 4, 12)

type Real = Statement & { all(): Promise<{ results: unknown[]; meta: { rows_read: number; rows_written: number } }> }
let count = { read: 0, written: 0 }, folder: string, close: (() => Promise<void>) | undefined, raw: Database, app: ReturnType<typeof createApp>, env: Env
/** The same database, with a count beside it. */
function counted(real: Database): Database {
  type Answer = Awaited<ReturnType<Real['all']>>
  const add = (answer: Answer): Answer => { count.read += answer.meta.rows_read; count.written += answer.meta.rows_written; return answer }
  const wrap = (statement: Real): Statement & { real: Real } => ({
    real: statement, bind: (...values) => wrap(statement.bind(...values) as Real),
    first: async <Row>() => (add(await statement.all()).results[0] ?? null) as Row | null, run: async () => add(await statement.all()),
  })
  return { prepare: sql => wrap(real.prepare(sql) as Real), batch: async <Row>(list: Statement[]) => (await real.batch(list.map(one => (one as ReturnType<typeof wrap>).real)) as unknown as Answer[]).map(add) as Result<Row>[] }
}
const run = (sql: string, ...values: (string | number)[]) => raw.prepare(sql).bind(...values).run()
async function open(id: string): Promise<Browser> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), at = browser(app, env, { origin: ORIGIN })
  await run('INSERT INTO players (id, library_id, username, display_name) VALUES (?1, ?1, ?1, ?1)', id)
  await run('INSERT INTO sessions VALUES (?1, ?2, ?3, ?3, ?4)', await digest(token), id, now, now + 30 * DAY)
  at.jar.set('__Host-ag_sudoku', token)
  return at
}

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'ag-sudoku-costs-'))
  const configPath = join(folder, 'wrangler.json'), migrations = new URL('../migrations/', import.meta.url)
  writeFileSync(configPath, JSON.stringify({ name: 'costs', compatibility_date: '2026-12-01', d1_databases: [{ binding: 'DB', database_name: 'costs', database_id: 'costs' }] }))
  // It takes any free port of the system, and fetch refuses to call some of them, such as 6667.
  for (let tries = 1; !close; tries++) try {
    const proxy = await getPlatformProxy<{ DB: Database }>({ configPath, persist: false })
    await proxy.env.DB.prepare('SELECT 1').first().catch(async error => { await proxy.dispose(); throw error })
    raw = proxy.env.DB
    close = proxy.dispose
  } catch (error) { if (tries === 5) throw error }
  for (const name of readdirSync(migrations).sort())
    await raw.batch(readFileSync(new URL(name, migrations), 'utf8').replace(/--.*$/gm, '').split(';').map(sql => sql.trim()).filter(Boolean).map(sql => raw.prepare(sql)))
  env = { DB: counted(raw), ASSETS: openAssets(), SIGN_IN: limiter(1000), SIGN_IN_NAME: limiter(1000), LIBRARY_ORIGIN: 'http://127.0.0.1:9' }
  app = createApp({ now: () => now })
  const upTo = (many: number) => `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${many})`
  await run(`${upTo(OTHERS)} INSERT INTO players (id, library_id, username, display_name) SELECT 'p' || i, 'p' || i, 'p', 'p' FROM n`)
  for (const span of ['all', 'w-2027-01-04', 'd-2027-01-04']) await run(`${upTo(OTHERS)} INSERT INTO standings SELECT 'p' || i, ?1, 5000 - i, 0, 0, 0, 1, 1, 1, '[0,1,0]', '001a', NULL, 4 FROM n`, span)
}, 60_000)
afterAll(async () => { await close?.(); rmSync(folder, { recursive: true, force: true }) })

/** Rows read at most, and rows written. `skill`: this answer tells it, which reads the last 200 runs, records and boards of somebody who has so many. */
type Cost = [read: number, written: number, skill?: true]
const COSTS = {
  'the first move on a board': [40, 4], 'every other move': [40, 3], 'a question whether there is anything new': [20, 0], 'a finished board': [40, 5],
  'the first question of a day': [40, 1, true], 'that of another device': [40, 0, true], 'who am I': [20, 0, true],
  'a run on a board of today': [30 + 3 * OTHERS, 8, true], 'a run on another board of today': [30 + 4 * OTHERS, 5, true], 'a run of a day that is over': [30, 4, true], 'a run of the campaign': [40 + 4 * OTHERS, 10, true],
  'a look at a ranking': [30 + 4 * OTHERS, 0],
} satisfies { [what: string]: Cost }

describe.each<[string, number]>([['a new player', 0], ['somebody who has played for three years', BOARDS]])('the costs of %s', (id, boards) => {
  let at: Browser, cursor = boards
  beforeAll(async () => {
    at = await open(id)
    if (!boards) return
    // Each board has a run, a record, and a row among the saved ones; one in forty was left. The campaign was finished on the way.
    const all = `WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${boards})`
    const rest = `600000, 0, 1, 1, 1, 100, 4, 9, 53, 1000, '{"hints":1,"again":1}'`
    await run(`${all} INSERT INTO runs SELECT 'r' || i, ?1, 'd-' || i, 100000 + i, 1, ?2 - (${boards} - i) * 43200000 - 200000000, ${rest}, '', NULL, 1, NULL, NULL, NULL FROM n`, id, now)
    await run(`${all} INSERT INTO runs SELECT 's' || i, ?1, 'c-' || i, i, 1, ?2 - i * 43200000 - 200000000, ${rest}, printf('%03da', i), NULL, 1, NULL, NULL, NULL FROM n WHERE i <= 144`, id, now)
    await run(`${all} INSERT INTO records SELECT ?1, 'd-' || i, ?2 - (${boards} - i) * 43200000, 600000, 1, 1, 0, i FROM n`, id, now)
    await run(`${all} INSERT INTO games SELECT ?1, 'd-' || i, CASE WHEN i % 40 = 0 THEN ?3 END, 600000, ?2 - (${boards} - i) * 43200000, i FROM n`, id, now, halfway('4-4', 25).state)
    await run('UPDATE players SET cursor = ?2 WHERE id = ?1', id, boards)
  }, 60_000)

  async function costs<T>(what: keyof typeof COSTS, ask: () => Promise<Response>): Promise<T> {
    count = { read: 0, written: 0 }
    const response = await ask(), [read, written, skill]: Cost = COSTS[what]
    expect(response.status, what).toBe(200)
    expect(count.written, `${what}: rows written`).toBe(written)
    expect(count.read, `${what}: rows read`).toBeLessThanOrEqual(read + (skill && boards ? 3 * 200 + 20 : 0))
    return response.json() as Promise<T>
  }
  const sync = (what: keyof typeof COSTS, request: Partial<SyncRequest>) => costs<SyncAnswer>(what, () => at.post('/api/sync', { since: cursor, records: [], games: [], ...request }))
  const save = (state: string | null) => ({ games: [{ stage: TODAY, state, elapsed: 5000, at: now, base: state && !cursor ? 0 : cursor }] })
  const send = (what: keyof typeof COSTS, stage: string) => costs<RunAnswer>(what, () => at.post('/api/run', play(stage).sent))

  it('stay within their limits for each request of a day', async () => {
    await sync('the first question of a day', { skill: true, since: boards || 1 })
    ;({ cursor } = await sync('the first move on a board', { games: [{ ...save(halfway(TODAY, 5).state).games[0]!, base: 0 }], since: boards || 1 }))
    ;({ cursor } = await sync('every other move', save(halfway(TODAY, 6).state)))
    await sync('a question whether there is anything new', {})
    ;({ cursor } = await sync('a finished board', { ...save(null), records: [record(TODAY, 210_000, { first: now })] }))
    expect((await sync('that of another device', { skill: true })).skill!.runs).toBeGreaterThan(boards ? 199 : 0)
    expect((await costs<{ skill: Skill }>('who am I', () => at.get('/api/me'))).skill.runs).toBeGreaterThan(boards ? 199 : 0)
    expect((await send('a run on a board of today', TODAY)).best).toBe(true)
    expect((await send('a run on another board of today', 'd-2027-01-04-6')).best).toBe(false)
    expect((await send('a run of a day that is over', 'd-2026-12-24-5')).late).toBe(true)
    await send('a run of the campaign', '12-1')
    for (const span of ['day', 'week', 'all']) await costs('a look at a ranking', () => at.get(`/api/ranking?span=${span}`))
  })
})
