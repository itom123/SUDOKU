/** Nobody plays without an account: when the sign-in opens, and what closes it. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, watch } from 'vue'

const drawerOf = (all: Map<string, string>) => ({ getItem: (key: string) => all.get(key) ?? null, setItem: (key: string, value: string) => { all.set(key, value) }, removeItem: (key: string) => { all.delete(key) } })
const local = new Map<string, string>(), tab = new Map<string, string>(), KIM = { id: 'k1', username: 'kim', displayName: 'Kim' }
const address = { pathname: '/play/1-1', hash: '' }
/** The hooks of a board, called by hand: here nothing is drawn. */
const hooks = vi.hoisted(() => ({ come: [] as (() => void)[], leave: [] as (() => void)[] }))
vi.mock('vue', async original => ({ ...await original<typeof import('vue')>(), onMounted: (then: () => void) => { hooks.come.push(then) }, onBeforeUnmount: (then: () => void) => { hooks.leave.push(then) } }))

async function start() {
  vi.resetModules()
  const [session, gate] = await Promise.all([import('../../src/ui/app/session.ts'), import('../../src/ui/account/gate.ts')])
  effectScope(true).run(gate.startGate)
  return {
    ...session, ...gate,
    async lay() { gate.useGate(); hooks.come.pop()!(); await nextTick() },
    async clear() { hooks.leave.pop()!(); await nextTick() },
  }
}
beforeEach(() => {
  local.clear(); tab.clear()
  hooks.come.length = hooks.leave.length = 0
  address.pathname = '/play/1-1'
  vi.stubGlobal('localStorage', drawerOf(local))
  vi.stubGlobal('sessionStorage', drawerOf(tab))
  vi.stubGlobal('document', { hidden: false, visibilityState: 'visible', createElement: () => ({}), addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('location', address)
  vi.stubGlobal('scrollY', 0)
  vi.stubGlobal('history', { state: null, pushState: (_: unknown, __: string, path: string) => { address.pathname = path }, replaceState() {} })
  vi.stubGlobal('fetch', async (path: string) => Response.json(path.endsWith('sync') ? { cursor: 1, records: [], games: [], conflicts: [] } : path.endsWith('login') ? { player: KIM } : { ok: true }))
})
afterAll(() => { vi.unstubAllGlobals() })

describe('the sign-in', () => {
  it('is asked for at once, can be left, and is not asked for again in the same tab', async () => {
    const first = await start()
    expect(first.sheet.value).toBe('sign-in')
    first.turnAway()
    await nextTick()
    expect([first.sheet.value, address.pathname]).toEqual([null, '/play/1-1'])
    expect((await start()).sheet.value).toBeNull()
  })
  it('lies over a board until the board is gone, and who closes it goes home', async () => {
    tab.set('ag-sudoku:asked', '1')
    const { sheet, lay, clear, turnAway } = await start()
    await lay()
    expect(sheet.value).toBe('sign-in')
    // Whatever closes the sheets does not open the board.
    sheet.value = null
    await nextTick()
    expect(sheet.value).toBe('sign-in')
    turnAway()
    expect([sheet.value, address.pathname]).toEqual(['sign-in', '/'])
    await clear()
    expect(sheet.value).toBeNull()
  })
  it('gives the board free as soon as somebody is signed in', async () => {
    const { sheet, lay, signIn, barred } = await start()
    await lay()
    expect(barred.value).toBe(true)
    expect(await signIn({ identifier: 'kim', password: 'made up', turnstileToken: 'ok' })).toBeNull()
    await nextTick()
    expect([barred.value, sheet.value]).toEqual([false, null])
  })
  it('is not asked of a player who is signed in, also without a network', async () => {
    local.set('ag-sudoku:v1:who', JSON.stringify(KIM))
    vi.stubGlobal('fetch', async () => { throw new TypeError('no network') })
    const { sheet, lay } = await start()
    await lay()
    expect(sheet.value).toBeNull()
  })
  it('is asked for again over a board when the session has ended', async () => {
    local.set('ag-sudoku:v1:who', JSON.stringify(KIM))
    vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'signed_out' } }, { status: 401 }))
    const { session, sheet, lay, startSession } = await start()
    await lay()
    startSession()
    await vi.waitFor(() => expect([session.sync, sheet.value]).toEqual(['signed-out', 'sign-in']))
  })
})

describe('an iPhone, which may have the sign-in and nothing else of the game', () => {
  const here = globalThis.navigator
  beforeEach(() => { vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1', platform: 'iPhone', maxTouchPoints: 5 }) })
  afterEach(() => { vi.stubGlobal('navigator', here); vi.useRealTimers() })
  const knows = (player: object | null) => vi.stubGlobal('fetch', async (path: string) => Response.json(path.endsWith('me') ? { player } : { cursor: 1, records: [], games: [], conflicts: [] }))
  it('does not ask a player whom the server knows', async () => {
    knows(KIM)
    const { sheet, session, answered, startSession } = await start(), seen: unknown[] = []
    effectScope(true).run(() => watch(sheet, now => seen.push(now), { flush: 'sync' }))
    startSession()
    await answered
    await nextTick()
    expect([session.player, sheet.value, seen]).toEqual([KIM, null, []])
  })
  it('asks as soon as the server knows nobody', async () => {
    knows(null)
    const { sheet, answered, startSession } = await start()
    startSession()
    expect(sheet.value).toBeNull()
    await answered
    await nextTick()
    expect(sheet.value).toBe('sign-in')
  })
  it('does not wait longer than a second for the server, and leaves alone what the player has opened meanwhile', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', () => new Promise(() => { /* no answer */ }))
    const first = await start()
    first.startSession()
    await vi.advanceTimersByTimeAsync(900)
    expect(first.sheet.value).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect(first.sheet.value).toBe('sign-in')
    tab.clear()
    const second = await start()
    second.startSession()
    second.askSettings()
    await vi.advanceTimersByTimeAsync(1100)
    expect(second.sheet.value).toBe('settings')
  })
})
