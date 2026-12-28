import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptySkill, learn, USUAL, type Skill } from '../../src/game/skill.ts'
import { createSync, printOf, toldIn, type Page } from '../../src/net/sync.ts'
import { zoneHere, type Answer, type Api, type SyncAnswer, type SyncRequest } from '../../src/net/api.ts'
import { clockwork, openDevice, type Device, type Storage } from '../../worker/test/device.ts'
import { ADA, GRACE } from '../../worker/test/fake-library.ts'
import { openWorld, playerOf, syncOf, type World } from '../../worker/test/world.ts'

const START = Date.UTC(2027, 0, 4, 12), SECOND = 1000, MINUTE = 60 * SECOND
const devices: Device[] = [], { settled, pass, start } = clockwork(devices)
let world: World
beforeEach(async () => {
  world = await openWorld({ now: () => Date.now() })
  devices.length = 0
  start(START)
  vi.spyOn(Math, 'random').mockReturnValue(0.5) // the waiting time after a failure is then exactly the middle one
})
afterEach(async () => {
  devices.forEach(device => device.sync.stop())
  vi.useRealTimers()
  vi.restoreAllMocks()
  await world.close()
})

const open = (at = world.browser(), storage?: Storage) => { const device = openDevice(at, storage); devices.push(device); return device }
const login = { identifier: 'ada', password: ADA.password, turnstileToken: 'ok' }
/** A device of a player who has signed in, at rest. */
async function signedIn(who = ADA): Promise<Device> {
  const device = open(await real(() => world.signedIn(who)))
  await device.sync.start()
  await settled()
  device.asked.length = device.states.length = 0
  return device
}
/** The library is a real server on a real port, so signing in needs the real clock. */
async function real<T>(work: () => Promise<T>): Promise<T> {
  const now = Date.now()
  vi.useRealTimers()
  const result = await work()
  await settled()
  start(now)
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  return result
}
const again = async (device: Device) => { device.sync.stop(); const next = open(device.at, device.storage); await next.sync.start(); await settled(); return next }
const onServer = (stage: string) => world.rows(`SELECT state, rev FROM games WHERE stage = '${stage}'`)[0] ?? null

describe('a guest', () => {
  it('is asked for once and then left alone', async () => {
    const device = open()
    await device.sync.start()
    device.play('1-1', 'aOne')
    device.finish('1-1')
    device.page('hidden')
    device.page('visible')
    await pass(10 * MINUTE)
    expect(device.states).toEqual(['guest'])
    expect(device.asked).toEqual([])
    expect(await device.sync.flush()).toBe(true)
    expect(await device.sync.signOut()).toBeNull()
    expect(await device.sync.erase()).toBeNull()
  })
  it('brings everything into the account when he signs in', async () => {
    const guest = open()
    await guest.sync.start()
    guest.finish('1-1', 4000, true)
    guest.play('1-2', 'aGuest')
    guest.set({ theme: 'dark' })
    expect(await real(() => guest.sync.signIn(login))).toBeNull()
    expect(guest.kept.player).toMatchObject({ username: 'ada' })
    expect(guest.state).toBe('saved')
    const other = await signedIn()
    expect(other.kept).toMatchObject({ records: [{ stage: '1-1', best: 4000, clean: true }], games: [{ stage: '1-2', state: 'aGuest' }], settings: { value: { theme: 'dark' } } })
  })
  it('is asked to choose when the account has another copy of a board', async () => {
    const desk = await signedIn()
    desk.play('1-1', 'aDesk')
    desk.finish('1-2', 9000)
    await pass(SECOND)
    const guest = open()
    await guest.sync.start()
    guest.play('1-1', 'aGuest')
    guest.finish('1-2', 8000)
    await real(() => guest.sync.signIn(login))
    expect(guest.conflicts).toMatchObject([{ stage: '1-1', here: { state: 'aGuest' }, other: { state: 'aDesk' } }])
    expect(guest.kept.records).toMatchObject([{ stage: '1-2', best: 8000, plays: 1 }])
  })
  it('stays one when the sign-in is refused', async () => {
    const guest = open()
    await guest.sync.start()
    guest.play('1-1', 'aGuest')
    expect(await real(() => guest.sync.signIn({ ...login, password: 'wrong' }))).toBe('invalid_credentials')
    expect(await real(() => guest.sync.signIn({ ...login, turnstileToken: 'no' }))).toBe('check_failed')
    guest.line = 'cut'
    expect(await guest.sync.signIn(login)).toBe('offline')
    expect(guest.states).toEqual(['guest'])
    expect(guest.kept.player).toBeNull()
  })
  it('with an open session gets his account back', async () => {
    const at = await real(() => world.signedIn(ADA)), device = open(at)
    device.play('1-1', 'aGuest')
    await device.sync.start()
    expect(device.kept.player).toMatchObject({ username: 'ada' })
    expect(onServer('1-1')).toEqual({ state: 'aGuest', rev: 1 })
  })
})

