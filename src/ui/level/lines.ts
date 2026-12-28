import { PLACE } from '../parts/words.ts'

/** Words set in lines of a known width, without the help of the browser: every sign of JetBrains Mono is 0.6 of its size wide. */
const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/
/** In Chinese the quotation marks are as wide as any other sign (tools/make-fonts.mjs). */
const QUOTE = /[‘’“”]/, isChinese = (text: string): boolean => /[，。]/.test(text)
export const widthOf = (text: string, size: number, chinese = isChinese(text)): number => Array.from(text).reduce((sum, sign) => sum + (sign === PLACE ? 0 : WIDE.test(sign) || (chinese && QUOTE.test(sign)) ? 1 : 0.6), 0) * size

/** A line may end after a space and after every Chinese sign; in a sentence whose places are marked (parts/words.ts) only at these. */
const PARTS = /[^ \u2e80-\u9fff\uff00-\uff60]*(?:[\u2e80-\u9fff\uff00-\uff60]| +|$)/g, MARKED = /[^ \u200b]+[ \u200b]*/g
export function linesIn(text: string, size: number, width: number): number {
  const chinese = isChinese(text)
  let lines = 1, used = 0
  for (const part of text.match(text.includes(PLACE) ? MARKED : PARTS) ?? []) {
    if (used && used + widthOf(part.trimEnd(), size, chinese) > width) { lines++; used = 0 }
    used += widthOf(part, size, chinese)
  }
  return lines
}
/** A sentence or a question with the space after it. The point of an initial, as in B. Meyniel, does not end it. */
const SENTENCES = /(?:\b[A-Z]\.|\.(?=\S)|[^.。?？])+[.。?？]?[ \u200b]*/g
/** The first sentences of a chapter that fit, whole. The very first one only names place and time, which stand beside it. Nothing, where not even one of them has room. */
export function opening(chapter: string, size: number, width: number, most: number): string {
  const [, ...sentences] = chapter.match(SENTENCES) ?? []
  let out = ''
  for (const sentence of sentences) {
    if (linesIn(out + sentence, size, width) > most) break
    out += sentence
  }
  return out.replace(/[\s\u200b]+$/, '')
}

const longest = (lines: readonly string[]): number => Math.max(...lines.map(line => widthOf(line.trimEnd(), 1)))
/** A name for two lines, parted where they are most alike: Unique / rectangle 4. One word stays whole, with its hyphen too. */
export function halvesOf(name: string): string[] {
  const words = name.match(MARKED) ?? [name], ways = words.slice(1).map((_, i) => [words.slice(0, i + 1), words.slice(i + 1)].map(half => half.join('').replaceAll(PLACE, '')))
  return ways.sort((a, b) => longest(a) - longest(b))[0] ?? [name]
}
export interface Row {
  /** Each name as its one or two halves. */
  names: string[][]
  /** The halves stand under each other. */
  two: boolean
  /** What is free at both sides of a name: 16, or in two lines at least 8. On one line that would read as a sentence. */
  beside: number
}
/**
 * Names in a row behind a sign of 20: the last `most` of them, or as many as have room; all on one line, else each in two, and then the end of
 * the line says what a colon there would say. Every field is a target of 44 at least.
 */
export function rowOf(names: readonly string[], size: number, width: number, most: number): Row {
  for (let count = Math.min(most, names.length); ; count--) {
    const whole = names.slice(-count).map(halvesOf), parted = whole.map(([first, ...rest]) => [rest.length ? first!.replace(/[:：] ?$/, ' ') : first!, ...rest])
    for (const [two, beside] of [[false, 16], [true, 16], [true, 8]] as const) {
      const row = two ? parted : whole, wide = [20, ...row.map(halves => longest(two ? halves : [halves.join('')]) * size)].reduce((sum, name) => sum + Math.max(44, name + 2 * beside), 0)
      if (wide <= width || (beside === 8 && count < 2)) return { names: row, two, beside }
    }
  }
}
