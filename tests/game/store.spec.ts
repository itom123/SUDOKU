import { describe, expect, it } from 'vitest'
import type { SyncStore } from '../../src/net/sync.ts'
import { rng } from '../../src/engine/rng.ts'
import { isOurs, nameOf, openStore, type Copy, type Shelf, type Store } from '../../src/game/store.ts'
import type { StageRecord } from '../../src/game/records.ts'

const GUEST = 'ag-sudoku:v1:guest', KIM = { id: 'k1', username: 'kim', displayName: 'Kim' }, LEE = { id: 'k12', username: 'lee', displayName: 'Lee' }
const copy = (stage: string, state: string, at: number, elapsed = 1_000): Copy => ({ stage, state, elapsed, at })
const record = (stage: string, more: Partial<StageRecord> = {}): StageRecord => ({ stage, first: 1_000, best: 60_000, clean: false, plays: 1, ...more })

/** What a browser gives. `room` is the number of signs it takes, `stuck` a key that it does not write any more, `blind` how many times it fails to read. */
class Drawer implements Shelf {
  readonly map = new Map<string, string>()
  room = Infinity
  stuck = ''
  blind = 0
  writes = 0
  getItem(key: string): string | null {
    if (this.blind > 0) { this.blind--; throw new Error('cannot be read') }
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    let used = key.length + value.length
    for (const [other, text] of this.map) if (other !== key) used += other.length + text.length
    if (used > this.room || key === this.stuck) throw new DOMException('full', 'QuotaExceededError')
    this.writes++
    this.map.set(key, value)
  }
  removeItem(key: string): void { this.map.delete(key) }
}
const page = (drawer: Shelf): Store => openStore(() => drawer)
const everything = (store: Store) => ({ player: store.player(), records: store.records(), games: store.games(), settings: store.settings(), notes: store.notes() })
const NOTHING = { player: null, records: [], games: [], settings: null, notes: null }

describe('the store', () => {
  it('keeps records, boards and settings until the next visit', () => {
    const drawer = new Drawer(), store = page(drawer)
    expect(everything(store)).toEqual(NOTHING)
    store.saveGame(copy('1-2', 'AAA', 50))
    const { record: written, opened } = store.finish({ stage: '9-1', elapsed: 90_000, clean: true }, 70)
    store.changeSettings({ policy: 'instant' }, 80)
    expect([written.best, opened]).toEqual([90_000, [9]])
    const later = page(drawer)
    expect(everything(later)).toEqual({
      player: null, records: [{ stage: '9-1', first: 70, best: 90_000, clean: true, plays: 1 }], games: [copy('1-2', 'AAA', 50)], settings: { value: { policy: 'instant' }, at: 80 }, notes: null,
    })
    expect([...drawer.map.keys()]).toEqual([GUEST])
    expect(later.lasts()).toBe(true)
  })
  it('takes a finished board out of those under way in the same moment', () => {
    const drawer = new Drawer(), store = page(drawer)
    store.saveGame(copy('1-1', 'AAA', 50))
    const before = drawer.writes
    store.finish({ stage: '1-1', elapsed: 5, clean: false }, 60)
    expect([drawer.writes - before, store.games(), store.records().length]).toEqual([1, [], 1])
    store.saveGame(copy('1-2', 'BBB', 50))
    store.clearGame('1-2')
    expect(store.games()).toEqual([])
  })
  it('changes one setting and leaves the others', () => {
    const drawer = new Drawer(), one = page(drawer), two = page(drawer)
    one.changeSettings({ timer: false }, 10)
    two.changeSettings({ large: true }, 10)
    expect(one.settings()).toEqual({ value: { timer: false, large: true }, at: 11 })
    one.takeSettings({ value: { timer: true }, at: 11 })
    expect(one.settings()!.value).toEqual({ timer: false, large: true })
    one.takeSettings({ value: { timer: true }, at: 500 })
    one.changeSettings({ sound: true }, 20) // this device's clock is behind
    expect(one.settings()).toEqual({ value: { timer: true, sound: true }, at: 501 })
  })
  it('keeps no board that has no place in the campaign or the calendar, and writes whole numbers', () => {
    const store = page(new Drawer())
    expect(store.saveGame(copy('own', 'AAA', 5))).toBeNull()
    expect(store.saveGame(copy('1-1', 'not a state', 5))).toBeNull()
    store.finish({ stage: 'own', elapsed: 5, clean: true }, 5)
    store.saveGame({ stage: '1-1', state: 'AAA', elapsed: 1_234.56, at: 7.5 })
    expect([store.records(), store.games()]).toEqual([[], [copy('1-1', 'AAA', 8, 1_235)]])
    // A record that could not be read again would be lost at the next visit
    for (const elapsed of [NaN, Infinity, -5, 7.5]) store.finish({ stage: '1-2', elapsed, clean: false }, NaN)
    expect(store.records()).toEqual([record('1-2', { first: 0, best: 0, plays: 4 })])
  })
  it('keeps the offer of a day beside the progress for which it was made, and nowhere else', () => {
    const drawer = new Drawer(), store = page(drawer), offer = { day: '2027-01-05', rung: 5 }
    store.finish({ stage: '1-1', elapsed: 5, clean: true }, 5)
    expect(store.offer()).toBeNull()
    store.keepOffer(offer)
    store.saveGame(copy('1-2', 'AAA', 6))
    store.finish({ stage: '1-2', elapsed: 5, clean: true }, 7)
    store.changeSettings({ timer: false }, 8)
    store.keepNotes('n')
    expect(page(drawer).offer()).toEqual(offer)
    // Whoever reads the file, and whoever gets this progress into his own, has other progress than that
    const text = store.toFile(), other = page(new Drawer())
    other.keepOffer(offer)
    expect([text.includes('offer'), other.fromFile(text), other.offer()]).toEqual([false, true, null])
    store.handOver(KIM, true)
    expect(store.offer()).toBeNull()
    store.keepOffer(offer)
    store.handOver(KIM, true) // he signs in once more
    expect(store.offer()).toEqual(offer)
    store.handOver(LEE, false)
    expect(store.offer()).toBeNull()
  })
  it('knows which changes in the browser are about it', () => {
    expect([null, GUEST, nameOf(KIM), 'ag-sudoku:v1:who', 'theme', 'ag-sudoku:locale', 'ag-sudoku:v2:guest'].map(isOurs)).toEqual([true, true, true, true, false, false, false])
  })
})