describe('when it sends', () => {
  it('two seconds after the last move', async () => {
    const device = await signedIn()
    for (const state of ['aOne', 'aTwo', 'aThree']) { device.play('1-1', state); await pass(1.5 * SECOND) }
    expect(device.asked).toEqual([])
    expect(device.states).toEqual(['saving'])
    await pass(0.5 * SECOND)
    expect(device.asked).toMatchObject([{ time: START + 5 * SECOND, leaving: false, request: { games: [{ stage: '1-1', state: 'aThree', base: 0 }] } }])
    expect(device.states).toEqual(['saving', 'saved'])
    await pass(10 * MINUTE)
    expect(device.asked).toHaveLength(1)
  })
  it('at once when a board is finished or cleared', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    device.play('1-2', 'aOther')
    await pass(2 * SECOND)
    device.finish('1-1')
    await pass(0)
    expect(device.asked[1]!.request).toMatchObject({ records: [{ stage: '1-1' }], games: [{ stage: '1-1', state: null, base: 1 }] })
    device.clear('1-2')
    await pass(0)
    expect(device.asked[2]!.request).toMatchObject({ records: [], games: [{ stage: '1-2', state: null, base: 1 }] })
    expect([onServer('1-1'), onServer('1-2')]).toEqual([{ state: null, rev: 2 }, { state: null, rev: 3 }])
  })
  it('at the latest after a minute of playing without a pause', async () => {
    const device = await signedIn()
    for (let move = 0; move < 130; move++) { device.play('1-1', `a${move}`, move * SECOND); await pass(SECOND) }
    expect(device.asked.map(({ time }) => (time - START) / SECOND)).toEqual([60, 120])
  })
  it('the clock of a board with the next minute, and says nothing about it', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne', 10 * SECOND)
    await pass(5 * SECOND)
    device.states.length = 0
    for (let time = 1; time <= 30; time++) { device.tick('1-1', (10 + time) * SECOND); await pass(SECOND) }
    expect(device.asked).toHaveLength(1)
    await pass(30 * SECOND)
    expect(device.asked[1]!.request.games).toMatchObject([{ state: 'aOne', elapsed: 40 * SECOND, base: 1 }])
    expect(device.states).toEqual([])
  })
  it('when the page is left, in a request that outlives it', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    device.page('hidden')
    expect(device.asked).toMatchObject([{ time: START, leaving: true, request: { games: [{ state: 'aOne' }] } }]) // sent before the event is over
    await settled()
    await pass(10 * SECOND)
    device.page('hidden')
    await pass(10 * SECOND)
    expect(device.asked).toHaveLength(1)
    device.tick('1-1', 5 * SECOND)
    device.page('hidden')
    expect(device.asked).toHaveLength(2) // the clock alone is reason enough now
  })
  it('only what fits when the page is left, the last boards first', async () => {
    const device = await signedIn(), state = 'x'.repeat(16_000)
    device.line = 'cut'
    for (let stage = 1; stage <= 6; stage++) { device.play(`1-${stage}`, state); await pass(10) }
    device.asked.length = 0
    device.page('hidden')
    expect(device.asked).toMatchObject([{ leaving: true, request: { games: [{ stage: '1-6' }, { stage: '1-5' }, { stage: '1-4' }] } }])
    await settled()
    device.line = 'good'
    device.page('visible')
    await settled()
    expect(world.rows('SELECT count(*) AS n FROM games')).toEqual([{ n: 6 }])
  })
  it('the last clock of a board, also when the page is left while another request is on its way', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne', 10 * SECOND)
    device.line = 'held'
    await pass(2 * SECOND)
    device.tick('1-1', 13 * SECOND)
    device.page('hidden') // refused: the server has the first one by then, and we do not know its rev
    await settled()
    device.line = 'good'
    device.release()
    await settled()
    await pass(0)
    expect(world.rows('SELECT state, elapsed FROM games')).toEqual([{ state: 'aOne', elapsed: 13 * SECOND }])
    await pass(10 * MINUTE)
    expect(device.asked).toHaveLength(3)
  })
  it('when the player is here again, to bring what other devices did', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.play('1-1', 'aPhone')
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    expect(desk.board('1-1')).toBe('aPhone')
    desk.page('visible') // the window says it as well, in the same moment
    await settled()
    expect(desk.asked).toHaveLength(1)
    // A short look at the phone, and back: the last answer is a second old, and what it said is out of date.
    phone.play('1-1', 'aPhoneLater')
    phone.page('hidden')
    await pass(SECOND)
    desk.page('visible')
    await settled()
    expect(desk.board('1-1')).toBe('aPhoneLater')
  })
  it('in several requests what is too much for one', async () => {
    const device = await signedIn()
    device.line = 'cut'
    const days = Array.from({ length: 430 }, (_, index) => `d-${new Date(START - (7 - Math.floor(index / 12)) * 86_400_000).toISOString().slice(0, 10)}-${1 + index % 12}`)
    for (const day of days) device.kept.records.push({ stage: day, first: 1, best: 1, clean: false, plays: 1 })
    for (const day of days.slice(0, 150)) device.kept.games.push({ stage: day, state: 'a'.repeat(5000), elapsed: 1, at: 1 })
    device.line = 'good'
    device.sync.changed()
    await pass(0)
    await settled()
    expect(device.asked.length).toBeGreaterThan(2)
    for (const { request } of device.asked) {
      expect(request.records.length).toBeLessThanOrEqual(200)
      expect(request.games.length).toBeLessThanOrEqual(64)
      expect(JSON.stringify(request).length).toBeLessThanOrEqual(256 * 1024)
    }
    expect(world.rows('SELECT (SELECT count(*) FROM records) AS records, (SELECT count(*) FROM games) AS games')).toEqual([{ records: 430, games: 150 }])
    expect(device.state).toBe('saved')
  })
  it('without writing anything in this browser when there was nothing new', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.play('1-1', 'aPhone')
    await pass(20 * SECOND)
    desk.page('here')
    await settled()
    const kept = vi.spyOn(desk.store, 'keepNotes')
    for (let look = 0; look < 5; look++) { await pass(20 * SECOND); desk.page('here'); await settled() }
    expect(desk.asked).toHaveLength(6)
    expect(kept).not.toHaveBeenCalled()
    phone.play('1-1', 'aPhoneLater')
    await pass(20 * SECOND)
    desk.page('here')
    await settled()
    expect(kept).toHaveBeenCalledOnce()
    expect(desk.board('1-1')).toBe('aPhoneLater')
  })
  it('nothing that the server would refuse, and all the rest', async () => {
    const device = await signedIn()
    device.kept.records.push({ stage: '13-1', first: 1, best: 1, clean: false, plays: 1 }, { stage: '1-3', first: 1.4, best: 1234.56, clean: false, plays: 1 })
    device.play('open', 'aScan')
    device.play('1-1', 'x'.repeat(16 * 1024 + 1))
    device.play('1-2', 'aGood', 1000.7)
    await pass(2 * SECOND)
    expect(world.rows('SELECT stage, best FROM records')).toEqual([{ stage: '1-3', best: 1235 }])
    expect(world.rows('SELECT stage, elapsed FROM games')).toEqual([{ stage: '1-2', elapsed: 1001 }])
    expect(device.state).toBe('saved')
    await pass(10 * MINUTE)
    expect(device.asked).toHaveLength(1)
  })
})

describe('without a connection', () => {
  it('waits longer after every failure, and moves do not shorten that', async () => {
    const device = await signedIn()
    device.line = 'cut'
    device.play('1-1', 'aOne')
    for (let move = 0; move < 1100; move++) { await pass(SECOND); device.play('1-1', `a${move}`) }
    const times = device.asked.map(({ time }) => (time - START) / SECOND)
    // A move every second: there are never two quiet ones, so the first try is that of the full minute.
    expect(times).toEqual([60, 65, 75, 95, 135, 215, 375, 675, 975])
    expect(device.states).toEqual(['saving', 'offline'])
  })
  it('is not disturbed in its waiting by a player who thinks and goes on, but by one who comes back to the page', async () => {
    const device = await signedIn()
    device.line = 'cut'
    device.play('1-1', 'aOne')
    for (let sign = 0; sign < 100; sign++) { await pass(6 * SECOND); device.page('here') }
    expect(device.asked.map(({ time }) => (time - START) / SECOND)).toEqual([2, 7, 17, 37, 77, 157, 317])
    expect(device.states).toEqual(['saving', 'offline'])
    device.page('visible')
    await settled()
    expect(device.asked).toHaveLength(8)
  })
  it('sends as soon as it is back', async () => {
    const device = await signedIn()
    device.line = 'cut'
    device.play('1-1', 'aOne')
    await pass(3 * SECOND)
    device.line = 'good'
    device.page('online')
    await settled()
    expect(device.states).toEqual(['saving', 'offline', 'saving', 'saved'])
    expect(onServer('1-1')).toEqual({ state: 'aOne', rev: 1 })
  })
  it('keeps everything over a reload and sends it at the start', async () => {
    const device = await signedIn()
    device.line = 'cut'
    device.play('1-1', 'aOne')
    device.finish('1-2')
    await pass(3 * SECOND)
    const next = await again(device)
    expect(next.asked).toMatchObject([{ request: { records: [{ stage: '1-2' }], games: [{ stage: '1-1' }] } }])
    expect(next.states).toEqual(['saving', 'saved'])
  })
  it('is offline at the start with nothing to send, and tries again', async () => {
    const device = await signedIn()
    device.sync.stop()
    const next = open(device.at, device.storage)
    next.line = 'cut'
    await next.sync.start()
    expect(next.states).toEqual(['saved', 'offline'])
    next.line = 'good'
    await pass(5 * SECOND)
    expect(next.states).toEqual(['saved', 'offline', 'saved'])
  })
  it('treats trouble at the server in the same way', async () => {
    const device = await signedIn(), { DB } = world.env
    world.env.DB = { ...DB, batch: () => { throw new Error('D1_ERROR: overloaded') } }
    device.play('1-1', 'aOne')
    await pass(3 * SECOND)
    expect(device.state).toBe('offline')
    world.env.DB = DB
    await pass(5 * SECOND)
    expect(device.state).toBe('saved')
  })
})

