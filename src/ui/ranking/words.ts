/** Numbers and names as the ranking writes them, in the player's language. */
import { dayOf, placeOf } from '../../game/campaign.ts'
import { localeTag, t } from '../../i18n/index.ts'
import type { RankRow } from '../../net/ranking.ts'
import { zoneOf, type Zone } from '../level/zone.ts'

export const number = (n: number): string => new Intl.NumberFormat(localeTag.value).format(n)
export const inWords = (at: number, how: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(localeTag.value, how).format(at)
export const timeAt = (at: number): string => inWords(at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** The day and the hour at which something is over. What ends at midnight ends with the day before. In Korean the short name of a weekday is a single sign and says nothing alone. */
export const endOf = (at: number): { day: string; time: string } => ({ day: inWords(at - 1, { weekday: localeTag.value === 'ko' ? 'long' : 'short' }), time: timeAt(at).replace('00:00', '24:00') })
/** The server sends no name where it would give away the one for signing in. */
export const nameOf = ({ name, me }: Pick<RankRow, 'name' | 'me'>): string => name || t(me ? 'rank.you' : 'rank.nameless')

export const boardName = (stage: string): string => (placeOf(stage) ? stage : t('markDaily'))
export const percent = (share: number): string => `${Math.round(share * 100)}%`
/** `3-6 41%`: the board somebody is playing now, and how full it is, if that is known. */
export const playing = ({ stage, share }: NonNullable<RankRow['now']>): string => (share === null ? boardName(stage) : `${boardName(stage)} ${percent(share)}`)
/** The colour of its level. The board of a day has one as well. */
export const zoneOfBoard = (stage: string): Zone => zoneOf(placeOf(stage)?.level ?? dayOf(stage)?.rung ?? 1)
/** How hard the board of a day is, for a row and for the reading. Nothing where nobody knows it. */
export const levelName = (rung: number | undefined): string => (rung ? t('rank.level', { n: rung }) : '')
/** Several small readings in one line. The room between them is made of spaces: so they are one text, with one edge, and break only between two of them. */
export const apart = (...parts: readonly string[]): string => parts.filter(Boolean).map(part => part.replaceAll(' ', '\u00a0')).join('   ')
/** How somebody plays, for a wide row. Of a day it is one board, and nobody has to say so. */
export const howOf = ({ boards, slips, tempo }: RankRow, day: boolean): string =>
  apart(day ? '' : t('rank.rowBoards', { n: number(boards) }), day ? t('rank.slipsHere', { n: slips }) : t('rank.slipsMean', { n: slips.toFixed(1) }), t('rank.tempoMean', { n: tempo.toFixed(2) }))
/** The time of a run of the day: that of its last digit, in ms. */
export const timeOf = (row: RankRow): number => (row.trace?.at(-1)?.[0] ?? 0) * 1000