describe('storage that fails', () => {
  const shut: Shelf = { getItem() { throw new Error('no') }, setItem() { throw new Error('no') }, removeItem() { throw new Error('no') } }
  it.each<[string, () => Shelf | null]>([['refuses to open', () => { throw new DOMException('denied', 'SecurityError') }], ['is not there', () => null], ['refuses every call', () => shut]])('%s: the game goes on in memory', (_, open) => {
    const store = openStore(open)
    store.saveGame(copy('1-1', 'AAA', 5))
    store.finish({ stage: '1-2', elapsed: 5, clean: true }, 5)
    store.handOver(KIM, true)
    store.keepNotes('n')
    expect(everything(store)).toEqual({ player: KIM, records: [record('1-2', { first: 5, best: 5, clean: true })], games: [copy('1-1', 'AAA', 5)], settings: null, notes: 'n' })
    store.handOver(null, false)
    expect(everything(store)).toEqual(NOTHING)
    expect(store.lasts()).toBe(false)
  })
  it('is full: the page has everything, the browser keeps what it had, and it is written as soon as there is room', () => {
    const drawer = new Drawer(), store = page(drawer)
    store.saveGame(copy('1-1', 'AAA', 5))
    const kept = drawer.map.get(GUEST)
    drawer.room = 150
    store.saveGame(copy('1-1', 'B'.repeat(500), 6))
    expect([store.games()[0]!.at, store.lasts(), drawer.map.get(GUEST)]).toEqual([6, false, kept])
    drawer.room = Infinity
    store.saveGame(copy('1-1', 'C'.repeat(500), 7))
    expect([store.lasts(), page(drawer).games()[0]!.at]).toEqual([true, 7])
  })
  it('cannot be read for a moment: nothing is written over the progress that is there', () => {
    for (const blind of [1, 2, 3]) {
      const drawer = new Drawer(), before = page(drawer)
      before.finish({ stage: '1-1', elapsed: 5, clean: true }, 5)
      before.saveGame(copy('1-2', 'AAA', 6))
      const kept = drawer.map.get(GUEST)
      drawer.blind = blind
      const store = page(drawer)
      store.saveGame(copy('1-3', 'BBB', 7))
      expect([store.games().length, store.lasts(), drawer.map.get(GUEST)]).toEqual([1, false, kept])
      // The page that had read it before goes on with what it knows
      drawer.blind = blind
      before.saveGame(copy('1-3', 'BBB', 8))
      expect([before.records().length, before.games().length, before.lasts(), drawer.map.get(GUEST)]).toEqual([1, 2, false, kept])
      drawer.blind = 0
      expect(page(drawer).records()).toHaveLength(1)
    }
  })
  it('is full, and another tab writes meanwhile: what both have done counts', () => {
    const drawer = new Drawer(), a = page(drawer), b = page(drawer)
    for (const [i, stage] of ['1-1', '1-2'].entries()) a.saveGame(copy(stage, 'A'.repeat(900), i))
    drawer.room = 2_400
    a.saveGame(copy('1-3', 'C'.repeat(900), 3)) // a third board has no room
    a.changeSettings({ timer: false }, 4)
    expect(a.lasts()).toBe(false)
    b.finish({ stage: '1-1', elapsed: 5, clean: true }, 5) // this makes room
    expect(a.records()).toHaveLength(1)
    a.clearGame('1-1')
    a.clearGame('1-2')
    expect(a.lasts()).toBe(true)
    expect(everything(page(drawer))).toEqual({ ...NOTHING, records: [record('1-1', { first: 5, best: 5, clean: true })], games: [copy('1-3', 'C'.repeat(900), 3)], settings: { value: { timer: false }, at: 4 } })
  })
  it('is full, and another tab signs somebody else in: that is who plays', () => {
    const drawer = new Drawer(), a = page(drawer), b = page(drawer)
    drawer.room = 0
    a.handOver(KIM, true)
    expect(a.player()).toEqual(KIM)
    drawer.room = Infinity
    b.handOver(LEE, false)
    expect([a.player(), b.player()]).toEqual([LEE, LEE])
  })
})