describe('answers that get lost', () => {
  it('are no reason to ask the player', async () => {
    const device = await signedIn()
    device.line = 'deaf'
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    expect(onServer('1-1')).toEqual({ state: 'aOne', rev: 1 })
    device.play('1-1', 'aTwo')
    await pass(5 * SECOND) // refused: the server has aOne already, and we do not know it
    expect(onServer('1-1')).toEqual({ state: 'aOne', rev: 1 })
    device.play('1-1', 'aThree')
    device.line = 'good'
    device.page('online')
    await settled()
    expect(device.conflicts).toEqual([])
    expect(onServer('1-1')).toEqual({ state: 'aThree', rev: 2 })
    expect(device.state).toBe('saved')
  })
  it('are no reason either after the page was closed in between', async () => {
    const device = await signedIn()
    device.line = 'deaf'
    device.play('1-1', 'aOne')
    device.page('hidden')
    await settled()
    const next = open(device.at, device.storage)
    next.line = 'held'
    const started = next.sync.start()
    next.play('1-1', 'aTwo') // a move before the first answer
    await settled()
    next.line = 'good'
    next.release()
    await started
    await pass(2 * SECOND)
    expect(next.conflicts).toEqual([])
    expect(onServer('1-1')).toEqual({ state: 'aTwo', rev: 2 })
  })
  it('of a finished board leave it finished', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    device.line = 'deaf'
    device.finish('1-1')
    await pass(0)
    device.line = 'good'
    await pass(5 * SECOND)
    expect(onServer('1-1')).toEqual({ state: null, rev: 2 })
    expect(device.board('1-1')).toBeNull()
    expect(device.state).toBe('saved')
  })
  it('of a board that was new and is gone by now do not bring it back', async () => {
    const device = await signedIn()
    device.line = 'deaf'
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    device.clear('1-1')
    device.line = 'good'
    await pass(20 * SECOND)
    expect(device.board('1-1')).toBeNull()
    expect(onServer('1-1')).toEqual({ state: null, rev: 2 })
  })
})

describe('answers that come late', () => {
  it('do not touch moves made meanwhile', async () => {
    const device = await signedIn()
    device.line = 'held'
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    device.play('1-1', 'aTwo')
    device.line = 'good'
    device.release()
    await settled()
    expect(device.board('1-1')).toBe('aTwo')
    expect(device.state).toBe('saving')
    await pass(2 * SECOND)
    expect(onServer('1-1')).toEqual({ state: 'aTwo', rev: 2 })
    expect(device.conflicts).toEqual([])
  })
  it.each([[[0, 1]], [[1, 0]]])('may come in any order: %j', async order => {
    const device = await signedIn()
    device.line = 'held'
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    device.play('1-1', 'aTwo')
    device.page('hidden') // the first request is still on its way
    await settled()
    expect(device.asked).toHaveLength(2)
    device.line = 'good'
    device.release(order)
    await settled()
    await pass(3 * SECOND)
    expect(device.conflicts).toEqual([])
    expect(device.board('1-1')).toBe('aTwo')
    expect(onServer('1-1')).toEqual({ state: 'aTwo', rev: 2 })
    expect(device.state).toBe('saved')
  })
  it('leave the highest cursor in the notes, in whatever order they come', async () => {
    const device = await signedIn()
    device.line = 'held'
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    device.play('1-2', 'aOther')
    device.page('hidden')
    await settled()
    device.line = 'good'
    device.release([1, 0])
    await settled()
    device.page('online')
    await settled()
    expect(device.asked.map(({ request }) => request.since)).toEqual([0, 0, 2])
  })
  it('after the sign-out bring nothing back', async () => {
    const other = await signedIn(), device = await signedIn()
    other.finish('1-1')
    other.play('1-2', 'aOther')
    await pass(2 * SECOND)
    device.play('1-3', 'aMine')
    device.line = 'held'
    device.page('hidden')
    await settled()
    device.line = 'good'
    expect(await device.sync.signOut()).toBeNull()
    device.release()
    await settled()
    expect(device.kept).toEqual({ player: null, records: [], games: [], settings: null, notes: null })
    expect(device.state).toBe('guest')
  })
  it('are nobody\'s after the player has signed out', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.finish('1-1')
    await pass(0)
    desk.line = 'held'
    desk.page('online')
    await settled()
    desk.line = 'good'
    const out = desk.sync.signOut(true)
    await settled()
    desk.release()
    await out
    await settled()
    expect(desk.kept).toEqual({ player: null, records: [], games: [], settings: null, notes: null })
    expect(desk.state).toBe('guest')
  })
  it('are waited for, and whoever has changed his mind by then stays signed in and goes on', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    device.line = 'held'
    let wanted = true
    const out = device.sync.signOut(false, () => wanted)
    await settled()
    wanted = false
    device.line = 'good'
    device.release()
    expect(await out).toBe('called-off')
    device.play('1-1', 'aTwo')
    await pass(3 * SECOND)
    expect(device.kept).toMatchObject({ player: { username: 'ada' }, games: [{ stage: '1-1', state: 'aTwo' }] })
    expect(onServer('1-1')).toMatchObject({ state: 'aTwo' })
  })
  it('do not count in the next session of the same player: nothing that is older would ever come', async () => {
    const ada = { id: 'p1', username: 'ada', displayName: 'Ada' }, { store } = open(), asked: SyncRequest[] = [], answers: ((answer: Answer<SyncAnswer>) => void)[] = []
    let tell: Parameters<Page>[0] = () => {}
    const api = { login: async () => ({ ok: true, value: ada }), logout: async () => ({ ok: true, value: true }), sync: (request: SyncRequest) => { asked.push(request); return new Promise(done => { answers.push(done) }) } } as unknown as Api
    const sync = createSync({ store, api, page: then => { tell = then; return () => {} } })
    const seen = async (index: number, cursor: number) => { answers[index]!({ ok: true, value: { cursor, records: [], games: [], conflicts: [] } }); await settled() }
    store.handOver(ada, true)
    void sync.start()
    await settled()
    await seen(0, 50)
    store.takeRecords([{ stage: '1-1', first: 1, best: 1, clean: true, plays: 1 }])
    tell('hidden') // the answer to this one takes its time
    const out = sync.signOut()
    await settled()
    await seen(2, 51)
    expect(await out).toBeNull()
    await sync.signIn(login)
    await settled()
    await seen(1, 51)
    answers[3]!({ ok: false, code: 'offline' })
    await pass(6 * SECOND)
    expect(asked.map(request => request.since)).toEqual([0, 50, 50, 0, 0])
    sync.stop()
  })
})

