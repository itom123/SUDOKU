/**
 * How strong a player is, by all that the server has of him: his runs, the records of boards that he has finished without one, and
 * the boards that he has left. It is worked out anew each time and stored nowhere, so it can never be out of date. Only the rung that
 * he was told first on a day is written down. What the skill means, and which board of a day follows from it, is the matter of
 * src/game/skill.ts.
 */
import { parTime } from '../../src/game/score.ts'
import { emptySkill, fitRung, fromGame, fromRecord, fromRun, learn, skillOf, type BoardFacts, type Evidence, type RunRow, type Skill } from '../../src/game/skill.ts'
import { factsOf } from './boards.ts'
import type { Database } from './env.ts'
import { shownBefore } from './ranking-wire.ts'
import type { StageRecord } from './wire.ts'

/**
 * Only the last ones are read, or a run would cost more with every run before it. With so many of each the rung is the same as with
 * everything since the first day in 96 of 100 cases for somebody who plays one board a day, in 89 for three a day, and as near to the
 * right one in both. An answer that tells the skill reads some 600 rows for it at most, and works 3 ms on them.
 */
export const LAST = 200
/** A log of more signs, which are some 300 digits, is left out, and so are more open boards than these: reading them would take too long. */
const LOG = 2000, OPEN = 40

const RUNS = `
  SELECT id, stage, at, elapsed, slips, mode, parts, effort, tier, size FROM runs WHERE player_id = ?1 ORDER BY at DESC LIMIT ${LAST}`
const RECORDS = `
  SELECT stage, first, best, clean, plays, hints FROM records WHERE player_id = ?1 ORDER BY rev DESC LIMIT ${LAST}`
/** The boards in progress among the last saved ones. Whoever leaves one that he has finished before shows nothing by that. */
const GAMES = `
  SELECT stage, at, substr(state, instr(state, '~')) AS state FROM (SELECT stage, state, at, rev FROM games WHERE player_id = ?1 ORDER BY rev DESC LIMIT ${LAST}) game
  WHERE instr(state, '~') AND length(state) - instr(state, '~') <= ${LOG} AND NOT EXISTS (SELECT 1 FROM records WHERE player_id = ?1 AND stage = game.stage)
  ORDER BY rev DESC LIMIT ${OPEN}`
const OFFER = 'SELECT offer_from AS "from", offer_day AS day, offer_rung AS rung, offer_was AS was FROM players WHERE id = ?1'
/** Of two devices that ask at the same moment the faster one settles the day for both. */
const SETTLE = 'UPDATE players SET offer_from = ?2, offer_day = ?3, offer_rung = ?4, offer_was = ?5 WHERE id = ?1 AND offer_day < ?3'

const DAY = 86_400_000, MONTH = 30 * DAY
/** So long after his last move a board has not been left yet: he may be sitting before it while midnight passes, and only its clock goes on. The browser has the same number in src/game/daily.ts. */
export const STILL = 3 * 3_600_000
/** The date where the player is, whose clocks are `zone` minutes ahead of UTC. */
export const dateIn = (zone: number, at: number): string => new Date(at + zone * 60_000).toISOString().slice(0, 10)
/** A date as a skill counts it, in days since 1970. */
export const numberOf = (date: string): number => Date.parse(date) / DAY
/**
 * When a run was played that came in at `at`. Without a network it comes in later, perhaps on another day. Then the record of the same
 * finish knows it, from the player's own clock, if that can be believed. `first` is missing when there is none, or it tells of an earlier finish.
 */
export const playedAt = (at: number, first: number = at): number => (at - first < MONTH ? Math.min(at, first) : at)

/**
 * Par over the time that he took. The tempo that is stored with a run has the par of its day, and the calibration moves that: so for the
 * skill all runs are measured by the par of today. With hints nobody asks for the tempo.
 */
export const tempoOf = ({ effort, ...kind }: BoardFacts, elapsed: number): number => parTime(effort, kind) / Math.max(1, elapsed)

/** The rung that a player was told first on a day, and the one of his last day with a board before that, as it was shown to him; as in a skill. `from`: the first day on which he was told it. An offer stands until he plays. */
export interface Offer { from: number; day: number; rung: number; was: number }
/** `day`: where the player was, by his own clocks if they are not ahead. `came`: the same by our clock; of a record or a saved board nothing is known but his. */
type Piece = Evidence & { day: string; came: string }
/** `evidence`: all that speaks for his skill, each board once, in the order of time. `last`: his last offer that was written down. */
export interface Known { evidence: readonly Piece[]; last: Offer }

