/**
 * The calls of the ranking. Like those of api.ts they never throw: an answer is what was asked for, or a short code that
 * says why not. What was read is good for 15 seconds, as long as the server keeps its own answers.
 */
import { MODES, type Mode, type Score } from '../game/score.ts'
import { readSkill, type Skill } from '../game/skill.ts'
import { SPANS, type Appearance, type BestRun, type PlayerCard, type Ranking, type RankRow, type RunAnswer, type RunRequest, type Span, type Trace, type Why } from '../../worker/src/ranking-wire.ts'
import { KEEPALIVE, zoneHere } from './api.ts'

export type { Appearance, BestRun, PlayerCard, RankChange, Ranking, RankRow, RunAnswer, RunRequest, Span, Trace, Why } from '../../worker/src/ranking-wire.ts'

/** As in api.ts. `not_found`: this player is not, or no longer, in the ranking. */
export type RankingRefusal = 'offline' | 'server_error' | 'slow_down' | 'signed_out' | 'not_found'
export type RankingAnswer<T> = { ok: true; value: T } | { ok: false; code: RankingRefusal }
/** `not_counted`: the server has played the run through and cannot count it. `already_sent`: it has it, and says no more. */
export type SentAnswer = RankingAnswer<RunAnswer> | { ok: false; code: 'not_counted'; why: Why } | { ok: false; code: 'already_sent' }

export interface RankingApi {
  /** `day` as YYYY-MM-DD, in the player's own calendar. */
  ranking(span: Span, day: string): Promise<RankingAnswer<Ranking>>
  player(id: string): Promise<RankingAnswer<PlayerCard>>
  send(run: RunRequest): Promise<SentAnswer>
  /**
   * Leaves the ranking or joins it; `name` stands there instead of the display name. `player` says whose appearance it is: when
   * somebody else has signed in meanwhile, in another tab, the answer is `signed_out`, and he keeps his own.
   */
  show(as: Appearance & { player?: string }): Promise<RankingAnswer<true>>
  /** What was read counts no more: somebody else plays here, or a new run has come in. */
  forget(): void
}

export const FRESH = 15_000
const KNOWN: readonly string[] = ['slow_down', 'signed_out', 'not_found'] satisfies RankingRefusal[]
const WHYS: readonly string[] = ['log', 'givens', 'order', 'unsolved', 'long', 'fast', 'closed', 'taken'] satisfies Why[]

// What came is read field by field: a part that is missing or new must not break the page.

type Body = { readonly [field: string]: unknown }
const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const numberOf = (value: unknown): number => (isNumber(value) ? value : 0)
const readNow = (value: unknown): RankRow['now'] => (isBody(value) && typeof value.stage === 'string' ? { stage: value.stage, share: isNumber(value.share) ? Math.min(1, Math.max(0, value.share)) : null } : null)
const readTrace = (value: unknown): Trace => (Array.isArray(value) ? value.flatMap((moment): Trace => (Array.isArray(moment) && isNumber(moment[0]) ? [[moment[0], moment[1] === 1 ? 1 : 0]] : [])) : [])

function readRow(value: unknown): RankRow | null {
  if (!isBody(value)) return null
  const { id, name, rank, score, modes, tape, trace, rung } = value
  // Without these a row says nothing.
  if (typeof id !== 'string' || typeof name !== 'string' || !isNumber(rank) || !isNumber(score)) return null
  const [strict, classic, guided] = Array.isArray(modes) ? modes.map(numberOf) : []
  return {
    id, name, me: value.me === true, rank, score, boards: numberOf(value.boards), clean: numberOf(value.clean), slips: numberOf(value.slips), tempo: numberOf(value.tempo),
    modes: [strict ?? 0, classic ?? 0, guided ?? 0], tape: typeof tape === 'string' ? tape : '', now: readNow(value.now), last: numberOf(value.last), ...(trace !== undefined && { trace: readTrace(trace) }), ...(isNumber(rung) && { rung }),
  }
}
/** Every item read, or undefined when the list is no list or one of them is not as agreed. */
function readAll<T>(value: unknown, read: (item: unknown) => T | null): T[] | undefined {
  if (!Array.isArray(value)) return undefined
  const all = value.map(read)
  return all.includes(null) ? undefined : all as T[]
}
function readRanking(body: Body): Ranking | undefined {
  const rows = readAll(body.rows, readRow), mine = isBody(body.mine) ? body.mine : {}
  if (!rows || !SPANS.includes(body.span as Span)) return undefined
  return {
    span: body.span as Span, of: numberOf(body.of), rows, until: isNumber(body.until) ? body.until : null,
    mine: { shown: mine.shown !== false, name: typeof mine.name === 'string' ? mine.name : null },
  }
}
function readScore(value: unknown): Score | null {
  if (!isBody(value) || !isNumber(value.total)) return null
  const part = (name: keyof Score, otherwise: number) => (isNumber(value[name]) ? value[name] : otherwise)
  return { total: value.total, board: part('board', value.total), tempo: part('tempo', 1), slips: part('slips', 1), mode: part('mode', 1), hints: part('hints', 1), bare: part('bare', 1), again: part('again', 1), fit: part('fit', 1) }
}
function readBest(value: unknown): BestRun | null {
  if (!isBody(value)) return null
  const { stage, mode } = value, score = readScore(value.score)
  return typeof stage === 'string' && score && MODES.includes(mode as Mode) ? { stage, score, elapsed: numberOf(value.elapsed), slips: numberOf(value.slips), mode: mode as Mode, at: numberOf(value.at) } : null
}
function readCard(body: Body): PlayerCard | undefined {
  const row = readRow(body), best = readAll(body.best ?? [], readBest)
  return row && best ? { ...row, best } : undefined
}
function readSent(body: Body): RunAnswer | undefined {
  const score = readScore(body.score), rank = isBody(body.rank) ? body.rank : null
  if (!score) return undefined
  return {
    score, best: body.best === true, rank: rank && isNumber(rank.after) && isNumber(rank.of) ? { before: isNumber(rank.before) ? rank.before : null, after: rank.after, of: rank.of } : null,
    ...(body.late === true && { late: true as const }), ...(body.skill !== undefined && { skill: readSkill(body.skill) }),
  }
}

