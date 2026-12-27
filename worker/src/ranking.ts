/**
 * Runs and the ranking. The browser sends how a board was played. The server plays that through again on its own copy of the
 * board, works out the score by itself and keeps the run. What the runs of a player come to stands in one row for each ranking,
 * so whoever looks at a ranking reads one row for each player, and never the runs.
 */
import { beginOf, dayNumber, hasBegun, isOpen } from '../../src/data/days.ts'
import { dayOf } from '../../src/game/campaign.ts'
import { replay, slipsOf, unpackRun, type Fault, type Run } from '../../src/game/run.ts'
import { MODES, parTime, scoreOf, type RunFacts, type Score } from '../../src/game/score.ts'
import { fromFinish } from '../../src/game/skill.ts'
import { factsOf, openBoards, placesOf, readBoard, type ServerBoard } from './boards.ts'
import type { Database, Env, Statement } from './env.ts'
import { cookieOf, guard, json, readJson, refuse } from './http.ts'
import {
  fitOf, NAME, readAppearance, readRunRequest, ROWS, RUN_BODY, signsIn, strengthOf, tapeSign, tidyName, TRACE,
  type BestRun, type PlayerCard, type Ranking, type RankRow, type RunAnswer, type RunRequest, type Span, type Trace, type Why,
} from './ranking-wire.ts'
import { findSession, hashOf, PLAYER, type cookieFor } from './session.ts'
import { asOffered, asTold, dateIn, knownOf, offerOn, playedAt, skillFrom, skillWith, tempoOf } from './skill.ts'

const HOUR = 3_600_000, DAY = 24 * HOUR, SMALL = 4 * 1024
const dateOf = (time: number): string => dateIn(0, time)
/** Monday 00:00 UTC of this week. The first day of 1970 was a Thursday. */
export function mondayOf(now: number): number { const today = Math.floor(now / DAY); return (today - (today + 3) % 7) * DAY }

// Judging a run

/** So many of a list, spread evenly over it. The last one always stays: the last digit says how long the run has taken. */
const thin = <T>(list: T[], most: number): T[] => (list.length <= most ? list : list.filter((_, i) => (i + 1) * most % list.length < most))
/**
 * The course of a run for everybody's eyes: when a digit was written that stayed, and when a slip was made. Never where, and
 * never which digit, because others may still have the board before them. The slips are those of the score, by the same rule.
 * They come first, and may take half of the room: a board of 15 x 15 has more digits than there is room for, and with these
 * alone its players would look flawless beside all others.
 */
export function traceOf({ log, mode }: Pick<Run, 'log' | 'mode'>, solution: ArrayLike<number>): Trace {
  const stayed = [...new Map(log.map(({ cell, at }) => [cell, at])).values()].sort((a, b) => a - b)
  const wrong = thin(slipsOf(log, solution, mode), Math.max(TRACE / 2, TRACE - stayed.length)), right = thin(stayed, TRACE - wrong.length)
  const points = (times: number[], kind: 0 | 1): Trace => times.map(at => [Math.floor(at / 1000), kind])
  return [...points(right, 0), ...points(wrong.map(({ at }) => at), 1)].sort((a, b) => a[0] - b[0])
}

interface Judged { run: Run; facts: RunFacts; /** Cells to fill. */ empty: number; /** Par over the time that he took. */ tempo: number }
/** Plays a run through on our own board. The answer is what its score needs, or why it does not count. */
export function judge({ elapsed, run: packed }: RunRequest, board: ServerBoard): Judged | Fault {
  const run = unpackRun(packed)
  if (!run) return 'log'
  const facts = replay(board, run, elapsed, false)
  if (typeof facts === 'string') return facts
  // Par counts for the part of the board that the player has filled himself. Else whoever presses Hint all the time is the fastest of all.
  const empty = board.givens.filter(digit => !digit).length, helped = new Set(run.log.flatMap(({ cell, digit, hint }) => (hint && digit ? [cell] : []))).size
  return { run, facts, empty, tempo: Math.min(99, (1 - helped / empty) * parTime(facts.effort, facts) / Math.max(1, elapsed)) }
}

