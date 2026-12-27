import { computed, ref } from 'vue'
import { common } from './words/common.ts'
import { campaign } from './words/campaign.ts'
import { play } from './words/play.ts'
import { hints } from './words/hints.ts'
import { learn } from './words/learn.ts'
import { account } from './words/account.ts'
import { board } from './words/board.ts'
import { ranking } from './words/ranking.ts'
import type { Locale } from './area.ts'

export type { Locale } from './area.ts'
/** Each area of the game keeps its own words; no key may stand in two areas (tests/i18n checks it). */
const areas = [common, campaign, play, hints, learn, account, ranking, board] as const
export type Key = keyof typeof common.en | keyof typeof campaign.en | keyof typeof play.en | keyof typeof hints.en | keyof typeof learn.en | keyof typeof account.en | keyof typeof ranking.en | keyof typeof board.en
type Words = Record<string, string>
export const LOCALES: readonly { value: Locale; label: string; tag: string }[] = [
  { value: 'en', label: 'English', tag: 'en-GB' },
  { value: 'zh', label: '中文', tag: 'zh-Hans' },
  { value: 'ko', label: '한국어', tag: 'ko' },
]
const gather = (l: Locale): Words => Object.assign({}, ...areas.map(area => area[l]))
const all: Record<Locale, Words> = { en: gather('en'), zh: gather('zh'), ko: gather('ko') }
const KEY = 'ag-sudoku:locale'

function first(): Locale {
  if (typeof window === 'undefined') return 'en'
  try { const kept = localStorage.getItem(KEY); if (kept && kept in all) return kept as Locale } catch { /* storage is off */ }
  for (const tag of navigator.languages ?? []) { const short = tag.slice(0, 2).toLowerCase(); if (short in all) return short as Locale }
  return 'en'
}
export const locale = ref<Locale>(first())
export const localeTag = computed(() => LOCALES.find(l => l.value === locale.value)!.tag)
export function setLocale(next: Locale): void {
  locale.value = next
  try { localStorage.setItem(KEY, next) } catch { /* storage is off */ }
}
/** A text in the player's language; {name} is filled in. For English counts write "one|many" with {n}. */
export function t(key: Key, values: Record<string, string | number> = {}): string {
  let text = all[locale.value][key] ?? all.en[key] ?? key
  if (text.includes('|') && 'n' in values) { const [one, many] = text.split('|'); text = Number(values.n) === 1 ? one! : many! }
  return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''))
}
/** Picks from a text that is stored in three languages. */
export const pick = <T>(text: Record<Locale, T>): T => text[locale.value]
const COMMA: Readonly<Record<Locale, string>> = { en: ', ', zh: '，', ko: ', ' }
/** Several parts as one line, with the comma of the language between them. An empty part is left out. */
export const listed = (...parts: readonly (string | number)[]): string => parts.filter(part => part !== '').join(COMMA[locale.value])
