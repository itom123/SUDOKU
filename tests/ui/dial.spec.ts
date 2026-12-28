import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STAGES } from '../../src/data/boards.ts'
import { LEVEL_TEXTS } from '../../src/data/levels.ts'
import { encode } from '../../src/engine/codec.ts'
import { SHAPES } from '../../src/engine/shape.ts'
import type { Locale } from '../../src/i18n/area.ts'
import { listed, locale, setLocale } from '../../src/i18n/index.ts'
import { campaign } from '../../src/i18n/words/campaign.ts'
import { VALUE_SIGNS, glitchFrames, landingFrames } from '../../src/ui/brand/glitchValue.ts'
import { shareOf, turnOf } from '../../src/ui/instrument/growth.ts'
import { placeIn, styleOf } from '../../src/ui/instrument/place.ts'
import { BASE, HUB, LONG, drawMarks, drawRing, halfOf, placed, pullOn, reach, shortWay, stepFor, type RingMark } from '../../src/ui/instrument/ring.ts'
import { PLATES } from '../../src/ui/learn/plates.ts'
import { asksFor } from '../../src/ui/level/asks.ts'
import { dayIn, daysOf, monthBeside, monthsOf, spanInWords, weekdayOf, weekIn } from '../../src/ui/level/days.ts'
import { linesIn, opening, widthOf } from '../../src/ui/level/lines.ts'
import { inLines, inRows, readBoard, sideOf, signsIn, typeInto } from '../../src/ui/level/read.ts'
import { levelBeside } from '../../src/ui/level/stage.ts'
import { zoneOf } from '../../src/ui/level/zone.ts'
import { byWords } from '../../src/ui/parts/words.ts'

const LOCALES: Locale[] = ['en', 'zh', 'ko']

describe('the ring', () => {
  const marks: RingMark[] = STAGES.map(({ id, level }, i) => ({ id, group: level, length: i / 143, state: i % 3 ? 'open' : 'clean' }))
  it('is closed by the 144 boards, each level on 30 degrees', () => {
    expect(marks).toHaveLength(144); expect(stepFor(144) * 144).toBe(360)
    const { groups } = drawRing(marks, stepFor(144))
    expect(groups.map(group => group.group)).toEqual(LEVEL_TEXTS.map(level => level.level))
    groups.forEach((group, i) => expect(group.at).toBeCloseTo(i * 30 + 13.75))
  })
  it('leaves the days of a month and the lessons on an open scale on a phone, and closes the ring where all of it is seen', () => {
    for (const count of [28, 29, 30, 31, 36]) { expect(stepFor(count) * count).toBeLessThan(360); expect(stepFor(count, true) * count).toBeCloseTo(360) }
  })
  it('keeps its marks as wide as on a phone, however far apart they stand', () => { for (const count of [28, 31, 36, 144]) expect(halfOf(stepFor(count, true))).toBeLessThanOrEqual(halfOf(stepFor(count)) + 1e-9) })
  it('gives each mark under way the colour of its own level, and has them in one path as well', () => {
    const under = marks.map((mark, i): RingMark => (i === 29 || i === 30 || i === 143 ? { ...mark, state: 'started', zone: zoneOf(mark.group) } : mark)), { zones, started } = drawRing(under, 2.5)
    expect(zones.map(({ zone, d }) => [zone, d.match(/Z/g)!.length])).toEqual([['connect', 2], ['money', 1]])
    expect(zones.map(({ d }) => d).join('')).toBe(started)
  })
  it('draws a longer mark for a harder board, never over the needle', () => { for (const mark of marks) { expect(reach(mark)).toBeGreaterThan(BASE); expect(reach(mark)).toBeLessThanOrEqual(BASE + LONG) } })
  it('turns the short way', () => {
    for (const from of [0, 100, 350, -700, 1234]) for (let to = 0; to < 360; to += 7) {
      const turned = shortWay(from, to)
      expect(Math.abs(turned - from)).toBeLessThanOrEqual(180); expect(((turned - to) % 360 + 360) % 360).toBeCloseTo(0)
    }
  })
  it('goes over its ends by the way of the finger, however many steps the browser makes of it', () => {
    const end = 180, pull = (from: number, by: number, steps: number) => Array.from({ length: steps }).reduce((turn: number) => pullOn(turn, by / steps, end), from)
    expect([pullOn(60, 30, end), pullOn(60, -60, end), pullOn(150, 30, end)]).toEqual([90, 0, 180])
    for (const steps of [1, 3, 50, 400]) {
      // Four tenths of what lies behind the end, on both sides.
      expect(pull(0, -40, steps)).toBeCloseTo(-16); expect(pull(12, -52, steps)).toBeCloseTo(-16)
      expect(pull(180, 40, steps)).toBeCloseTo(196); expect(pull(150, 70, steps)).toBeCloseTo(196)
      // Back under the finger, a mark stands where it was.
      expect(pull(pull(6, -46, steps), 46, steps)).toBeCloseTo(6)
    }
  })
  it.each(LOCALES)('has room for the name of every level round it (%s)', locale => {
    // A straight word of 14px stands on the bow of its 30 degrees.
    const room = 2 * (BASE + LONG + 27) * Math.sin(Math.PI / 12) - 8
    for (const { level, name } of LEVEL_TEXTS) expect(widthOf(`${level} ${name[locale]}`, 14), name[locale]).toBeLessThan(room)
  })
})

