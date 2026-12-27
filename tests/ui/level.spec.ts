/** What the page of a level shows of the player's progress, and what goes along from it to another page. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { STAGES, stageOf } from '../../src/data/boards.ts'
import { decode } from '../../src/engine/codec.ts'
import { newGame, write } from '../../src/game/game.ts'
import { joinRun, newRun } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'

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
  it('leads the record to the level that was played last, whatever its number, and not to a day', async () => {
    const at = (stage: string, first: number) => ({ stage, first, best: 1000, clean: true, plays: 1 })
    expect((await start()).lastLevel()).toBeNull()
    expect((await start({ records: [at('1-1', 5), at('4-1', 9), at('2-3', 7)] })).lastLevel()).toBe(4)
    expect((await start({ records: [at('1-1', 5), at('d-2026-12-27-5', 99)] })).lastLevel()).toBe(1)
  })
  it('is one of twelve in every level, and none of them is a copy of another', () => {
    for (let level = 1; level <= 12; level++) expect(STAGES.filter(stage => stage.level === level)).toHaveLength(12)
    expect(new Set(STAGES.map(stage => stage.givens)).size).toBe(144)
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
