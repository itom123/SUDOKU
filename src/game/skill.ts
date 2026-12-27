/**
 * How strong a player is, and which board of the day fits him. Browser and server use this one file. It has no clock, no store and
 * no language: the same runs always give the same skill. Why it is done this way, and how well it works, stands in docs/DAILY.md,
 * "How well does a board fit"; tools/prove-skill.ts puts it to the test.
 *
 * Three things are kept apart. Reach: how hard the techniques are that he finds by himself, counted in tiers. Pace: how fast he works
 * where nothing holds him up. Habit: how many hints he takes that he could do without. A board is too hard for him when it asks for
 * more than his reach, not because it takes him long, and not because he had the hint that he always has.
 */
import type { StageRecord } from '../../worker/src/wire.ts'
import { RUNGS } from '../data/days.ts'
import { splitRun } from './run.ts'
import { MODES, parTime, type Mode, type RunFacts, type Score } from './score.ts'

/** What has to be known of a board. `size` is the length of a row: 9, 10, 12 or 15. */
export interface BoardFacts { effort: number; tier: number; size: number }

/** The usual board of each of the twelve rungs: from the middle of its range of effort. The first nine are 9 x 9, each with a tier more. */
export const USUAL: readonly BoardFacts[] = RUNGS.map(({ effort: [low, high], tier, shape }) => ({ effort: Math.round(Math.sqrt(low * high)), tier, size: Number(shape) }))
export const TOP = USUAL.length

/** What a board tells of the player who sat before it. */
export interface Evidence extends BoardFacts {
  /** The board. */
  stage: string
  /** The run. From two places the same run counts once. A record knows none. */
  run: string | null
  /** When it was finished, or touched last, ms since 1970. */
  at: number
  /** The date where the player was, YYYY-MM-DD. Without one it is the date in UTC. */
  day?: string
  /** Begun, and not finished on the day of the last move. */
  left: boolean
  /** Par over the time he took. Null when it is not known. */
  tempo: number | null
  /** Null when the board was not clean and nobody knows how many there were. That counts as one or more, which it mostly was. */
  hints: number | null
  slips: number
  mode: Mode | null
  /** He had finished the same board before. */
  again: boolean
}

/** Plain data, so JSON.stringify writes it as it is, in some 400 bytes; readSkill reads it back. */
export interface Skill {
  readonly v: 1
  /** For each reach of REACHES how likely it is, in parts of 100,000, and what goes with it: log2 of his pace, in hundredths, and how many hints he takes on a 9 x 9 board that he could do without, in thousandths. */
  readonly odds: readonly number[]
  readonly pace: readonly number[]
  readonly habit: readonly number[]
  /** How uncertain the pace is: its variance, in ten thousandths. */
  readonly doubt: number
  readonly runs: number
  /** The longest board that he has finished, in minutes. */
  readonly longest: number
  /** The last day with a run, counted from 1970, and how many such days there were since the first one or since a long break. */
  readonly day: number
  readonly days: number
  /** The rung of that day, and of the one before. */
  readonly rung: number
  readonly was: number
  /** The hardest tier that he has finished without help. */
  readonly shown: number
  /** Which of the last four runs that say something point down: a bit for each, the newest the lowest. */
  readonly low: number
}

// What is taken for granted ---------------------------------------------------------------------------------------------------

const REACHES = Array.from({ length: 22 }, (_, i) => 0.5 + i / 2)
/**
 * Before the first run. Many who come are new to the game: they find single digits at most, and need four times par. Of the others
 * every reach is as likely as any other. Whoever reaches further is quicker as a rule, but far from always.
 */