describe('two devices', () => {
  let phone: Device, desk: Device
  /** Both have the board, then both play on without seeing each other. */
  const apart = async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.play('1-1', 'aStart')
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    desk.play('1-1', 'aDesk', 70 * SECOND)
    await pass(2 * SECOND)
    phone.play('1-1', 'aPhone', 90 * SECOND)
    await pass(2 * SECOND)
  }
  it('follow each other as long as they take turns', async () => {
    await apart()
    phone.sync.choose('1-1', 'other')
    await settled()
    for (let turn = 0; turn < 4; turn++) {
      const [plays, looks] = turn % 2 ? [phone, desk] : [desk, phone]
      await pass(20 * SECOND)
      plays.page('visible')
      await settled()
      plays.play('1-1', `aTurn${turn}`)
      await pass(20 * SECOND)
      looks.page('visible')
      await settled()
      expect(looks.board('1-1')).toBe(`aTurn${turn}`)
    }
    expect([...phone.conflicts, ...desk.conflicts]).toEqual([])
  })
  it('that grew apart are shown to the player once', async () => {
    await apart()
    expect(phone.conflicts).toEqual([{
      stage: '1-1', here: { stage: '1-1', state: 'aPhone', elapsed: 90 * SECOND, at: expect.any(Number) }, other: { stage: '1-1', state: 'aDesk', elapsed: 70 * SECOND, at: expect.any(Number) },
    }])
    phone.play('1-2', 'aElse')
    await pass(2 * SECOND)
    expect(phone.asked.at(-1)!.request.games.map(game => game.stage)).toEqual(['1-2']) // the open one waits, the rest goes on
    expect(onServer('1-1')).toMatchObject({ state: 'aDesk' })
  })
  it('take this one when the player says so', async () => {
    await apart()
    phone.sync.choose('1-1', 'here')
    await settled()
    expect(onServer('1-1')).toMatchObject({ state: 'aPhone' })
    expect(phone.conflicts).toEqual([])
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    expect(desk.board('1-1')).toBe('aPhone')
  })
  it('take the other one when the player says so', async () => {
    await apart()
    phone.sync.choose('1-1', 'other')
    await settled()
    expect(phone.board('1-1')).toBe('aDesk')
    expect(phone.state).toBe('saved')
    phone.play('1-1', 'aMore')
    await pass(2 * SECOND)
    expect(onServer('1-1')).toMatchObject({ state: 'aMore' })
  })
  it('ask again after a reload, and show the newest copy', async () => {
    await apart()
    desk.play('1-1', 'aDeskLater')
    await pass(2 * SECOND)
    const next = await again(phone)
    expect(next.conflicts).toMatchObject([{ here: { state: 'aPhone' }, other: { state: 'aDeskLater' } }])
    desk.play('1-1', 'aDeskLast')
    await pass(2 * SECOND)
    next.page('visible')
    await settled()
    await pass(20 * SECOND)
    next.page('visible')
    await settled()
    expect(next.conflicts).toMatchObject([{ here: { state: 'aPhone' }, other: { state: 'aDeskLast' } }])
    next.sync.choose('1-1', 'nowhere' as 'here')
    next.sync.choose('9-9', 'other')
  })
  it('do not ask when only the clock went on here', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.play('1-1', 'aStart', 10 * SECOND)
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    phone.play('1-1', 'aPhone', 30 * SECOND)
    await pass(2 * SECOND)
    desk.tick('1-1', 25 * SECOND)
    desk.page('hidden')
    await settled()
    expect(desk.conflicts).toEqual([])
    expect(desk.kept.games).toMatchObject([{ state: 'aPhone', elapsed: 30 * SECOND }])
  })
  it('do not ask when only the clock has gone on there', async () => {
    phone = await signedIn()
    desk = await signedIn()
    desk.play('1-1', 'aStart', 10 * SECOND)
    await pass(20 * SECOND)
    phone.page('visible')
    await settled()
    desk.tick('1-1', 40 * SECOND) // the board was left in the desk's tab, and its clock comes late
    desk.page('hidden')
    await settled()
    phone.play('1-1', 'aPhone', 25 * SECOND)
    await pass(2 * SECOND)
    expect(phone.conflicts).toEqual([])
    expect(phone.state).toBe('saved')
    expect(onServer('1-1')).toEqual({ state: 'aPhone', rev: 3 })
    desk.page('visible')
    await settled()
    expect(desk.conflicts).toEqual([])
    expect(desk.kept.games).toMatchObject([{ state: 'aPhone', elapsed: 25 * SECOND }])
  })
  it('do not bring a finished board back when only its clock has gone on there, not even with a wrong date', async () => {
    phone = await signedIn()
    desk = await signedIn()
    desk.play('1-1', 'aStart')
    desk.kept.games[0]!.at += 60 * MINUTE
    await pass(20 * SECOND)
    phone.page('visible')
    await settled()
    desk.tick('1-1', 40 * SECOND)
    desk.page('hidden')
    await settled()
    phone.finish('1-1')
    await pass(0)
    await settled()
    expect(phone.board('1-1')).toBeNull()
    expect(onServer('1-1')).toMatchObject({ state: null })
  })
  it('do not ask about a board that was finished there after it was begun here, unseen by either', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.line = 'cut'
    phone.play('1-1', 'aPhone')
    await pass(5 * SECOND)
    desk.play('1-1', 'aDesk')
    await pass(5 * SECOND)
    desk.finish('1-1')
    await pass(SECOND)
    phone.line = 'good'
    phone.page('online')
    await settled()
    expect(phone.conflicts).toEqual([])
    expect(phone.board('1-1')).toBeNull() // the later act counts, though nobody here knew of the other board
    expect(onServer('1-1')).toMatchObject({ state: null })
  })
  it('do not ask when both made the same move, and the longer time counts', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.play('1-1', 'aSame', 10 * SECOND)
    desk.play('1-1', 'aSame', 40 * SECOND)
    await pass(2 * SECOND)
    await pass(MINUTE)
    phone.page('visible')
    desk.page('visible')
    await settled()
    await pass(MINUTE)
    phone.page('visible')
    await settled()
    expect([...phone.conflicts, ...desk.conflicts]).toEqual([])
    expect([phone.kept.games[0]!.elapsed, desk.kept.games[0]!.elapsed]).toEqual([40 * SECOND, 40 * SECOND])
  })
  it('do not ask when one of them has finished the board: the later act counts', async () => {
    for (const later of ['finish', 'move'] as const) {
      const stage = later === 'finish' ? '2-1' : '2-2'
      phone = await signedIn()
      desk = await signedIn()
      phone.play(stage, 'aStart')
      await pass(20 * SECOND)
      desk.page('visible')
      await settled()
      phone.line = 'cut'
      if (later === 'move') { desk.finish(stage); await pass(5 * SECOND); phone.play(stage, 'aMove') }
      else { phone.play(stage, 'aMove'); await pass(5 * SECOND); desk.finish(stage) }
      await pass(SECOND)
      phone.line = 'good'
      phone.page('online')
      await settled()
      expect(phone.conflicts).toEqual([])
      expect(phone.board(stage)).toBe(later === 'move' ? 'aMove' : null)
      expect(onServer(stage)).toMatchObject({ state: later === 'move' ? 'aMove' : null })
      expect(phone.kept.records).toMatchObject(expect.arrayContaining([expect.objectContaining({ stage })]))
      phone.sync.stop()
      desk.sync.stop()
    }
  })
  it('do not ask when the board was cleared here before the other one went on', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.play('1-1', 'aStart')
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    phone.line = 'cut'
    phone.clear('1-1')
    await pass(5 * SECOND)
    desk.play('1-1', 'aDesk')
    await pass(5 * SECOND)
    phone.line = 'good'
    phone.page('online')
    await settled()
    expect(phone.board('1-1')).toBe('aDesk') // cleared at 20 s, but played at 25 s
    expect(onServer('1-1')).toMatchObject({ state: 'aDesk' })
  })
  it('do not ask either when it was cleared twice, and the second time was later', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.play('1-1', 'aStart')
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    phone.line = 'cut'
    phone.clear('1-1')
    phone.play('1-1', 'aSecond')
    await pass(5 * SECOND)
    desk.play('1-1', 'aDesk')
    await pass(5 * SECOND)
    phone.clear('1-1')
    phone.line = 'good'
    phone.page('online')
    await settled()
    expect(phone.board('1-1')).toBeNull()
    expect(onServer('1-1')).toMatchObject({ state: null })
  })
  it('come to rest when a move makes both copies equal', async () => {
    await apart()
    const next = await again(phone)
    expect(next.conflicts).toHaveLength(1)
    next.sync.stop()
    // Reopened before the question is asked again, the player makes the move that the desk has made.
    const last = open(next.at, next.storage)
    last.play('1-1', 'aDesk', 70 * SECOND)
    await last.sync.start()
    await settled()
    await pass(3 * SECOND)
    const asked = last.asked.length
    await pass(10 * MINUTE)
    expect(last.asked).toHaveLength(asked)
    expect(last.state).toBe('saved')
    last.play('1-1', 'aMore')
    await pass(2 * SECOND)
    expect(last.conflicts).toEqual([])
    expect(onServer('1-1')).toMatchObject({ state: 'aMore' })
  })
  it('close a question by finishing the board', async () => {
    await apart()
    phone.finish('1-1')
    await pass(0)
    await settled()
    expect(phone.conflicts).toEqual([])
    expect(onServer('1-1')).toMatchObject({ state: null })
    expect(phone.state).toBe('saved')
  })
  it('merge their records', async () => {
    phone = await signedIn()
    desk = await signedIn()
    phone.finish('1-1', 5000, false)
    desk.finish('1-1', 4000, true)
    await pass(0)
    await pass(20 * SECOND)
    phone.page('visible')
    await settled()
    expect(phone.kept.records).toEqual([{ stage: '1-1', first: START, best: 4000, clean: true, plays: 1 }])
    expect(desk.kept.records).toEqual(phone.kept.records)
  })
})

