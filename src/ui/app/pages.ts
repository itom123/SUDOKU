/** Which addresses are pages of the game. Browser and server both go by this file, so it needs neither Vue nor a browser. */
import { dayNumber } from '../../data/days.ts'
import { dayOf, placeOf } from '../../game/campaign.ts'

export type Route =
  | { page: 'home' }
  | { page: 'level'; level: number }
  | { page: 'play'; stage: string }
  /** The days of a month, with one of them under the needle; and all months. */
  | { page: 'daily'; month?: string; day?: string } | { page: 'months'; month?: string }
  | { page: 'lessons' } | { page: 'lesson'; id: string }
  | { page: 'history' } | { page: 'ranking' } | { page: 'record' } | { page: 'certificate' } | { page: 'about' }
  | { page: 'open'; board?: string }
  | { page: 'missing' }

/** A damaged address is read as it stands. */
function plain(text: string): string { try { return decodeURIComponent(text) } catch { return text } }
/** The page of an address. The server answers 404 for `missing`. A board of a day is a page whatever its date: the page says when it opens. */
export function parse(path: string, hash = ''): Route {
  const [head = '', tail = '', more = '', ...rest] = path.replace(/^\/+|\/+$/g, '').split('/')
  const level = /^([1-9]|1[0-2])$/, month = /^\d{4}-(0[1-9]|1[0-2])$/
  if (!head) return { page: 'home' }
  if (head === 'daily' && tail === 'months' && (!more || month.test(more)) && !rest.length) return { page: 'months', ...(more ? { month: more } : {}) }
  if (more) return { page: 'missing' }
  if (head === 'level' && level.test(tail)) return { page: 'level', level: Number(tail) }
  if (head === 'play' && (placeOf(tail) || dayOf(tail))) return { page: 'play', stage: tail }
  if (head === 'daily' && (!tail || month.test(tail))) return { page: 'daily', ...(tail ? { month: tail } : {}) }
  if (head === 'daily' && /^\d{4}-\d\d-\d\d$/.test(tail) && !Number.isNaN(dayNumber(tail))) return { page: 'daily', month: tail.slice(0, 7), day: tail }
  if (head === 'lessons') return tail ? { page: 'lesson', id: tail } : { page: 'lessons' }
  if (head === 'open' && !tail) return { page: 'open', ...(hash.length > 1 ? { board: plain(hash.slice(1)) } : {}) }
  if (!tail && (head === 'history' || head === 'ranking' || head === 'record' || head === 'certificate' || head === 'about')) return { page: head }
  return { page: 'missing' }
}
