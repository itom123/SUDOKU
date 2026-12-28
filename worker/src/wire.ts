/**
 * What the browser and the server say to each other: types, limits and the checks of a request.
 * Both sides use this file, so it holds nothing that belongs to only one of them.
 */
import { FIRST_DAY } from '../../src/data/days.ts'
import type { Skill } from '../../src/game/skill.ts'

/** One finished board (`Record` in the contract). Merging is commutative and repeatable, so two devices never lose a result. */
export interface StageRecord {
  stage: string
  /** The first finish, ms epoch. Merged by min. */
  first: number
  /** The best time in ms. Merged by min. */
  best: number
  /** Finished once without hint or mistake. Merged by or. */
  clean: boolean
  /** Merged by max. */
  plays: number
  /** The fewest hints with which it was ever finished. Merged by min; missing when nobody knows. */
  hints?: number
}
/** One board in progress. */
export interface SavedGame {
  stage: string
  /** The packed game of src/game/save.ts; null when it was finished or cleared. */
  state: string | null
  elapsed: number
  /** The last move, ms epoch. */
  at: number
  /** Given by the server. */
  rev: number
}
/** `base` is the rev this copy grew from; 0 if it is new. */
export type SentGame = Omit<SavedGame, 'rev'> & { base: number }
export interface Settings { value: object; at: number }
export interface Player { id: string; username: string; displayName: string }

export interface SyncRequest {
  /** The cursor of the last answer; 0 the first time. */
  since: number
  records: StageRecord[]
  games: SentGame[]
  settings?: Settings
  /** Whose progress this is. When somebody else has signed in meanwhile, in another tab, the answer is `signed_out` and nothing is mixed up. */
  player?: string
  /** So many minutes are his clocks ahead of UTC. The server tells his days apart by it, and takes no time from him. */
  zone?: number
  /** The answer shall say his skill, also when nothing is new. A browser asks for it once on each of his days, or it would not hear what another one was told. */
  skill?: true
}
/**
 * `skill`: what the server makes of all that it has, null when it has neither a run nor a record. It costs some hundred rows, and
 * every move is a sync, so it comes only with the first answer on a day of the player or in a browser (`since` 0), when it was asked
 * for, and with records from elsewhere or of an earlier day.
 *
 * The first word of a day settles which rung he is offered on it, and from then on `day`, `rung` and `was` of the skill say so. The
 * skill in the answer to a run, and in that of /api/me, has the same form.
 */
export interface SyncAnswer { cursor: number; records: StageRecord[]; games: SavedGame[]; conflicts: SavedGame[]; settings?: Settings; skill?: Skill | null }
/** GET /api/me, where `?zone=` may stand. Without a session there is no `skill`. */
export interface MeAnswer { player: Player | null; skill?: Skill | null }
export interface LoginRequest { identifier: string; password: string; turnstileToken: string }

/** Most that one request may hold. `body`, `state` and `settings` are bytes. */
export const LIMITS = { body: 256 * 1024, records: 200, games: 64, state: 16 * 1024, settings: 16 * 1024 } as const

const STAGE = /^(?:[1-9]|1[0-2])-(?:[1-9]|1[0-2])$/
const DAILY = /^d-(20\d\d-\d\d-\d\d)-(?:[1-9]|1[0-2])$/
/** `1-1` to `12-12`, or `d-YYYY-MM-DD-1` to `-12` with a day that exists. */
export function isStage(id: unknown): id is string {
  if (typeof id !== 'string') return false
  const day = DAILY.exec(id)?.[1]
  if (!day) return STAGE.test(id)
  const at = Date.parse(`${day}T00:00:00Z`)
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(day)
}
/**
 * In the first hours of the game each day had one board, and its id had no rung. That board is gone, and what was played on it counts
 * no more (docs/DAILY.md, "Ids"). But a page from then may still be open, or be started once more, and it sends all that it has.
 */
const isGone = (item: unknown): boolean => isObject(item) && typeof item.stage === 'string' && item.stage.startsWith('d-') && isStage(`${item.stage}-1`)

// A packed game is base64url with a sign in front. Any visible ASCII passes, so that a new save format needs no new server.
const PACKED = /^[\x21-\x7e]+$/
export const isState = (state: unknown): state is string | null =>
  state === null || (typeof state === 'string' && state.length <= LIMITS.state && PACKED.test(state))

const isObject = (value: unknown): value is { [key: string]: unknown } => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= most
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
/** From twelve hours behind UTC to fourteen ahead. */
export const isZone = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= -720 && (value as number) <= 840
const byteLength = (text: string): number => new TextEncoder().encode(text).length