const NEWCOMERS = 4, THEIR_PACE = -2, DOUBT_AT_FIRST = 0.81
const isNew = (reach: number): boolean => reach < 2
/** Twice the work of the same tier is as hard as the same work of so many tiers more. */
const LOAD = 0.4
/** The work of filling a 9 x 9 board on which nothing is hidden. */
const PLAIN = 62
/** How fast the chance falls when a board asks for more than his reach. Luck and accidents are always possible. */
const SLOPE = 0.42, LUCK = 0.03
/** On a board just as hard as his reach a pattern takes him so many looks more than one that he knows well; with each tier to spare it is less by the second. */
const LOOKS = 1.7, EASIER = 1.2
/** Of a board that takes so many minutes every second one stays unfinished. Whoever has finished longer ones stays with a board that takes so many times as long as the longest of them. */
const PATIENCE = 120, LONGER = 3
/** The scatter of his time from board to board, log2. When he needed help he took it at once, or after so much longer a look, which scatters more. */
const NOISE = 0.42, LATE = 1, WIDE = 0.5
/** A time that nothing explains is a clock that ran on, or he has changed for good. So it makes the pace so much more uncertain, and some of them in a row move it. */
const CHANGED = 0.3
/** So often a board that he could do is left all the same, because something calls him away. */
const CALLED_AWAY = 0.2
/**
 * So many hints without need are taken for granted on a 9 x 9 board. That counts for as much as so many boards that he has played, and
 * of these the last ones count for so many. More than one on a board is no habit: whoever needs one more for each tier would be
 * carried to the top by a habit that grows with the boards.
 */
const HABIT = 0.1, BOARDS = 2, MEMORY = 30, MOST = 1
/** When he needed one hint, he needs a second one so often, and so on. */
const MORE = 0.35
/** How much a run counts on a board that he knows. */
const AGAIN = 0.25
/** With each day so much of the odds passes to either side, and the pace gets so much more uncertain: people learn and forget. After a day of play so much more passes upwards, because playing teaches. */
const LEAK = 0.02, LEARNS = 0.01, LOOSER = 0.004
/** So likely it is on any day that somebody else sits there from now on: a child with the device of its father. */
const STRANGER = 0.005
/** After so many days without a run he begins anew, with what is still known of him. */
const BREAK = 60

/** A rung fits from this chance to do it without more help than always, and stays until the chance falls below the second. Below the third it is lost. */
export const GOOD = 0.72, KEEP = 0.65, LOST = 0.3
/** For the first step up, as long as he has not played three boards, the chance has to be better: whoever is slow may be new, and a newcomer who gets a wrong board leaves. */
export const CAREFUL = 0.88, FIRST_BOARDS = 3
/** In his first days he can go up by two rungs at once. */
export const FIRST_DAYS = 7
/** About par: no slower than two thirds of his own pace, and his own pace is never asked to be faster than par. */
export const ABOUT = 2 / 3

// What to expect --------------------------------------------------------------------------------------------------------------

const log2 = Math.log2, square = (x: number): number => x * x
/** How hard a board is, in tiers: that of its hardest technique, and a little more where the work is more than usual. */
export const demandOf = ({ effort, tier, size }: BoardFacts): number => tier + LOAD * log2(effort * 9 / size / USUAL[tier - 1]!.effort)
/** The part of the work that patterns make. The rest is plain filling, which grows with the cells and with the length of a row. */
const patternsIn = ({ effort, tier, size }: BoardFacts): number => (tier > 1 ? Math.max(0, 1 - PLAIN * (size / 9) ** 3 / effort) : 0)
const askOf = (board: BoardFacts) => ({ demand: demandOf(board), patterns: patternsIn(board), par: parTime(board.effort, board) / 60_000 })
type Ask = ReturnType<typeof askOf>

/** The chance to find every pattern without help. `spare`: his reach less what the board asks for. */
const alone = (spare: number): number => LUCK + (1 - 2 * LUCK) / (1 + Math.exp(-spare / SLOPE))
/** Log2 of par over his time. He loses much on a board full of patterns near to his reach, and little where one is hidden among fifty plain digits. */
const tempoAt = (reach: number, pace: number, { demand, patterns }: Ask): number => pace - log2(1 + LOOKS * patterns * 2 ** (EASIER * (demand - reach)))
const chanceAt = (reach: number, tempo: number, longest: number, ask: Ask): number => alone(reach - ask.demand) / (1 + square(square(ask.par / 2 ** tempo / Math.max(PATIENCE, LONGER * longest))))