describe('damaged and strange entries', () => {
  it.each(['', '{', 'null', '7', '[]', '"text"', '{}', '{"records":7,"games":{"1-1":1}}', '{"records":[null,1,[]],"games":["x"],"settings":[],"notes":5}'])('%s is an empty store', text => {
    const drawer = new Drawer()
    drawer.map.set(GUEST, text)
    const store = page(drawer)
    expect(everything(store)).toEqual(NOTHING)
    store.saveGame(copy('1-1', 'AAA', 5))
    expect(page(drawer).games()).toHaveLength(1)
  })
  it('keep what is good in them', () => {
    const drawer = new Drawer(), good = { records: [record('1-1')], games: [copy('1-2', 'AAA', 5)], settings: { value: { timer: false }, at: 5 }, notes: 'n' }
    drawer.map.set(GUEST, JSON.stringify({ ...good, records: [record('13-1'), record('d-2026-12-27'), record('1-1'), record('1-3', { best: -1 }), { ...record('1-4'), clean: 1 }], later: true }))
    expect(everything(page(drawer))).toEqual({ player: null, ...good, notes: null })
    drawer.map.set(GUEST, JSON.stringify({ ...good, games: [copy('1-2', 'AAA', 5), { ...copy('1-5', 'AAA', 5), state: null }, copy('1-6', 'with space', 5), copy('1-7', 'A'.repeat(20_000), 5)] }))
    expect(everything(page(drawer))).toEqual({ player: null, ...good, notes: null })
    drawer.map.set(GUEST, JSON.stringify(good))
    expect(everything(page(drawer))).toEqual({ player: null, ...good }) // nothing was lost, so the notes still hold
  })
  it('do not turn a stranger into the player', () => {
    for (const text of ['{', '{}', '{"id":7,"username":"a","displayName":"b"}', '"k1"']) {
      const drawer = new Drawer()
      drawer.map.set('ag-sudoku:v1:who', text)
      expect(page(drawer).player()).toBeNull()
    }
  })
  it('of another version are left alone', () => {
    const drawer = new Drawer(), other = JSON.stringify({ records: [record('1-1')], games: [] })
    for (const key of ['ag-sudoku:v0:guest', 'ag-sudoku:v2:guest', 'ag-sudoku:guest']) drawer.map.set(key, other)
    const store = page(drawer)
    expect(everything(store)).toEqual(NOTHING)
    store.handOver(KIM, false)
    expect(drawer.map.get('ag-sudoku:v2:guest')).toBe(other)
  })
})

