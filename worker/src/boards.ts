/**
 * What the server knows of the boards. Those of the campaign are in boards.json. Those of the days lie beside the game, one file for
 * each day, because the Worker would grow with every day else: /judge/YYYY-MM-DD.json. Both hold solutions, so nobody else may read
 * them: boards.json never leaves the server, and for /judge/ the Worker answers 404 to everybody (app.ts, wrangler.jsonc).
 */
import { dayNumber, readIndex, RUNGS, sourceOf } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import type { Shape } from '../../src/engine/shape.ts'
import { dayOf } from '../../src/game/campaign.ts'
import { USUAL, type BoardFacts } from '../../src/game/skill.ts'
import boards from './boards.json' with { type: 'json' }
import type { Assets } from './env.ts'

/** Made by tools/make-server-boards.ts. */
export type Stored = [givens: string, solution: string, effort: number, tier: number]
const { stages, days: bank } = boards as unknown as { stages: { [id: string]: Stored | undefined }; days: Stored[][] }

/** The day and the rung of a board; of an id of the old form, which has no rung, it is rung 0. */
export interface Day { date: string; rung: number }
/** Null for a stage of the campaign. The id has passed isStage. */
export const dayIn = (stage: string): Day | null => dayOf(stage) ?? (stage.startsWith('d-') ? { date: stage.slice(2), rung: 0 } : null)
/** The board of an id of the old form. It goes with the bank, and so does every rung 0. */
const inBank = (date: string): Stored => { const n = dayNumber(date); return bank[n % 7]![Math.floor(n / 7) % 53]! }

export interface ServerBoard {
  shape: Shape; givens: Uint8Array; solution: Uint8Array; effort: number; tier: number
  /** Its number in the database: 1 to 144 in the campaign. A board of a day has a thousand for each day from the first one on, and its rung on top. */
  place: number
  day: Day | null
}
/** All boards of a day lie between these two places. */
export const placesOf = (date: string): [first: number, last: number] => { const first = 1000 * (dayNumber(date) + 1); return [first, first + RUNGS.length] }
export function readBoard(stage: string, [givens, solution, effort, tier]: Stored): ServerBoard {
  const { shape, grid } = decode(givens)!, day = dayIn(stage), [level = 0, number = 0] = stage.split('-').map(Number)
  return { shape, givens: grid, solution: decode(solution)!.grid, effort, tier, day, place: day ? placesOf(day.date)[0] + day.rung : (level - 1) * 12 + number }
}

/** So many days stay in memory, with some 3 kB each. Nearly all runs are on boards of yesterday, today and tomorrow. */
const KEPT = 20
/**
 * The boards by their ids. The file of a day is fetched when it is first needed and stays: a new release, which may bring other
 * files, starts another Worker. Only what has arrived is kept, because no request may wait for the fetch of another one.
 */
export function openBoards() {
  const kept = new Map<string, readonly Stored[]>()

  /** Null when there is no such file. Anything but a clear answer is an error: then the browser sends its run once more. */
  async function read(assets: Assets, path: string): Promise<unknown> {
    const answer = await assets.fetch(new Request(`https://assets.local${path}`))
    if (answer.status === 404) return null
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`)
    return answer.json()
  }
  /** The twelve boards of a day that has begun, by the same rule as in the browser: see boardsOf in src/data/days.ts. */
  async function ofDay(assets: Assets, date: string): Promise<readonly Stored[]> {
    const there = kept.get(date)
    if (there) return there
    const file = async (name: string) => await read(assets, `/judge/${name}.json`) as readonly Stored[] | null
    const found = await file(date) ?? await file(sourceOf(date, readIndex(await read(assets, '/daily/index.json'))))
    if (found?.length !== RUNGS.length) throw new Error(`There are no boards for ${date}`)
    if (kept.size >= KEPT) kept.delete(kept.keys().next().value!)
    kept.set(date, found)
    return found
  }
  /** The board of an id that isStage has passed; null for a day before the first one. */
  return async function storedOf(assets: Assets, stage: string): Promise<Stored | null> {
    const day = dayIn(stage)
    if (!day) return stages[stage] ?? null
    if (!(dayNumber(day.date) >= 0)) return null
    return day.rung ? (await ofDay(assets, day.date))[day.rung - 1]! : inBank(day.date)
  }
}

/** What the skill has to know of a board, and how many of its cells are empty at first. */
export interface Facts extends BoardFacts { empty: number }
const emptyIn = (givens: string): number => givens.split('.').length - 1
/** The usual board of each rung. */
const ON_RUNG: readonly Facts[] = USUAL.map((board, i) => { const [least, most] = RUNGS[i]!.givens; return { ...board, empty: board.size ** 2 - (least + most) / 2 } })
/**
 * The facts of a board without its file. For a board of a day they are those of the usual one on its rung: the skill of a player may
 * need a hundred days, and the boards of a rung are much alike. Null when there is no such board.
 */
export function factsOf(stage: string): Facts | null {
  const day = dayIn(stage)
  if (day?.rung) return ON_RUNG[day.rung - 1]!
  const stored = day ? dayNumber(day.date) >= 0 && inBank(day.date) : stages[stage]
  return stored ? { effort: stored[2], tier: stored[3], size: Math.sqrt(stored[0].length), empty: emptyIn(stored[0]) } : null
}
