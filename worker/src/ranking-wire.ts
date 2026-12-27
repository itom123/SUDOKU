/**
 * What the browser and the server say to each other about runs and the ranking: types, limits and the checks of a request.
 * Both sides use this file, so it holds nothing that belongs to only one of them. The solutions of the boards are in
 * boards.json, which only ranking.ts reads: it must never get into the browser.
 */
import type { Fault } from '../../src/game/run.ts'
import { MODES, scoreOf, type Mode, type Score } from '../../src/game/score.ts'
import { demandOf, fitRung, USUAL, type Skill } from '../../src/game/skill.ts'
import { isStage, isZone } from './wire.ts'

// POST /api/run

export interface RunRequest {
  stage: string
  /** Ms on the clock. The same number as in the record of this finish: by it the server knows that both speak of one finish. */
  elapsed: number
  /** From packRun. */
  run: string
  /** Whose run this is. When somebody else has signed in meanwhile, the answer is `signed_out` and nothing is mixed up. */
  player?: string
  /** As in SyncRequest. */
  zone?: number
}
/** `before` is null when the player was not in this ranking yet. */
export interface RankChange { before: number | null; after: number; of: number }
export interface RunAnswer {
  score: Score
  /** In the ranking of all time, or for a board of a day in that of its day. Null while the player is not shown, and for a late run. */
  rank: RankChange | null
  /** From now on it is this run that counts for the board; for a day it is the first one that came in while the day was open. */
  best: boolean
  /** The day of this board was over. The run is kept, and counts for the days played and for the skill, but in no ranking. */
  late?: true
  /** As in SyncAnswer, with this run in it. */
  skill?: Skill | null
}
/** Why a run does not count (422). `closed`: a board of a day that has not begun anywhere. `taken`: somebody else has sent this run. */
export type Why = Fault | 'closed' | 'taken'

// The ranking of a day

/** With fewer runs nobody can say which rung fits, and most of these boards were given to him by the game. */
const KNOWN = 5
/** What a rung below his own costs, once and a second time; what each tier brings that a board asks for more than his own. worker/test/prove-ranking.ts shows that it has to be about these. */
const EASIER = 0.8, HARDER = 1.12, MOST = 1.25
const hasPlayedOn = (skill: Skill, today: string): boolean => skill.day >= Date.parse(today) / 86_400_000
/**
 * The rung that he was shown on his last day before today. Good boards lift a newcomer to the second rung on his very first day, but
 * the game shows him the first one until that day is over.
 */
export function shownBefore(skill: Skill, today: string): number {
  const hasPlayed = hasPlayedOn(skill, today), before = hasPlayed ? skill.was : skill.rung
  return before === 2 && skill.days === (hasPlayed ? 2 : 1) ? 1 : before
}
/**
 * How well a board of a day fitted the player: 1 on his own rung, less on an easier board, a little more on a harder one. In the
 * ranking of a day everybody plays the board of his rung, and with this nobody gains by taking an easier one. `skill`: before this
 * run. `today`: the date where the player is.
 */
export function fitOf(skill: Skill | null, { date, rung }: { date: string; rung: number }, today: string): number {
  if (!skill || skill.runs < KNOWN) return 1
  // What the game has offered him always fits. A board of yesterday may have been offered yesterday, by the rung of that day; and on
  // his first day a player is shown the first rung, although good boards lift him at once. Then the rung that is nearer to the board
  // counts, and what lies between the two fits as well: whoever took a board harder than the one of yesterday does not pay for it.
  const { rung: own } = fitRung(skill, { today }), offered = date < today || (skill.days === 1 && hasPlayedOn(skill, today)) ? shownBefore(skill, today) : own
  const near = Math.min(Math.max(own, offered), Math.max(Math.min(own, offered), rung))
  if (rung === near) return 1
  const harder = demandOf(USUAL[rung - 1]!) - demandOf(USUAL[near - 1]!)
  // An easy board brings a quarter more at most, so two rungs below cost as much as ten. The ninth asks for harder techniques than the larger boards above it, but for less time: it costs them one rung.
  const fit = rung < near ? EASIER ** Math.min(harder < 0 ? 2 : 1, near - rung) : Math.min(MOST, HARDER ** Math.max(0, harder))
  return Math.round(100 * fit) / 100
}

// GET /api/ranking and GET /api/player

export type Span = 'all' | 'week' | 'day'
export const SPANS: readonly Span[] = ['all', 'week', 'day']
/** So many players stand in an answer. My own row comes on top of that when it is lower. */
export const ROWS = 100

/** The course of a run: seconds on the clock, and 0 for a digit that stayed, 1 for a slip. */
export type Trace = [seconds: number, kind: 0 | 1][]
export const TRACE = 120