describe('settings', () => {
  it('go to the other devices', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.set({ theme: 'dark' })
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    expect(desk.kept.settings!.value).toEqual({ theme: 'dark' })
    await pass(10 * MINUTE)
    expect(desk.asked).toHaveLength(1)
  })
  it('win on a device whose clock is slow, when it has seen the others', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.set({ theme: 'dark' })
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    desk.kept.settings = { value: { theme: 'light' }, at: START - 1_000_000 }
    desk.sync.changed()
    await pass(2 * SECOND)
    phone.page('visible')
    await settled()
    expect(phone.kept.settings!.value).toEqual({ theme: 'light' })
  })
  it('changed in the same moment as those of another device are sent all the same', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.set({ theme: 'dark' })
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    desk.kept.settings = { value: { theme: 'light' }, at: START }
    desk.sync.changed()
    await pass(2 * SECOND)
    expect(world.rows('SELECT settings FROM players')).toEqual([{ settings: '{"theme":"light"}' }])
  })
  it('changed twice on such a device do not go back to the first change', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.set({ theme: 'dark' })
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    const slowly = (value: object, at: number) => { desk.kept.settings = { value, at }; desk.sync.changed() }
    slowly({ theme: 'light' }, START - 5000)
    desk.line = 'held'
    await pass(2 * SECOND)
    slowly({ theme: 'paper' }, START - 2000)
    desk.line = 'good'
    desk.release()
    await settled()
    expect(desk.kept.settings!.value).toEqual({ theme: 'paper' })
    await pass(2 * SECOND)
    expect(world.rows('SELECT settings FROM players')).toEqual([{ settings: '{"theme":"paper"}' }])
  })
  it('may be joined by the store: nothing of either side gets lost', async () => {
    const phone = await signedIn(), desk = await signedIn()
    for (const device of [phone, desk]) device.store.takeSettings = ({ value, at }) => {
      const mine = device.kept.settings, theirs = value as { lessons: string[] }, own = (mine?.value as typeof theirs | undefined)?.lessons ?? []
      const lessons = [...new Set([...theirs.lessons, ...own])].sort(), newer = mine && mine.at > at ? mine : { value, at }
      device.kept.settings = { value: { ...newer.value, lessons }, at: String(lessons) === String((newer.value as typeof theirs).lessons) ? newer.at : Date.now() }
    }
    phone.set({ lessons: ['x-wing'] })
    await pass(1 * SECOND)
    desk.set({ lessons: ['pairs'] })
    for (let round = 0; round < 4; round++) { await pass(20 * SECOND); phone.page('visible'); desk.page('visible'); await settled() }
    for (const device of [phone, desk]) expect(device.kept.settings!.value).toEqual({ lessons: ['pairs', 'x-wing'] })
    const [before] = world.rows('SELECT cursor FROM players')
    for (let round = 0; round < 4; round++) { await pass(20 * SECOND); phone.page('visible'); desk.page('visible'); await settled() }
    expect(world.rows('SELECT cursor FROM players')).toEqual([before])
  })
  it('do not go back and forth between two versions of the game', async () => {
    // The desk adds a new setting to whatever it takes; the phone does not know it.
    const phone = await signedIn(), desk = await signedIn(), take = desk.store.takeSettings
    desk.store.takeSettings = settings => take({ ...settings, value: { touch: false, ...settings.value } })
    phone.set({ theme: 'dark' })
    for (let round = 0; round < 6; round++) { await pass(20 * SECOND); desk.page('visible'); phone.page('visible'); await settled() }
    expect(world.rows('SELECT cursor FROM players')).toEqual([{ cursor: 1 }])
  })
})

describe('the session', () => {
  it('that is over stops the sending, and a new sign-in goes on where it was', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    await pass(2 * SECOND)
    world.db.raw.exec('DELETE FROM sessions')
    device.play('1-1', 'aTwo')
    await pass(2 * SECOND)
    expect(device.state).toBe('signed-out')
    const asked = device.asked.length
    device.play('1-1', 'aThree')
    device.finish('1-2')
    device.page('hidden')
    device.page('online')
    await pass(10 * MINUTE)
    expect(device.asked).toHaveLength(asked)
    expect(await device.sync.signOut()).toBe('unsaved')
    expect(await real(() => device.sync.signIn(login))).toBeNull()
    expect(device.state).toBe('saved')
    expect(onServer('1-1')).toEqual({ state: 'aThree', rev: 2 })
    expect(world.rows('SELECT stage FROM records')).toEqual([{ stage: '1-2' }])
  })
  it('of another player takes nothing of the one before', async () => {
    const device = await signedIn()
    device.play('1-1', 'aAda')
    await pass(2 * SECOND)
    world.db.raw.exec('DELETE FROM sessions')
    device.play('1-1', 'aAdaLater')
    await pass(2 * SECOND)
    await real(() => device.sync.signIn({ identifier: 'grace', password: GRACE.password, turnstileToken: 'ok' }))
    expect(device.kept).toMatchObject({ player: { username: 'grace' }, records: [], games: [] })
    expect(world.rows('SELECT state FROM games')).toEqual([{ state: 'aAda' }])
  })
  it('of another player inherits no open question', async () => {
    const desk = await signedIn(), phone = await signedIn()
    desk.play('1-1', 'aDesk')
    await pass(2 * SECOND)
    phone.play('1-1', 'aPhone')
    await pass(2 * SECOND)
    expect(phone.conflicts).toHaveLength(1)
    world.db.raw.exec('DELETE FROM sessions')
    phone.play('1-2', 'aElse')
    await pass(2 * SECOND)
    expect(phone.state).toBe('signed-out')
    await real(() => phone.sync.signIn({ identifier: 'grace', password: GRACE.password, turnstileToken: 'ok' }))
    await pass(MINUTE)
    expect(phone.conflicts).toEqual([])
    expect(await syncOf(phone.at)).toEqual({ cursor: 0, records: [], games: [], conflicts: [] })
  })
  it('of another player in another tab gets nothing from this one', async () => {
    const tab = await signedIn()
    await real(() => tab.at.post('/api/login', { identifier: 'grace', password: GRACE.password, turnstileToken: 'ok' }))
    tab.finish('1-1')
    await pass(0)
    expect(tab.state).toBe('signed-out')
    expect(await playerOf(tab.at)).toMatchObject({ username: 'grace' })
    expect(await syncOf(tab.at)).toMatchObject({ records: [] })
    expect(await tab.sync.erase()).toBe('signed_out')
    expect(world.rows('SELECT count(*) AS n FROM players')).toEqual([{ n: 2 }])
  })
})