describe('two tabs', () => {
  const two = (): [Drawer, Store, Store] => { const drawer = new Drawer(); return [drawer, page(drawer), page(drawer)] }
  it('see each other at once and lose nothing of each other', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'AAA', 5))
    b.saveGame(copy('1-2', 'BBB', 6))
    a.finish({ stage: '1-3', elapsed: 9, clean: true }, 7)
    b.finish({ stage: '1-4', elapsed: 9, clean: true }, 8)
    expect(everything(a)).toEqual(everything(b))
    expect([a.games().length, a.records().length]).toEqual([2, 2])
  })
  it('the newer move wins on one board', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'A1', 10))
    expect(b.open('1-1')).toEqual(copy('1-1', 'A1', 10))
    a.saveGame(copy('1-1', 'A2', 20))
    expect(b.saveGame(copy('1-1', 'B2', 15))).toEqual(copy('1-1', 'A2', 20))
    expect(b.saveGame(copy('1-1', 'B3', 30))).toEqual(copy('1-1', 'B3', 30))
    expect(a.games()).toEqual([copy('1-1', 'B3', 30)])
  })
  it('a tab that has fallen behind does no harm when it is closed', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'A1', 10))
    b.games()
    a.saveGame(copy('1-1', 'A2', 20))
    expect(b.saveGame(copy('1-1', 'A1', 99, 5_000))).toEqual(copy('1-1', 'A2', 20)) // no move since, only a later save
    a.finish({ stage: '1-1', elapsed: 5, clean: true }, 30)
    expect(b.saveGame(copy('1-1', 'A1', 99, 5_000))).toBeNull()
    expect([a.games(), b.games()]).toEqual([[], []])
    expect(b.saveGame(copy('1-1', 'B1', 100))).toEqual(copy('1-1', 'B1', 100)) // the player goes on there after all
  })
  it('the same move in two tabs is one move, and the slower tab does no harm later', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'A1', 10))
    b.open('1-1')
    a.saveGame(copy('1-1', 'A2', 20))
    expect(b.saveGame(copy('1-1', 'A2', 21))).toEqual(copy('1-1', 'A2', 20))
    a.saveGame(copy('1-1', 'A3', 30))
    expect(b.saveGame(copy('1-1', 'A2', 40))).toEqual(copy('1-1', 'A3', 30))
  })
  it('the same board on the same move keeps the longer time and its age', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'A1', 10, 5_000))
    b.open('1-1')
    expect(a.saveGame(copy('1-1', 'A1', 60, 9_000))).toEqual(copy('1-1', 'A1', 10, 9_000))
    expect(b.saveGame(copy('1-1', 'A1', 70, 6_000))).toEqual(copy('1-1', 'A1', 10, 9_000))
  })
  it('a move on a copy from a device whose clock is ahead still counts, in either tab', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'A1', 10))
    b.open('1-1')
    a.takeGame('1-1', copy('1-1', 'S1', 9_000))
    expect(a.saveGame(copy('1-1', 'A2', 50))).toEqual(copy('1-1', 'A2', 9_001))
    expect(a.saveGame(copy('1-1', 'A3', 60))).toEqual(copy('1-1', 'A3', 9_002))
    expect(b.saveGame(copy('1-1', 'B2', 70))).toEqual(copy('1-1', 'A3', 9_002)) // it has not seen that copy
    expect(b.open('1-1')).toEqual(copy('1-1', 'A3', 9_002))
    expect(b.saveGame(copy('1-1', 'B3', 80))).toEqual(copy('1-1', 'B3', 9_003))
  })
  it('over random play: the last move stands, a finished board stays finished, and nothing is lost', () => {
    const random = rng('tabs'), stages = ['1-1', '1-2', '1-3']
    for (let round = 0; round < 60; round++) {
      const [, ...tabs] = two(), shown = tabs.map(() => new Map<string, string>()), right = new Map<string, string>(), plays = new Map<string, number>(), settings: Record<string, number> = {}
      for (let now = 1; now < 120; now++) {
        const i = random.int(2), tab = tabs[i]!, stage = stages[random.int(3)]!, luck = random()
        if (luck < 0.4) { // a move, on whatever this page shows
          const state = `M${now}`
          expect(tab.saveGame(copy(stage, state, now))?.state).toBe(state)
          shown[i]!.set(stage, state)
          right.set(stage, state)
        } else if (luck < 0.65 && shown[i]!.has(stage)) { // the page is left without a move
          expect(tab.saveGame(copy(stage, shown[i]!.get(stage)!, now))?.state).toBe(right.get(stage))
        } else if (luck < 0.8) { // the page is opened again
          const state = tab.open(stage)?.state
          expect(state).toBe(right.get(stage))
          if (state) shown[i]!.set(stage, state)
          else shown[i]!.delete(stage) // the page begins anew
        } else if (luck < 0.88) {
          tab.finish({ stage, elapsed: 1_000 - now, clean: false }, now)
          right.delete(stage)
          plays.set(stage, (plays.get(stage) ?? 0) + 1)
        } else if (luck < 0.92) { tab.clearGame(stage); right.delete(stage); shown[i]!.delete(stage) } // the page begins anew
        else { const key = `k${random.int(4)}`; tab.changeSettings({ [key]: now }, now); settings[key] = now }
        for (const one of tabs) expect(Object.fromEntries(one.games().map(game => [game.stage, game.state]))).toEqual(Object.fromEntries(right))
      }
      for (const one of tabs) {
        expect(Object.fromEntries(one.records().map(r => [r.stage, r.plays]))).toEqual(Object.fromEntries(plays))
        expect(one.settings()?.value ?? {}).toEqual(settings)
      }
    }
  })
  it('a redo here after an undo there is a move, though the board was like that before', () => {
    const [, a, b] = two(), hear = (tab: Store) => { tab.games(); return tab.open('1-1')?.state }
    a.saveGame(copy('1-1', 'two-moves', 10))
    expect(hear(b)).toBe('two-moves')
    expect(b.saveGame(copy('1-1', 'undone', 20))?.state).toBe('undone')
    expect(hear(a)).toBe('undone')
    expect(a.saveGame(copy('1-1', 'two-moves', 30))?.state).toBe('two-moves')
    expect(hear(b)).toBe('two-moves')
    expect(b.saveGame(copy('1-1', 'undone', 40))?.state).toBe('undone')
  })
  it('an old page does not bring an old board back when the clock was set back, or when the player has chosen the other copy', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'OLD', 1_000))
    b.games()
    a.clearGame('1-1')
    a.saveGame(copy('1-1', 'NEW', 500))
    expect(b.saveGame(copy('1-1', 'OLD', 600))).toEqual(copy('1-1', 'NEW', 500))
    a.takeGame('1-1', copy('1-1', 'CHOSEN', 400))
    expect(a.saveGame(copy('1-1', 'NEW', 700))).toEqual(copy('1-1', 'CHOSEN', 400))
    expect(a.games()).toEqual([copy('1-1', 'CHOSEN', 400)])
  })
  it('a board begun anew may start with the very same moves', () => {
    const [, a, b] = two()
    a.saveGame(copy('1-1', 'M1', 10))
    b.open('1-1')
    a.clearGame('1-1')
    expect(a.saveGame(copy('1-1', 'M1', 20))?.at).toBe(20)
    a.clearGame('1-1')
    expect(b.open('1-1')).toBeNull()
    expect(b.saveGame(copy('1-1', 'M1', 30))?.at).toBe(30)
    a.open('1-1')
    a.finish({ stage: '1-1', elapsed: 5, clean: true }, 40)
    expect(a.saveGame(copy('1-1', 'M1', 50))).toBeNull() // the finished board, saved once more when the page is left
  })
  it('a page that has nothing in hand does not throw away what another tab has begun meanwhile', () => {
    const [, a, b] = two()
    expect(b.open('1-1')).toBeNull() // opened first, and left without a single digit
    a.saveGame(copy('1-1', 'A1', 10))
    b.clearGame('1-1')
    expect(a.games()).toEqual([copy('1-1', 'A1', 10)])
    b.games() // now it knows, and may forget the board for both
    b.clearGame('1-1')
    expect(a.games()).toEqual([])
  })
  it('signing out in one tab empties the other', () => {
    const [drawer, a, b] = two()
    a.handOver(KIM, true)
    a.saveGame(copy('1-1', 'A1', 10))
    b.open('1-1')
    a.handOver(null, false)
    expect([b.player(), b.games(), drawer.map.size]).toEqual([null, [], 0])
    expect(b.saveGame(copy('1-1', 'A1', 99))).toBeNull() // the page that was still open leaves nothing behind
    expect(drawer.map.size).toBe(0)
  })
})