/*
 * The statements. As in sync.ts, `?1` to `?3` belong to PLAYER wherever something is written: without a valid session it is null
 * and nothing happens. One run is one transaction: it is stored, the sums are worked out anew from the runs of the player, and the
 * rank before and after is noted. So two runs that arrive together count one after the other, each on what the other has left.
 */

/**
 * Stores a run under its id, once for all players. Whether the player had finished the board before is known from his runs, and
 * from his records, where the finishes of a guest and those without a run stand. The record of this very finish is sent at the
 * same moment and may arrive first. It is no earlier finish: it tells of a single one, with the time of this run to the second.
 * More than 300 runs a day are no play.
 *
 * `best`: of a stage it is the run with the highest score so far, of a day the first one on any of its boards, `from` the first
 * place `to` the last, while the day is `open`.
 */
const TAKE_RUN = `
  INSERT INTO runs (id, player_id, stage, place, nth, at, elapsed, slips, clean, mode, tempo, effort, tier, size, empty, score, parts, mark, trace, best, rank_before)
  SELECT sent ->> 'id', player, sent ->> 'stage', sent ->> 'place', earlier + 1, ?5, sent ->> 'elapsed', sent ->> 'slips', sent ->> 'clean', sent ->> 'mode', sent ->> 'tempo',
    sent ->> 'effort', sent ->> 'tier', sent ->> 'size', sent ->> 'empty', worth ->> 'score', worth ->> 'parts', worth ->> 'mark', sent ->> 'trace',
    sent ->> 'open' AND NOT EXISTS (SELECT 1 FROM runs WHERE player_id = player AND best = 1 AND place BETWEEN sent ->> 'from' AND sent ->> 'to' AND (place >= 1000 OR score >= worth ->> 'score')),
    (SELECT rank FROM ranks WHERE player_id = player AND span = ?6)
  FROM (
    SELECT player, sent, earlier, CASE WHEN earlier > 0 OR EXISTS (SELECT 1 FROM records WHERE player_id = player AND stage = sent ->> 'stage'
      AND (plays > 1 OR abs(best - (sent ->> 'elapsed')) > 1000)) THEN sent -> 'again' ELSE sent -> 'first' END AS worth
    FROM (SELECT id AS player, ?4 AS sent, ifnull((SELECT max(nth) FROM runs WHERE player_id = players.id AND place = ?4 ->> 'place'), 0) AS earlier FROM players WHERE id = ${PLAYER}))
  WHERE (SELECT count(*) FROM runs WHERE player_id = player AND at > ?5 - 86400000) < 300
  ON CONFLICT (id) DO NOTHING`

/**
 * What the campaign runs of a player come to: of each board the highest score, and of equal ones the earliest. That goes by
 * `nth` and not by the time, because the clocks of two servers differ. A query with one max() takes all other columns from the
 * row of the maximum. A run that counts brings a new board or a higher score; without one nothing is written.
 *
 * Only runs that can count are read, or every run would cost more than the one before. For all time these are the ones that
 * were the best of their board when they came, for a week its own, from `?5` on.
 */
const SUM_ALL = `
  INSERT INTO standings (player_id, span, score, slips, elapsed, reached, boards, clean, tempo, modes, marks)
  SELECT player_id, ?4, sum(score), sum(slips), sum(elapsed), max(at), count(*), sum(clean), avg(tempo), json_array(sum(mode = 0), sum(mode = 1), sum(mode = 2)), group_concat(mark, '')
  FROM (
    SELECT r.player_id, r.score, r.slips, r.elapsed, r.at, r.clean, r.tempo, r.mode, r.mark, max(r.score * 1000000000 - r.nth)
    FROM players p LEFT JOIN faces f ON f.player_id = p.id JOIN runs r INDEXED BY runs_best ON r.player_id = p.id
    WHERE p.id = ${PLAYER} AND ifnull(f.shown, 1) = 1 AND r.place <= 144 AND r.best = 1 GROUP BY r.place)
  GROUP BY player_id
  ON CONFLICT (player_id, span) DO UPDATE SET score = excluded.score, slips = excluded.slips, elapsed = excluded.elapsed, reached = excluded.reached,
    boards = excluded.boards, clean = excluded.clean, tempo = excluded.tempo, modes = excluded.modes, marks = excluded.marks
  WHERE excluded.score <> score OR excluded.boards <> boards`
