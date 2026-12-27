import { describe, expect, it } from 'vitest'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { countHint, isFinished, newGame, tell, undo, withTime, write, type Board, type Game } from '../../src/game/game.ts'
import type { Locale } from '../../src/i18n/area.ts'
import { play } from '../../src/i18n/words/play.ts'
import { ENGLISH, OWN, addressOf, boardFrom, fromText, linkTo, resultText, textIn, toText } from '../../src/game/share.ts'

const ORIGIN = 'https://sudoku.a-v-a-n-t-g-a-r-d-e.com'
const KNOWN = '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79'
const keys = Object.keys(SHAPES) as ShapeKey[]
const good = (text: string, stage?: string): Board => { const board = boardFrom(text, stage); if ('problem' in board) throw new Error(board.problem); return board }
const solve = (game: Game): Game => Array.from(game.solution).reduce((now, digit, cell) => (now.digits[cell] === digit ? now : write(now, [cell], digit)), game)

describe('a board as text', () => {
  const rows = KNOWN.match(/.{9}/g)!, drawn = ['+---+---+---+', ...rows.map(row => `|${row.match(/.../g)!.join('|')}|`), '+===+===+===+'].join('\r\n')
  it.each(keys)('and back, %s', key => {
    const shape = SHAPES[key], random = rng(`share-${key}`), solution = fill(shape, random), givens = dig(shape, solution, random, 'turn', Math.round(shape.size * 0.42))
    const text = toText(givens)
    expect(text).toMatch(/^[1-9A-F.]+$/)
    expect(text).toHaveLength(shape.size)
    expect(fromText(text)).toEqual({ shape, grid: givens })
    expect(good(text)).toEqual({ stage: OWN, shape, givens, solution })
    const link = linkTo(ORIGIN, givens)
    expect(link).toBe(`${ORIGIN}/open#${text}`)
    expect(new URL(link).pathname).toBe('/open')
    expect([textIn(link), textIn(new URL(link).hash), textIn(encodeURI(link))]).toEqual([text, text, text])
  })
  it('may have spaces, rulers, small letters and other signs for empty', () => {
    const { grid } = fromText(KNOWN) as { grid: Uint8Array }
    for (const text of [drawn, rows.join('\n'), KNOWN.replaceAll('.', '0'), KNOWN.replaceAll('.', '_'), KNOWN.replaceAll('.', '*'), KNOWN.replaceAll('.', '?'), KNOWN.replaceAll('.', '-'), [...KNOWN].join(' ')]) expect(fromText(text)).toEqual({ shape: SHAPES['9'], grid })
    expect(fromText(`a${'.'.repeat(99)}`)).toMatchObject({ shape: SHAPES['10'] })
  })
  it('may have a minus for each empty cell, whatever the number of its givens, and rulers of any length', () => {
    for (const [key, givens] of [['12', 81], ['12', 100], ['15', 81], ['15', 100], ['15', 144], ['10', 81], ['9', 30]] as const) {
      const shape = SHAPES[key], random = rng(`minus-${key}-${givens}`), grid = fill(shape, random)
      for (const cell of random.shuffle([...grid.keys()]).slice(givens)) grid[cell] = 0
      const rows = toText(grid).replaceAll('.', '-').match(new RegExp(`.{${shape.n}}`, 'g'))!, ruler = '-'.repeat(shape.n + 1)
      expect(fromText(rows.join(''))).toEqual({ shape, grid })
      expect(fromText(rows.join('\n'))).toEqual({ shape, grid })
      expect(fromText([ruler, ...rows.map(row => `| ${[...row].join(' ')} |`), ruler, ruler, ruler].join('\r\n'))).toEqual({ shape, grid })
    }
    // A row without a single given looks like a ruler
    const open = '.'.repeat(9) + KNOWN.slice(9)
    expect(fromText(open.replaceAll('.', '-').match(/.{9}/g)!.join('\n'))).toEqual(fromText(open))
  })
  it('says what is wrong with it', () => {
    expect(fromText('')).toEqual({ problem: 'length', length: 0 })
    expect(fromText(KNOWN.slice(1))).toEqual({ problem: 'length', length: 80 })
    expect(fromText('.'.repeat(256))).toEqual({ problem: 'length', length: 256 })
    expect(fromText(`${drawn}5`)).toEqual({ problem: 'length', length: 82 })
    expect(fromText(`..A${'.'.repeat(78)}`)).toEqual({ problem: 'sign', sign: 'A', at: 2 })
    expect(fromText(`..${'x'}${'.'.repeat(78)}`)).toEqual({ problem: 'sign', sign: 'x', at: 2 })
    expect(fromText(`..\u{1F642}${'.'.repeat(78)}`)).toEqual({ problem: 'sign', sign: '\u{1F642}', at: 2 })
    expect(fromText(KNOWN.replaceAll('.', '-').replace('-', 'x'))).toEqual({ problem: 'sign', sign: 'x', at: 2 }) // not a board of 31 signs
    expect(boardFrom(`55${'.'.repeat(79)}`)).toEqual({ problem: 'conflict', cells: [0, 1] })
    expect(boardFrom('.'.repeat(81))).toEqual({ problem: 'many' })
    // The last cell of the first row sees all nine digits
    expect(boardFrom(`12345678.........9${'.'.repeat(63)}`)).toEqual({ problem: 'none' })
    expect(boardFrom(KNOWN, OWN, 0)).toEqual({ problem: 'hard' })
  })
  it('of a day has an address of its own, where it counts for whoever opens it; any other opens with its givens', () => {
    const { givens } = good(KNOWN)
    expect(addressOf(`${ORIGIN}/`, 'd-2026-12-27-5', givens)).toBe(`${ORIGIN}/play/d-2026-12-27-5`)
    for (const stage of ['3-4', OWN]) expect(addressOf(ORIGIN, stage, givens)).toBe(linkTo(ORIGIN, givens))
  })
  it('is not in every link', () => {
    expect(['#', '', '#%E0%A4%A', `${ORIGIN}/open#`, `${ORIGIN}/open`].map(textIn)).toEqual([null, null, null, null, null])
  })
})