describe('guest and players', () => {
  function guest(drawer: Drawer): Store {
    const store = page(drawer)
    store.finish({ stage: '1-1', elapsed: 50_000, clean: false }, 100)
    store.saveGame(copy('1-2', 'G2', 200))
    store.saveGame(copy('1-3', 'G3', 200))
    store.changeSettings({ timer: false }, 300)
    return store
  }
  it('the guest is merged into the player and emptied', () => {
    const drawer = new Drawer(), store = guest(drawer), theirs = JSON.stringify({
      records: [record('1-1', { first: 50, best: 70_000, clean: true, plays: 4 }), record('2-1')], games: [copy('1-2', 'P2', 100), copy('1-3', 'P3', 900)], settings: { value: { timer: true }, at: 200 }, notes: 'theirs',
    })
    drawer.map.set(nameOf(KIM), theirs)
    store.moveGuestInto(KIM)
    expect(everything(store)).toEqual(NOTHING)
    expect(drawer.map.has(GUEST)).toBe(false)
    store.handOver(KIM, true)
    expect(everything(store)).toEqual({
      player: KIM, records: [record('1-1', { first: 50, best: 50_000, clean: true, plays: 4 }), record('2-1')], games: [copy('1-2', 'G2', 200), copy('1-3', 'P3', 900)],
      settings: { value: { timer: false }, at: 300 }, notes: 'theirs',
    })
    const before = JSON.stringify(everything(store))
    store.moveGuestInto(KIM)
    store.handOver(KIM, true)
    expect(JSON.stringify(everything(store))).toBe(before)
  })
  it('signing in takes the progress along, signing out leaves nothing', () => {
    const drawer = new Drawer(), store = guest(drawer), before = { ...everything(store), player: KIM }
    store.handOver(KIM, true)
    expect(everything(store)).toEqual(before)
    expect([...drawer.map.keys()].sort()).toEqual([nameOf(KIM), 'ag-sudoku:v1:who'].sort())
    store.handOver(null, false)
    expect(everything(store)).toEqual(NOTHING)
    expect(drawer.map.size).toBe(0)
  })
  it('another player never sees it, also when one name begins like the other', () => {
    const drawer = new Drawer(), store = guest(drawer)
    store.handOver(KIM, true)
    store.handOver(LEE, false)
    expect(everything(store)).toEqual({ ...NOTHING, player: LEE })
    expect(drawer.map.has(nameOf(KIM))).toBe(false)
  })
  it('a guest entry that was left behind is taken along at the next start', () => {
    const drawer = new Drawer(), store = page(drawer)
    store.handOver(KIM, true)
    drawer.map.set(GUEST, JSON.stringify({ records: [record('1-5')], games: [], settings: null }))
    store.handOver(KIM, true)
    expect([store.records(), drawer.map.has(GUEST)]).toEqual([[record('1-5')], false])
  })
  it('there is room for one entry only: it moves all the same', () => {
    const drawer = new Drawer(), store = page(drawer)
    store.saveGame(copy('1-1', 'G'.repeat(2_000), 5))
    drawer.room = 3_000
    store.handOver(KIM, true)
    expect([store.games().length, store.lasts(), drawer.map.has(GUEST)]).toEqual([1, true, false])
    expect(page(drawer).games()).toHaveLength(1)
  })
  it('the entry of the player cannot be written: the page has everything, and the guest keeps his for the next start', () => {
    const drawer = new Drawer(), store = guest(drawer), kept = drawer.map.get(GUEST)
    drawer.stuck = nameOf(KIM)
    store.handOver(KIM, true)
    expect([store.games().length, store.records().length, store.lasts(), drawer.map.get(GUEST)]).toEqual([2, 1, false, kept])
    drawer.stuck = ''
    const later = page(drawer)
    later.handOver(KIM, true)
    expect([later.games().length, later.records().length, later.lasts(), drawer.map.has(GUEST)]).toEqual([2, 1, true, false])
  })
})

