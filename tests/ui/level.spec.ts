/** What the page of a level shows of the player's progress, what it says at its foot, and what goes along from it to another page. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGES, stageOf } from '../../src/data/boards.ts'
import { LEVEL_TEXTS } from '../../src/data/levels.ts'
import { decode } from '../../src/engine/codec.ts'
import { newGame, write } from '../../src/game/game.ts'
import { joinRun, newRun } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { LOCALES, locale, t } from '../../src/i18n/index.ts'
import { asksFor } from '../../src/ui/level/asks.ts'
import { halvesOf, rowOf, widthOf } from '../../src/ui/level/lines.ts'
import { byWords, PLACE } from '../../src/ui/parts/words.ts'

const drawer = new Map<string, string>()
/** A copy of a board with its first empty cells filled. */
function copyOf(id: string, digits: number): string {
  const { shape, grid } = decode(stageOf(id)!.givens)!, cells = [...grid.keys()].filter(cell => !grid[cell]).slice(0, digits)
  return joinRun(pack(cells.reduce((game, cell) => write(game, [cell], 1), newGame({ stage: id, shape, givens: grid, solution: grid }))), newRun('classic'))
}
const emptyIn = (id: string): number => [...stageOf(id)!.givens].filter(sign => sign === '.').length
const game = (stage: string, state: string, elapsed: number, at: number) => ({ stage, state, elapsed, at })
const done = (stage: string, best: number, clean = true) => ({ stage, first: 1, best, clean, plays: 1 })
/** The parts of the page in a browser that holds this progress. */
async function start(progress: { records?: object[]; games?: object[] } = {}) {
  drawer.set('ag-sudoku:v1:guest', JSON.stringify({ records: [], games: [], settings: null, ...progress }))
  vi.resetModules()
  const [session, stage, passage, router] = await Promise.all([import('../../src/ui/app/session.ts'), import('../../src/ui/level/stage.ts'), import('../../src/ui/level/passage.ts'), import('../../src/ui/app/router.ts')])
  return { ...session, ...stage, ...passage, ...router }
}
beforeEach(() => {
  drawer.clear()
  vi.stubGlobal('localStorage', { getItem: (key: string) => drawer.get(key) ?? null, setItem: (key: string, value: string) => { drawer.set(key, value) }, removeItem: (key: string) => { drawer.delete(key) } })
})
afterAll(() => { vi.unstubAllGlobals() })

describe('a board on the wall', () => {
  it('shows how far it is filled and how long it took', async () => {
    const { workOn, timeOf, nextIn, stateOf } = await start({ records: [done('1-1', 75_000), done('1-2', 61_000, false)], games: [game('1-4', copyOf('1-4', 5), 125_000, 9)] })
    expect(['1-1', '1-2', '1-3', '1-4', '1-6'].map(stateOf)).toEqual(['clean', 'done', 'open', 'started', 'locked'])
    expect(['1-1', '1-2', '1-3', '1-4'].map(timeOf)).toEqual(['1:15', '1:01', '', '2:05'])
    expect([workOn('1-1'), workOn('1-3')]).toEqual([{ written: null, share: 1 }, { written: null, share: 0 }])
    const { written, share } = workOn('1-4')
    expect(share).toBeCloseTo(5 / emptyIn('1-4'))
    expect([...written!].filter(Boolean)).toHaveLength(5)
    expect([...written!].some((own, cell) => own && stageOf('1-4')!.givens[cell] !== '.')).toBe(false)
    expect(nextIn(1)).toBe('1-4')
  })
  it('is not started while its copy cannot be read, or belongs to another board', async () => {
    const { workOn, timeOf, nextIn, stateOf } = await start({ games: [game('1-1', 'aDamagedCopy', 61_000, 9), game('1-2', copyOf('1-1', 7), 62_000, 8), game('1-3', copyOf('1-3', 1), 63_000, 7)] })
    expect(['1-1', '1-2', '1-3'].map(stateOf)).toEqual(['open', 'open', 'started'])
    expect(['1-1', '1-2', '1-3'].map(timeOf)).toEqual(['', '', '1:03'])
    expect(['1-1', '1-2'].map(workOn)).toEqual([{ written: null, share: 0 }, { written: null, share: 0 }])
    // The copy that was touched last is one of the bad ones.
    expect(nextIn(1)).toBe('1-3')
    expect((await start({ games: [game('1-2', 'aDamagedCopy', 1, 1)] })).nextIn(1)).toBe('1-1')
  })
  it('is the new one on the record when it was finished last, whatever its number, and not a day', async () => {
    const at = (stage: string, first: number) => ({ stage, first, best: 1000, clean: true, plays: 1 })
    expect((await start()).lastDone()).toBeNull()
    expect((await start({ records: [at('1-1', 5), at('4-1', 9), at('2-3', 7)] })).lastDone()).toBe('4-1')
    expect((await start({ records: [at('1-1', 5), at('d-2026-12-27-5', 99)] })).lastDone()).toBe('1-1')
  })
  it('is one of twelve in every level, and none of them is a copy of another', () => {
    for (let level = 1; level <= 12; level++) expect(STAGES.filter(stage => stage.level === level)).toHaveLength(12)
    expect(new Set(STAGES.map(stage => stage.givens)).size).toBe(144)
  })
})

