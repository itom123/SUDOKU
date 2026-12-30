import { randomBytes } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { indexOf, pathOf, readDay, sourceOf } from '../../src/data/days.ts'
import { dayOf } from '../../src/game/campaign.ts'
import type { Skill } from '../../src/game/skill.ts'
import { judgeOf } from '../../tools/make-server-boards.ts'
import { createApp, type AppOptions } from '../src/app.ts'
import { readBoard, type ServerBoard, type Stored } from '../src/boards.ts'
import type { Assets, Env } from '../src/env.ts'
import { digest } from '../src/session.ts'
import type { MeAnswer, Player, SyncAnswer, SyncRequest } from '../src/wire.ts'
import { openD1 } from './d1.ts'
import { startLibrary, type FakeUser } from './fake-library.ts'
import { browser, limiter, type Browser } from './local.ts'

export const ORIGIN = 'https://sudoku.test'
export const DAY = 86_400_000

// The files beside the game, as the build writes them (vite.config.ts)

const root = new URL('../../', import.meta.url), read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, root), 'utf8'))
/** All days that have a file. */
export const DATES: readonly string[] = readdirSync(new URL('daily/', root), { recursive: true }).flatMap(name => /(\d{4}-\d\d-\d\d)\.json$/.exec(String(name))?.[1] ?? []).sort()
const made = new Map<string, readonly Stored[]>()
/** What /judge/ holds for a day. Finding the solutions takes a moment, so each day is made once. */
export function judgeFile(date: string): readonly Stored[] {
  if (!made.has(date)) made.set(date, judgeOf(readDay(read(pathOf(date)), date)))
  return made.get(date)!
}
/** `dates`: these days have a file, as long as nothing else is said all that are there. `asked` says what was asked for. */
export function openAssets(dates: readonly string[] = DATES): Assets & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    async fetch(request) {
      const { pathname } = new URL(request.url), [, folder, name = ''] = /^\/(judge|daily)\/(.+)\.json$/.exec(pathname) ?? []
      asked.push(pathname)
      if (!folder) return new Response('a file')
      if (folder === 'daily' && name === 'index') return Response.json(indexOf(dates))
      return dates.includes(name) ? Response.json(folder === 'judge' ? judgeFile(name) : read(pathOf(name))) : new Response(null, { status: 404 })
    },
  }
}
const { stages } = read('worker/src/boards.json') as { stages: { [id: string]: Stored } }
/** The board that the server judges by. */
export function boardOf(stage: string): ServerBoard {
  const day = dayOf(stage)
  return readBoard(stage, day ? judgeFile(sourceOf(day.date, indexOf(DATES)))[day.rung - 1]! : stages[stage]!)
}

// The world

/** What `join` gives a player as his number. */
export const idOf = (name: string): string => `id-of-${name}`
/** Everything the server touches in this process: a database, the shared identity service, a clock that the test turns, and the lines it logged. */
export async function openWorld({ signIns = 1000, signInsByName = 1000, pause, ...options }: AppOptions & { signIns?: number; signInsByName?: number; pause?: () => Promise<unknown> } = {}) {
  const library = await startLibrary(), db = openD1(':memory:', pause), lines: string[] = []
  const clock = { now: Date.UTC(2027, 0, 4, 12) }
  const env: Env = {
    DB: db, SIGN_IN: limiter(signIns, () => clock.now), SIGN_IN_NAME: limiter(signInsByName, () => clock.now), LIBRARY_ORIGIN: library.origin,
    ASSETS: openAssets(),
  }
  const app = createApp({ now: () => clock.now, patience: 5_000, beat: 20, log: line => { lines.push(line) }, ...options })
  return {
    library, db, env, app, lines, clock,
    browser: (address?: string): Browser => browser(app, env, { origin: ORIGIN, ...(address && { address }) }),
    /** A browser in which this player has signed in. */
    async signedIn({ username, password }: FakeUser): Promise<Browser> {
      const at = browser(app, env, { origin: ORIGIN })
      const response = await at.post('/api/login', { identifier: username, password, turnstileToken: 'ok' })
      if (!response.ok) throw new Error(`no sign-in: ${response.status}`)
      return at
    },
    /** A new browser in which this player is signed in, at once and without the library. */
    async join(name: string): Promise<Browser> {
      const token = randomBytes(32).toString('base64url'), { now } = clock, at = browser(app, env, { origin: ORIGIN })
      db.raw.prepare('INSERT INTO players (id, library_id, username, display_name) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(idOf(name), `library-${name}`, `user.${name}`, name)
      db.raw.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?)').run(await digest(token), idOf(name), now, now, now + 30 * DAY)
      at.jar.set('__Host-ag_sudoku', token)
      return at
    },
    rows: (sql: string) => db.raw.prepare(sql).all().map(row => ({ ...row })) as { [column: string]: string | number | null }[],
    /** Every value of every table as one text, to look for what must not be there. */
    everything: () => ['players', 'sessions', 'records', 'games'].map(table => JSON.stringify(db.raw.prepare(`SELECT * FROM ${table}`).all())).join('\n'),
    /** All that the ranking keeps, to see that nothing has changed. */
    kept: () => JSON.stringify(['runs', 'standings', 'faces'].map(table => db.raw.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all())),
    async close() { await library.close(); db.close() },
  }
}
export type World = Awaited<ReturnType<typeof openWorld>>

export async function codeOf(response: Response): Promise<[status: number, code: string | undefined]> {
  return [response.status, ((await response.json()) as { error?: { code: string } }).error?.code]
}
export const playerOf = async (at: Browser): Promise<Player | null> => ((await (await at.get('/api/me')).json()) as MeAnswer).player
/** The whole answer to a sync. */
export async function synced(at: Browser, request: Partial<SyncRequest> = {}): Promise<SyncAnswer> {
  const response = await at.post('/api/sync', { since: 0, records: [], games: [], ...request })
  if (!response.ok) throw new Error(`sync: ${response.status} ${await response.text()}`)
  return response.json() as Promise<SyncAnswer>
}
/** The answer without the skill, which is a matter of its own: skill.spec.ts. */
export async function syncOf(at: Browser, request: Partial<SyncRequest> = {}): Promise<SyncAnswer> {
  const { skill: _, ...answer } = await synced(at, request)
  return answer
}
export const skillAt = async (at: Browser, zone?: number): Promise<Skill | null | undefined> => ((await (await at.get(`/api/me${zone === undefined ? '' : `?zone=${zone}`}`)).json()) as MeAnswer).skill
