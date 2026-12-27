import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, shallowRef } from 'vue'
import { play } from '../../src/i18n/words/play.ts'
import { decode } from '../../src/engine/codec.ts'
import type { Step } from '../../src/engine/logic/types.ts'
import { SHAPES, bit, type ShapeKey } from '../../src/engine/shape.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { stageOf } from '../../src/data/boards.ts'
import { erase, fillNotes, newGame, note, paint, undo, write, type Game } from '../../src/game/game.ts'
import type { Locale } from '../../src/i18n/area.ts'
import { setLocale, t } from '../../src/i18n/index.ts'
import { fitCell, noteSize } from '../../src/ui/board/geometry.ts'
import { DEFAULTS } from '../../src/ui/app/session.ts'
import { answerer } from '../../src/ui/play/answer.ts'
import { BARRED_MS, useBarred } from '../../src/ui/play/barred.ts'
import { createBrain } from '../../src/ui/play/brain.ts'
import { explain } from '../../src/ui/play/explain.ts'
import { layoutFor } from '../../src/ui/play/layout.ts'
import { cellsWith, newsOf, sparing, sweepsOf } from '../../src/ui/play/news.ts'
import { middleOf, pitchOf, sound } from '../../src/ui/play/sound.ts'
import { missingInWords, newsInWords, turnInWords, unitInWords, viewInWords, whereInWords } from '../../src/ui/play/speech.ts'

function board(stage = '1-1') {
  const { shape, grid: givens } = decode(stageOf(stage)!.givens)!, solution = solverFor(shape)(givens).solution!
  return { shape, givens, solution, game: newGame({ stage, shape, givens, solution }), empty: Array.from(givens.keys()).filter(cell => !givens[cell]) }
}
const fill = (game: Game, cells: readonly number[]): Game => cells.reduce((game, cell) => write(game, [cell], game.solution[cell]!), game)

describe('what an act has changed', () => {
  it('knows the units and the digit that a sign completes', () => {
    const { shape, game, empty, solution } = board(), row = empty.filter(cell => shape.rowOf[cell] === 0), last = row.at(-1)!
    const before = fill(game, row.slice(0, -1)), after = write(before, [last], solution[last]!)
    expect(newsOf(before, after)).toMatchObject({ came: [{ cell: last, digit: solution[last] }], went: [], clash: null })
    expect(newsOf(before, after).units).toContain(0)
    const nine = empty.filter(cell => solution[cell] === 9), almost = fill(game, nine.slice(0, -1))
    expect(newsOf(almost, fill(almost, nine.slice(-1))).digits).toEqual([9])
    expect(cellsWith(fill(game, nine), 9)).toHaveLength(9)
  })
  it('finds the other digit of a clash, and speaks of no complete digit then', () => {
    const { shape, givens, game, empty } = board(), cell = empty.find(cell => shape.peers[cell]!.some(peer => givens[peer]))!, other = shape.peers[cell]!.find(peer => givens[peer])!
    const { clash } = newsOf(game, write(game, [cell], givens[other]!))
    expect(clash!.cell).toBe(cell)
    expect(givens[clash!.other]).toBe(givens[other])
    expect(shape.peers[cell]).toContain(clash!.other)
  })
  it('tells of notes and colours only when the player has written them', () => {
    const { shape, game, empty, solution } = board(), [cell] = empty as [number], peer = shape.peers[cell]!.find(peer => empty.includes(peer))!
    const noted = note(game, [peer], solution[cell]!, 'corner')
    expect(newsOf(game, noted)).toMatchObject({ noted: bit(solution[cell]!), unnoted: 0, came: [] })
    expect(newsOf(noted, write(noted, [cell], solution[cell]!))).toMatchObject({ noted: 0, unnoted: 0 })
    expect(newsOf(game, paint(game, [cell], 2)).painted).toBe(2)
  })
  it('finds every digit that rules a new note out, and nothing to say against any other note', () => {
    const { shape, givens, game, empty, solution } = board()
    for (const cell of empty) for (let digit = 1; digit <= 9; digit++) {
      const by = shape.peers[cell]!.filter(peer => givens[peer] === digit)
      for (const pen of ['corner', 'centre'] as const) expect(newsOf(game, note(game, [cell], digit, pen)).barred).toEqual(by.length ? [{ cell, digit, by }] : [])
    }
    const cell = empty.find(cell => shape.peers[cell]!.some(peer => givens[peer]))!, digit = givens[shape.peers[cell]!.find(peer => givens[peer])!]!, noted = note(game, [cell], digit, 'corner')
    // It goes again, a digit takes its cell, or the game fills in the notes: no one has written a wrong one
    expect(newsOf(noted, note(noted, [cell], digit, 'corner')).barred).toEqual([])
    expect(newsOf(noted, write(noted, [cell], solution[cell]!)).barred).toEqual([])
    expect(newsOf(game, fillNotes(game)).barred).toEqual([])
    expect(newsOf(noted, note(noted, [cell], digit, 'centre')).barred).toHaveLength(1)
  })
  it('finds every digit that rules a new digit out, and a wrong one of which the player is told', () => {
    const { shape, givens, game, empty, solution } = board()
    for (const cell of empty) for (let digit = 1; digit <= 9; digit++) {
      const by = shape.peers[cell]!.filter(peer => givens[peer] === digit)
      expect(newsOf(game, write(game, [cell], digit)).barred).toEqual(by.length ? [{ cell, digit, by }] : [])
      expect(newsOf(game, write(game, [cell], digit, 'instant')).barred).toEqual(digit === solution[cell] ? [] : [{ cell, digit, by }])
    }
  })
})

