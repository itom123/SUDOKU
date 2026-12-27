/**
 * The board of the day for one player: which of the twelve he gets, and why; which days there are, and which he has played. It has no
 * clock and no store, so the same progress leads to the same board on every device. The pages find all this in
 * src/ui/app/session.ts, where it follows the player. The rules stand in docs/DAILY.md.
 */
import { STAGES } from '../data/boards.ts'
import { FIRST_DAY, RUNGS, boardsOf, dayNumber, type DayBoard, type Reader } from '../data/days.ts'
import { dayId, dayOf } from './campaign.ts'
import { dateHere, dayAfter, daysPlayed, type Records } from './records.ts'
import { TOP, USUAL, fitRung, fromGame, fromRecord, learn, skillOf, type BoardFacts, type Evidence, type Skill } from './skill.ts'
import type { Copy } from './store.ts'
import { fitOf, shownBefore } from '../../worker/src/ranking-wire.ts'

/** Finished boards, and boards in progress. */
export interface Progress { records: Records; games: ReadonlyMap<string, Copy> }
/** What the server has said of a player: nothing of a guest, or before its first answer. `day`: when it said so. `has`: this finished board is counted in it. */
export interface Told { skill: Skill | null; day: string; has(stage: string): boolean }
export const NOTHING_TOLD: Told = { skill: null, day: '', has: () => false }

// How strong he is ------------------------------------------------------------------------------------------------------------

/** `empty`: so many cells are left to fill. */
type Facts = BoardFacts & { empty: number }
const CAMPAIGN = new Map(STAGES.map(({ id, effort, tier, shape, givens }): [string, Facts] => [id, { effort, tier, size: Number(shape), empty: givens.split('.').length - 1 }]))
/**
 * A board of a day counts as the usual one of its rung. What it really asks for stands in the file of its day, and nobody loads the
 * files of a year for that. It costs nothing: of 1,500 invented players (tools/prove-skill.ts) 95.6 in 100 are then offered a rung
 * next to the right one after thirty boards, and 95.2 when each board is known to the letter.
 */
const DAILY = RUNGS.map(({ shape, givens: [least, most] }, i): Facts => ({ ...USUAL[i]!, empty: Number(shape) ** 2 - Math.round((least + most) / 2) }))
/** What the skill has to know of a board; null when there is none with this id. */
export function factsOf(id: string): Facts | null {
  const day = dayOf(id)
  return day ? DAILY[day.rung - 1]! : CAMPAIGN.get(id) ?? null
}

/** So long after his last move he may still be sitting before a board. The server has the same number, and a test compares the two. */
export const STILL = 3 * 3_600_000
/** The progress without such boards. They have not been left, though midnight has passed since the last move. */
export const withoutOpen = ({ records, games }: Progress, now: number): Progress => ({ records, games: new Map([...games].filter(([, { at }]) => now - at >= STILL)) })
/** What his boards tell: each that he has finished, and each that he has left, from the next day on. */
function evidenceOf(today: string, { records, games }: Progress): (Evidence & { day: string })[] {
  const finished = Array.from(records.values(), record => {
    const facts = factsOf(record.stage)
    return facts && fromRecord(record, facts, dateHere(record.first))
  })
  // Whoever leaves a board that he has finished before has shown nothing by that.
  const left = Array.from(games.values(), game => {
    const facts = records.has(game.stage) ? null : factsOf(game.stage)
    return facts && fromGame(game, facts, { today, day: dateHere(game.at) })
  })
  return [...finished, ...left].filter(one => one !== null) as (Evidence & { day: string })[]
}
/**
 * The skill of a guest comes from what lies on the device. Of a player the server knows more: the way of each run. Only what is not in
 * its last word is added from here, so each board counts once: what was finished without a network, and what was left on the day of
 * that word or later, because a board counts as left from the next day on.
 */
const skillFrom = (own: readonly (Evidence & { day: string })[], { skill, day: said, has }: Told): Skill =>
  (skill ? own.filter(({ stage, left, day }) => (left ? day >= said : !has(stage))).sort((a, b) => a.at - b.at).reduce(learn, skill) : skillOf(own))