describe('a ring on its way', () => {
  const marks: RingMark[] = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, group: i < 3 ? 1 : 2, length: 1, state: 'open' })), all = placed(marks, 6)
  /** How many marks a path holds, and how far out the farthest corner of them lies. */
  const count = (d: string) => (d.match(/Z/g) ?? []).length, far = (d: string) => Math.max(0, ...[...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => Math.hypot(Number(x), Number(y))))
  it('is the ring itself when nothing moves', () => {
    const { groups, ...paths } = drawRing(marks, 6)
    expect(drawMarks(all)).toEqual(paths)
    expect(groups).toEqual([{ group: 1, at: 6 }, { group: 2, at: 24 }])
  })
  it('has marks that are whole at every height, with their ticks, and nothing of one that has not begun', () => {
    const half = drawMarks(all, { out: i => (i < 2 ? 0 : i < 4 ? 0.5 : 1) })
    expect(count(half.open)).toBe(4)
    expect(half.ticks.match(/M/g)).toHaveLength(4 + 1) // four marks, and the long tick of the second group
    expect(far(drawMarks(all, { out: () => 0.5 }).open)).toBeCloseTo(BASE + LONG / 2, 1)
    expect(drawMarks(all, { out: () => 0 })).toMatchObject({ open: '', ticks: '', caps: '' })
  })
  it('fills a mark that has just been done over what it was before', () => {
    const now: RingMark[] = marks.map((mark, i) => (i === 1 ? { ...mark, state: 'clean' } : mark)), was = (i: number) => (i === 1 ? 'open' as const : undefined)
    const begun = drawMarks(placed(now, 6), { ink: i => (i === 1 ? 0.25 : 1), was })
    expect([count(begun.open), count(begun.done), begun.caps]).toEqual([6, 1, ''])
    expect(far(begun.done)).toBeCloseTo(BASE + LONG / 4, 1)
    const full = drawMarks(placed(now, 6), { ink: () => 1, was })
    expect([count(full.open), count(full.done), full.caps.length > 0]).toEqual([5, 1, true])
  })
  it('gives each mark its turn: from the needle to both sides, or round the ring with the days', () => {
    expect([0, 25, -25, 50, 90, -180].map(at => turnOf(at, 50, 'both'))).toEqual([0, 0.5, 0.5, 1, 1, 1])
    expect([-50, 0, 50, 120].map(at => turnOf(at, 50, 'right'))).toEqual([0, 0.5, 1, 1])
    expect([-50, 0, 50].map(at => turnOf(at, 50, 'left'))).toEqual([1, 0.5, 0])
    expect(turnOf(350, 50, 'both')).toBeCloseTo(0.2)
    expect([0, 100, 150, 200, 999].map(t => shareOf(t, 100, 100))).toEqual([0, 0, 0.5, 1, 1])
  })
})