export interface RankRow {
  /** Says nothing about the player's account at the library. */
  id: string
  /** Plain text by others: never put it into a page as HTML. Empty when the player has no name that may be shown; the interface has a word for that. */
  name: string
  me: boolean
  /** From 1. */
  rank: number
  score: number
  /** Boards that count. 0 in my own row, which is always there and stands last as long as I have no run in this span, and on the card of a player who has only played boards of a day. */
  boards: number
  /** Those of them without a slip and without a hint. */
  clean: number
  /** Mis-attempts for each board, one decimal. */
  slips: number
  /** Mean of par / time: 2 is twice as fast as par. Two decimals. */
  tempo: number
  /** The runs that count, by mode: strict, classic, guided. */
  modes: [strict: number, classic: number, guided: number]
  /** 144 signs, one for each board in the order of the campaign: see readTape. Empty for a day, which has the trace instead. */
  tape: string
  /** The board that was touched in the last three minutes, and the share of its empty cells that are filled; null when that is not known. */
  now: { stage: string; share: number | null } | null
  /** When the last of the runs that count came in, by the clock of the server, ms; 0 without a run. */
  last: number
  /** Only for a day. */
  trace?: Trace
  /** Only for a day: which of its twelve boards it was. */
  rung?: number
}
/** How I appear: not at all, or with a name of my own in the place of the display name. */
export interface Appearance { shown: boolean; name: string | null }
export interface Ranking {
  span: Span
  /** Players in this ranking. */
  of: number
  /** The first hundred, best first, and my own row if it is lower. No row is mine while I am not shown. */
  rows: RankRow[]
  /** From this time on nothing is added any more: the next Monday 00:00 UTC, or for a day the moment at which it is over everywhere. Null for all time. */
  until: number | null
  mine: Appearance
}
export interface BestRun { stage: string; score: Score; elapsed: number; slips: number; mode: Mode; at: number }
/** Of all time. `best` holds the twelve highest scores, one for each board. */
export interface PlayerCard extends RankRow { best: BestRun[] }

// The tape

/** How much of what a board can give at most was reached, 1 to 9. */
export function strengthOf(total: number, effort: number): number {
  const most = scoreOf({ effort, elapsed: 0, slips: 0, hints: 0, mode: 'strict', bare: true, again: false }).total
  return Math.min(9, Math.max(1, Math.ceil(9 * total / most)))
}
/** Mode and strength in one sign of base 36: 1 to 9 strict, a to i classic, j to r guided. */
export const tapeSign = (mode: Mode, strength: number): string => (MODES.indexOf(mode) * 9 + strength).toString(36)
/** One entry for each board in the order of the campaign; null where no run counts. */
export const readTape = (tape: string): ({ mode: Mode; strength: number } | null)[] => Array.from(tape, sign => {
  const value = Number.parseInt(sign, 36), mode = MODES[Math.floor((value - 1) / 9)]
  return mode ? { mode, strength: (value - 1) % 9 + 1 } : null
})

// Names

/** Signs of a name, as people count them. */
export const NAME = 24
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter() : null
/** A letter with its accents, or an emoji with all its parts, is one sign. Without a segmenter (old browsers) the count is stricter. */
export const signsIn = (text: string): string[] => (segmenter ? Array.from(segmenter.segment(text), part => part.segment) : [...text])
/** Control signs, halves of signs, signs that turn the direction of the text, and all that cannot be seen. The two joiners and the signs that choose a form belong into some scripts and into emoji. */
const UNSEEN = /[\p{Cc}\p{Co}\p{Cs}\u2800\u{1D159}]|(?![\u200C\u200D\p{Variation_Selector}])[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
/**
 * A name as it can stand in a list beside others: one line, without control signs, without marks that turn the direction of
 * the text around them, without signs that cannot be seen, with four accents on a letter at most, and without chains of emoji
 * that only count as one sign. It stays plain text, so <b> is three signs like any others.
 */
export function tidyName(text: string): string {
  // What stood on both sides of a sign that goes may now join, so the usual form of the letters comes after that.
  const clean = text.replace(/\s+/g, ' ').replace(UNSEEN, '').normalize('NFC')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1')
    // Between spaces, and beside one another, the joiners are only invisible.
    .replace(/([\u200C\u200D])[\u200C\u200D]+/g, '$1').replace(/(^| )[\u200C\u200D]/g, '$1').replace(/[\u200C\u200D]( |$)/g, '$1')
  return signsIn(clean).filter(sign => sign.length <= 16).join('').replace(/ +/g, ' ').trim()
}
/** The name as it will be shown, or null when it is empty or too long. */
export function readName(text: string): string | null {
  const name = tidyName(text)
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) && signsIn(name).length <= NAME ? name : null
}

// The checks of a request

/** Bytes. The longest log that counts has 3,000 entries of up to six bytes, in base64. */
export const RUN_BODY = 32 * 1024
/** Nobody has a board before his eyes for 115 days. */
const LONGEST_TIME = 1e10

const isObject = (value: unknown): value is { [key: string]: unknown } => typeof value === 'object' && value !== null && !Array.isArray(value)
const isPlayer = (value: unknown): value is string | undefined => value === undefined || (typeof value === 'string' && value.length > 0 && value.length <= 100)

/** The known fields, or null when anything in them is not as agreed. The log itself is judged later, against its board. */
export function readRunRequest(value: unknown): RunRequest | null {
  if (!isObject(value)) return null
  const { stage, elapsed, run, player, zone } = value
  if (!isStage(stage) || !Number.isInteger(elapsed) || (elapsed as number) < 0 || (elapsed as number) > LONGEST_TIME || typeof run !== 'string' || !run || !isPlayer(player) || !(zone === undefined || isZone(zone))) return null
  return { stage, elapsed: elapsed as number, run, ...(player !== undefined && { player }), ...(zone !== undefined && { zone }) }
}
export function readAppearance(value: unknown): Appearance & { player?: string } | null {
  if (!isObject(value)) return null
  const { shown, name: wanted, player } = value
  if (typeof shown !== 'boolean' || !(wanted === null || typeof wanted === 'string') || !isPlayer(player)) return null
  const name = wanted === null ? null : readName(wanted)
  return wanted !== null && name === null ? null : { shown, name, ...(player !== undefined && { player }) }
}