const SUM_WEEK = SUM_ALL.replace('runs_best', 'runs_by_time').replace('r.best = 1', 'r.at >= ?5')
/** Each day has a ranking of its own, `d-` with the date, for all of its twelve boards. `?4` and `?5` are the places from which to which. */
const NOTE_DAYS = `
  INSERT INTO standings (player_id, span, score, slips, elapsed, reached, boards, clean, tempo, modes, marks, trace, rung)
  SELECT r.player_id, substr(r.stage, 1, 12), r.score, r.slips, r.elapsed, r.at, 1, r.clean, r.tempo, json_array(r.mode = 0, r.mode = 1, r.mode = 2), '', r.trace, r.place % 1000
  FROM players p LEFT JOIN faces f ON f.player_id = p.id JOIN runs r ON r.player_id = p.id
  WHERE p.id = ${PLAYER} AND ifnull(f.shown, 1) = 1 AND r.place BETWEEN ?4 AND ?5 AND r.best = 1
  ON CONFLICT (player_id, span) DO NOTHING`
/** The week before goes when there is a row for the new one, `?4`. Nobody asks for it any more. */
const DROP_WEEKS = `
  DELETE FROM standings WHERE player_id = ${PLAYER} AND span > 'w-' AND span < ?4
    AND EXISTS (SELECT 1 FROM standings week WHERE week.player_id = standings.player_id AND week.span = ?4)`

/** Notes the new rank beside the run, so that the same run gets the same answer again, whatever has happened since. */
const NOTE_RANK = `
  UPDATE runs SET rank_after = (SELECT rank FROM ranks WHERE player_id = runs.player_id AND span = ?5),
    rank_of = ifnull((SELECT total FROM ranks WHERE player_id = runs.player_id AND span = ?5), 0)
  WHERE id = ?4 AND player_id = ${PLAYER} AND rank_of IS NULL`
const ANSWER = `
  SELECT ${PLAYER} AS player, r.player_id AS owner, r.at, r.parts, r.best, r.rank_before AS before, r.rank_after AS after, r.rank_of AS "of"
  FROM (SELECT 1) LEFT JOIN runs r ON r.id = ?4`

/** Below 0 the owner of the game has taken the player out (worker/README.md). The player's own switch then changes nothing. */
const APPEAR = `
  INSERT INTO faces (player_id, shown, name) SELECT id, ?4, ?5 FROM players WHERE id = ${PLAYER}
  ON CONFLICT (player_id) DO UPDATE SET shown = CASE WHEN shown < 0 THEN shown ELSE excluded.shown END, name = excluded.name`
const LEAVE = `DELETE FROM standings WHERE player_id = ${PLAYER}`
const APPEARANCE = `SELECT shown, name FROM faces WHERE player_id = ${PLAYER}`

/**
 * A line of ranking `?2`. Beside each player stands the board that he has saved last, if his last move was within three minutes
 * of `?3`, with the log of its run. The log stands behind the tilde. One of more than 2000 signs, which are some 300 digits, is
 * left out: it would take too long to read for a hundred players.
 */
const LINE = `
  SELECT p.id, p.username, p.display_name AS display, f.name AS chosen, s.score, s.boards, s.clean, s.slips, s.tempo, s.modes, s.marks, s.trace, s.rung, s.reached,
    (SELECT CASE WHEN state IS NOT NULL AND abs(at - ?3) < 180000
        THEN json_array(stage, CASE WHEN instr(state, '~') AND length(state) - instr(state, '~') <= 2000 THEN substr(state, instr(state, '~') + 1) END) END
      FROM games WHERE player_id = s.player_id ORDER BY rev DESC LIMIT 1) AS playing
  FROM standings s JOIN players p ON p.id = s.player_id LEFT JOIN faces f ON f.player_id = s.player_id`