/** Without the zero below zero, which JSON does not know. */
const whole = (value: number): number => Math.round(value) || 0
const sum = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0)
/** What to expect of a player on a board: his chance to do it without more help than he always takes, and par over his time. `pace`: the same where nothing holds him up. */
export interface Outlook { chance: number; tempo: number; pace: number }
export function outlook({ odds, pace, longest }: Skill, board: BoardFacts): Outlook {
  const ask = askOf(board), all = sum(odds)
  let chance = 0, tempo = 0, own = 0
  odds.forEach((one, i) => {
    const reach = REACHES[i]!, his = pace[i]! / 100, now = tempoAt(reach, his, ask)
    chance += one * chanceAt(reach, now, longest, ask); tempo += one * now; own += one * his
  })
  return { chance: chance / all, tempo: 2 ** (tempo / all), pace: 2 ** (own / all) }
}

// Learning --------------------------------------------------------------------------------------------------------------------

export function emptySkill(): Skill {
  const odds = REACHES.map(reach => (isNew(reach) ? NEWCOMERS : 1)), all = sum(odds)
  return {
    v: 1, odds: odds.map(one => whole(100_000 * one / all)), pace: REACHES.map(reach => whole(100 * (isNew(reach) ? THEIR_PACE : 0.14 * reach - 1.3))), habit: REACHES.map(() => whole(1000 * HABIT)),
    doubt: whole(10_000 * DOUBT_AT_FIRST), runs: 0, longest: 0, day: 0, days: 0, rung: 1, was: 1, shown: 0, low: 0,
  }
}

const DAY = 86_400_000
/** A date as a number. It is read as UTC everywhere, so no clock and no time zone has a say. */
const dayNumber = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY)
/** The day of a run. Without a date, or with one that does not exist, it is the day in UTC. */
const dayOf = ({ at, day = '' }: { at: number; day?: string }): number => dayNumber(day) || Math.floor(at / DAY)

/** The odds, and what goes with them times the odds: of these a part can pass to a neighbour. */
const sumsOf = ({ odds, pace, habit }: Skill): number[][] => [[...odds], ...[pace, habit].map(list => list.map((one, i) => one * odds[i]!))]
const STRANGERS = sumsOf(emptySkill())
/** So many days go by, and what was known gets less sharp: each day a little of each reach passes to its neighbours, and a little of what is believed of a stranger comes back. */
function rest(skill: Skill, days: number): Skill {
  if (!skill.runs || !(days > 0)) return skill
  const sums = sumsOf(skill), [odds, pace, habit] = sums as [number[], number[], number[]], last = odds.length - 1
  for (let day = 0; day < Math.min(days, BREAK); day++) {
    // Only on the first of these days he has played.
    const up = day ? LEAK : LEAK + LEARNS
    sums.forEach((list, k) => {
      for (let i = 0, below = 0; i <= last; i++) {
        const one = list[i]!, comes = up * (below - (i < last ? one : 0)) + LEAK * ((i < last ? list[i + 1]! : 0) - (i ? one : 0))
        list[i] = (1 - STRANGER) * (one + comes) + STRANGER * STRANGERS[k]![i]!
        below = one
      }
    })
  }
  return { ...skill, odds, pace: pace.map((one, i) => one / odds[i]!), habit: habit.map((one, i) => one / odds[i]!), doubt: Math.min(10_000 * DOUBT_AT_FIRST, skill.doubt + 10_000 * LOOSER * days) }
}

/**
 * The hints that he had, forty at most. In a guided run the game may tell at once that a digit is wrong, and a board can be filled by
 * trying: so there each slip beyond one for 27 cells, which no careless hand explains, is worth a hint. Any other slip has cost its
 * time, and the time counts already.
 */
const hintsIn = ({ hints, slips, mode, size }: Evidence): number | null => (hints === null ? null : Math.min(40, hints + (mode === 'guided' ? Math.max(0, slips - Math.floor(size * size / 27)) : 0)))
/**
 * How likely so many hints are for somebody who can do the board and takes only what he always takes, and for somebody who cannot,
 * and needs one or more beside. As long as his habit is known from a few boards only, the number is spread wider than chance alone
 * would do it: that is the negative binomial distribution.
 */
