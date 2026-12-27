/** What this browser keeps of playing beside the progress, and when it goes. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHAPES } from '../../src/engine/shape.ts'
import { newGame, write } from '../../src/game/game.ts'
import { pack } from '../../src/game/save.ts'

const OWN = 'ag-sudoku:own', HAND = 'ag-sudoku:hand', VIEW = 'ag-sudoku:view'
const drawer = new Map<string, string>(), shelf = { getItem: (key: string) => drawer.get(key) ?? null, setItem: (key: string, value: string) => { drawer.set(key, value) }, removeItem: (key: string) => { drawer.delete(key) } }
const shape = SHAPES['9'], code = '.'.repeat(81), other = `1${code.slice(1)}`, state = pack(write(newGame({ stage: 'own', shape, givens: new Uint8Array(81), solution: new Uint8Array(81) }), [0], 5))
const hand = { pen: 'corner', note: 'corner', cells: [3], cursor: 3, armed: 0 } as const
/** The session and the slots of a browser that starts with this in its drawer. */
async function start() {
  vi.resetModules()
  const [session, slots] = await Promise.all([import('../../src/ui/app/session.ts'), import('../../src/ui/play/slots.ts')])
  return { ...session, ...slots }
}
const kept = () => [OWN, HAND, VIEW].filter(key => drawer.has(key))
beforeEach(() => {
  drawer.clear()
  vi.stubGlobal('localStorage', shelf)
  vi.stubGlobal('document', { hidden: false, visibilityState: 'visible', createElement: () => ({}), addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', async (path: string) => Response.json(path.endsWith('sync') ? { cursor: 1, records: [], games: [], conflicts: [] } : { ok: true }))
})
afterAll(() => { vi.unstubAllGlobals() })

describe('a board that was opened by hand, the hand and the views', () => {
  it('stay in this browser from visit to visit', async () => {
    const { slotFor, keepHand, keepView } = await start()
    slotFor('own', code).save(state, 4000); keepHand('own', { ...hand, cells: [...hand.cells] }); keepView(15, 'close')
    const again = await start()
    expect([again.slotFor('own', code).load(), again.handFor('own', 81), again.viewFor(15)]).toEqual([{ state, elapsed: 4000 }, hand, 'close'])
    expect([again.slotFor('own', other).load(), again.handFor('1-1', 81), again.viewFor(12)]).toEqual([null, null, undefined])
  })
  it('go when the player signs out, and an open board of his own is empty from then on', async () => {
    drawer.set('ag-sudoku:v1:who', JSON.stringify({ id: 'k1', username: 'kim', displayName: 'Kim' }))
    const { slotFor, keepHand, session, signOut } = await start(), slot = slotFor('own', code), replaced = vi.fn(() => slot.load())
    const stop = slot.onReplaced(replaced)
    slot.save(state, 4000); keepHand('own', { ...hand, cells: [...hand.cells] })
    expect([session.player?.id, kept()]).toEqual(['k1', [OWN, HAND]])
    expect(await signOut()).toBeNull()
    expect([session.player, kept()]).toEqual([null, []])
    expect(replaced).toHaveBeenCalledExactlyOnceWith()
    expect(replaced).toHaveReturnedWith(null)
    // Whoever comes next starts afresh, and that is kept again
    expect([slot.save(state, 100), slot.load()]).toEqual([{ state, elapsed: 100 }, { state, elapsed: 100 }])
    stop()
  })
  it('go when a guest deletes his data, and an open board does not bring its digits back', async () => {
    const { slotFor, erase } = await start(), slot = slotFor('own', code)
    slot.save(state, 4000)
    expect(await erase()).toBeNull()
    expect([slot.save(state, 5000), kept()]).toEqual([null, []])
    expect([slot.save(state, 100), kept()]).toEqual([{ state, elapsed: 100 }, [OWN]])
  })
  it('make room for the next board that is opened, and that one is not taken away by the first', async () => {
    const { slotFor } = await start(), first = slotFor('own', code), second = slotFor('own', other)
    first.save(state, 1000); second.save(state, 2000)
    first.finish({ elapsed: 3000, clean: true, hints: 0 })
    expect([first.load(), second.load()]).toEqual([null, { state, elapsed: 2000 }])
    expect(first.save(state, 4000)).toEqual({ state, elapsed: 4000 })
  })
  it('are played with as long as the page is open, where the browser keeps nothing', async () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('off') }, setItem: () => { throw new Error('off') }, removeItem: () => { throw new Error('off') } })
    const { slotFor } = await start(), slot = slotFor('own', code)
    expect([slot.load(), slot.save(state, 1000), slot.save(state, 2000)]).toEqual([null, { state, elapsed: 1000 }, { state, elapsed: 2000 }])
  })
})