/** The order is that of the index and of the view `ranks`. */
const FIRST_LINES = LINE + ` WHERE s.span = ?2 ORDER BY s.score DESC, s.slips, s.elapsed, s.reached, s.player_id LIMIT ?1`
const LINE_OF = LINE + ` WHERE s.span = ?2 AND s.player_id = ?1`
const PLACE_IN = `SELECT count(*) AS total, (SELECT rank FROM ranks WHERE player_id = ?1 AND span = ?2) AS rank FROM standings WHERE span = ?2`
/** `stands`: the player is in a ranking, be it only that of a day. Whoever is not shown is in none. */
const FACE = `
  SELECT p.id, p.username, p.display_name AS display, f.name AS chosen, ifnull(f.shown, 1) AS shown, EXISTS (SELECT 1 FROM standings WHERE player_id = p.id) AS stands
  FROM players p LEFT JOIN faces f ON f.player_id = p.id WHERE p.id = ?1`
const BEST_RUNS = `
  SELECT stage, parts, elapsed, slips, mode, at FROM (
    SELECT stage, parts, elapsed, slips, mode, at, score, max(score * 1000000000 - nth) FROM runs WHERE player_id = ?1 AND place <= 144 AND best = 1 GROUP BY place)
  ORDER BY score DESC, at LIMIT 12`

interface AnswerRow { player: string | null; owner: string | null; at: number; parts: string; best: number; before: number | null; after: number | null; of: number | null }
interface Face { id: string; username: string; display: string; chosen: string | null }
interface Line extends Face { score: number; boards: number; clean: number; slips: number; tempo: number; modes: string; marks: string; trace: string | null; rung: number | null; reached: number; playing: string | null }
interface Place { total: number; rank: number | null }
type BestRow = Omit<BestRun, 'score' | 'mode'> & { parts: string; mode: number }

// What the others see

/**
 * The name for the others: the one that the player has chosen, else his display name. Where he has none, the library gives us his
 * user name in its place, and some people write their address there. Both are for signing in and stay private. An address may
 * stand there in the wide signs of East Asia, or without its end, because the library's names are cut after 100 signs.
 */
export function nameOf({ username, display, chosen }: Omit<Face, 'id'>): string {
  if (chosen !== null) return chosen
  const name = tidyName(display), plain = (text: string) => text.normalize('NFKC').toLowerCase()
  return plain(name) === plain(tidyName(username)) || /\S@\S/.test(plain(name)) ? '' : signsIn(name).slice(0, NAME).join('').trim()
}
const NOTHING = '0'.repeat(144)
/** The marks of the runs, `001a` for the first board, as one sign for each of the 144. */
function tapeOf(marks: string): string {
  const tape = Array.from(NOTHING)
  for (let i = 0; i < marks.length; i += 4) tape[Number(marks.slice(i, i + 3)) - 1] = marks[i + 3]!
  return tape.join('')
}
/**
 * How full a board in progress is, by the log of its run. Digits count, right or wrong: nothing else may be known of them. For a
 * board of a day it is good to a few percent, because how many cells are empty there is only known by its rung.
 */