function hintOdds(hints: number | null, habit: number, boards: number, cells: number): [can: number, cannot: number] {
  const share = cells / (boards + cells), shape = habit * boards
  let can = (1 - share) ** shape, cannot = 0
  if (hints === null) return [1 - can, 1]
  if (!hints) return [can, LUCK]
  for (let i = 0; i < hints; i++) { cannot = MORE * cannot + (1 - MORE) * can; can *= (shape + i) / (i + 1) * share }
  return [can, cannot]
}
const bell = (off: number, variance: number): number => Math.exp(-off * off / 2 / variance) / Math.sqrt(variance)

/** What a player is after one more run. Runs have to come in the order of time: for a list use skillOf. */
export function learn(skill: Skill, run: Evidence): Skill {
  const day = Math.max(skill.day, dayOf(run)), gone = day - skill.day, before = rest(skill, gone), next = skill.runs > 0 && gone > 0
  const rung = next ? step(before) : before.rung, was = next ? before.rung : before.was

  const ask = askOf(run), hoped = outlook(before, run).tempo, took = !run.left && run.tempo && run.tempo > 0 && run.tempo < Infinity ? log2(run.tempo) : null
  const doubt = before.doubt / 10_000, spread = doubt + NOISE ** 2, weight = run.again ? AGAIN : 1
  const hints = hintsIn(run), cells = (run.size / 9) ** 2, boards = BOARDS + Math.min(before.runs, MEMORY)
  const pace = before.pace.map(one => one / 100), habit = before.habit.map(one => one / 1000)
  /** Of the odds after this run: where he could do the board himself, where his time was as expected, and where nothing explains it. */
  let himself = 0, expected = 0, strange = 0
  // Each reach becomes more likely the better it explains the run. There are two ways to do so: he could do the board, or he could not.
  const odds = before.odds.map((one, i) => {
    const reach = REACHES[i]!, tempo = tempoAt(reach, pace[i]!, ask), can = run.left ? chanceAt(reach, tempo, before.longest, ask) : alone(reach - ask.demand), [easy, hard] = run.left ? [CALLED_AWAY, 1] : hintOdds(hints, habit[i]!, boards, cells)
    const off = took === null ? 0 : took - tempo, known = took === null ? 1 : bell(off, spread)
    // Beside the bell curve lies a little ground, more of it on the slow side: the clock runs on while the door bell rings.
    const ground = took === null ? 0 : off < 0 ? 0.05 : 0.01, did = can * easy * (known + ground), not = (1 - can) * hard * (took === null ? 1 : (bell(took - pace[i]!, spread) + bell(took - pace[i]! + LATE, spread + WIDE)) / 2)
    const now = one * (run.again ? (did + not) ** AGAIN : did + not), sure = did / (did + not), clear = known / (known + ground)
    himself += now * sure
    if (took !== null) { expected += now * sure * clear; strange += now * sure * (1 - clear); pace[i]! += weight * sure * clear * doubt / spread * off }
    if (!run.left) habit[i]! += weight * sure * (Math.min(MOST, (hints ?? 1) / cells) - habit[i]!) / (boards + 1)
    return now
  })
  const all = sum(odds)

  const failed = run.left || himself < all / 2, down = failed || (took !== null && took < log2(ABOUT * hoped)), usual = demandOf(USUAL[rung - 1]!)
  // A run on a board above his rung does not point down, and one far below it says nothing.
  const says = down ? ask.demand <= usual + 0.5 : ask.demand >= usual - 1
  // Two runs that have led one rung down do not lead a second one down: only the last of them is remembered.
  const lately = rung < before.rung ? 1 : before.low
  const after: Skill = {
    v: 1, odds: odds.map(one => Math.max(1, whole(100_000 * one / all))), pace: pace.map(one => whole(100 * one)), habit: habit.map(one => whole(1000 * one)),
    doubt: whole(10_000 * Math.min(DOUBT_AT_FIRST, doubt - weight * expected / all * doubt * doubt / spread + CHANGED * strange / all)), runs: before.runs + 1,
    // A clock that ran on does not make him patient: no more is believed than what was to be expected.
    longest: took === null ? before.longest : Math.max(before.longest, Math.min(DAY / 60_000, whole(ask.par / Math.max(2 ** took, hoped)))),
    day, days: next && gone >= BREAK ? 1 : before.days + Number(next || !before.runs), rung, was,
    shown: failed ? before.shown : Math.max(before.shown, run.tier), low: says ? (lately << 1 | Number(down)) & 15 : lately,
  }
  // On the very first day the first boards can already lift him to the second rung.
  return after.days === 1 && after.rung === 1 && leavesTheFirst(after) ? { ...after, rung: 2 } : after
}