describe('the server', () => {
  it('finds all that the sync needs', () => {
    const store: SyncStore = page(new Drawer())
    store.takeRecords([record('1-1', { best: 5 })])
    store.takeRecords([record('1-1', { best: 9, clean: true })])
    store.takeGame('1-2', copy('1-2', 'S1', 50))
    store.takeSettings({ value: { timer: false }, at: 5 })
    store.keepNotes('what the server has')
    expect([[...store.records()], [...store.games()], store.settings(), store.notes()]).toEqual([[record('1-1', { best: 5, clean: true })], [copy('1-2', 'S1', 50)], { value: { timer: false }, at: 5 }, 'what the server has'])
    store.takeGame('1-2', copy('1-2', 'S0', 10)) // the server's copy stands, though it is older
    expect([...store.games()]).toEqual([copy('1-2', 'S0', 10)])
    store.takeGame('1-2', null)
    store.takeGame('1-9', null)
    expect([...store.games()]).toEqual([])
  })
  it('a board that another device has finished does not come back from an open page', () => {
    const store = page(new Drawer())
    store.saveGame(copy('1-2', 'A1', 50))
    store.takeGame('1-2', null)
    expect(store.saveGame(copy('1-2', 'A1', 99))).toBeNull()
    expect(store.games()).toEqual([])
  })
})