describe('a sync that was stopped, because another tab goes on', () => {
  it('hears no more answers and sends nothing, and the next one takes over', async () => {
    const tab = await signedIn()
    tab.play('1-1', 'aOne')
    await pass(2 * SECOND)
    tab.line = 'held'
    tab.play('1-1', 'aTwo')
    await pass(2 * SECOND)
    tab.sync.stop()
    const before = [...tab.storage], states = [...tab.states]
    tab.line = 'good'
    tab.release()
    await settled()
    tab.sync.changed()
    tab.page('hidden')
    await tab.sync.flush()
    await pass(10 * MINUTE)
    expect(tab.asked).toHaveLength(2)
    expect([...tab.storage]).toEqual(before)
    expect(tab.states).toEqual(states)

    const next = open(tab.at, tab.storage)
    next.play('1-1', 'aThree') // grown from aTwo, of which nobody here has heard that it arrived
    await next.sync.start()
    await settled()
    expect(next.conflicts).toEqual([])
    expect(onServer('1-1')).toEqual({ state: 'aThree', rev: 3 })
  })
  it('still hands the store over when it was stopped in the middle of a sign-in', async () => {
    const tab = open()
    await tab.sync.start()
    tab.play('1-1', 'aGuest')
    await real(async () => { const done = tab.sync.signIn(login); tab.sync.stop(); return done })
    expect(tab.kept.player).toMatchObject({ username: 'ada' })
    expect(tab.asked).toEqual([])
    const next = open(tab.at, tab.storage)
    await next.sync.start()
    expect(onServer('1-1')).toEqual({ state: 'aGuest', rev: 1 })
  })
  it('does not take an account in when it was stopped before the server had answered', async () => {
    const at = await real(() => world.signedIn(ADA)), tab = open(at), started = tab.sync.start()
    tab.sync.stop()
    await started
    expect(tab.kept.player).toBeNull()
  })
})

describe('signing out', () => {
  it('sends what is left, then empties the browser', async () => {
    const device = await signedIn()
    device.play('1-1', 'aLast')
    expect(await device.sync.signOut()).toBeNull()
    expect(onServer('1-1')).toEqual({ state: 'aLast', rev: 1 })
    expect(device.kept).toEqual({ player: null, records: [], games: [], settings: null, notes: null })
    expect([...device.storage.values()].join()).not.toContain('aLast')
    expect(device.state).toBe('guest')
    expect(await playerOf(device.at)).toBeNull()
    device.play('1-2', 'aGuest')
    await pass(MINUTE)
    expect(world.rows('SELECT count(*) AS n FROM games')).toEqual([{ n: 1 }])
  })
  it('does nothing while something is not saved, unless the player insists', async () => {
    const device = await signedIn()
    device.line = 'cut'
    device.play('1-1', 'aLast')
    expect(await device.sync.signOut()).toBe('unsaved')
    expect(device.board('1-1')).toBe('aLast')
    expect(await device.sync.signOut(true)).toBe('offline') // the session would stay open
    expect(device.board('1-1')).toBe('aLast')
    device.line = 'good'
    expect(await device.sync.signOut(true)).toBeNull()
    expect(device.kept.games).toEqual([])
  })
  it('knows beforehand whether something would be lost', async () => {
    const device = await signedIn()
    expect(device.sync.isBehind()).toBe(false)
    device.line = 'cut'
    device.play('1-1', 'aLast')
    await pass(2 * SECOND)
    expect([device.state, device.sync.isBehind()]).toEqual(['offline', true])
    device.line = 'good'
    device.page('online')
    await settled()
    expect([device.state, device.sync.isBehind()]).toEqual(['saved', false])
  })
  it('asks first when a choice is open', async () => {
    const desk = await signedIn(), phone = await signedIn()
    desk.play('1-1', 'aDesk')
    await pass(2 * SECOND)
    phone.play('1-1', 'aPhone')
    await pass(2 * SECOND)
    expect(phone.sync.isBehind()).toBe(true)
    expect(await phone.sync.signOut()).toBe('unsaved')
    expect(await phone.sync.signOut(true)).toBeNull()
    expect(phone.conflicts).toEqual([])
    expect(onServer('1-1')).toMatchObject({ state: 'aDesk' })
  })
})

describe('erasing', () => {
  it('takes everything away, there and here', async () => {
    const device = await signedIn()
    device.finish('1-1')
    await pass(0)
    expect(await device.sync.erase()).toBeNull()
    expect(device.kept).toMatchObject({ player: null, records: [] })
    expect(world.rows('SELECT count(*) AS n FROM players')).toEqual([{ n: 0 }])
  })
  it('does nothing when the server cannot be reached', async () => {
    const device = await signedIn()
    device.finish('1-1')
    await pass(0)
    device.line = 'cut'
    expect(await device.sync.erase()).toBe('offline')
    expect(device.kept.records).toHaveLength(1)
  })
  it('signs the other devices out, and they start anew', async () => {
    const phone = await signedIn(), desk = await signedIn()
    phone.finish('1-1')
    await pass(20 * SECOND)
    desk.page('visible')
    await settled()
    await phone.sync.erase()
    desk.play('1-2', 'aDesk')
    await pass(2 * SECOND)
    expect(desk.state).toBe('signed-out')
    await real(() => desk.sync.signIn(login))
    expect(desk.kept).toMatchObject({ records: [], games: [] }) // a new account: nothing of the erased one comes back
  })
})

describe('the notes', () => {
  const notesOf = (device: Device) => JSON.parse(device.kept.notes!) as { [key: string]: unknown }
  it.each<[string, (device: Device) => string | null]>([
    ['gone', () => null], ['broken', () => '{"player":'], ['of another player', device => JSON.stringify({ ...notesOf(device), player: 'x' })], ['without boards', device => JSON.stringify({ ...notesOf(device), games: null })],
    ['with a broken cursor', device => JSON.stringify({ ...notesOf(device), cursor: '9' })], ['with half a skill', device => JSON.stringify({ ...notesOf(device), told: { skill: null, day: '' } })],
  ])('that are %s cost one comparison, and nothing else', async (_name, damage) => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    device.finish('1-2')
    await pass(2 * SECOND)
    device.sync.stop()
    device.kept.notes = damage(device)
    device.play('1-3', 'aNew')
    const next = await again(device)
    expect(next.asked[0]!.request.since).toBe(0)
    expect(next.conflicts).toEqual([])
    expect(next.state).toBe('saved')
    expect([next.board('1-1'), next.board('1-3'), onServer('1-1')]).toEqual(['aOne', 'aNew', { state: 'aOne', rev: 1 }])
  })
  it('are not believed when the store has lost its records: nothing is cleared at the server', async () => {
    const device = await signedIn()
    device.play('1-1', 'aOne')
    device.finish('1-2')
    await pass(2 * SECOND)
    device.kept.records = []
    device.kept.games = []
    device.sync.stop()
    device.store.keepNotes(device.kept.notes!)
    const next = await again(device)
    expect(next.board('1-1')).toBe('aOne')
    expect(next.kept.records).toMatchObject([{ stage: '1-2' }])
  })
  it('are thrown away when the server went back to a backup', async () => {
    const device = await signedIn()
    for (const stage of ['1-1', '1-2', '1-3']) { device.finish(stage); await pass(0) }
    device.play('1-4', 'aFour')
    await pass(2 * SECOND)
    world.db.raw.exec(`DELETE FROM records WHERE stage <> '1-1'; DELETE FROM games; UPDATE players SET cursor = 1`)
    device.play('1-5', 'aFive')
    await pass(2 * SECOND)
    await settled()
    expect(world.rows('SELECT stage FROM records ORDER BY stage')).toEqual([{ stage: '1-1' }, { stage: '1-2' }, { stage: '1-3' }])
    expect([onServer('1-4'), onServer('1-5')]).toMatchObject([{ state: 'aFour' }, { state: 'aFive' }])
  })
  it('are thrown away as well when other devices have gone on from the backup', async () => {
    const device = await signedIn()
    for (const state of ['aOne', 'aTwo', 'aThree']) { device.play('1-1', state); await pass(2 * SECOND) }
    device.finish('1-2')
    await pass(0)
    world.db.raw.exec(`UPDATE games SET state = 'aOne', rev = 1 WHERE stage = '1-1'; DELETE FROM records; UPDATE players SET cursor = 9`)
    const { DB } = world.env, asked = device.asked.length
    world.env.DB = { ...DB, batch: list => { if (device.asked.length > asked + 20) throw new Error('without end'); return DB.batch(list) } }
    device.play('1-1', 'aFour')
    await pass(2 * SECOND)
    expect(device.asked.length - asked).toBeLessThanOrEqual(3)
    expect(device.conflicts).toMatchObject([{ here: { state: 'aFour' }, other: { state: 'aOne' } }]) // only the player can say now
    expect(world.rows('SELECT stage FROM records')).toEqual([{ stage: '1-2' }])
    device.sync.choose('1-1', 'here')
    await settled()
    expect(onServer('1-1')).toMatchObject({ state: 'aFour' })
    expect(device.state).toBe('saved')
  })
})