describe('the words about a result', () => {
  const link = linkTo(ORIGIN, good(KNOWN).givens), played = (stage: string, before = (game: Game) => game) => withTime(solve(before(newGame(good(KNOWN, stage)))), 754_321)
  it('are three short lines', () => {
    expect(resultText(played('3-4'), link)).toBe(`AG_> Sudoku, level 3, stage 4\n9 x 9, 12:34, no hints, no mistakes\n${link}`)
    // Twelve boards for each day: without the rung nobody knows which one it was
    expect(resultText(played('d-2026-12-27-5'), link)!.split('\n')[0]).toBe('AG_> Sudoku, daily board 2026-12-27, level 5')
    expect(resultText(played(OWN), link)!.split('\n')[0]).toBe('AG_> Sudoku')
  })
  it('always name the help', () => {
    const helped = played('3-4', game => countHint(undo(tell(write(game, [2], 1)))))
    expect(resultText(helped, link)!.split('\n')[1]).toBe('9 x 9, 12:34, 1 hint, 1 mistake')
    expect(resultText({ ...helped, hints: 2, mistakes: 0 }, link)!.split('\n')[1]).toBe('9 x 9, 12:34, 2 hints')
    expect(resultText({ ...helped, hints: 0, mistakes: 3 }, link)!.split('\n')[1]).toBe('9 x 9, 12:34, 3 mistakes')
  })
  it('are two lines when the player leaves the link out', () => {
    expect(resultText(played('3-4'), '')).toBe('AG_> Sudoku, level 3, stage 4\n9 x 9, 12:34, no hints, no mistakes')
  })
  it('do not exist before the board is finished', () => {
    const game = newGame(good(KNOWN))
    expect(isFinished(game)).toBe(false)
    expect(resultText(game, link)).toBeNull()
  })
  it('have no emoji and take the words of another language', () => {
    const text = resultText(played('3-4'), link, { ...ENGLISH, game: 'AG_> 数独', comma: '，', stage: (level, stage) => `第 ${level} 级第 ${stage} 题`, clean: '无提示，无错误' })!
    expect(text.split('\n').slice(0, 2)).toEqual(['AG_> 数独，第 3 级第 4 题', '9 x 9，12:34，无提示，无错误'])
    expect(`${text}${resultText(played('3-4'), link)}`).not.toMatch(/\p{Extended_Pictographic}/u)
  })
  it('have the comma of each language and no other', () => {
    const helped = { ...played('3-4'), hints: 1, mistakes: 2 }
    const text = (tongue: Locale): string => {
      const own = play[tongue], put = (key: 'share.stage' | 'share.hints' | 'share.mistakes', values: Record<string, number>) => own[key].split('|').at(-1)!.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]))
      return resultText(helped, '', { ...ENGLISH, comma: own['share.comma'], stage: (level, stage) => put('share.stage', { level, stage }), hints: n => put('share.hints', { n }), mistakes: n => put('share.mistakes', { n }) })!
    }
    expect(text('zh')).toBe('AG_> Sudoku，第 3 关第 4 题\n9 x 9，12:34，1 次提示，2 次失误')
    expect(text('ko')).toBe('AG_> Sudoku, 레벨 3-4\n9 x 9, 12:34, 힌트 1회, 실수 2회')
  })
})
