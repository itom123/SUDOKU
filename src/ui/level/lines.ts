/** Words set in lines of a known width, without the help of the browser: every sign of JetBrains Mono is 0.6 of its size wide. */
const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/
/** In Chinese the quotation marks are as wide as any other sign (tools/make-fonts.mjs). */
const QUOTE = /[‘’“”]/, isChinese = (text: string): boolean => /[，。]/.test(text)
export const widthOf = (text: string, size: number, chinese = isChinese(text)): number => Array.from(text).reduce((sum, sign) => sum + (WIDE.test(sign) || (chinese && QUOTE.test(sign)) ? 1 : 0.6), 0) * size

/** A line may end after a space and after every Chinese sign. */
const PARTS = /[^\s\u2e80-\u9fff\uff00-\uff60]*(?:[\u2e80-\u9fff\uff00-\uff60]|\s+|$)/g
export function linesIn(text: string, size: number, width: number): number {
  const chinese = isChinese(text)
  let lines = 1, used = 0
  for (const part of text.match(PARTS) ?? []) {
    if (used && used + widthOf(part.trimEnd(), size, chinese) > width) { lines++; used = 0 }
    used += widthOf(part, size, chinese)
  }
  return lines
}
/** A sentence or a question with the space after it. The point of an initial, as in B. Meyniel, does not end it. */
const SENTENCES = /(?:\b[A-Z]\.|\.(?=\S)|[^.。?？])+[.。?？]?\s*/g
/** The first sentences of a chapter that fit, whole. The very first one only names place and time, which stand beside it. */
export function opening(chapter: string, size: number, width: number, most: number): string {
  const [, first = chapter, ...more] = chapter.match(SENTENCES) ?? []
  let out = first
  for (const sentence of more) {
    if (linesIn(out + sentence, size, width) > most) break
    out += sentence
  }
  return out.trimEnd()
}
