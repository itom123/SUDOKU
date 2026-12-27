/**
 * The boards of the days on the device: those that the player has opened, and today's and the next two before he asks for them. They
 * belong to no release, because a new day is no new game, so they have a store of their own.
 */
import { dayNumber, hasBegun, readDay } from '../data/days.ts'
import { dateHere } from '../game/records.ts'

const DAYS = 'ag-sudoku-days', FILE = /^\/daily\/(\d{4}-\d\d-\d\d)\.json$/
/** On a weak line whoever has the day already does not wait longer than this for a newer copy. */
const PATIENCE = 4_000

/** The day whose file this is; undefined for any other path. Neither the index nor the solutions are ever kept. */
export const dayIn = (path: string): string | undefined => FILE.exec(path)?.[1]
/**
 * The file of a day. From its beginning on it never changes, so a copy that was loaded after that is good for ever. One that was
 * loaded before may be out of date, because the boards of a coming day can still be replaced: it is asked for again, and used only
 * when no answer comes. When it was loaded says the clock of the server, not the one here.
 */
export async function dayFile(date: string): Promise<Response> {
  const path = `/daily/${date}.json`, store = await caches.open(DAYS).catch(() => null), known = await store?.match(path, { ignoreVary: true }).catch(() => undefined)
  if (known && hasBegun(date, Date.parse(known.headers.get('Date') ?? ''))) return known
  try {
    const answer = await fetch(path, { cache: 'no-cache', ...(known && { signal: AbortSignal.timeout(PATIENCE) }) })
    // There is no such file: that is an answer too, and the page then takes the boards of another day.
    if (answer.status === 404) return answer
    // What the page would refuse is not kept: a network may give its own page in place of any file.
    readDay(await answer.clone().json(), date)
    await store?.put(path, answer.clone()).catch(() => {}) // the device may be full
    return answer
  } catch (error) {
    if (known) return known
    throw error
  }
}
/** Brings in today, where the player is, and the next two days. */
export async function keepDays(now = new Date()): Promise<void> {
  const days = [0, 1, 2].map(ahead => dateHere(new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 12))).filter(date => dayNumber(date) >= 0)
  await Promise.all(days.map(date => dayFile(date).catch(() => {})))
}