describe('the place of everything', () => {
  const PHONES = [[320, 508], [360, 580], [390, 604], [390, 784], [430, 872]] as const, TABLETS = [[768, 964], [1024, 1306]] as const, WIDE = [[1024, 708], [1280, 740], [1440, 840], [1920, 1020], [2560, 1380]] as const, LOW = [[844, 342], [667, 327]] as const
  const px = (value: unknown) => Number.parseFloat(String(value))
  it('gives an upright window the arc of the ring, and the reading at least a third of the height', () => {
    for (const [w, h] of [...PHONES, ...TABLETS]) {
      const { wide, cx, cy, s, top, sight } = placeIn(w, h)
      expect([wide, cx], `${w} x ${h}`).toEqual([false, w / 2])
      expect(cy).toBeGreaterThan(h); expect(top).toBeGreaterThan(h / 3)
      // The hub and the whole height of the marks are seen.
      expect(cy - HUB * s).toBeLessThan(h - 88); expect(cy - (BASE + LONG) * s).toBeGreaterThan(top)
      expect(sight).toBeGreaterThan(40); expect(sight).toBeLessThanOrEqual(90)
    }
  })
  it('gives a wide window the whole ring, and equal room on both sides of it', () => {
    for (const [w, h] of [...WIDE, ...LOW]) {
      const { wide, low, cx, cy, s, edge, side, sight } = placeIn(w, h), out = (BASE + LONG) * s
      expect([wide, low, sight], `${w} x ${h}`).toEqual([true, h < 520, 180])
      expect(cy - out).toBeGreaterThan(0); expect(cy + out).toBeLessThan(h)
      expect(edge + side, `${w} x ${h}`).toBeLessThanOrEqual(cx - out)
    }
  })
  it('keeps to the margins and to the sizes of type of the tokens', () => {
    for (const [w, h] of [...PHONES, ...TABLETS, ...WIDE, ...LOW]) {
      const place = placeIn(w, h), style = styleOf(place)
      expect([16, 24, 32, 48, 64, 80, 96]).toContain(place.edge)
      expect([16, 20, 28, 32]).toContain(px(style['--word'])); expect([16, 20, 28]).toContain(px(style['--name']))
    }
    expect(WIDE.map(([w, h]) => placeIn(w, h).edge)).toEqual([32, 48, 64, 80, 96])
  })
  it('has a line for the longest name under the number of a common window', () => {
    for (const [w, h] of WIDE.slice(1)) { const place = placeIn(w, h), size = px(styleOf(place)['--name']); expect(size).toBe(28); for (const { name } of LEVEL_TEXTS) expect(widthOf(name.en, size) * 0.97).toBeLessThanOrEqual(place.side) }
  })
  it('keeps the numbers away from a camera at the side, and the ring on its axis', () => {
    for (const [w, h] of LOW) {
      const free = placeIn(w, h), held = placeIn(w, h, 59)
      expect(held).toEqual({ ...free, edge: 59, side: held.side })
      expect(held.edge + held.side).toBeCloseTo(free.edge + free.side)
      // A margin that is wider already stays as it is.
      expect(placeIn(w, h, 20)).toEqual(free)
    }
  })
  it('gives the large number of an upright window one box, with a middle on a whole pixel', () => {
    for (const [w, h] of [...PHONES, ...TABLETS]) { const high = px(styleOf(placeIn(w, h))['--high']); expect(high % 2, `${w} x ${h}`).toBe(0); expect(high).toBeGreaterThanOrEqual(44); expect(high).toBeLessThanOrEqual(124) }
  })
})