describe('a line whose width is a sum', () => {
  it('has a unit in it, or Safari before 16.4 draws none and the boards of a wall are empty', () => {
    const root = fileURLToPath(new URL('../../src', import.meta.url)), files = readdirSync(root, { recursive: true }).map(String).filter(name => /\.(?:vue|css)$/.test(name))
    const sums = files.flatMap(name => [...readFileSync(join(root, name), 'utf8').matchAll(/stroke-width:\s*((?:calc|max|min|clamp)\([^;}]*)/g)].map(([, sum]) => sum!))
    expect(sums.length).toBeGreaterThan(3)
    expect(sums.filter(sum => !/\d(?:px|em)\b/.test(sum))).toEqual([])
  })
})

describe('the foot of a level', () => {
  it.each(LOCALES)('names its lessons in two lines at most, side by side in every window: $label', ({ value }) => {
    locale.value = value
    const words = (name: string) => name.replaceAll(PLACE, '').trim()
    for (const { level } of LEVEL_TEXTS) for (const [size, width, most] of [[11, 260, 4], [11, 280, 4], [11, 320, 4], [11, 390, 4], [16, 390, 4], [11, 667, 4], [11, 844, 9], [12, 768, 9], [12, 1024, 9], [12, 1440, 9]] as const) {
      const all = asksFor(level).map(id => byWords(t(`technique.${id}`))), { names, two, beside } = rowOf(all, size, width, most)
      // The last and hardest ones, each with all of its words. A colon at the end of a line is not needed.
      expect(names.map(halves => halves.join(''))).toEqual(all.slice(-names.length).map(name => (two ? words(name).replace(/:(?= )/, '') : words(name))))
      expect(names.length).toBeGreaterThanOrEqual(Math.min(all.length, width < 320 || size > 12 ? 2 : 3)); expect(names.length).toBeLessThanOrEqual(most)
      for (const halves of names) expect(halves.length).toBeLessThanOrEqual(2)
      const fields = names.map(halves => Math.max(...(two ? halves : [halves.join('')]).map(half => widthOf(half.trimEnd(), size))) + 2 * beside)
      expect([44, ...fields].reduce((sum, field) => sum + Math.max(44, field)), `level ${level}, ${width} wide`).toBeLessThanOrEqual(width)
    }
    locale.value = 'en'
  })
  it('parts a name where its two lines are most alike, and leaves a single word whole', () => {
    expect(['Unique rectangle 4', 'Hidden single in a box', 'Naked pair', 'XYZ-Wing', `全双值格${PLACE}致死解法`].map(halvesOf)).toEqual([['Unique ', 'rectangle 4'], ['Hidden single ', 'in a box'], ['Naked ', 'pair'], ['XYZ-Wing'], ['全双值格', '致死解法']])
    // On one line where there is room; else in two, all of them; and where even that is too narrow the first one goes.
    const all = ['Finned Swordfish', 'X-Chain', 'Finned Jellyfish'], kind = (width: number) => { const { names, two, beside } = rowOf(all, 10, width, 4); return [names.length, two, beside] }
    expect([rowOf(['히든 싱글: 박스'], 10, 200, 4).names, rowOf(['히든 싱글: 박스'], 10, 100, 4).names]).toEqual([[['히든 싱글: ', '박스']], [['히든 싱글 ', '박스']]])
    expect([382, 381, 298, 297, 242, 241].map(kind)).toEqual([[3, false, 16], [3, true, 16], [3, true, 16], [3, true, 8], [3, true, 8], [2, true, 16]])
  })
})

