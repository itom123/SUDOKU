/** Days as the player's own calendar has them, written YYYY-MM-DD; months YYYY-MM. */
import { computed, ref } from 'vue'
import { dateHere } from '../../game/records.ts'
import { localeTag } from '../../i18n/index.ts'

/** At noon, so that no change of the clocks can move a day. A month gives its first day. */
const dateOf = (key: string): Date => { const [y, m, d] = key.split('-').map(Number); return new Date(y!, m! - 1, d ?? 1, 12) }
const inWords = (how: Intl.DateTimeFormatOptions) => (key: string): string => new Intl.DateTimeFormat(localeTag.value, how).format(dateOf(key))
export const dayInWords = inWords({ day: 'numeric', month: 'long' })
export const monthInWords = inWords({ month: 'long', year: 'numeric' })

const now = ref(new Date())
/** The day of today; it follows midnight while the page is open. */
export const today = computed(() => dateHere(now.value))
if (typeof window !== 'undefined') {
  const look = () => { if (dateHere(new Date()) !== today.value) now.value = new Date() }
  setInterval(look, 20_000)
  document.addEventListener('visibilitychange', look)
}

export const monthOf = (day: string): string => day.slice(0, 7)
export function monthBeside(month: string, by: 1 | -1): string {
  const day = dateOf(month)
  day.setMonth(day.getMonth() + by)
  return monthOf(dateHere(day))
}
export function daysOf(month: string): string[] {
  const [year, m] = month.split('-').map(Number), count = new Date(year!, m!, 0, 12).getDate()
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}
/** Monday is the lightest day, with 1, and Sunday the hardest, with 7. */
export const strengthOf = (day: string): number => (dateOf(day).getDay() + 6) % 7 + 1
/** How hard the board of a day is, on the scale of the levels: a new tier each day, and on Sunday that of level 8 (docs/LEVEL-PLAN.md, rule 8). */
export const tierOf = (day: string): number => [1, 2, 3, 4, 5, 6, 8][strengthOf(day) - 1]!
/** The week of its month that a day lies in, from 1; weeks begin on Monday. */
export const weekIn = (day: string): number => Math.floor((Number(day.slice(8)) - 1 + strengthOf(`${monthOf(day)}-01`) - 1) / 7) + 1
/** Monday to Sunday in the player's language. 21 December 2026 was a Monday. */
export const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(localeTag.value, { weekday: 'long' }).format(new Date(2026, 11, 21 + i, 12))))