describe('a level', () => {
  it.each(LOCALES)('has its name beside the number on the smallest phone (%s)', locale => {
    // In the second and third column of the wall, 16 from their edges.
    for (const { name } of LEVEL_TEXTS) expect(widthOf(name[locale], 20), name[locale]).toBeLessThanOrEqual(320 * 2 / 3 - 32)
  })
  it.each(LOCALES)('has as many lines at one side of the number of a phone as at the other (%s)', locale => {
    // 86px of 12px words. The one rank that needs a line more than its place is Senior Master, in English.
    const uneven = LEVEL_TEXTS.flatMap(({ level, rank, year, place, brief }) => {
      const right = [(brief?.year ?? year)[locale], (brief?.place ?? place)[locale]]
      for (const word of [rank[locale], ...right].flatMap(text => text.split(' '))) expect(widthOf(word, 12), word).toBeLessThanOrEqual(86)
      return linesIn(rank[locale], 12, 86) + 1 === linesIn(right[0]!, 12, 86) + linesIn(right[1]!, 12, 86) ? [] : [level]
    })
    expect(uneven).toEqual(locale === 'en' ? [11] : [])
  })
  it.each(LOCALES)('has room in its head for the place and for a sentence at least (%s)', at => {
    setLocale(at)
    // The size of the words, their width and the lines that are left for them: 390 x 844, 390 x 664, 360 x 640, without the square 320 x 568 and 280 x 653, 683 x 768 and 667 x 375.
    for (const [size, width, most] of [[12, 152, 4], [11, 160, 4], [11, 140, 4], [11, 181, 4], [11, 170, 4], [14, 195, 5], [12, 168, 6]] as const) for (const { level, place, year, chapter } of LEVEL_TEXTS) {
      expect(widthOf(`${place[at]}, ${year[at]}`, size), `level ${level}`).toBeLessThanOrEqual(width)
      expect(opening(byWords(chapter[at]), size, width - 1, most).length, `level ${level}, ${width} wide`).toBeGreaterThan(8)
    }
    setLocale('en')
  })
  it.each(LOCALES)('opens its chapter with whole sentences, and never with more than has room (%s)', locale => {
    let none = 0
    for (const { chapter } of LEVEL_TEXTS) for (const width of [100, 130, 150, 176, 220, 400]) for (const most of [2, 4, 5, 7]) {
      const words = opening(chapter[locale], 11, width, most)
      if (!words) { none++; continue }
      expect(linesIn(words, 11, width), words).toBeLessThanOrEqual(most)
      expect(chapter[locale].replace(/\s/g, '')).toContain(words.replace(/\s/g, ''))
      expect(words).toMatch(/[.。?？]$/)
    }
    expect(none).toBeGreaterThan(0)
  })
  it('ends a sentence at a question mark too', () => {
    expect(opening('Paris, 1779. Can they stand in a square? He believes not. Later it is proved.', 11, 160, 2)).toBe('Can they stand in a square?')
    expect(opening('1779 年，巴黎。能否排成方阵？他认为不能。后来得到证明。', 11, 120, 1)).toBe('能否排成方阵？')
  })
  it('does not end a sentence at an initial', () => {
    for (const width of [100, 130, 150, 176, 200, 260]) expect(opening('Paris, 1895. A paper prints a square by B. Meyniel. Its answer holds 1 to 9.', 11, width, 3)).toMatch(/Meyniel\.|9\.$/)
  })
  it('has a square to show, in rows of one length, with its telling cells inside', () => {
    expect(PLATES).toHaveLength(LEVEL_TEXTS.length)
    for (const { rows, box, tell = [] } of PLATES) {
      expect(new Set(rows.map(row => row.length)).size).toBe(1)
      for (const cell of tell) expect(cell).toBeLessThan(rows.length * rows[0]!.length)
      if (box) expect([rows.length % box[0], rows[0]!.length % box[1]]).toEqual([0, 0])
    }
    // The boxes of the three large boards hold all of their signs, once each.
    expect(PLATES.slice(9).map(({ rows }) => rows.flat().join(''))).toEqual(['123456789A', '123456789ABC', '123456789ABCDEF'])
  })
  it('stands in a round and wears the colour of its three', () => {
    expect([levelBeside(1, -1), levelBeside(12, 1), levelBeside(5, 1), levelBeside(5, -1)]).toEqual([12, 1, 6, 4])
    expect(LEVEL_TEXTS.map(({ level }) => zoneOf(level))).toEqual(['connect', 'apps', 'observe', 'money'].flatMap(zone => [zone, zone, zone]))
  })
  it('names techniques, each of them where it is first needed', () => {
    const all = LEVEL_TEXTS.flatMap(({ level }) => { const own = asksFor(level); expect(own.length, `level ${level}`).toBeGreaterThan(0); expect(new Set(own).size).toBe(own.length); return own })
    for (const id of new Set(STAGES.flatMap(stage => Object.keys(stage.techniques)))) expect(all).toContain(id)
  })
})

