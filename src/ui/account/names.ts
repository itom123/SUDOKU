import { dateOf } from '../../game/campaign.ts'
import { localeTag, t } from '../../i18n/index.ts'
import { clock } from '../app/format.ts'
import type { Session } from '../app/session.ts'

/** What a board is called in a sentence: `7-3`, or the daily board with its day. */
export function boardName(id: string): string {
  const date = dateOf(id)
  return date ? `${t('daily')} ${new Intl.DateTimeFormat(localeTag.value, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}` : id
}
/** A time that only grows: to the second at first, from ten hours on in full hours. */
export const longTime = (ms: number): string =>
  ms < 36_000_000 ? clock(ms) : new Intl.NumberFormat(localeTag.value, { style: 'unit', unit: 'hour', unitDisplay: 'narrow' }).format(Math.floor(ms / 3_600_000))
/** What the player should know about the state of his progress; null while all is well. */
export const attentionOf = ({ player, sync, lasts }: Session) =>
  sync === 'signed-out' ? 'syncSignedOut' : !lasts && sync !== 'saved' ? 'syncLost' : player && sync === 'offline' ? 'syncOffline' : null