type Run = Omit<RunRow, 'parts' | 'tempo'> & BoardFacts & { parts: string; elapsed: number }
type Finish = Omit<StageRecord, 'clean' | 'hints'> & { clean: number; hints: number | null }
interface Open { stage: string; at: number; state: string }
export async function knownOf(db: Database, player: string, zone: number, now: number): Promise<Known> {
  const [runs, records, games, [last]] = (await db.batch<unknown>([RUNS, RECORDS, GAMES, OFFER].map(sql => db.prepare(sql).bind(player)))).map(({ results }) => results) as [Run[], Finish[], Open[], [Offer?]]
  // The times of records and saved boards come from the player's own clocks. One that is ahead must not count as a day that has not come: until then his rung would stand still.
  const seen = (at: number, came = at) => { const time = Math.min(at, now); return { at: time, day: dateIn(zone, time), came: dateIn(zone, Math.min(came, now)) } }
  const firsts = new Map(records.map(({ stage, first }) => [stage, first])), done = new Set(runs.map(({ stage }) => stage))
  const evidence = [
    ...runs.map(({ effort, tier, size, elapsed, parts: kept, ...run }): Piece => {
      const parts = JSON.parse(kept) as RunRow['parts'], board = { effort, tier, size }
      return { ...fromRun({ ...run, tempo: tempoOf(board, elapsed), parts }, board), ...seen(playedAt(run.at, parts.again < 1 ? undefined : firsts.get(run.stage)), run.at) }
    }),
    ...records.flatMap(({ clean, hints, ...record }): Piece[] => {
      const board = done.has(record.stage) ? null : factsOf(record.stage)
      return board ? [{ ...fromRecord({ ...record, clean: clean === 1, ...(hints !== null && { hints }) }, board), ...seen(record.first) }] : []
    }),
    ...games.flatMap(({ stage, state, at }): Piece[] => {
      const board = now - at < STILL ? null : factsOf(stage), when = seen(at), left = board && fromGame({ stage, state, at: when.at }, board, { today: dateIn(zone, now), day: when.day })
      return left ? [{ ...left, ...when }] : []
    }),
  ]
  return { evidence: evidence.sort((a, b) => a.at - b.at), last: last ?? NOTHING }
}
/** Null when there is nothing to judge by. */
export const skillFrom = (list: readonly Evidence[]): Skill | null => (list.length ? skillOf(list) : null)
/** The skill with one more run. Nearly always that is the latest one, and then it is one step from the skill before. */
export const skillWith = (list: readonly Evidence[], before: Skill | null, run: Evidence): Skill =>
  (list.every(({ at }) => at < run.at) ? learn(before ?? emptySkill(), run) : skillOf([...list, run]))

// The rung of a day -----------------------------------------------------------------------------------------------------------

/** What he was told when he was told nothing yet: everybody begins on the first rung. */
const NOTHING: Offer = { from: 0, day: 0, rung: 1, was: 1 }
/** A board that nobody on Earth can finish was left. That says nothing about anybody, but with it `learn` lets a day begin: what was known fades, and a step down uses up the runs that it came from. */
const SILENT: Evidence = { stage: '', run: '', at: 0, left: true, tempo: null, hints: 0, slips: 0, mode: null, again: false, effort: 1e15, tier: 9, size: 9 }
/**
 * A skill with the rungs of an offer in it, as if its day had begun with them. So the browser finds the offer in the skill, and goes on
 * from it tomorrow. Only on his first day a newcomer keeps what he has: he is shown the first rung anyway, and tomorrow he goes on from
 * the second.
 */
export function asOffered(skill: Skill, { day, rung, was }: Pick<Skill, 'day' | 'rung' | 'was'>): Skill {
  const begins = day > skill.day
  if (!begins && skill.days === 1 && rung === 1) return skill
  return { ...(begins ? learn(skill, { ...SILENT, day: dateIn(0, day * DAY) }) : skill), runs: skill.runs, day, rung, was }
}
const isSettled = ({ last }: Known, today: string): boolean => last.day >= numberOf(today)
/**
 * What he is offered on a day. The first word stays for the whole of it: else a board that he had left would move the rung when he
 * goes on with it, because it speaks against him no more, and he would pay for the board that the game has given him.
 *
 * Before that word the offer follows from all that was over before the day began, and it goes on from the last one by one step. That is
 * what his browser does as well; and nobody gets to an easy rung at once by records that he has made up.
 */
export function offerOn({ evidence, last }: Known, today: string): Offer {
  const day = numberOf(today)
  if (day >= last.from && day <= last.day) return { ...last, day }
  // The day before: a run of yesterday comes in this morning, or he has flown to the west.
  if (day === last.from - 1) return { from: day, day, rung: last.was, was: last.was }
  // An offer stands until he plays. So his next day with a board had the same rung, and only the day after that goes on from it. With a
  // clock that is a day behind no board is ever of that day by its own date, but its run has come in on it.
  const start = day > last.day ? last : NOTHING, before = evidence.filter(({ day }) => day < today), since = (date: string): boolean => numberOf(date) >= start.day
  const played = before.find(({ day }) => since(day)) ?? before.findLast(({ came }) => since(came)), first = played?.day ?? today
  const then = skillOf(before.filter(({ day }) => day <= first)), told = asOffered(then, { ...start, day: numberOf(first) })
  const goOn = (skill: Skill): Skill => before.filter(({ day }) => day > first).reduce(learn, skill), next = goOn(told), free = told === then ? next : goOn(then)
  // Boards that he has brought from another device can say much more than all that was known of him. Then he need not climb there day by day.
  const { rung } = fitRung(next, { today }), most = fitRung(free, { today }).rung, jumps = most > rung + 2
  return { from: played || jumps ? day : start.from, day, rung: jumps ? most : rung, was: shownBefore(next, today) }
}
/**
 * The skill as he is told it: with the offer of the day in it, once that is settled. Before that only when he has played today: the
 * answer to a run may be on its way while the sync settles the day, and come in after it.
 */
export const asTold = (known: Known, skill: Skill, today: string): Skill => (isSettled(known, today) || skill.day >= numberOf(today) ? asOffered(skill, offerOn(known, today)) : skill)
/** `settles`: this is the first word of the day, and his browser has sent all that it has. So the offer is written down. */
export async function tellSkill(db: Database, player: string, zone: number, now: number, settles = false): Promise<Skill | null> {
  let known = await knownOf(db, player, zone, now)
  const today = dateIn(zone, now), skill = skillFrom(known.evidence)
  if (settles && !isSettled(known, today)) {
    const { from, day, rung, was } = offerOn(known, today), [, stored] = await db.batch<Offer>([db.prepare(SETTLE).bind(player, from, day, rung, was), db.prepare(OFFER).bind(player)])
    known = { ...known, last: stored!.results[0] ?? known.last }
  }
  return skill && asTold(known, skill, today)
}