/**
 * The skill from a list of runs in any order, as two devices bring them. A run that is there twice counts once, and as finished if
 * one of the two says so. A record, which knows little, counts only where there is no run of the same board.
 */
export function skillOf(list: Iterable<Evidence>): Skill {
  const all = [...list], done = new Set(all.flatMap(({ run, stage, left }) => (run && !left ? [stage] : []))), runs = new Map<string, Evidence>()
  const nameOf = ({ run, stage }: Evidence): string => run ?? stage
  for (const one of all) {
    const other = runs.get(nameOf(one))
    if (!one.run && done.has(one.stage)) continue
    if (!other || Number(one.left) - Number(other.left) < 0 || (one.left === other.left && one.at < other.at)) runs.set(nameOf(one), one)
  }
  return [...runs.values()].sort((a, b) => a.at - b.at || (nameOf(a) < nameOf(b) ? -1 : 1)).reduce(learn, emptySkill())
}

// The rung --------------------------------------------------------------------------------------------------------------------

/** `ahead`: so many tiers more than he has shown. */
function fits(skill: Skill, rung: number, least: number, ahead: number): boolean {
  const board = USUAL[rung - 1]
  if (!board || board.tier > skill.shown + ahead) return false
  const { chance, tempo, pace } = outlook(skill, board)
  return chance >= least && tempo >= ABOUT * Math.min(1, pace)
}
const leavesTheFirst = (skill: Skill): boolean => fits(skill, 2, skill.runs < FIRST_BOARDS ? CAREFUL : GOOD, 1)
/** The rung of the next day. */
function step(skill: Skill): number {
  const { rung, days, shown, low } = skill, bad = low & 1
  // Nobody understands a harder board on the day after one that did not go well.
  if (!bad) {
    if (rung === 1) return leavesTheFirst(skill) ? 2 : 1
    // Two rungs at once need a board of tier 3 that he has done: before that he has shown speed, and nothing of the patterns that wait there.
    if (days <= FIRST_DAYS && shown > 2 && fits(skill, rung + 2, GOOD, 2)) return rung + 2
    // The ninth rung asks for the hardest techniques of all, the tenth for more work. Whoever is not ready for the ninth goes past it.
    for (const by of [1, 2]) if (fits(skill, rung + by, GOOD, 1)) return rung + by
  }
  // Down only after two runs that point down: the last one, and another of the three before it. Where nobody would give him a chance any more he need not fail first.
  const chance = (at: number) => outlook(skill, USUAL[at - 1]!).chance
  if (rung === 1 || ((!bad || low === 1) && chance(rung) >= LOST) || fits(skill, rung, KEEP, TOP)) return rung
  return rung > 2 && chance(rung - 1) < chance(rung) ? rung - 2 : rung - 1
}

/** `start`: there is no run yet. */
export type Why = 'start' | 'same' | 'up' | 'two-up' | 'down' | 'two-down'
export interface FitContext { /** The date where the player is, YYYY-MM-DD. For a board of the archive too it is the date of today. */ today: string }
export interface Fit { rung: number; why: Why; chance: number; tempo: number }
/** The rung that fits today, and why it is another one than on the last day with a run. During a day it stays. */
export function fitRung(skill: Skill, { today }: FitContext): Fit {
  const gone = dayNumber(today) - skill.day, next = skill.runs > 0 && gone > 0, now = rest(skill, gone)
  const rung = next ? step(now) : skill.rung, by = rung - (next ? skill.rung : skill.was), { chance, tempo } = outlook(now, USUAL[rung - 1]!)
  return { rung, why: !skill.runs ? 'start' : by > 1 ? 'two-up' : by > 0 ? 'up' : by < -1 ? 'two-down' : by < 0 ? 'down' : 'same', chance, tempo }
}