function shareOf(stage: string, packed: string): number | null {
  const run = unpackRun(packed), board = factsOf(stage)
  if (!run || !board) return null
  const written = new Map(run.log.map(({ cell, digit }) => [cell, digit]))
  return Math.min(1, two([...written.values()].filter(Boolean).length / board.empty))
}
const two = (value: number): number => Math.round(value * 100) / 100
/** Unpacking logs takes most of the time of an answer. So one answer unpacks 30,000 signs and no more, some 2 ms, the first players first. */
function reader(): (playing: string | null) => RankRow['now'] {
  let left = 30_000
  return playing => {
    if (!playing) return null
    const [stage, run] = JSON.parse(playing) as [string, string | null]
    left -= run?.length ?? 0
    return { stage, share: run && left >= 0 ? shareOf(stage, run) : null }
  }
}
const rowOf = (row: Line, rank: number, me: boolean, nowOf = reader()): RankRow => ({
  id: row.id, name: nameOf(row), me, rank, score: row.score, boards: row.boards, clean: row.clean, slips: Math.round(10 * row.slips / row.boards) / 10,
  tempo: two(row.tempo), modes: JSON.parse(row.modes) as RankRow['modes'], tape: row.trace ? '' : tapeOf(row.marks), now: nowOf(row.playing), last: row.reached,
  ...(row.trace && { trace: JSON.parse(row.trace) as Trace }), ...(row.rung && { rung: row.rung }),
})
/** A player before his first run, who stands last: my own row, or the card of somebody who has only played boards of a day. */
const emptyRow = (face: Face, me: boolean, rank: number, tape: string): RankRow =>
  ({ id: face.id, name: nameOf(face), me, rank, score: 0, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape, now: null, last: 0 })

/** Which ranking is meant, and until when something can still change in it. Null when there is none. */
function spanOf(asked: URLSearchParams, now: number): { span: Span; key: string; until: number | null } | null {
  const span = asked.get('span') ?? 'all', monday = mondayOf(now), date = asked.get('day') ?? dateOf(now)
  if (span === 'all') return { span, key: 'all', until: null }
  if (span === 'week') return { span, key: `w-${dateOf(monday)}`, until: monday + 7 * DAY }
  // A day is over 26 hours after its first end on Earth, and one more for clocks that are wrong: the end of isOpen in src/data/days.ts.
  return span === 'day' && dayNumber(date) >= 0 && (isOpen(date, now) || hasBegun(date, now)) ? { span, key: `d-${date}`, until: beginOf(date) + 51 * HOUR } : null
}

// The routes

interface Call { request: Request; env: Pick<Env, 'DB' | 'ASSETS'>; origin: string }
type Route = [method: string, answer: (call: Call) => Promise<Response>]

const signedOut = () => refuse(401, 'signed_out')
const notCounted = (why: Why): Response => json({ error: { code: 'not_counted', why } }, 422)

