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
  vi.stubGlobal('document', { hidden: false, documentElement: { dataset: {} }, visibilityState: 'visible', createElement: () => ({}), addEventListener() {}, removeEventListener() {} })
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

describe('the question for a name', () => {
  /** What the others read of Kim, and what the server was asked and told. */
  let mine: { shown: boolean; name: string | null }, reads: string, asked: number, told: unknown[], down: boolean
  const rowOf = (me: boolean) => ({ id: 'r1', name: me ? mine.name ?? reads : 'Ada', me, rank: 1, score: 10, boards: 1, clean: 1, slips: 0, tempo: 1, modes: [0, 1, 0], tape: '', now: null, last: 1 })
  beforeEach(() => {
    mine = { shown: true, name: null }; reads = ''; asked = 0; told = []; down = false
    tab.set('ag-sudoku:asked', '1')
    address.pathname = '/'
    vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
      if (path.includes('/ranking/me')) { told.push(JSON.parse(String(init.body))); const { shown, name } = told.at(-1) as typeof mine; mine = { shown, name }; return Response.json(mine) }
      if (path.includes('/ranking')) { asked++; if (down) throw new TypeError('no network'); return Response.json({ span: 'all', of: 1, rows: [rowOf(mine.shown)], until: null, mine }) }
      return Response.json(path.endsWith('sync') ? { cursor: 1, records: [], games: [], conflicts: [] } : path.includes('/me') || path.endsWith('login') ? { player: path.endsWith('login') || local.has('ag-sudoku:v1:who') ? KIM : null } : { ok: true })
    })
  })
  /** A visit. `signedIn`: from an earlier one. */
  async function visit(signedIn = true) {
    if (signedIn) local.set('ag-sudoku:v1:who', JSON.stringify(KIM))
    const all = await start(), { rankingApi } = await import('../../src/net/ranking.ts')
    effectScope(true).run(all.startNaming)
    all.startSession()
    await all.answered
    const rest = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setTimeout(done, 0)) }
    await rest()
    return { ...all, rankingApi, rest }
  }
  it('comes at the visit of a player whom the others cannot tell apart, once, and again at the next one', async () => {
    const first = await visit()
    expect(first.sheet.value).toBe('name')
    first.sheet.value = null
    await first.rest()
    expect([first.sheet.value, asked]).toEqual([null, 1])
    // The page is loaded anew in the same tab, and then opened on another day.
    expect((await visit()).sheet.value).toBeNull()
    tab.clear(); tab.set('ag-sudoku:asked', '1')
    expect((await visit()).sheet.value).toBe('name')
  })
  it('comes right after the sign-in, also when the tab has asked before', async () => {
    tab.set('ag-sudoku:invited', KIM.id)
    const { sheet, signIn, rest } = await visit(false)
    expect([sheet.value, asked]).toEqual([null, 0])
    expect(await signIn({ identifier: 'kim', password: 'made up', turnstileToken: 'ok' })).toBeNull()
    await rest()
    expect(sheet.value).toBe('name')
  })
  it('does not come to whoever has a name or is not in the ranking, and the server is not asked twice about a name', async () => {
    reads = 'Kim L.'
    expect((await visit()).sheet.value).toBeNull()
    tab.clear(); tab.set('ag-sudoku:asked', '1')
    expect((await visit()).sheet.value).toBeNull()
    expect(asked).toBe(1)
    local.clear(); tab.clear(); tab.set('ag-sudoku:asked', '1'); reads = ''; mine = { shown: false, name: null }
    expect((await visit()).sheet.value).toBeNull()
  })
  it('waits also when the address leads to a board that has not been drawn yet', async () => {
    address.pathname = '/play/1-1'
    const all = await visit()
    expect([all.sheet.value, asked]).toEqual([null, 0])
    const { route } = await import('../../src/ui/app/router.ts')
    route.value = { page: 'home' }
    await all.rest()
    expect(all.sheet.value).toBe('name')
  })
  it('waits until the board is gone, and until another sheet is closed', async () => {
    local.set('ag-sudoku:v1:who', JSON.stringify(KIM))
    const all = await start()
    await all.lay()
    effectScope(true).run(all.startNaming)
    all.startSession()
    const rest = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setTimeout(done, 0)) }
    await rest()
    expect([all.sheet.value, asked]).toEqual([null, 0])
    all.askSettings()
    await all.clear(); await rest()
    expect([all.sheet.value, asked]).toEqual(['settings', 0])
    all.sheet.value = null
    await rest()
    expect(all.sheet.value).toBe('name')
  })
  it('stays away without a network, and asks when something is quiet again', async () => {
    down = true
    const { sheet, rest, askSettings } = await visit()
    expect(sheet.value).toBeNull()
    down = false
    askSettings(); await rest()
    sheet.value = null; await rest()
    expect(sheet.value).toBe('name')
  })
  it('is answered by a name or by leaving the ranking; who signs out takes the mark along', async () => {
    const all = await visit(), { showAs } = await import('../../src/ui/account/appearance.ts')
    expect(await showAs({ shown: true, name: 'Kestrel' }, KIM.id)).toMatchObject({ ok: true })
    expect(told).toEqual([{ shown: true, name: 'Kestrel', player: KIM.id }]); expect(local.get(`ag-sudoku:named:${KIM.id}`)).toBe('1')
    // Without a name he is one of many again, and the next visit asks.
    await showAs({ shown: true, name: null }, KIM.id)
    expect(local.has(`ag-sudoku:named:${KIM.id}`)).toBe(false)
    await showAs({ shown: true, name: 'Kestrel' }, KIM.id)
    await all.signOut()
    await all.rest()
    expect([...local.keys()].filter(key => key.includes('named'))).toEqual([])
  })
})
