/** What a player goes on with after a board of a day. */
import { dayId } from '../../game/campaign.ts'
import { rungFor, session, type Archive } from '../app/session.ts'
import { leftBefore } from '../level/rung.ts'

/**
 * Another day that he has not played: today, as long as it waits for him, else the last one before the day that he has just finished,
 * else the last one of all. Null when he has played every day; then the campaign goes on.
 */
export const dayToPlay = (date: string, archive: Archive = session.archive): string | null => (archive.played.has(archive.last) ? leftBefore(date, archive) ?? archive.unplayed : archive.last)
/** The board of a day as it is offered him. */
export const offerOf = (date: string): { id: string; date: string; rung: number } => { const { rung } = rungFor(date); return { id: dayId(date, rung), date, rung } }