describe('a file', () => {
  it('carries all progress to another browser', () => {
    const one = page(new Drawer()), two = page(new Drawer())
    one.handOver(KIM, true)
    one.finish({ stage: '1-1', elapsed: 50, clean: true }, 100)
    one.saveGame(copy('1-2', 'A1', 200))
    one.changeSettings({ timer: false }, 300)
    one.keepNotes('secret')
    const file = one.toFile()
    expect(file).not.toMatch(/secret|Kim|k1"/)
    two.saveGame(copy('1-2', 'B1', 250))
    two.finish({ stage: '1-1', elapsed: 20, clean: false }, 400)
    expect([two.fromFile(file), two.fromFile(file)]).toEqual([true, true])
    expect(everything(two)).toEqual({ player: null, records: [record('1-1', { first: 100, best: 20, clean: true })], games: [copy('1-2', 'B1', 250)], settings: { value: { timer: false }, at: 300 }, notes: null })
    two.changeSettings({ timer: true }, 500)
    two.fromFile(file)
    expect(two.settings()).toEqual({ value: { timer: true }, at: 500 })
  })
  it('carries the boards of the days, each with its rung, and how many hints there were', () => {
    const one = page(new Drawer()), two = page(new Drawer()), done = 'd-2026-12-27-12', begun = 'd-2027-01-02-1'
    one.finish({ stage: done, elapsed: 50, clean: false, hints: 2 }, 100)
    one.saveGame(copy(begun, 'A1', 200))
    two.finish({ stage: done, elapsed: 60, clean: false, hints: 3 }, 90)
    two.finish({ stage: 'd-2026-12-27-11', elapsed: 60, clean: false }, 95)
    expect(two.fromFile(one.toFile())).toBe(true)
    expect(two.records()).toEqual([record(done, { first: 90, best: 50, hints: 2 }), record('d-2026-12-27-11', { first: 95, best: 60 })])
    expect(two.games()).toEqual([copy(begun, 'A1', 200)])
    // What stands there is what the next visit reads
    expect(two.open(begun)).toEqual(copy(begun, 'A1', 200))
  })
  it('brings no board of a day that does not exist, nor a rung that is none, nor one of the first hours, whose id had no rung', () => {
    const store = page(new Drawer()), wrong = ['d-2026-12-27', 'd-2027-02-29-1', 'd-2026-12-27-0', 'd-2026-12-27-13', 'd-2026-12-27-05']
    expect(store.fromFile(JSON.stringify({ game: 'ag-sudoku', records: [...wrong, 'd-2026-12-27-5'].map(stage => record(stage)), games: wrong.map(stage => copy(stage, 'A1', 1)) }))).toBe(true)
    expect([store.records().map(({ stage }) => stage), store.games()]).toEqual([['d-2026-12-27-5'], []])
    for (const stage of wrong) { expect(store.saveGame(copy(stage, 'A1', 1)), stage).toBeNull(); store.finish({ stage, elapsed: 1, clean: true }, 1) }
    expect(store.records()).toHaveLength(1)
    // A number of hints that is none is not believed, and the record stays
    for (const hints of [-1, 1.5, '2', null]) store.fromFile(JSON.stringify({ game: 'ag-sudoku', records: [{ ...record('1-1'), hints }], games: [] }))
    expect(store.records().find(({ stage }) => stage === '1-1')).toEqual(record('1-1'))
  })
  it('is refused when it is something else', () => {
    const store = page(new Drawer())
    store.saveGame(copy('1-2', 'A1', 200))
    for (const text of ['', 'hello', '[]', '{}', '{"records":[],"games":[]}', '{"game":"chess"}', 'null']) expect(store.fromFile(text)).toBe(false)
    expect(store.games()).toHaveLength(1)
  })
})