// From what is stored ---------------------------------------------------------------------------------------------------------

const factsOf = ({ effort, tier, size }: BoardFacts): BoardFacts => ({ effort, tier, size })
const dated = (day: string | undefined) => (day === undefined ? {} : { day })
/** Where and when a run was. */
export interface Occasion { stage: string; run: string; at: number; day?: string }

/** A board that has just been finished, with the facts that its score is made of. */
export const fromFinish = ({ stage, run, at, day }: Occasion, { elapsed, slips, hints, mode, again }: RunFacts, board: BoardFacts): Evidence =>
  ({ ...factsOf(board), stage, run, at, ...dated(day), left: false, tempo: parTime(board.effort, board) / Math.max(1, elapsed), hints, slips, mode, again })
/** A row of the server's table `runs`; `parts` is the score that is kept there as JSON. */
export interface RunRow { id: string; stage: string; at: number; tempo: number; slips: number; mode: number; parts: Pick<Score, 'hints' | 'again'> }
/** The score takes 0.9 for each hint, so it tells how many there were. */
export const fromRun = ({ id, stage, at, tempo, slips, mode, parts }: RunRow, board: BoardFacts): Evidence =>
  ({ ...factsOf(board), stage, run: id, at, left: false, tempo, hints: whole(Math.log(Math.max(0.005, parts.hints)) / Math.log(0.9)), slips, mode: MODES[mode] ?? null, again: parts.again < 1 })
/**
 * A record knows the best time, and whether the board was once finished clean. When it was not, the game has helped him: with a
 * hint, or by telling him of a wrong digit. `hints` is the fewest with which he has finished it, where the record knows that.
 */
export const fromRecord = ({ stage, first, best, clean, plays, hints }: StageRecord & { hints?: number }, board: BoardFacts, day?: string): Evidence =>
  ({ ...factsOf(board), stage, run: null, at: first, ...dated(day), left: false, tempo: parTime(board.effort, board) / Math.max(1, best), hints: clean ? 0 : hints ?? null, slips: 0, mode: null, again: plays > 1 })
/**
 * A saved board counts as left from the day after its last move on. Null before that, and when less than a tenth of it is filled:
 * then he has only had a look. Once it is finished after all it is no longer among the saved ones, and its run counts instead.
 */
export function fromGame({ stage, state, at }: { stage: string; state: string; at: number }, board: BoardFacts & { /** Cells to fill. */ empty: number }, { today, day }: { today: string; day?: string }): Evidence | null {
  const { run } = splitRun(state), written = new Map(run?.log.map(({ cell, digit }) => [cell, digit]))
  if (!run || dayNumber(today) <= dayOf({ at, ...dated(day) }) || [...written.values()].filter(Boolean).length < board.empty / 10) return null
  return { ...factsOf(board), stage, run: run.id, at, ...dated(day), left: true, tempo: null, hints: run.hints, slips: 0, mode: run.mode, again: false }
}

/** A skill that was kept as JSON. Null when it is damaged or of another version: then it is made anew from the runs. */
export function readSkill(value: unknown): Skill | null {
  if (typeof value !== 'object' || value === null) return null
  const inside = (one: unknown, low: number, high: number): one is number => Number.isInteger(one) && (one as number) >= low && (one as number) <= high
  const list = (one: unknown, low: number, high: number): one is number[] => Array.isArray(one) && one.length === REACHES.length && one.every(each => inside(each, low, high))
  const { v, odds, pace, habit, doubt, runs, longest, day, days, rung, was, shown, low } = value as { [key in keyof Skill]?: unknown }
  return v === 1 && list(odds, 1, 100_000) && list(pace, -3000, 3000) && list(habit, 0, 1000 * MOST) && inside(doubt, 0, 10_000) && inside(runs, 0, 1e9) && inside(longest, 0, DAY / 60_000) && inside(day, 0, 1e6) && inside(days, 0, 1e6)
    && inside(rung, 1, TOP) && inside(was, 1, TOP) && inside(shown, 0, 9) && inside(low, 0, 15) ? { v, odds, pace, habit, doubt, runs, longest, day, days, rung, was, shown, low } : null
}
