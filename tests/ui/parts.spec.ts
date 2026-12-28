/** The shared parts that need no browser: what a sign needs of its colour, the one margin of a wide window, and where a Chinese line may end. */
import fs from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LEVEL_TEXTS } from '../../src/data/levels.ts'
import { locale } from '../../src/i18n/index.ts'
import { account } from '../../src/i18n/words/account.ts'
import { campaign } from '../../src/i18n/words/campaign.ts'
import { hints } from '../../src/i18n/words/hints.ts'
import { learn } from '../../src/i18n/words/learn.ts'
import { placeIn } from '../../src/ui/instrument/place.ts'
import { linesIn, opening, widthOf } from '../../src/ui/level/lines.ts'
import { byWords, PLACE } from '../../src/ui/parts/words.ts'

const tokens = fs.readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8')

describe('a sign that says something', () => {
  const night = tokens.indexOf('html.dark {'), day = tokens.slice(0, night), read = (sheet: string, name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6}|\\d+%)`).exec(sheet)![1]!
  const channels = (colour: string) => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16))
  const light = (colour: number[]) => { const [r, g, b] = colour.map(value => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
  const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
  it.each([['paper', day], ['black', tokens.slice(night)]])('stands out from %s by three to one, in grey and in each of the four colours', (_, sheet) => {
    const ground = channels(read(sheet, '--ag-paper')), ink = channels(read(sheet, '--ag-ink')), share = parseInt(read(day, '--ag-ink-off-share')) / 100
    expect(contrast(ink.map((value, i) => value * share + ground[i]! * (1 - share)), ground), 'grey').toBeGreaterThanOrEqual(3)
    for (const zone of ['connect', 'apps', 'observe', 'money']) expect(contrast(channels(read(sheet, `--ag-zone-${zone}`)), ground), zone).toBeGreaterThanOrEqual(3)
  })
})

describe('the margin of a wide window', () => {
  it('is in the style sheet what it is round the ring', () => {
    const [, least, share, step, most] = /--ag-margin: clamp\(var\(--ag-space-(\d+)\), round\(down, ([\d.]+)vw, (\d+)px\), var\(--ag-space-(\d+)\)\)/.exec(tokens)!.map(Number), space = (n: number) => parseInt(new RegExp(`--ag-space-${String(n).padStart(2, '0')}: (\\d+)px`).exec(tokens)![1]!)
    for (let width = 560; width <= 2600; width += 20) expect(placeIn(width, width / 1.6).edge, String(width)).toBe(Math.min(space(most!), Math.max(space(least!), Math.floor(width * share! / 100 / step!) * step!)))
  })
})

describe('a line of Chinese', () => {
  beforeAll(() => { locale.value = 'zh' })
  afterAll(() => { locale.value = 'en' })
  const texts = [...[account, campaign, hints, learn].flatMap(area => Object.values(area.zh)), ...LEVEL_TEXTS.map(level => level.chapter.zh)].map(text => text.replace(/\{\w+\}/g, '5'))
  it('may end at the places that are marked, and the text is still the same', () => {
    for (const text of texts) {
      const marked = byWords(text)
      expect(marked.replaceAll(PLACE, '').replaceAll('\u00a0', ' ')).toBe(text.replaceAll('\u00a0', ' '))
      expect(byWords(marked)).toBe(marked)
      // Not before a comma, not behind a bracket, and not where a space is anyway.
      expect(marked).not.toMatch(/\u200b(?:[\s\p{Pe}\p{Pf}，。；：？！、·]|$)|(?:^|[\s\p{Ps}\p{Pi}·])\u200b/u)
    }
    expect(texts.filter(text => byWords(text).includes(PLACE)).length).toBeGreaterThan(100)
  })
  it('never ends inside a word, also of those that no dictionary has', () => {
    const count = (text: string, word: string) => text.split(word).length
    for (const word of ['其他', '玩家', '互换', '占盘', '署名', '字符', '账号', '浏览器', '候选数', '删去', '战绩', '用户名', '盘面', '交会', '之和', '三十六', '强链', '数组', '同一个', '另一个', '重试', '圣彼得堡'])
      for (const text of texts) expect(count(byWords(text), word), `${word} in ${byWords(text)}`).toBe(count(text, word))
  })
  it('does not part a number from what it counts, nor a list of digits', () => {
    expect(byWords('输入或粘贴 81、100、144 或 225 个字符。')).toMatch(/225\u00a0个字符。$/)
    expect(byWords('第 9 宫的 6 只能填在第 7 列。')).toMatch(/^第\u00a09\u00a0宫的\u00a06 .*第\u00a07\u00a0列。$/)
    expect(byWords('因此划掉的 2、6 都可以删去。')).toContain('2、6')
  })
  it('has no piece that is wider than the narrowest line, and is counted at its places', () => {
    for (const { chapter } of LEVEL_TEXTS) for (const piece of opening(byWords(chapter.zh), 11, 139, 4).split(/[ \u200b]/)) expect(widthOf(piece, 11), piece).toBeLessThanOrEqual(139)
    // Ten signs have room: 某数字在两行中都只 | 能填在 … as it was, and 某数字在两行中 | 都只能填在 … at its places.
    expect(linesIn('某数字在两行中都只能填在相同的两列，', 10, 100)).toBe(2)
    expect(linesIn(`某数字在两行中${PLACE}都只能填${PLACE}在相同的${PLACE}两列，`, 10, 100)).toBe(3)
  })
  it('is left alone in the other languages', () => {
    for (const other of ['en', 'ko'] as const) { locale.value = other; expect(byWords('其他玩家')).toBe('其他玩家') }
    locale.value = 'zh'
  })
})