/** The routes of runs and of the ranking, for the table in app.ts. `cookie` and `now` are those of the app. */
export function rankingRoutes({ cookie, now }: { cookie: ReturnType<typeof cookieFor>; now: () => number }): [path: string, route: Route][] {
  /** Who asks. `headers` make his cookie last longer when it is time for that. */
  async function visitor(db: Database, request: Request, hash: string) {
    const time = now(), found = await findSession(db, hash, time)
    if (!found) return null
    const headers: { [name: string]: string } = found.until ? { 'Set-Cookie': cookie.keep(cookieOf(request, cookie.name)!, found.until, time) } : {}
    return { id: found.player.id, hash, time, headers }
  }
  const hashIn = (request: Request) => hashOf(cookieOf(request, cookie.name)), storedOf = openBoards()

  async function takeRun({ request, env: { DB, ASSETS }, origin }: Call): Promise<Response> {
    guard(request, origin)
    const hash = await hashIn(request)
    if (!hash) return signedOut()
    const sent = readRunRequest(await readJson(request, RUN_BODY))
    if (!sent) return refuse(400, 'bad_request')
    const who = await visitor(DB, request, hash)
    if (!who || (sent.player !== undefined && sent.player !== who.id)) return signedOut()

    const { id: player, time, headers } = who, { stage, elapsed, zone = 0 } = sent, day = dayOf(stage)

    // Before its day has begun a board is nobody's to play. After its end the run still counts for the player, but for no ranking.
    const open = !day || isOpen(day.date, time), stored = open || hasBegun(day.date, time) ? await storedOf(ASSETS, stage) : null
    if (!stored) return notCounted('closed')
    const board = readBoard(stage, stored), judged = judge(sent, board)
    if (typeof judged === 'string') return notCounted(judged)
    const { run: { id, log }, facts, empty, tempo } = judged, { place, effort, tier, shape: { n: size } } = board, { slips, hints, mode } = facts

    // The skill before this run. The record of this very finish may be here already, and the board may have been left for some days.
    const known = await knownOf(DB, player, zone, time), evidence = known.evidence.filter(one => one.stage !== stage || (one.run && !one.left)), before = skillFrom(evidence)
    const today = dateIn(zone, time), played = playedAt(time, known.evidence.find(one => one.stage === stage && !one.run && !one.again)?.at)
    /** How well a board of a day fitted him on the day on which he finished it: by the rung that he was offered on that day. */
    function fitOn(date: string): number | undefined {
      if (!day) return undefined
      const skill = date === today ? before : skillFrom(evidence.filter(one => one.day <= date))
      return fitOf(skill && asOffered(skill, offerOn(known, date)), day, date)
    }
    const fitNow = fitOn(today), fitThen = dateIn(zone, played) === today ? fitNow : fitOn(dateIn(zone, played))
    /** Its worth as the first run on this board, or as a later one, which he has finished just now. Which of them it is only the database knows. */
    function worth(again: boolean): { score: number; parts: Score; mark: string } {
      const fit = again ? fitNow : fitThen, parts = scoreOf({ ...facts, again, ...(fit !== undefined && { fit }) })
      return { score: parts.total, parts, mark: day ? '' : String(place).padStart(3, '0') + tapeSign(mode, strengthOf(parts.total, effort)) }
    }
    const [from, to] = day ? placesOf(day.date) : [place, place], trace = day && open ? traceOf({ log, mode }, board.solution) : null
    const taken = { id, stage, place, from, to, open, elapsed, slips, clean: !slips && !hints, mode: MODES.indexOf(mode), tempo, effort, tier, size, empty, trace, first: worth(false), again: worth(true) }

    const monday = mondayOf(time), week = `w-${dateOf(monday)}`, span = !day ? 'all' : open ? `d-${day.date}` : ''
    const statement = (sql: string, ...values: (string | number)[]) => DB.prepare(sql).bind(hash, time, player, ...values)
    const results = await DB.batch<AnswerRow>([
      statement(TAKE_RUN, JSON.stringify(taken), time, span),
      ...(!day ? [statement(SUM_ALL, 'all'), statement(SUM_WEEK, week, monday), statement(DROP_WEEKS, week)] : open ? [statement(NOTE_DAYS, from, to)] : []),
      ...(span ? [statement(NOTE_RANK, id, span)] : []),
      statement(ANSWER, id),
    ])
    const row = results.at(-1)!.results[0]!
    if (row.player === null) return signedOut()
    if (row.owner === null) return refuse(429, 'slow_down', { 'Retry-After': '3600' })
    if (row.owner !== row.player) return notCounted('taken')
    const parts = JSON.parse(row.parts) as Score, again = parts.again < 1, at = again ? time : played, asks = { effort, tier, size }
    // A run that was sent once more is among those that were read.
    const after = evidence.some(one => one.run === id) ? before! : skillWith(evidence, before, { ...fromFinish({ stage, run: id, at, day: dateIn(zone, at) }, { ...facts, again }, asks), tempo: tempoOf(asks, elapsed) })
    return json({
      score: parts, rank: row.of ? { before: row.before, after: row.after!, of: row.of } : null, best: row.best === 1, ...(day && !isOpen(day.date, row.at) && { late: true }),
      // The rung of a day is not written down here: runs that have waited come in before the records that belong to them.
      skill: asTold(known, after, today),
    } satisfies RunAnswer, 200, headers)
  }

  async function ranking({ request, env: { DB } }: Call): Promise<Response> {
    const hash = await hashIn(request), asked = spanOf(new URL(request.url).searchParams, now())
    if (!hash) return signedOut()
    if (!asked) return refuse(400, 'bad_request')
    const who = await visitor(DB, request, hash)
    if (!who) return signedOut()
    const { span, key, until } = asked
    const { line, place: { total, rank }, face, others } = await read(DB, who.id, key, who.time, DB.prepare(FIRST_LINES).bind(ROWS, key, who.time))
    if (!face) return signedOut() // erased a moment ago
    const nowOf = reader(), rows = (others as Line[]).map((other, i) => rowOf(other, i + 1, other.id === who.id, nowOf))
    const shown = face.shown === 1, absent = shown && !line
    if (line && rank! > ROWS) rows.push(rowOf(line, rank!, true))
    if (absent) rows.push(emptyRow(face, true, total + 1, span === 'day' ? '' : NOTHING))
    return json({ span, of: total + Number(absent), rows, until, mine: { shown, name: face.chosen } } satisfies Ranking, 200, who.headers)
  }

  async function player({ request, env: { DB } }: Call): Promise<Response> {
    const hash = await hashIn(request), id = new URL(request.url).searchParams.get('id') ?? ''
    if (!hash) return signedOut()
    if (!id || id.length > 100) return refuse(404, 'not_found')
    const who = await visitor(DB, request, hash)
    if (!who) return signedOut()
    const { line, place: { total, rank }, face, others } = await read(DB, id, 'all', who.time, DB.prepare(BEST_RUNS).bind(id)), me = id === who.id
    const row = line ? rowOf(line, rank!, me) : face && (me ? face.shown : face.stands) ? emptyRow(face, me, total + 1, NOTHING) : null
    if (!row) return refuse(404, 'not_found')
    const best = (others as BestRow[]).map(({ parts, mode, ...run }): BestRun => ({ ...run, score: JSON.parse(parts) as Score, mode: MODES[mode]! }))
    return json({ ...row, best } satisfies PlayerCard, 200, who.headers)
  }

  /** A player's line in a ranking, if he has one, and his place; `more` is asked in the same moment, so that all of it fits together. */
  async function read(db: Database, id: string, key: string, time: number, more: Statement) {
    const [line, place, face, others] = await db.batch<unknown>([db.prepare(LINE_OF).bind(id, key, time), db.prepare(PLACE_IN).bind(id, key), db.prepare(FACE).bind(id), more])
    return { line: line!.results[0] as Line | undefined, place: place!.results[0] as Place, face: face!.results[0] as Face & { shown: number; stands: number } | undefined, others: others!.results }
  }

  async function appear({ request, env: { DB }, origin }: Call): Promise<Response> {
    guard(request, origin)
    const hash = await hashIn(request)
    if (!hash) return signedOut()
    const wanted = readAppearance(await readJson(request, SMALL))
    if (!wanted) return refuse(400, 'bad_request')
    const who = await visitor(DB, request, hash)
    if (!who || (wanted.player !== undefined && wanted.player !== who.id)) return signedOut()
    const statement = (sql: string, ...values: (string | number | null)[]) => DB.prepare(sql).bind(hash, who.time, who.id, ...values), monday = mondayOf(who.time)
    const results = await DB.batch<{ shown: number; name: string | null }>([
      statement(APPEAR, Number(wanted.shown), wanted.name),
      // Whoever comes back gets his rows again, with the runs that he has made in the meantime.
      ...(wanted.shown ? [statement(SUM_ALL, 'all'), statement(SUM_WEEK, `w-${dateOf(monday)}`, monday), statement(NOTE_DAYS, 1000, Number.MAX_SAFE_INTEGER)] : [statement(LEAVE)]),
      statement(APPEARANCE),
    ])
    const [mine] = results.at(-1)!.results
    return mine ? json({ shown: mine.shown === 1, name: mine.name }, 200, who.headers) : signedOut()
  }

  return [
    ['/api/run', ['POST', takeRun]],
    ['/api/ranking', ['GET', ranking]],
    ['/api/player', ['GET', player]],
    ['/api/ranking/me', ['POST', appear]],
  ]
}