describe('the skill', () => {
  const ada = { id: 'p1', username: 'ada', displayName: 'Ada' }, DAY = 86_400_000
  /** What a server makes of so many boards. */
  const skillOf = (boards: number): Skill => Array.from({ length: boards }, (_, i) => ({ ...USUAL[0]!, stage: `1-${i + 1}`, run: `r${i}`, at: START + i, left: false, tempo: 1, hints: 0, slips: 0, mode: 'classic' as const, again: false })).reduce(learn, emptySkill())
  /** A player whose server says of his skill what the test wants. */
  async function scripted() {
    // With the store of the game itself, which knows how to merge the hints of a record
    const device = openDevice(world.browser(), new Map(), 'game'), asked: { request: SyncRequest; leaving: boolean }[] = [], server: { says: Partial<SyncAnswer>; hears: boolean; cursor: number; left: string[] } = { says: { skill: skillOf(1) }, hears: true, cursor: 0, left: [] }
    const sync = async (request: SyncRequest, leaving = false): Promise<Answer<SyncAnswer>> => {
      asked.push({ request, leaving })
      return server.hears ? { ok: true, value: { cursor: server.cursor, records: [], games: [], conflicts: [], ...server.says } } : { ok: false, code: 'offline' }
    }
    let tell: Parameters<Page>[0] = () => {}
    const player = createSync({ store: { ...device.store, countsAsLeft: stage => server.left.includes(stage) }, api: { login: async () => ({ ok: true, value: ada }), logout: async () => ({ ok: true, value: true }), sync } as unknown as Api, page: then => { tell = then; return () => {} } })
    device.store.handOver(ada, true)
    await player.start()
    await settled()
    server.says = {}
    const finish = async (stage: string) => { device.store.takeRecords([{ stage, first: Date.now(), best: 1, clean: true, plays: 1, hints: 0 }]); player.changed(); await pass(0) }
    return { device, server, asked, sync: player, finish, tell: async (event: Parameters<typeof tell>[0]) => { tell(event); await settled() }, told: () => toldIn(device.store.notes()) }
  }
  it('is asked for once on each day of the player, until it is told, and never when the page goes', async () => {
    const { server, asked, tell, sync, device } = await scripted(), wants = () => asked.splice(0).map(({ request }) => request.skill)
    expect(asked[0]!.request.zone).toBe(zoneHere())
    expect(wants()).toEqual([true])
    await tell('online')
    expect(wants()).toEqual([undefined])
    vi.setSystemTime(START + DAY)
    server.hears = false
    await tell('visible')
    device.play('1-1', 'aOne')
    await tell('hidden')
    server.hears = true
    await tell('online')
    expect(wants()).toEqual([true, undefined, true]) // the second one is the last request of a page
    server.says = { skill: skillOf(2) }
    await tell('online')
    await tell('online')
    expect(wants()).toEqual([true, undefined])
    sync.stop()
  })
  it('stays until another one comes, also over a reload, and goes with the player', async () => {
    const { server, tell, told, sync, device } = await scripted()
    expect(told()).toMatchObject({ skill: skillOf(1), day: '2027-01-04' })
    vi.setSystemTime(START + DAY)
    await tell('online')
    expect(told()).toMatchObject({ skill: skillOf(1), day: '2027-01-04' })
    server.says = { skill: null }
    await tell('online')
    expect(told().skill).toBeNull()
    server.says = { skill: skillOf(3) }
    await tell('online')
    expect(toldIn(JSON.parse(JSON.stringify(device.kept.notes))).skill).toEqual(skillOf(3))
    server.says = {}
    expect(await sync.signOut()).toBeNull()
    expect(told().skill).toBeNull()
  })
  it('knows which boards are counted in it', async () => {
    const { device, server, finish, tell, told, sync, asked } = await scripted(), counted = (...stages: string[]) => stages.map(told().has)
    // The record is there, but the answer said nothing about the skill: the run is still on its way
    await finish('1-1')
    expect(counted('1-1')).toEqual([false])
    sync.hear('p1', '1-1', skillOf(2))
    expect([told().skill, counted('1-1')]).toEqual([skillOf(2), [true]])
    // The run was faster than the record, which is sent all the same
    server.hears = false
    await finish('1-2')
    expect(counted('1-2')).toEqual([false])
    sync.hear('p1', '1-2', skillOf(3))
    expect(counted('1-1', '1-2', '1-3')).toEqual([true, true, false])
    server.hears = true
    asked.length = 0
    await tell('online')
    expect(asked[0]!.request.records).toMatchObject([{ stage: '1-2' }])
    expect(counted('1-1', '1-2')).toEqual([true, true])
    // A run that never got an answer: the next skill has it
    await finish('1-3')
    expect(counted('1-3')).toEqual([false])
    server.says = { skill: skillOf(4) }
    await tell('online')
    expect(counted('1-1', '1-2', '1-3')).toEqual([true, true, true])
    // Fewer hints are news as well: the board is played again, no faster than before
    device.store.takeRecords([{ stage: '1-4', first: 1, best: 1, clean: false, plays: 2, hints: 5 }])
    await tell('online')
    asked.length = 0
    device.store.takeRecords([{ stage: '1-4', first: 1, best: 1, clean: false, plays: 2, hints: 3 }])
    await tell('online')
    await tell('online')
    expect(asked.map(({ request }) => request.records.map(({ hints }) => hints))).toEqual([[3], []])
    // Somebody else, or a sync that has stopped, is not spoken to
    sync.hear('p2', '1-3', skillOf(1))
    sync.stop()
    sync.hear('p1', '1-3', skillOf(1))
    expect(told().skill).toEqual(skillOf(4))
  })
  it('is asked for on a new day before the server hears that he has gone on with a board that it has: to it that board was left the day before', async () => {
    const { device, server, asked, sync, tell } = await scripted(), sent = () => asked.splice(0).map(({ request: { skill, games, records } }) => [skill, games.map(({ stage, state }) => `${stage} ${state}`), records.map(({ stage }) => stage)])
    device.play('1-1', 'aOne')
    device.play('1-2', 'aTwo')
    await tell('online')
    expect(sent().at(-1)).toEqual([undefined, ['1-1 aOne', '1-2 aTwo'], []])
    // The next morning he has no network. The game offers him a board, for which the two that he has left speak against him. He finishes the one, goes on with the other, and begins a third.
    vi.setSystemTime(START + DAY)
    server.left = ['1-1', '1-2']
    server.hears = false
    device.finish('1-1')
    device.play('1-2', 'aThree')
    device.play('1-3', 'aFour')
    await tell('online')
    server.hears = true
    server.says = { skill: skillOf(2) }
    asked.length = 0
    await tell('online')
    server.says = {}
    expect(sent()).toEqual([[true, ['1-3 aFour'], []], [undefined, ['1-2 aThree', '1-1 null'], ['1-1']]])
    expect(await sync.flush()).toBe(true)
    expect(sent()).toHaveLength(1) // there was nothing left
    // An answer without a skill does not make it wait for ever, and what he did the evening before does not wait
    server.hears = false
    device.play('1-3', 'aLate')
    await tell('online')
    vi.setSystemTime(START + 2 * DAY)
    device.play('1-2', 'aFive')
    server.left = ['1-2', '1-3']
    server.hears = true
    asked.length = 0
    await tell('online')
    expect(sent()).toEqual([[true, ['1-3 aLate'], []], [true, ['1-2 aFive'], []]])
    // A page that is left sends all that it has
    vi.setSystemTime(START + 3 * DAY)
    device.play('1-2', 'aSix')
    await tell('hidden')
    expect(sent()).toEqual([[undefined, ['1-2 aSix'], []]])
    // Whoever plays over midnight has left nothing: when he sees the offer of the new day, he has gone on already.
    vi.setSystemTime(START + 4 * DAY)
    server.left = []
    device.play('1-2', 'aSeven')
    await tell('online')
    expect(sent()).toEqual([[true, ['1-2 aSeven'], []]])
    sync.stop()
  })
  it('is not taken from the answer to a run that went out before the server has spoken of this day', async () => {
    const { server, tell, told, sync, finish } = await scripted(), settled = { ...skillOf(4), rung: 5, was: 4 }, other = { ...skillOf(5), rung: 4, was: 4 }
    // The evening before a board was finished without a network. Now its run and the first request of the day go out together.
    vi.setSystemTime(START + DAY)
    const sent = Date.now()
    sync.hear('p1', '1-1', other, sent)
    expect(told()).toMatchObject({ skill: skillOf(1), day: '2027-01-04' })
    vi.setSystemTime(START + DAY + 50)
    server.says = { skill: settled }
    await tell('visible')
    server.says = {}
    vi.setSystemTime(START + DAY + 90)
    sync.hear('p1', '1-1', other, sent)
    expect(told()).toMatchObject({ skill: settled, day: '2027-01-05' })
    // From then on each run tells it
    await finish('1-2')
    sync.hear('p1', '1-2', other, Date.now())
    expect(told().skill).toEqual(other)
    sync.stop()
  })
  it('is not taken from an answer that is older than the last one', async () => {
    const { store, play } = open(), answers: ((answer: Answer<SyncAnswer>) => void)[] = []
    let tell: Parameters<Page>[0] = () => {}
    const sync = createSync({ store, api: { sync: () => new Promise(done => { answers.push(done) }) } as unknown as Api, page: then => { tell = then; return () => {} } })
    const says = async (index: number, cursor: number, boards: number) => { answers[index]!({ ok: true, value: { cursor, records: [], games: [], conflicts: [], skill: skillOf(boards) } }); await settled() }
    store.handOver(ada, true)
    void sync.start()
    await settled()
    play('1-1', 'aOne')
    tell('hidden') // the first request is still on its way
    await settled()
    await says(1, 9, 6)
    await says(0, 8, 5)
    expect(toldIn(store.notes()).skill).toEqual(skillOf(6))
    sync.stop()
  })
  it('is nothing where there are no notes, or damaged ones', () => {
    for (const notes of [null, '', '{', 'null', '{}', '{"records":null}', '{"records":{"1-1":"x"}}', '{"told":{"skill":{"v":1},"day":"","since":[]}}', '{"told":{"since":7}}', '{"told":{}}']) {
      const { skill, day, has } = toldIn(notes)
      expect([skill, day, has('1-2')], String(notes)).toEqual([null, '', false])
    }
  })
})