describe('what goes along when the page of a level changes', () => {
  it('is the figure of the board that is played on the other page', async () => {
    const { passageWith } = await start()
    expect(passageWith({ page: 'play', stage: '3-6' }, 3)).toEqual({ figure: '3-6', beside: false })
    expect([passageWith({ page: 'play', stage: '4-6' }, 3), passageWith({ page: 'play', stage: 'd-2026-12-27-5' }, 3)]).toEqual([{ figure: null, beside: false }, { figure: null, beside: false }])
  })
  it('is on the way to the dial the one that stands there under the needle, or the one that is next', async () => {
    const { passageWith, onDial } = await start({ games: [game('1-2', copyOf('1-2', 1), 1000, 1)] })
    expect([passageWith({ page: 'home' }, 1).figure, passageWith({ page: 'home' }, 2).figure]).toEqual(['1-2', null])
    onDial.value = '2-1'
    expect([passageWith({ page: 'home' }, 1).figure, passageWith({ page: 'home' }, 2).figure]).toEqual([null, '2-1'])
  })
  it('is no longer the board under the needle when that one has been finished: the dial turns on to the next', async () => {
    const { dialShows, finishGame, onDial, passageWith } = await start()
    expect(dialShows()).toBe('1-1')
    onDial.value = '1-1'
    finishGame('1-1', { elapsed: 60_000, clean: true, hints: 0 })
    expect([dialShows(), passageWith({ page: 'home' }, 1).figure]).toEqual(['1-2', '1-2'])
    // He has turned the ring since: there he finds it again.
    onDial.value = '3-6'
    expect(dialShows()).toBe('3-6')
  })
  it('is no figure between two levels, where the name keeps its place, and none from the history', async () => {
    const { passageWith } = await start()
    expect(passageWith({ page: 'level', level: 2 }, 3)).toEqual({ figure: null, beside: true })
    expect([passageWith({ page: 'history' }, 3), passageWith(null, 3)]).toEqual([{ figure: null, beside: false }, { figure: null, beside: false }])
  })
  it('is told to the shell with each change of the route, so that no figure goes to a wall where it does not hang', async () => {
    const { LEVEL_PARTS, onDial, route } = await start(), shell = LEVEL_PARTS, go = (to: typeof route.value) => { route.value = to; return [...shell] }
    onDial.value = '3-6'
    expect(go({ page: 'home' })).toEqual(['number', 'name'])
    expect(go({ page: 'level', level: 3 })).toEqual(['number', 'name', 'figure'])
    expect(go({ page: 'level', level: 4 })).toEqual(['number', 'name'])
    expect(go({ page: 'home' })).toEqual(['number', 'name'])
    go({ page: 'level', level: 3 })
    expect(go({ page: 'play', stage: '3-7' })).toEqual(['number', 'name', 'figure'])
    expect(go({ page: 'level', level: 3 })).toEqual(['number', 'name', 'figure'])
    expect(go({ page: 'home' })).toEqual(['number', 'name', 'figure'])
  })
  it('is known on arrival from the page before, and changes as soon as the player leaves', async () => {
    const { usePassage, route } = await start()
    route.value = { page: 'play', stage: '3-6' }
    route.value = { page: 'level', level: 3 }
    const passage = usePassage(3)
    expect(passage.value).toEqual({ figure: '3-6', beside: false })
    route.value = { page: 'level', level: 4 }
    expect(passage.value).toEqual({ figure: null, beside: true })
  })
})