/** The rung that fits a player. */
export interface Fitting {
  rung: number
  /** By so many rungs it has gone up since the last day on which he played, below 0 down. */
  moved: number
  /** Nobody knows anything of him yet. */
  start: boolean
  /** How likely he is to finish a usual board of this rung without help, and par over the time that he will take. */
  chance: number
  tempo: number
}
/** A date as a skill counts its days. */
const numberOf = (date: string): number => Date.parse(date) / 86_400_000
/** What he was offered on a day, and on his last day with a board before it, as he has seen it. */
type DayOffer = Pick<Skill, 'day' | 'rung' | 'was'>
const offerOf = ({ rung, moved }: Fitting, today: string): DayOffer => ({ day: numberOf(today), rung, was: rung - moved })
/** An offer as this browser writes it down. `left`: the boards that spoke against him then, because he had left them on an earlier day. */
export interface Note extends DayOffer { left: readonly string[] }
export const noteOf = (fit: Fitting, today: string, progress: Progress): Note => ({ ...offerOf(fit, today), left: evidenceOf(today, progress).filter(({ left }) => left).map(({ stage }) => stage) })
/** Null for anything else that lies in its place. */
export function readNote(value: unknown): Note | null {
  const { day, rung, was, left } = (value ?? {}) as { [field: string]: unknown }
  return Number.isInteger(day) && isRung(rung) && isRung(was) && Array.isArray(left) ? { day: day as number, rung, was, left } : null
}
export const isNoteOf = (note: Note | null, today: string): note is Note => note?.day === numberOf(today)

/**
 * The rung that fits on this day. Only what was over before the day began counts, so whatever he finishes on it changes nothing. As long
 * as nothing is there from before today, there is only the start.
 *
 * The first offer of a day stays. His boards alone would move it: one that he had left speaks against him only until he goes on with it.
 * So it is written down: by the server, whose word holds it in the skill, and in the browser, where `last` is the last one. The next
 * day goes on from there by one step. As long as he only looks at the game nothing new is known of him, and nothing moves.
 */
export function fitOn(today: string, progress: Progress, told = NOTHING_TOLD, last: DayOffer | null = null): Fitting {
  const own = evidenceOf(today, progress).filter(({ day }) => day < today), said = own.length ? told : NOTHING_TOLD
  let skill = skillFrom(own, said)
  if (skill.runs && skill.day < numberOf(today)) {
    const seen = last && last.day > (said.skill?.day ?? 0) ? last : said.skill, stays = seen && !own.some(({ day }) => numberOf(day) >= seen.day)
    const from = seen?.day === skill.day ? { ...skill, rung: seen.rung } : skill, { rung, was } = stays ? seen : { rung: fitRung(from, { today }).rung, was: from.rung }
    // The server puts its offer into the skill in the same way.
    skill = { ...skill, day: numberOf(today), days: skill.days + 1, rung, was }
  }
  const { rung, chance, tempo } = fitRung(skill, { today })
  return { rung, moved: rung - shownBefore(skill, today), start: !skill.runs, chance, tempo }
}
/**
 * `fit` in the facts of a run on a board of a day: how well this rung fitted the player before the run. The server works it out by the
 * same rule, and its number counts. Undefined for any other board, which has no such factor. `fit` is what the game has shown him on
 * this day. It takes the place of the rung that his boards say by now, but not on his first day, when nobody knew anything of him.
 */
export function fitFactor(id: string, today: string, progress: Progress, told: Told, fit: Fitting): number | undefined {
  const board = dayOf(id), own = board && evidenceOf(today, progress).filter(({ stage, day }) => stage !== id && day <= today)
  if (!own) return undefined
  const skill = skillFrom(own, told), playsOf = (stage: string): number => progress.records.get(stage)?.plays ?? 1
  // The word of the server may hold this very board as one that he had left. It is none of those before it, and with five of them the factor begins.
  const runs = Math.min(skill.runs, own.reduce((all, { stage }) => all + playsOf(stage), playsOf(id) - 1))
  return fitOf(fit.start ? skill : { ...skill, runs, days: skill.days + Number(skill.day < numberOf(today)), ...offerOf(fit, today) }, board, today)
}