describe('the calendar', () => {
  it('has every day of a month once, in weeks from Monday', () => {
    for (let month = '2026-12'; month < '2029-03'; month = monthBeside(month, 1)) {
      const days = daysOf(month), [year, m] = month.split('-').map(Number)
      expect(days).toHaveLength(new Date(Date.UTC(year!, m!, 0)).getUTCDate())
      expect([...new Set(days)].sort()).toEqual(days)
      expect(weekIn(days[0]!)).toBe(1)
      days.forEach((day, i) => {
        expect(weekdayOf(day)).toBe((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7 + 1)
        if (i) expect(weekIn(day) - weekIn(days[i - 1]!)).toBe(weekdayOf(day) === 1 ? 1 : 0)
      })
    }
    expect(monthBeside('2027-01', -1)).toBe('2026-12'); expect(monthBeside('2026-12', 1)).toBe('2027-01')
    expect(weekdayOf('2026-12-21')).toBe(1); expect(weekdayOf('2026-12-27')).toBe(7)
  })
  it('keeps the day from month to month, and goes back to the last one of a shorter month', () => {
    expect([dayIn('2027-03', '2027-12-14'), dayIn('2027-02', '2027-01-31'), dayIn('2028-02', '2028-03-30')]).toEqual(['2027-03-14', '2027-02-28', '2028-02-29'])
  })
  it('has all months of the years with boards, in their order', () => {
    expect(monthsOf('2026-12-21', '2026-12-27')).toEqual(Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`))
    const months = monthsOf('2026-12-21', '2029-01-02')
    expect([months.length, months[11], months[12], months.at(-1)]).toEqual([48, '2026-12', '2027-01', '2029-12'])
    expect([...months].sort()).toEqual(months)
  })
  it('says how long it is until the next day', () => {
    expect([312, 60, 59, 1].map(spanInWords)).toEqual(['5 h 12 min', '1 h 0 min', '59 min', '1 min'])
  })
})

describe('a number that changes', () => {
  it('turns into signs once, and never while one value follows the other', () => {
    expect(glitchFrames('3-6', '3-7').some(({ cells }) => cells.some(cell => cell.noise))).toBe(true)
    const landing = landingFrames('3-7')
    expect(landing.map(({ cells }) => cells.map(({ char }) => char).join(''))).toEqual(['3-7', '3-7'])
    expect(landing.flatMap(({ cells }) => cells).some(({ noise }) => noise)).toBe(false)
  })
  it('shows signs that are no higher than a digit, and each of them has its own outline', () => {
    const noise = new Set(Array.from({ length: 400 }, (_, seed) => glitchFrames('9', '10', seed)).flat().flatMap(({ cells }) => cells.filter(cell => cell.noise).map(({ char }) => char)))
    expect([...noise].sort()).toEqual([...VALUE_SIGNS].sort())
    // The face that tools/make-fonts.mjs writes for Gauge.vue has all that a vessel can show.
    const [, range = ''] = /font-family: 'AG Digits';.*?unicode-range: ([^;]+)/s.exec(readFileSync(new URL('../../src/styles/fonts.css', import.meta.url), 'utf8')) ?? []
    const has = (sign: string) => range.split(',').some(part => { const [from = 0, to = from] = part.replace('U+', '').split('-').map(hex => parseInt(hex, 16)), code = sign.codePointAt(0)!; return code >= from && code <= to })
    expect([...`0123456789-–:${VALUE_SIGNS}`].filter(sign => !has(sign))).toEqual([])
  })
})

describe('the words', () => {
  it('stand in a line with the comma of the language', () => {
    const before = locale.value
    setLocale('zh'); expect(listed('巴格达', '', '10 世纪')).toBe('巴格达，10 世纪')
    for (const tongue of ['en', 'ko'] as const) { setLocale(tongue); expect(listed('Baghdad', '', 3)).toBe('Baghdad, 3') }
    setLocale(before)
  })
  it('have the same gaps to fill in all three languages', () => {
    const gaps = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
    for (const key of Object.keys(campaign.en) as (keyof typeof campaign.en)[]) for (const locale of LOCALES) {
      expect(gaps(campaign[locale][key]), `${locale} ${key}`).toEqual(gaps(campaign.en[key]))
      expect(campaign[locale][key], key).not.toMatch(/[—!！]/)
    }
  })
})

describe('a board of one’s own', () => {
  const one = (level: number) => STAGES.find(s => s.level === level)!.givens
  const rows = (board: string) => board.match(new RegExp(`.{${Math.sqrt(board.length)}}`, 'g'))!
  const blank = (sign: string) => (sign === '.' ? '' : sign)
  const FORMS: Record<string, (board: string) => string> = {
    'in one line': b => b, 'with zeros': b => b.replaceAll('.', '0'), 'in rows': b => rows(b).join('\n'), 'in rows from Windows': b => `${rows(b).join('\r\n')}\r\n`,
    'with spaces between': b => rows(b).map(r => [...r].join(' ')).join('\n'), 'in small letters': b => b.toLowerCase(), 'with stars': b => b.replaceAll('.', '*'),
    'with dashes': b => rows(b).join('\n').replaceAll('.', '-'), 'with spaces for empty cells': b => rows(b).map(r => r.replaceAll('.', ' ').trimEnd()).join('\n'),
    'from a spreadsheet': b => rows(b).map(r => [...r].map(blank).join('\t')).join('\n'), 'as values with commas': b => rows(b).map(r => [...r].map(blank).join(',')).join('\n'),
    'as a list of numbers': b => JSON.stringify(rows(b).map(r => [...r].map(sign => (sign === '.' ? 0 : parseInt(sign, 16))))), 'as a link': b => `https://sudoku.a-v-a-n-t-g-a-r-d-e.com/open#${b}`,
    'in wide digits': b => b.replace(/\d/g, d => String.fromCharCode(0xff10 + Number(d))),
  }
  for (const [name, form] of Object.entries(FORMS))
    it(`is read ${name}`, () => { for (const level of [1, 9, 10, 11, 12]) { const read = readBoard(form(one(level))); expect(encode(read.grid), `level ${level}`).toBe(one(level)); expect(read.finding.kind).toBe('good') } })
  it('is read with rulers round the boxes', () => {
    const ruler = '+-------+-------+-------+', wide = rows(one(1)).map(r => `| ${r.match(/.../g)!.map(box => [...box].join(' ')).join(' | ')} |`)
    expect(encode(readBoard([ruler, ...wide.slice(0, 3), ruler, ...wide.slice(3, 6), ruler, ...wide.slice(6), ruler].join('\n')).grid)).toBe(one(1))
  })
  it('is read when a 10 x 10 board writes ten as 0', () => { expect(encode(readBoard(one(10).replaceAll('A', '0')).grid)).toBe(one(10)) })
  it('says what is wrong', () => {
    const board = one(1), solved = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
    const kind = (text: string) => readBoard(text).finding
    expect(kind('')).toEqual({ kind: 'empty' })
    expect(kind(board.slice(1))).toEqual({ kind: 'count' }); expect(readBoard(board.slice(1)).signs).toBe(80)
    expect(kind(`${one(12)}1`)).toEqual({ kind: 'count' }); expect(readBoard(`${one(12)}1`).signs).toBe(226)
    expect(kind(`Q${board.slice(1)}`)).toEqual({ kind: 'sign', sign: 'Q' })
    expect(kind(`A${board.slice(1)}`)).toEqual({ kind: 'sign', sign: 'A' })
    expect(kind(`55${'.'.repeat(79)}`)).toEqual({ kind: 'twice', digit: 5, unit: 0 })
    expect(kind(`5${'.'.repeat(8)}5${'.'.repeat(71)}`)).toEqual({ kind: 'twice', digit: 5, unit: SHAPES['9'].n })
    expect(kind(`5${'.'.repeat(9)}5${'.'.repeat(70)}`)).toEqual({ kind: 'twice', digit: 5, unit: 2 * SHAPES['9'].n })
    expect(kind(`12345678.${'.'.repeat(8)}9${'.'.repeat(63)}`)).toEqual({ kind: 'none' })
    expect(kind('.'.repeat(225))).toEqual({ kind: 'many' })
    expect(kind(solved)).toEqual({ kind: 'full' })
  })
  it('stands while it is typed where it was typed', () => {
    const lines = rows(one(12))
    for (let n = 1; n < 15; n++) { const read = readBoard(lines.slice(0, n).join('\n')); expect(read.shape.n).toBe(15); expect(read.finding.kind).toBe('count') }
    expect(inLines(SHAPES['15'], readBoard(one(12)).grid).split('\n')).toEqual(lines)
    const read = readBoard('1\n.2\n..3')
    expect(Array.from(read.grid.keys()).filter(cell => read.grid[cell])).toEqual([0, 10, 20])
  })
})

describe('typing a board', () => {
  const board = STAGES[0]!.givens, all = Array.from(board)
  /** Types signs one after the other, each where the last one has led. */
  const type = (text: string, from: readonly string[] = [], at = from.length) => Array.from(text).reduce((now, sign) => typeInto(now.signs, now.at, now.at, [sign]), { signs: [...from], at })
  it('stays 9 x 9 while one line grows, whatever number of signs it passes', () => {
    for (let n = 1; n <= 81; n++) {
      const { signs, at } = type(board.slice(0, n)), side = sideOf(signs), text = inRows(signs, side), read = readBoard(text, side)
      expect([side, read.shape.n, at, signs.join('')], `${n} signs`).toEqual([9, 9, n, board.slice(0, n)])
      // Every sign stands in the cell of its place.
      for (let cell = 0; cell < n; cell++) if (/\d/.test(board[cell]!)) expect(read.grid[cell], `${n} signs, cell ${cell}`).toBe(Number(board[cell]))
      expect(text.split('\n').every(row => row.length <= 9)).toBe(true)
      expect(text.endsWith('\n')).toBe(n % 9 === 0 && n < 81)
    }
    expect(readBoard(inRows(all, 9), 9).finding.kind).toBe('good')
  })
  it('grows with the signs, or with the letters that a smaller board does not have', () => {
    const many = (count: number) => Array<string>(count).fill('.')
    expect([81, 82, 100, 101, 144, 145, 225, 300].map(count => sideOf(many(count)))).toEqual([9, 10, 10, 12, 12, 15, 15, 15])
    expect([['A'], ['A', 'A'], ['A', 'A', 'A'], ['B', 'A', 'C'], ['C', 'C', 'C'], ['D', 'E', 'F']].map(letters => sideOf(letters))).toEqual([9, 9, 10, 10, 12, 15])
    // One wrong letter on a whole board is a slip, and the board says so.
    const slip = ['A', ...all.slice(1)]
    expect(sideOf(slip)).toBe(9); expect(readBoard(inRows(slip, 9), 9).finding).toEqual({ kind: 'sign', sign: 'A' })
    expect(sideOf([], 12)).toBe(12); expect(sideOf(many(12), 12)).toBe(12)
  })
  it('never lets a sign slide into another cell', () => {
    // In the middle a sign takes the place of the one that stands there.
    expect(type('7', all, 3)).toEqual({ signs: [...all.slice(0, 3), '7', ...all.slice(4)], at: 4 })
    // What is erased in the middle is an empty cell, and at the end it is gone.
    expect(typeInto(['1', '2', '3'], 1, 2, [])).toEqual({ signs: ['1', '.', '3'], at: 1 })
    expect(typeInto(['1', '2', '3'], 2, 3, [])).toEqual({ signs: ['1', '2'], at: 2 })
    expect(typeInto(['1', '2', '3'], 0, 3, ['9'])).toEqual({ signs: ['9'], at: 1 })
    expect(typeInto(['1', '2', '3', '4'], 0, 3, ['9'])).toEqual({ signs: ['9', '.', '.', '4'], at: 1 })
    // Whoever begins further on leaves empty cells behind him, but only when he writes something.
    expect(typeInto(['1'], 4, 4, ['5'])).toEqual({ signs: ['1', '.', '.', '.', '5'], at: 5 })
    expect(typeInto(['1'], 3, 4, [])).toEqual({ signs: ['1'], at: 3 })
  })
  it('hears of the side, and does not guess it then', () => {
    const lines = inRows(Array.from(STAGES.find(({ level }) => level === 12)!.givens).slice(0, 81), 15)
    expect(readBoard(lines, 15)).toMatchObject({ shape: { n: 15 }, signs: 81, finding: { kind: 'count' } })
    expect(readBoard(inRows(all.slice(0, 40), 9), 9)).toMatchObject({ shape: { n: 9 }, signs: 40, finding: { kind: 'count' } })
  })
  it('takes signs out of any text', () => { expect(signsIn('| 5 3 . |\r\n＋６')).toEqual(['5', '3', '.', '6']) })
})