describe('a digit or a note that cannot stand there', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
  /** An empty 9 x 9 board with a 5 in row 1 and a note 5 in the same row. */
  function noted() {
    const shape = SHAPES['9'], blank = newGame({ stage: 'own', shape, givens: new Uint8Array(81), solution: new Uint8Array(81) }), five = write(blank, [0], 5), after = note(five, [8], 5, 'corner')
    const game = shallowRef(after), scope = effectScope(), { barred, bar } = scope.run(() => useBarred(() => game.value))!
    return { before: five, after, news: newsOf(five, after), game, scope, barred, bar }
  }
  it('is shown as that for a moment, and stays on the board', () => {
    const { news, game, barred, bar } = noted()
    expect(barred.value).toEqual([])
    bar(news.barred)
    expect(barred.value).toEqual([{ cell: 8, digit: 5, by: [0] }])
    vi.advanceTimersByTime(BARRED_MS - 1)
    expect(barred.value).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(barred.value).toEqual([])
    expect(game.value.corner[8]).toBe(bit(5))
  })
  it('is shown no longer than it is one: the note goes, its cell is filled, or the digit goes', () => {
    for (const act of [(game: Game) => note(game, [8], 5, 'corner'), (game: Game) => write(game, [8], 7), (game: Game) => erase(game, [0])]) {
      const { news, game, barred, bar } = noted()
      bar(news.barred)
      game.value = act(game.value)
      expect(barred.value).toEqual([])
    }
  })
  it('has its whole time when it is written once more, and each note has its own', () => {
    const { news, game, barred, bar } = noted()
    bar(news.barred)
    vi.advanceTimersByTime(BARRED_MS / 2)
    bar(news.barred.map(mark => ({ ...mark })))
    const next = note(game.value, [7], 5, 'corner'), more = newsOf(game.value, next).barred
    game.value = next
    vi.advanceTimersByTime(BARRED_MS / 4)
    bar(more)
    expect(barred.value.map(mark => mark.cell)).toEqual([8, 7])
    vi.advanceTimersByTime(BARRED_MS / 2)
    expect(barred.value.map(mark => mark.cell)).toEqual([8, 7])
    vi.advanceTimersByTime(BARRED_MS / 4)
    expect(barred.value.map(mark => mark.cell)).toEqual([7])
  })
  it('is a digit as well, for as long as it clashes or the player is told that it is wrong', () => {
    const { before, game, barred, bar } = noted(), clash = write(before, [8], 5)
    game.value = clash
    bar(newsOf(before, clash).barred)
    expect(barred.value).toEqual([{ cell: 8, digit: 5, by: [0] }])
    game.value = write(clash, [0], 6)
    expect(barred.value).toEqual([])
    game.value = write(clash, [8], 7)
    expect(barred.value).toEqual([])
    const { game: start, solution, empty: [cell] } = board(), wrong = write(start, [cell!], [1, 2, 3, 4, 5, 6, 7, 8, 9].find(digit => digit !== solution[cell!] && !start.shape.peers[cell!]!.some(peer => start.digits[peer] === digit))!, 'instant')
    game.value = wrong
    bar(newsOf(start, wrong).barred)
    expect(barred.value).toMatchObject([{ cell, by: [] }])
    vi.advanceTimersByTime(BARRED_MS)
    expect(barred.value).toEqual([])
  })
  it('leaves no clock behind when the player goes', () => {
    const { news, scope, bar } = noted()
    bar(news.barred)
    scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('sounds like a clash of two digits, and like any note where the game says nothing', () => {
    const { after, news } = noted(), clash = vi.spyOn(sound, 'clash').mockReturnValue(), plain = vi.spyOn(sound, 'note').mockReturnValue(), { act } = answerer(() => ({ ...DEFAULTS, sound: true }), () => null)
    act({ by: 'write', news, game: after, tells: true, cells: [] })
    expect([clash.mock.calls.length, plain.mock.calls.length]).toEqual([1, 0])
    act({ by: 'write', news, game: after, tells: false, cells: [] })
    expect([clash.mock.calls.length, plain.mock.calls.length]).toEqual([1, 1])
  })
})

describe('movements', () => {
  it.each(Object.keys(SHAPES) as ShapeKey[])('run through every cell of a unit once and take a quarter of a second, %s', key => {
    const shape = SHAPES[key]
    shape.units.forEach((cells, unit) => {
      const from = cells[unit % shape.n]!, sweeps = sweepsOf(shape, unit, from)
      expect(sweeps.flatMap(sweep => sweep.cells).sort((a, b) => a - b)).toEqual([...cells])
      for (const { cells, step } of sweeps) expect((cells.length - 1) * step).toBeLessThanOrEqual(240.001)
      expect(sweeps[0]!.cells[0]).toBe(from)
    })
  })
  it('start at most three times in a second', () => {
    let now = 0
    const may = sparing(() => now)
    expect([may(), may(), may(), may()]).toEqual([true, true, true, false])
    now = 999; expect(may()).toBe(false)
    now = 1000; expect(may()).toBe(true)
  })
})

describe('the voice, word for word as in docs/research/07-ergonomics-a11y.md, 7.5', () => {
  afterEach(() => setLocale('en'))
  const say = (tongue: Locale, words: () => string) => { setLocale(tongue); return words() }
  const all = (words: () => string) => (['en', 'zh', 'ko'] as const).map(tongue => say(tongue, words))
  /** Row 4, column 7 of an empty board, so that the examples of the report can be built. */
  const shape = SHAPES['9'], blank = newGame({ stage: 'own', shape, givens: new Uint8Array(81), solution: new Uint8Array(81) }), at = 3 * 9 + 6
  it('says what was placed', () => {
    const five = write(blank, [at], 5), six = [0, 12, 24, 31, 43, 46].reduce((game, cell) => write(game, [cell], 5), blank)
    expect(all(() => newsInWords(newsOf(blank, five), five, true))).toEqual(['5 placed. 8 left.', '已填入 5，还剩 8 个。', '5 입력. 8개 남음.'])
    const clash = write(write(blank, [3 * 9 + 1], 5), [at], 5), before = write(blank, [3 * 9 + 1], 5)
    expect(all(() => newsInWords(newsOf(before, clash), clash, true))).toEqual(['5 placed. Conflicts with row 4, column 2.', '已填入 5，与第4行第2列重复。', '5 입력. 4행 2열과 중복.'])
    expect(say('en', () => newsInWords(newsOf(before, clash), clash, false))).toBe('5 placed. 7 left.')
    // The two in red are still to come
    const third = write(clash, [0], 5)
    expect(say('en', () => newsInWords(newsOf(clash, third), third, true))).toBe('5 placed. 8 left.')
    const all5 = [0, 12, 24, 31, 43, 46, 56, 68].reduce((game, cell) => write(game, [cell], 5), blank), done = write(all5, [80], 5)
    expect(all(() => newsInWords(newsOf(all5, done), done, false))).toEqual(['5 placed. 5 is complete.', '已填入 5。5 已全部填完。', '5 입력. 5 모두 완료.'])
    expect(six.past).toHaveLength(6)
  })
  it('names what is complete in the same message', () => {
    const row = [28, 29, 30, 31, 32, 33, 34, 35].reduce((game, cell, i) => write(game, [cell], i + 1), blank), full = write(row, [27], 9)
    expect(all(() => newsInWords(newsOf(row, full), full, true))).toEqual(['9 placed. 8 left. Row 4 complete.', '已填入 9，还剩 8 个。第4行已完成。', '9 입력. 8개 남음. 4행 완성.'])
  })
  it('says what was erased, noted and undone', () => {
    const five = write(blank, [at], 5), gone = erase(five, [at]), noted = note(blank, [at], 5, 'corner'), back = undo(five)
    expect(all(() => newsInWords(newsOf(five, gone), gone, true))).toEqual(['Erased.', '已清除。', '지움.'])
    expect(all(() => newsInWords(newsOf(blank, noted), noted, true))).toEqual(['Note 5 added.', '已添加候选数 5。', '메모 5 추가.'])
    const before = write(blank, [3 * 9 + 1], 5), barred = note(before, [at], 5, 'corner')
    expect(all(() => newsInWords(newsOf(before, barred), barred, true))).toEqual(['Note 5 added. Conflicts with row 4, column 2.', '已添加候选数 5，与第4行第2列重复。', '메모 5 추가. 4행 2열과 중복.'])
    expect(say('en', () => newsInWords(newsOf(before, barred), barred, false))).toBe('Note 5 added.')
    expect(all(() => newsInWords(newsOf(noted, blank), blank, true))).toEqual(['Note 5 removed.', '已删除候选数 5。', '메모 5 삭제.'])
    expect(all(() => turnInWords('undo', [at], back))).toEqual(['Undone. Row 4, column 7, empty.', '已撤销。第4行第7列，空格。', '실행 취소. 4행 7열, 빈칸.'])
    const { game } = board(), notes = fillNotes(game)
    expect(say('en', () => newsInWords(newsOf(game, notes), notes, true))).toBe('All possible notes are filled in.')
  })
  it('reads a line, and says where one is and what is missing', () => {
    const game = [[27, 5], [30, 9]].reduce((game, [cell, digit]) => write(game, [cell!], digit!), blank), view = { shape, givens: blank.givens, digits: game.digits, corner: game.corner, centre: game.centre }
    expect(all(() => unitInWords(game, 3))).toEqual([
      'Row 4: 5, empty, empty, 9, empty, empty, empty, empty, empty. Missing 1, 2, 3, 4, 6, 7, 8.', '第4行：5，空，空，9，空，空，空，空，空。缺 1、2、3、4、6、7、8。', '4행: 5, 빈칸, 빈칸, 9, 빈칸, 빈칸, 빈칸, 빈칸, 빈칸. 없는 숫자 1, 2, 3, 4, 6, 7, 8.'])
    expect(all(() => whereInWords(game, view, at, true))).toEqual(['Empty, row 4, column 7, box 6. 2 of 81 cells filled.', '空格，第4行第7列，第6宫。共 81 格，已填 2 格。', '빈칸, 4행 7열, 박스 6. 81칸 중 2칸 입력.'])
    expect(say('en', () => missingInWords(game, 27))).toBe('Row 4: missing 1, 2, 3, 4, 6, 7, 8. Column 1: missing 1, 2, 3, 4, 6, 7, 8, 9. Box 4: missing 1, 2, 3, 4, 6, 7, 8, 9.')
    expect(all(() => viewInWords('close', [4, 12], [1, 10]))).toEqual(['Close view. Rows 4 to 12, columns 1 to 10.', '放大视图。第4至12行，第1至10列。', '확대 보기. 4행부터 12행, 1열부터 10열.'])
    expect(all(() => viewInWords('fit', [1, 15], [1, 15]))).toEqual(['Full board.', '完整盘面。', '전체 보기.'])
  })
  it('says what a hint takes away: struck notes, or without notes what cannot stand in the struck cells', () => {
    const drop = (...marks: [cell: number, digit: number][]): Step => ({ technique: 'pointing', place: [], drop: marks.map(([cell, digit]) => ({ cell, digit })), cells: [0], digits: [6], units: [18, 0] })
    const one = drop([5, 6]), more = drop([5, 6], [7, 6], [7, 8])
    expect(all(() => explain(more, shape).follow)).toEqual(['So the struck notes can go: 6 and 8.', '因此划掉的 6、8 都可以删去。', '그래서 줄을 그은 6, 8 후보는 모두 지울 수 있습니다.'])
    expect(all(() => explain(more, shape, true).follow)).toEqual(['So 6 and 8 cannot stand in the struck cells.', '因此划掉的格不能填 6、8。', '그래서 줄을 그은 칸에는 숫자 6, 8의 자리가 없습니다.'])
    expect(say('en', () => explain(one, shape, true).follow)).toBe('So 6 cannot stand in the struck cell.')
    // A digit that follows is said in the same way with and without notes
    const place: Step = { ...one, drop: [], place: [{ cell: 5, digit: 6 }] }
    expect(explain(place, shape, true)).toEqual(explain(place, shape))
  })
  it('names the board and the time of a finished one with the signs of each language', () => {
    const spoken = (tongue: Locale, board: string) => say(tongue, () => t('done.spoken', { board: [board, '9 × 9'].join(t('share.comma')), time: '3:17' }))
    expect([spoken('en', 'Own board'), spoken('zh', '导入的题目'), spoken('ko', '내 판')]).toEqual(['Own board, 9 × 9. Solved in 3:17.', '导入的题目，9 × 9。已解出，用时 3:17。', '내 판, 9 × 9. 완성. 시간 3:17.'])
  })
  it('keeps the tone of the game: no shouting, no long dashes, nothing left empty', () => {
    for (const words of Object.values(play)) for (const [key, text] of Object.entries(words)) { expect(text, key).not.toMatch(/[!！—]/); expect(text.trim(), key).not.toBe('') }
  })
})

describe('sound', () => {
  it('gives the fifteen signs the notes A, C, D, E, G in three octaves', () => {
    expect([1, 2, 3, 4, 5, 6, 11, 15].map(digit => Math.round(pitchOf(digit) * 100) / 100)).toEqual([220, 261.63, 293.66, 329.63, 392, 440, 880, 1567.98])
  })
  it('plays the middle row in pairs from both ends', () => {
    const digits = (n: number) => Array.from({ length: n * n }, (_, cell) => cell)
    expect(middleOf(SHAPES['9'], digits(9))).toEqual([[36, 44], [37, 43], [38, 42], [39, 41], [40]])
    expect(middleOf(SHAPES['10'], digits(10))).toEqual([[40, 59], [41, 58], [42, 57], [43, 56], [44, 55]])
    expect(middleOf(SHAPES['15'], digits(15))).toHaveLength(8)
  })
})

describe('the layout', () => {
  it.each([[320, 568, 'stack'], [390, 844, 'stack'], [768, 1024, 'stack'], [1024, 1366, 'stack'], [1024, 768, 'wide'], [1180, 820, 'wide'], [1440, 900, 'wide'], [1920, 1080, 'wide'], [1366, 657, 'wide'], [844, 390, 'low'], [667, 375, 'low'], [800, 600, 'low'], [768, 500, 'low'], [640, 512, 'low'], [683, 625, 'low'], [900, 700, 'low'], [960, 600, 'wide'], [320, 256, 'stack'], [512, 288, 'stack']] as const)('%i x %i is %s', (width, height, name) => {
    expect(layoutFor(width, height).name).toBe(name)
  })
  it('lays the keys beside the board where that makes it larger, on every shape', () => {
    const names = (width: number, height: number) => (['9', '10', '12', '15'] as const).map(key => layoutFor(width, height, 0, SHAPES[key]).name)
    expect(names(768, 500)).toEqual(['low', 'low', 'low', 'low'])
    expect(names(768, 600)).toEqual(['low', 'stack', 'low', 'low'])
    expect(names(768, 690)).toEqual(['low', 'stack', 'stack', 'stack'])
    expect(names(700, 690)).toEqual(['stack', 'stack', 'stack', 'stack'])
  })
  it('has room for the lens only on a tall phone', () => {
    expect([layoutFor(390, 844).lens, layoutFor(390, 844, 81).lens, layoutFor(390, 664).lens, layoutFor(768, 1024).lens]).toEqual([true, false, false, false])
  })
  it('spells the notes of a 10 x 10 board on the narrowest phones', () => {
    expect([320, 335, 336, 390].map(width => layoutFor(width, 640).narrow)).toEqual([true, true, false, false])
    const { r, c, n } = SHAPES['10'], cell = (width: number) => fitCell(SHAPES['10'], { width: width - 16, height: width - 16, dpr: 1 })
    expect([r, c, n, noteSize(SHAPES['10'], cell(320)), noteSize(SHAPES['10'], cell(336)) > 0]).toEqual([2, 5, 10, 0, true])
  })
})

describe('the brain', () => {
  const { shape, givens, solution } = board()
  const ask = { shape: shape.key, givens }
  it('thinks in the page where no worker starts, or where it breaks', async () => {
    expect(await createBrain(() => { throw new Error('no workers') }).ask('solution', ask)).toEqual(solution)
    const listeners = new Map<string, (event: object) => void>(), broken = { addEventListener: (name: string, then: (event: object) => void) => listeners.set(name, then), postMessage: vi.fn(), terminate: vi.fn() }
    const answer = createBrain(() => broken as unknown as Worker).ask('solution', ask)
    expect(broken.postMessage).toHaveBeenCalledOnce()
    listeners.get('error')!({ preventDefault() {} })
    expect(await answer).toEqual(solution)
  })
  it('brings each answer to the question it belongs to', async () => {
    let hear: (event: { data: object }) => void = () => {}
    const letters: { id: number }[] = [], worker = { addEventListener: (name: string, then: never) => { if (name === 'message') hear = then }, postMessage: (letter: { id: number }) => letters.push(letter) }
    const brain = createBrain(() => worker as unknown as Worker), first = brain.ask('solution', ask), second = brain.ask('worth', ask)
    hear({ data: { id: letters[1]!.id, answer: { effort: 5, tier: 1 } } }); hear({ data: { id: letters[0]!.id, failed: 'lost' } })
    expect(await second).toEqual({ effort: 5, tier: 1 })
    await expect(first).rejects.toThrow('lost')
  })
  it('gives with every step the candidates that are open there', async () => {
    const brain = createBrain(() => { throw new Error() }), advice = await brain.ask('hint', { ...ask, digits: givens, solution })
    expect(advice.kind).toBe('path')
    if (advice.kind === 'path') for (const { step, open } of advice.leads) for (const { cell, digit } of [...step.place, ...step.drop]) expect(open[cell]! & bit(digit)).not.toBe(0)
    expect(await brain.ask('hint', { ...ask, digits: givens.map((digit, cell) => digit || (cell === givens.indexOf(0) ? solution[cell]! % 9 + 1 : 0)), solution })).toEqual({ kind: 'mistake', cells: [givens.indexOf(0)] })
  })
  it('knows that a board asks for more than it can explain', async () => {
    // "Easter Monster", as anyone may open it
    const { shape, grid } = decode('1.......2.9.4...5...6...7...5.9.3.......7.......85..4.7.....6...3...9.8...2.....1')!, brain = createBrain(() => { throw new Error() })
    const own = { shape: shape.key, givens: grid }, solution = (await brain.ask('solution', own))!
    expect(solution).toHaveLength(81)
    expect(await brain.ask('hint', { ...own, digits: grid, solution })).toEqual({ kind: 'none' })
    expect(await brain.ask('worth', own)).toBeNull()
  })
})