// What he is offered ----------------------------------------------------------------------------------------------------------

/**
 * Why a day shows this rung. `started`: this board is under way, and of several it is the one that was touched last. `finished`: it
 * was the first one of this day that he has finished. `chosen`: he wanted it easier or harder, for this day and this visit. `fixed`:
 * the settings say so. `fits`: that is how strong he is. `start`: nobody knows yet.
 */
export type Reason = 'started' | 'finished' | 'chosen' | 'fixed' | 'fits' | 'start'
export interface Offer {
  rung: number
  why: Reason
  /** With `fits`: by so many rungs the offer has gone up since the last day on which he played, below 0 down. Else 0. */
  moved: number
}
/** What he wants himself: the rung for this day, if he has chosen one, and that of the settings, 0 for the one that fits. */
export interface Wish { chosen?: number; fixed: number }

export const isRung = (rung: unknown): rung is number => Number.isInteger(rung) && (rung as number) >= 1 && (rung as number) <= TOP
/** Which board of a day he gets. A day of the past takes the rung that fits him now. `fit` is asked for only when nothing else decides. */
export function offerFor(date: string, { records, games }: Progress, { chosen, fixed }: Wish, fit: () => Pick<Fitting, 'rung' | 'moved' | 'start'>): Offer {
  const ids = RUNGS.map(({ rung }) => dayId(date, rung))
  const first = <T extends { stage: string }>(all: ReadonlyMap<string, T>, order: (a: T, b: T) => number) => ids.flatMap(id => all.get(id) ?? []).sort(order)[0]
  const started = first(games, (a, b) => b.at - a.at), finished = first(records, (a, b) => a.first - b.first), own = started ?? finished
  if (own) return { rung: dayOf(own.stage)!.rung, why: started ? 'started' : 'finished', moved: 0 }
  if (isRung(chosen)) return { rung: chosen, why: 'chosen', moved: 0 }
  if (isRung(fixed)) return { rung: fixed, why: 'fixed', moved: 0 }
  const { rung, moved, start } = fit()
  return { rung, why: start ? 'start' : 'fits', moved }
}

// The archive -----------------------------------------------------------------------------------------------------------------

export interface Archive {
  /** Every day from the first one to the last one can be played. The last one is today. */
  first: string
  last: string
  /** How many days that are. */
  days: number
  /** Those of which he has finished a board. */
  played: ReadonlySet<string>
  /** The last one that he has not played; null when there is none. */
  unplayed: string | null
}
/** A clock that stands before the first day is wrong. Then there is the first day, and not nothing at all. */
export function archiveOf(records: Records, today: string): Archive {
  const last = dayNumber(today) > 0 ? today : FIRST_DAY, played = daysPlayed(records)
  let unplayed: string | null = last
  while (unplayed && played.has(unplayed)) unplayed = unplayed === FIRST_DAY ? null : dayAfter(unplayed, -1)
  return { first: FIRST_DAY, last, days: dayNumber(last) + 1, played, unplayed }
}

// The boards ------------------------------------------------------------------------------------------------------------------

/** Gives the board of any id of a day; null when there is none, an error when that cannot be told now. A day that was read stays in memory. */
export function openDays(read?: Reader): (id: string) => Promise<DayBoard | null> {
  const days = new Map<string, ReturnType<typeof boardsOf>>()
  return async id => {
    const day = dayOf(id)
    if (!day) return null
    const boards = days.get(day.date) ?? boardsOf(day.date, read)
    days.set(day.date, boards)
    // What has failed is asked for again the next time.
    return (await boards.catch(error => { days.delete(day.date); throw error }))?.[day.rung - 1] ?? null
  }
}
export const boardOf = openDays()
