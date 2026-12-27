import { localeTag } from '../../i18n/index.ts'

/** 75000 -> "1:15", 3675000 -> "1:01:15". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
export const day = (at: number | Date): string => new Intl.DateTimeFormat(localeTag.value, { day: 'numeric', month: 'long', year: 'numeric' }).format(at)
export const two = (n: number): string => String(n).padStart(2, '0')
