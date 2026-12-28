/** Days as the player's own calendar has them, written YYYY-MM-DD; months YYYY-MM. */
import { computed, ref } from 'vue'
import { dateHere } from '../../game/records.ts'
import { localeTag, t } from '../../i18n/index.ts'

/** At noon, so that no change of the clocks can move a day. A month gives its first day. */
const dateOf = (key: string): Date => { const [y, m, d] = key.split('-').map(Number); return new Date(y!, m! - 1, d ?? 1, 12) }
const inWords = (how: Intl.DateTimeFormatOptions) => (key: string): string => new Intl.DateTimeFormat(localeTag.value, how).format(dateOf(key))
export const dayInWords = inWords({ day: 'numeric', month: 'long' })
export const monthInWords = inWords({ month: 'long', year: 'numeric' })
export const dateInWords = inWords({ day: 'numeric', month: 'long', year: 'numeric' })

const now = ref(new Date()), clock = ref(Date.now())
/** The day of today; it follows midnight while the page is open. */
export const today = computed(() => dateHere(now.value))
/** How many minutes are left of today, so many that the last one is still one. */
export const minutesLeft = computed(() => {
  const at = new Date(clock.value), end = new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1)
  return Math.max(1, Math.ceil((end.getTime() - at.getTime()) / 60_000))
})
if (typeof window !== 'undefined') {
  const look = () => { clock.value = Date.now(); if (dateHere(new Date()) !== today.value) now.value = new Date() }
  setInterval(look, 20_000)
  document.addEventListener('visibilitychange', look)
}
/** `5 h 12 min`, or in the last hour `12 min`. */
export const spanInWords = (minutes: number): string => (minutes < 60 ? t('time.minutes', { m: minutes }) : t('time.hours', { h: Math.floor(minutes / 60), m: minutes % 60 }))
export const isOfAnotherYear = (day: string): boolean => day.slice(0, 4) !== today.value.slice(0, 4)
/** The day alone, as long as nobody can take it for that of another year. */
export const dayNamed = (day: string): string => (isOfAnotherYear(day) ? dateInWords : dayInWords)(day)

export const monthOf = (day: string): string => day.slice(0, 7)
export function monthBeside(month: string, by: number): string {
  const day = dateOf(month)
  day.setMonth(day.getMonth() + by)
  return monthOf(dateHere(day))
}
export function daysOf(month: string): string[] {
  const [year, m] = month.split('-').map(Number), count = new Date(year!, m!, 0, 12).getDate()
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}
/** The same day of another month, or its last one if it is shorter. */
export const dayIn = (month: string, day: string): string => { const days = daysOf(month); return days[Math.min(days.length, Number(day.slice(8))) - 1]! }
/** All months from the year of the first one to that of the last one. */
export function monthsOf(first: string, last: string): string[] {
  const from = Number(first.slice(0, 4)), to = Number(last.slice(0, 4))
  return Array.from({ length: 12 * (to - from + 1) }, (_, i) => `${String(from + Math.floor(i / 12)).padStart(4, '0')}-${String(i % 12 + 1).padStart(2, '0')}`)
}
/** Monday is 1, Sunday is 7. */
export const weekdayOf = (day: string): number => (dateOf(day).getDay() + 6) % 7 + 1
/** The week of its month that a day lies in, from 1; weeks begin on Monday. */
export const weekIn = (day: string): number => Math.floor((Number(day.slice(8)) - 1 + weekdayOf(`${monthOf(day)}-01`) - 1) / 7) + 1
/** Monday to Sunday in the player's language. 21 December 2026 was a Monday. */
export const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(localeTag.value, { weekday: 'long' }).format(new Date(2026, 11, 21 + i, 12))))