function readRecord(value: unknown): StageRecord | null {
  if (!isObject(value)) return null
  const { stage, first, best, clean, plays, hints } = value
  return isStage(stage) && isCount(first) && isCount(best) && typeof clean === 'boolean' && isCount(plays) && (hints === undefined || isCount(hints))
    ? { stage, first, best, clean, plays, ...(hints !== undefined && { hints }) } : null
}
function readGame(value: unknown): SentGame | null {
  if (!isObject(value)) return null
  const { stage, state, elapsed, at, base } = value
  return isStage(stage) && isState(state) && isCount(elapsed) && isCount(at) && isCount(base) ? { stage, state, elapsed, at, base } : null
}
export function readSettings(value: unknown): Settings | null {
  if (!isObject(value) || !isObject(value.value) || !isCount(value.at)) return null
  try {
    return byteLength(JSON.stringify(value.value)) <= LIMITS.settings ? { value: value.value, at: value.at } : null
  } catch { return null } // nested too deeply to be written
}
/** Every item read, but for boards that are gone. Null when the list is no list, too long, holds a bad item or names a stage twice. */
function readList<T extends { stage: string }>(value: unknown, most: number, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > most) return null
  const stages = new Set<string>(), out: T[] = []
  for (const item of value) {
    if (isGone(item)) continue // the rest of the request counts all the same
    const good = read(item)
    if (!good || stages.has(good.stage)) return null
    stages.add(good.stage)
    out.push(good)
  }
  return out
}

/** So many days a clock may be ahead. */
const AHEAD = 31 * 86_400_000
/** Whether anybody can have played this board: before the first day there was none, and what lies far ahead has not come. */
function isReal(stage: string, now: number): boolean {
  const date = stage.slice(2, 12)
  return !stage.startsWith('d-') || (date >= FIRST_DAY && Date.parse(date) < now + AHEAD)
}
/**
 * The known fields of a sync request, or null when anything in it is not as agreed. Boards that nobody can have played are left
 * out: with the twelve boards of all days from 2000 to 2099 one account could fill the database.
 */
export function readSync(value: unknown, now = Date.now()): SyncRequest | null {
  if (!isObject(value) || !isCount(value.since)) return null
  const records = readList(value.records, LIMITS.records, readRecord)
  const games = readList(value.games, LIMITS.games, readGame)
  const settings = value.settings === undefined ? undefined : readSettings(value.settings)
  const { player, zone, skill } = value
  if (!records || !games || settings === null || !(player === undefined || isText(player, 100)) || !(zone === undefined || isZone(zone)) || !(skill === undefined || skill === true)) return null
  return {
    since: value.since, records: records.filter(({ stage }) => isReal(stage, now)), games: games.filter(({ stage }) => isReal(stage, now)),
    ...(settings && { settings }), ...(player !== undefined && { player }), ...(zone !== undefined && { zone }), ...(skill && { skill }),
  }
}

export type AccountStep = 'start' | 'finish'
export type AccountRequest = { email: string; purpose: 'register' | 'recover' } & (
  | { turnstileToken: string }
  | { code: string; password: string; username?: string }
)

export function readAccount(step: AccountStep, value: unknown): AccountRequest | null {
  if (!isObject(value)) return null
  const { purpose, turnstileToken, code, password, username } = value
  if (purpose !== 'register' && purpose !== 'recover') return null
  if (!isText(value.email, 254)) return null
  const email = value.email.trim()
  if (!/^[^@\s\p{Cc}]+@[^@\s\p{Cc}]+$/u.test(email)) return null
  if (step === 'start') return isText(turnstileToken, 2048) ? { email, purpose, turnstileToken } : null
  if (typeof code !== 'string' || !/^[0-9]{8}$/.test(code) || !isText(password, 1024)) return null
  if (purpose === 'recover' && username === undefined) return { email, purpose, code, password }
  if (!isText(username, 254) || !username.trim() || /\p{Cc}/u.test(username)) return null
  return { email, purpose, code, password, username: username.trim() }
}

/** The three fields of the sign-in. An e-mail address has at most 254 signs, a Turnstile token 2048. */
export function readLogin(value: unknown): LoginRequest | null {
  if (!isObject(value)) return null
  const { identifier, password, turnstileToken } = value
  if (!isText(identifier, 254) || !isText(password, 1024) || !isText(turnstileToken, 2048)) return null
  // The library cuts some control signs off a name that `trim` leaves on. With them one name could be tried under any number of spellings.
  const name = identifier.trim()
  return name && !/\p{Cc}/u.test(name) ? { identifier, password, turnstileToken } : null
}