describe('the browser itself', () => {
  /** A window as the browser has it, and a sync that listens to it. `asked` counts the requests; true for one that outlives the page. */
  async function openWindow() {
    const page = { visibilityState: 'visible' }, browser = new EventTarget(), asked: (boolean | undefined)[] = []
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', browser)
    const device = open(), api = { sync: async (_: unknown, leaving?: boolean) => { asked.push(leaving); return { ok: true, value: { cursor: 0, records: [], games: [], conflicts: [] } } } } as unknown as Api
    device.store.handOver({ id: 'p1', username: 'ada', displayName: 'Ada' }, true)
    device.sync.stop()
    const sync = createSync({ store: device.store, api }), say = async (...events: string[]) => { for (const event of events) browser.dispatchEvent(new Event(event)); await settled() }
    await sync.start()
    /** The event comes to the document first, where the board hears it, and then up to the window. */
    return { device, sync, browser, asked, say, show: (visibilityState: string, ...more: string[]) => { page.visibilityState = visibilityState; return say('visibilitychange', ...more) } }
  }
  afterEach(() => { vi.unstubAllGlobals() })

  it('says when the page is left, when it is seen again and when the connection is back', async () => {
    const { device, asked, say, show } = await openWindow()
    device.play('1-1', 'aOne')
    await show('hidden')
    expect(asked).toEqual([false, true])
    await pass(SECOND)
    await show('visible', 'focus') // both tell of one return
    expect(asked).toEqual([false, true, false])
    await say('online')
    expect(asked).toEqual([false, true, false, false])
  })
  it('says when the player is back at a window that was in sight all the time', async () => {
    const { asked, say } = await openWindow(), from = asked.length
    await pass(4 * SECOND)
    await say('focus') // he had another window before him
    expect(asked.length - from).toBe(1)
    await pass(4 * SECOND)
    await say('pointermove', 'pointerdown', 'keydown') // he has only been thinking
    await pass(4 * SECOND)
    expect(asked.length - from).toBe(1)
    for (const [index, sign] of ['pointermove', 'pointerdown', 'keydown'].entries()) {
      await pass(6 * SECOND)
      await say(sign, 'pointerdown', 'pointermove')
      expect(asked.length - from, sign).toBe(1 + index) // the act itself comes first
      await pass(100)
      expect(asked.length - from, sign).toBe(2 + index)
    }
  })
  it('is left alone when the sync has stopped', async () => {
    const { device, sync, browser, asked, say, show } = await openWindow(), heard = vi.spyOn(browser, 'removeEventListener')
    device.play('1-1', 'aTwo')
    sync.changed()
    expect(vi.getTimerCount()).toBe(2) // the beat, and the two seconds after a move
    sync.stop()
    expect(vi.getTimerCount()).toBe(0)
    expect(heard.mock.calls.map(([name]) => name)).toEqual(['visibilitychange', 'focus', 'online', 'pointermove', 'pointerdown', 'keydown'])
    const before = asked.length
    await pass(MINUTE)
    await show('hidden')
    await show('visible')
    await say('focus', 'online', 'pointermove', 'pointerdown', 'keydown')
    await pass(MINUTE)
    expect(asked).toHaveLength(before)
  })
})

it('prints tell copies apart', () => {
  const states = Array.from({ length: 5000 }, (_, index) => `a${'x'.repeat(index % 7)}${index}`)
  expect(new Set(states.map(printOf)).size).toBe(5000)
  expect(printOf(null)).toBe('')
  expect(printOf('')).not.toBe('')
})