/** Hears what the server makes of a player with the run of this board, and when that run went out. */
export type SkillEar = (player: string, stage: string, skill: Skill | null, sent: number) => void
let ear: SkillEar = () => {}
/** The session listens here, because it keeps the skill, and the runs go another way than the sync. */
export const onSkill = (then: SkillEar): void => { ear = then }

export function createRankingApi(send: typeof fetch = (...request) => fetch(...request), now: () => number = Date.now, hear: SkillEar = (...news) => ear(...news)): RankingApi {
  /** What the server said, or null when nothing came back. */
  async function ask(path: string, body?: object): Promise<{ status: number; ok: boolean; body: Body } | null> {
    const text = body && JSON.stringify(body)
    try {
      const response = await send(`/api/${path}`, {
        credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15_000),
        // A finished run is on its way even when the page is closed at once.
        ...(text !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text, keepalive: new Blob([text]).size <= KEEPALIVE }),
      })
      const answer: unknown = await response.json().catch((error: unknown) => { if (error instanceof SyntaxError) return null; throw error })
      return { status: response.status, ok: response.ok, body: isBody(answer) ? answer : {} }
    } catch { return null }
  }
  const errorOf = (body: Body): Body => (isBody(body.error) ? body.error : {})
  function refusal(answer: Awaited<ReturnType<typeof ask>>): { ok: false; code: RankingRefusal } {
    if (!answer) return { ok: false, code: 'offline' }
    const { code } = errorOf(answer.body)
    return { ok: false, code: !answer.ok && KNOWN.includes(code as string) ? code as RankingRefusal : answer.status === 404 ? 'not_found' : 'server_error' }
  }
  async function call<T>(path: string, read: (body: Body) => T | undefined, body?: object): Promise<RankingAnswer<T>> {
    const answer = await ask(path, body), value = answer?.ok ? read(answer.body) : undefined
    return value === undefined ? refusal(answer) : { ok: true, value }
  }

  /** Good answers of the last 15 seconds, and those that are still on their way: whoever asks for the same waits for the same. */
  const kept = new Map<string, { until: number; answer: Promise<RankingAnswer<unknown>> }>()
  function once<T>(path: string, read: (body: Body) => T | undefined): Promise<RankingAnswer<T>> {
    const there = kept.get(path)
    if (there && now() < there.until) return there.answer as Promise<RankingAnswer<T>>
    const entry = { until: Infinity, answer: call(path, read) }
    kept.set(path, entry)
    void entry.answer.then(({ ok }) => { if (ok) entry.until = now() + FRESH; else if (kept.get(path) === entry) kept.delete(path) })
    return entry.answer
  }

  return {
    ranking: (span, day) => once(`ranking?span=${span}${span === 'day' ? `&day=${encodeURIComponent(day)}` : ''}`, readRanking),
    player: id => once(`player?id=${encodeURIComponent(id)}`, readCard),
    async send({ stage, elapsed, run, player }) {
      const sent = Date.now(), answer = await ask('run', { stage, elapsed, run, zone: zoneHere(), ...(player !== undefined && { player }) })
      const counted = answer && (answer.ok || answer.status === 409) ? readSent(answer.body) : undefined
      if (counted?.skill !== undefined && player !== undefined) hear(player, stage, counted.skill, sent)
      if (counted) { kept.clear(); return { ok: true, value: counted } }
      if (answer?.status === 409) return { ok: false, code: 'already_sent' }
      if (answer?.status !== 422) return refusal(answer)
      const { why } = errorOf(answer.body)
      return { ok: false, code: 'not_counted', why: WHYS.includes(why as string) ? why as Why : 'log' }
    },
    async show(as) {
      const answer = await call('ranking/me', () => true as const, as)
      kept.clear()
      return answer
    },
    forget: () => kept.clear(),
  }
}
export const rankingApi: RankingApi = createRankingApi()
