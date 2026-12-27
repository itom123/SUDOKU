import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateAt, RUNGS } from '../../src/data/days.ts'
import { rng } from '../../src/engine/rng.ts'
import { stageId } from '../../src/game/campaign.ts'
import { joinRun } from '../../src/game/run.ts'
import { DAY_WORTH, parTime, scoreOf } from '../../src/game/score.ts'
import { emptySkill, fitRung, fromFinish, fromGame, fromRecord, learn, readSkill, skillOf, USUAL, type Evidence, type Skill } from '../../src/game/skill.ts'
import { factsOf } from '../src/boards.ts'
import { fitOf, type Ranking } from '../src/ranking-wire.ts'
import { asOffered, dateIn, knownOf, LAST, numberOf, STILL } from '../src/skill.ts'
import { halfway, play, record, sendRun, type Way } from './play.ts'
import type { Browser } from './local.ts'
import { boardOf, codeOf, DAY, idOf, openWorld, skillAt, synced, type World } from './world.ts'

vi.setConfig({ testTimeout: 60_000 })
let world: World
beforeEach(async () => { world = await openWorld() })
afterEach(async () => { await world.close(); expect(world.lines).toEqual([]) })

const HOUR = 3_600_000
const today = (zone = 0): string => dateIn(zone, world.clock.now)
/** A finish, as the evidence that both sides make of it. */
function finishOf(stage: string, { sent, facts, run }: ReturnType<typeof play>, at: number, again = false): Evidence {
  const { effort, tier, shape: { n: size } } = boardOf(stage)
  return { ...fromFinish({ stage, run: run.id, at, day: dateIn(0, at) }, { ...facts, again }, { effort, tier, size }), tempo: parTime(effort, { size, tier }) / sent.elapsed }
}
const gameOf = (stage: string, state: string | null, more: object = {}) => ({ stage, state, elapsed: 60_000, at: world.clock.now, base: 0, ...more })
/** What the boards say of a player. The rung of the day is a matter of its own. */
const strengthIn = (skill: Skill | null | undefined) => { const { odds, pace, doubt, runs, shown } = skill ?? emptySkill(); return { odds, pace, doubt, runs, shown } }
/** The rung that he is offered today by this skill. */
const rungIn = (skill: Skill | null | undefined, zone = 0): number => (skill ? fitRung(skill, { today: today(zone) }).rung : 1)

describe('the skill is told', () => {
  it('to a player who asks who he is, and to nobody else', async () => {
    expect(await (await world.browser().get('/api/me')).json()).toEqual({ player: null }) // going live asks for exactly this
    const ada = await world.join('Ada')
    expect(await skillAt(ada)).toBeNull()
    const { skill } = await sendRun(ada, play('1-1').sent)
    expect(await skillAt(ada)).toEqual(skill)
    expect(await skillAt(await world.join('Ben'))).toBeNull()
  })
  it('with the first sync, when it was asked for, and when another device has finished something; not with every move', async () => {
    const [phone, desk] = [await world.join('Ada'), await world.join('Ada')]
    expect(await synced(phone)).toMatchObject({ cursor: 0, skill: null })
    expect((await synced(phone, { records: [record('1-1', 400_000)] })).skill).toMatchObject({ runs: 1 })
    expect(await synced(phone, { since: 1 })).not.toHaveProperty('skill')
    expect(await synced(phone, { since: 1, games: [gameOf('1-3', 'aMove')] })).not.toHaveProperty('skill')
    // What he has just finished here comes back to him with the answer to its run.
    expect(await synced(phone, { since: 2, records: [record('1-2', 400_000, { first: world.clock.now })] })).not.toHaveProperty('skill')
    expect((await synced(desk, { since: 2, records: [record('1-4', 400_000)] })).skill).toMatchObject({ runs: 3 })
    expect((await synced(phone, { since: 4, skill: true })).skill).toMatchObject({ runs: 3 })
  })
  it('in the same form in which the browser keeps it, and in a few hundred bytes', async () => {
    const ada = await world.join('Ada')
    for (const stage of ['1-1', '2-3', 'd-2027-01-04-5']) await sendRun(ada, play(stage).sent)
    const skill = await skillAt(ada)
    expect(readSkill(skill)).toEqual(skill)
    expect(JSON.stringify(skill).length).toBeLessThan(400)
  })
  it('with the answer to a run as it is told a moment later, also when the run is sent once more', async () => {
    const ada = await world.join('Ada'), ways: [string, Way][] = [['1-1', {}], ['1-1', { pace: 2000 }], ['4-4', { hints: 2 }], ['d-2027-01-04-6', { slips: 3 }], ['d-2027-01-04-7', { mode: 'guided', hints: 9 }], ['d-2026-12-30-2', {}], ['12-12', { pace: 9000 }]]
    for (const [i, [stage, way]] of ways.entries()) {
      world.clock.now += (i % 3) * 20 * HOUR // some come in at the same moment
      const { sent } = play(stage, way), { skill } = await sendRun(ada, sent)
      expect(skill, stage).toMatchObject({ runs: i + 1 })
      expect(await skillAt(ada), stage).toEqual(skill)
      expect((await sendRun(ada, sent)).skill, stage).toEqual(skill)
    }
    // A guest had finished this board some days ago, and slower. Now it is played once more, and today.
    await synced(ada, { records: [record('3-3', 990_000, { first: world.clock.now - 3 * DAY })] })
    const { skill, score } = await sendRun(ada, play('3-3').sent)
    expect(score.again).toBe(0.7)
    expect(skill).toMatchObject({ day: Math.floor(world.clock.now / DAY) })
    expect(await skillAt(ada)).toEqual(skill)
  })
})

describe('the skill counts', () => {
  it('everything once: runs, records without a run, and boards that were left', async () => {
    const random = rng('evidence')
    for (let player = 0; player < 8; player++) {
      const ada = await world.join(`Player ${player}`), all: Evidence[] = [], used = new Set<string>(), fresh = random.shuffle(Array.from({ length: 144 }, (_, i) => stageId(Math.floor(i / 12) + 1, i % 12 + 1)))
      for (let i = 0; i < 25; i++) {
        world.clock.now += random.int(30 * HOUR) + 1000
        const { now } = world.clock, luck = random(), stage = random() < 0.4 ? `d-${dateAt(random.int(14))}-${1 + random.int(9)}` : fresh.pop()!, tempo = 1500 + random.int(9000)
        if (used.has(stage)) continue
        used.add(stage)
        if (luck < 0.2) { // finished as a guest, or in another way that has no run
          const finish = record(stage, 200_000 + random.int(2_000_000), { first: now, clean: random() < 0.5, ...(random() < 0.7 && { hints: random.int(3) }) })
          await synced(ada, { records: [finish] })
          all.push(fromRecord(finish, factsOf(stage)!, today()))
        } else if (luck < 0.4) { // begun, and left
          const { state } = halfway(stage, random.int(30))
          await synced(ada, { games: [gameOf(stage, state)] })
          const left = fromGame({ stage, state, at: now }, factsOf(stage)!, { today: '2099-01-01', day: today() })
          if (left) all.push(left)
        } else { // finished; the browser sends the record, the empty board and the run, in any order
          const done = play(stage, { pace: tempo, hints: random() < 0.3 ? 1 + random.int(3) : 0, slips: random.int(3) })
          const parts = [() => synced(ada, { records: [record(stage, done.sent.elapsed, { first: now })] }), () => sendRun(ada, done.sent), () => synced(ada, { games: [gameOf(stage, null)] })]
          for (const part of random.shuffle(parts)) await part()
          all.push(finishOf(stage, done, now))
        }
        const until = today()
        // A board that he has touched today, or a moment ago, may still be finished.
        const wanted = all.filter(one => !one.left || (one.day! < until && now - one.at >= STILL))
        // Once he has been told his rung on a day, that day has begun for his skill, also when he has not played on it yet.
        const plain = skillOf(wanted), told = await skillAt(ada), { day = 0, rung = 1, was = 1 } = told ?? {}
        expect(strengthIn(told), `player ${player}, act ${i}`).toEqual(strengthIn(day > plain.day ? asOffered(plain, { day, rung, was }) : plain))
        // The rung of a day goes through them one after the other, so each of them may stand there only once.
        expect((await knownOf(world.env.DB, idOf(`Player ${player}`), 0, world.clock.now)).evidence.map(({ stage }) => stage).sort()).toEqual(wanted.map(({ stage }) => stage).sort())
      }
    }
  })
  it('a board that was left from the next day of the player on, until he finishes it', async () => {
    const ada = await world.join('Ada'), { state, run } = halfway('5-5', 20), runs = async (zone?: number) => (await skillAt(ada, zone))?.runs ?? 0
    await synced(ada, { games: [gameOf('5-5', state)] })
    world.clock.now = Date.parse('2027-01-04T23:59:59Z')
    // In Seoul the next day has begun in the afternoon of this one.
    expect([await runs(), await runs(540)]).toEqual([0, 1])
    world.clock.now += 1000
    expect(await runs()).toBe(1)
    const done = play('5-5', { id: run.id })
    expect((await sendRun(ada, done.sent)).skill).toEqual(learn(emptySkill(), finishOf('5-5', done, world.clock.now)))
    expect(await skillAt(ada)).toMatchObject({ runs: 1, shown: 5 })
  })
  it('no board before which he is still sitting while midnight passes', async () => {
    const ada = await world.join('Ada'), first = Date.UTC(2026, 11, 26), rungs: number[] = [], runs = async () => (await skillAt(ada))!.runs
    // Every night he begins the board that he is offered at ten to twelve and thinks for a while. Only its clock goes on, and is sent. After midnight he finishes it.
    for (let night = 0; night < 10; night++) {
      const midnight = first + night * DAY
      world.clock.now = midnight - 600_000
      const rung = rungIn((await synced(ada)).skill), stage = `d-${today()}-${rung}`, { state, run } = halfway(stage, 25), { sent } = play(stage, { id: run.id, pace: 5000 }), game = gameOf(stage, state)
      await synced(ada, { games: [game] })
      world.clock.now = midnight + 30_000
      await synced(ada, { games: [{ ...game, elapsed: 700_000, base: 3 * night + 1 }] })
      world.clock.now = midnight + 600_000
      await synced(ada, { records: [record(stage, sent.elapsed, { first: world.clock.now })] })
      await sendRun(ada, sent)
      rungs.push(rung)
    }
    expect(rungs.at(-1)).toBeGreaterThan(4)
    // Some hours after the last move it is a board that he has left.
    const before = await runs(), at = first + 10 * DAY - 600_000
    world.clock.now = at + STILL - 1
    await synced(ada, { games: [gameOf('5-5', halfway('5-5', 25).state, { at })] })
    expect(await runs()).toBe(before)
    world.clock.now++
    expect(await runs()).toBe(before + 1)
  })
  it('no board that he has only looked at, had finished before, or played without a log', async () => {
    const ada = await world.join('Ada'), { run } = halfway('5-3', 30), endless = { ...run, log: Array.from({ length: 900 }, (_, i) => ({ ...run.log[i % 30]!, at: i })) }
    await synced(ada, { records: [record('5-2', 400_000, { first: world.clock.now })], games: [
      gameOf('5-1', halfway('5-1', 3).state), gameOf('5-2', halfway('5-2', 30).state), gameOf('5-4', 'aNoLog'), gameOf('5-6', '~'), gameOf('5-7', 'a~nonsense'),
      gameOf('5-3', joinRun('aLong', endless)), // so long that it would take too much time to read
    ] })
    world.clock.now += 3 * DAY
    expect(await skillAt(ada)).toMatchObject({ runs: 1 })
  })
  it('days as the player has them, by the zone of his clocks', async () => {
    const ada = await world.join('Ada')
    world.clock.now = Date.parse('2027-01-04T10:00:00Z')
    await sendRun(ada, play('1-1').sent)
    world.clock.now = Date.parse('2027-01-04T16:30:00Z')
    const { skill } = await sendRun(ada, { ...play('1-2').sent, zone: 540 })
    const seoul = await skillAt(ada, 540)
    expect(seoul).toEqual(skill)
    expect([seoul!.days, (await skillAt(ada))!.days, (await skillAt(ada, -480))!.days]).toEqual([2, 1, 1])
    expect((await synced(ada, { skill: true, zone: 540 })).skill).toEqual({ ...seoul, was: 1 }) // on the day before, his first one, he was shown the first rung
    for (const zone of ['x', '99999', '', '1.5']) expect((await (await ada.get(`/api/me?zone=${zone}`)).json() as { skill: Skill }).skill, zone).toEqual(await skillAt(ada))
    for (const zone of [900, -900, '540', 1.5, null]) expect(await codeOf(await ada.post('/api/sync', { since: 0, records: [], games: [], zone }))).toEqual([400, 'bad_request'])
  })
  it('a finish from a clock that is ahead for today, not for a day that has not come', async () => {
    const ada = await world.join('Ada'), now = Math.floor(world.clock.now / DAY)
    // Else the rung would stand still until that day.
    for (const [i, first] of [world.clock.now + 400 * DAY, Number.MAX_SAFE_INTEGER, 8.64e15].entries()) expect((await synced(ada, { records: [record(`1-${i + 1}`, 400_000, { first })] })).skill, String(first)).toMatchObject({ day: now, days: 1 })
    await synced(ada, { games: [gameOf('2-1', halfway('2-1', 30).state, { at: Number.MAX_SAFE_INTEGER })] })
    expect(await skillAt(ada)).toMatchObject({ runs: 3, day: now })
  })
  it('a run that waited for a network for the day on which it was played', async () => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')], now = world.clock.now
    for (const [i, days] of [3, 2, 1].entries()) for (const [at, first] of [[ada, now - days * DAY], [ben, 1000]] as const) {
      const stage = `1-${i + 1}`, { sent } = play(stage)
      await synced(at, { records: [record(stage, sent.elapsed, { first })] })
      await sendRun(at, sent)
    }
    // Three days with a board, and today, on which he was told his rung.
    expect(await skillAt(ada)).toMatchObject({ runs: 3, days: 4, day: Math.floor(now / DAY) })
    // Ben's clock stands in 1970. Then the time counts at which his runs came in.
    expect(await skillAt(ben)).toMatchObject({ runs: 3, days: 1, day: Math.floor(now / DAY) })
  })
  it('a board that was finished yesterday without a network as one of yesterday, whichever comes in first, its record or its run', async () => {
    const told: (Skill | null | undefined)[] = []
    for (const name of ['record first', 'run first']) {
      const at = await world.join(name), evening = Date.UTC(2027, 0, 3, 20)
      world.clock.now = evening - DAY
      for (const stage of ['1-1', '1-2', '2-1', '2-2']) { await sendRun(at, play(stage).sent); world.clock.now += 1000 }
      await synced(at, { games: [gameOf('9-9', 'aMove')] })
      world.clock.now = evening + 12 * HOUR
      // A run of this morning went out before the one of yesterday evening.
      await sendRun(at, play('2-3').sent)
      const { sent } = play('3-1'), finish = () => synced(at, { since: 1, records: [record('3-1', sent.elapsed, { first: evening })] })
      if (name === 'record first') { await finish(); told.push((await sendRun(at, sent)).skill) } else { await sendRun(at, sent); told.push((await finish()).skill) }
      expect(told.at(-1), name).toEqual(await skillAt(at))
      expect(told.at(-1), name).toMatchObject({ runs: 6, days: 3 })
    }
    expect(told[0]).toEqual(told[1])
  })
  it('every run by the par of today, whatever par was when it came in', async () => {
    const ada = await world.join('Ada')
    for (const stage of ['1-1', '2-4', '3-2', '5-5']) { await sendRun(ada, play(stage).sent); world.clock.now += DAY }
    const before = await skillAt(ada)
    world.db.raw.exec('UPDATE runs SET tempo = tempo / 2') // as if the calibration had doubled it since
    expect(await skillAt(ada)).toEqual(before)
  })
  it('only the last boards, so that it costs the same after years', async () => {
    const ada = await world.join('Ada'), { now } = world.clock, random = rng('years'), many = 3 * LAST
    const run = world.db.raw.prepare(`INSERT INTO runs VALUES (?, ?, ?, 25, ?, ?, ?, 0, 1, 1, 1, ?, ?, 9, 50, 1, ?, '', NULL, 0, NULL, NULL, NULL)`)
    const game = world.db.raw.prepare(`INSERT INTO games VALUES (?, ?, ?, 1000, ?, ?)`), finish = world.db.raw.prepare(`INSERT INTO records VALUES (?, ?, ?, 1000, 1, 1, 0, ?)`)
    const all: Evidence[] = [], { state } = halfway('d-2027-01-04-3', 20)
    for (let i = 0; i < many; i++) {
      const at = now - (many - i) * 8 * HOUR, hints = random() < 0.2 ? 1 : 0, elapsed = 400_000 + random.int(1_000_000), board = USUAL[2 + random.int(4)]!, stage = `d-${dateIn(0, at)}-${1 + i % 3}`
      run.run(`r${i}`, idOf('Ada'), stage, i, at, elapsed, board.effort, board.tier, JSON.stringify({ hints: hints ? 0.9 : 1, again: 1 }))
      finish.run(idOf('Ada'), stage, at, i)
      game.run(idOf('Ada'), stage, null, at, i)
      all.push({ ...board, stage, run: `r${i}`, at, day: dateIn(0, at), left: false, tempo: parTime(board.effort, board) / elapsed, hints, slips: 0, mode: 'classic', again: false })
    }
    for (let i = 0; i < 60; i++) game.run(idOf('Ada'), `9-${i}`, state, now, many + i)
    let rows: number[] = []
    const { DB } = world.env
    world.env.DB = { ...DB, batch: async list => { const results = await DB.batch(list); rows = results.map(one => one.results.length); return results as never } }
    expect(await skillAt(ada)).toEqual(skillOf(all.slice(-LAST)))
    expect(rows).toEqual([LAST, LAST, 40, 1]) // runs, records, of the sixty boards under way the last ones, and what he was told last
  })
})

describe('the rung of a day', () => {
  /** So long for each digit that the whole board takes him par, or this part of it. */
  const paceOf = (stage: string, tempo: number): number => { const { effort, givens } = boardOf(stage); return Math.round(parTime(effort) / tempo / givens.filter(digit => !digit).length) }
  const written = (name: string) => world.rows(`SELECT offer_from AS "from", offer_day AS day, offer_rung AS rung, offer_was AS was FROM players WHERE id = '${idOf(name)}'`)[0]
  interface Life { tempo?: number; from?: string; zone?: number; /** So far is his own clock ahead, ms. */ clock?: number }
  /** For so many days he finishes the board that he is offered, at eight in the evening. The clock then stands at eight in the morning. */
  async function live(at: Browser, days: number, { tempo = 1, from = '2026-12-21', zone = 0, clock = 0 }: Life = {}): Promise<{ rungs: number[]; all: Evidence[] }> {
    const rungs: number[] = [], all: Evidence[] = [], start = Date.parse(from) - zone * 60_000
    for (let day = 0; day < days; day++) {
      const now = world.clock.now = start + day * DAY + 20 * HOUR, rung = rungIn((await synced(at, { zone })).skill, zone), stage = `d-${today(zone)}-${rung}`, done = play(stage, { pace: paceOf(stage, tempo) })
      await synced(at, { since: 1, zone, records: [record(stage, done.sent.elapsed, { first: now + clock })] })
      await sendRun(at, { ...done.sent, zone })
      rungs.push(rung)
      all.push(finishOf(stage, done, now))
    }
    world.clock.now = start + days * DAY + 8 * HOUR
    return { rungs, all }
  }

  it('is the one that he was told first on it, whatever he finishes then, and nobody pays for its board', async () => {
    let moved = 0
    for (const tempo of [0.6, 0.8, 1, 1.3]) for (const [days, other] of [[3, '6-5'], [5, '4-3'], [6, '4-3']] as const) {
      const name = `tempo ${tempo}, ${days} days, ${other}`, ada = await world.join(name), { all } = await live(ada, days, { tempo }), { state, run } = halfway(other, 25)
      world.clock.now -= 11 * HOUR // yesterday, an hour after the board of that day
      await synced(ada, { games: [gameOf(other, state)] })
      world.clock.now += 11 * HOUR
      const rung = rungIn((await synced(ada)).skill), stage = `d-${today()}-${rung}`
      // Over breakfast he finishes the board that he had left. It speaks against him no more, and by his boards alone another rung would fit.
      const done = play(other, { id: run.id, pace: paceOf(other, tempo) }), { skill } = await sendRun(ada, done.sent)
      moved += Number(rungIn(skillOf([...all, finishOf(other, done, world.clock.now)])) !== rung)
      await synced(ada, { records: [record(other, done.sent.elapsed, { first: world.clock.now })], games: [gameOf(other, null, { base: 1 })] })
      expect([rungIn(skill), rungIn(await skillAt(ada)), rungIn((await synced(await world.join(name))).skill)], name).toEqual([rung, rung, rung])
      const { score, best } = await sendRun(ada, play(stage, { pace: paceOf(stage, tempo) }).sent)
      expect([score.fit, best], name).toEqual([1, true])
      // On the next day a run comes in before the first sync. Its answer already says what that sync will settle.
      world.clock.now += 17 * HOUR
      const early = rungIn((await sendRun(ada, play('8-8').sent)).skill)
      expect(rungIn((await synced(ada)).skill), name).toBe(early)
    }
    expect(moved).toBeGreaterThan(5)
  })
  it('is written down with the first sync of his day, asked for or not, and with nothing else', async () => {
    const ada = await world.join('Ada'), now = Math.floor(world.clock.now / DAY), nothing = { from: 0, day: 0, rung: 1, was: 1 }
    await sendRun(ada, play('1-1').sent)
    await skillAt(ada)
    // A run that has waited for a network may come in before the records that belong to it.
    expect(written('Ada')).toEqual(nothing)
    expect(await synced(ada, { since: 1 })).toHaveProperty('skill')
    expect(written('Ada')).toEqual({ ...nothing, day: now })
    expect(await synced(ada, { since: 1, games: [gameOf('1-2', 'aMove')] })).not.toHaveProperty('skill')
    // In Seoul the next day begins at 15:00 UTC. As long as it is not settled, the skill speaks of the last day on which he played.
    world.clock.now += 4 * HOUR
    expect(await synced(ada, { since: 1 })).not.toHaveProperty('skill')
    expect(await skillAt(ada, 540)).toMatchObject({ day: now, days: 1 })
    expect((await synced(ada, { since: 1, zone: 540 })).skill).toMatchObject({ day: now + 1, days: 2, was: 1 })
    expect(written('Ada')).toMatchObject({ day: now + 1, was: 1 })
  })
  it('waits for the rest when a request is full: a guest with many boards signs in', async () => {
    const ada = await world.join('Ada'), stages = [...Array.from({ length: 144 }, (_, i) => stageId(1 + Math.floor(i / 12), 1 + i % 12)), ...RUNGS.flatMap(({ rung }) => Array.from({ length: 8 }, (_, day) => `d-${dateAt(day)}-${rung}`))]
    // The first 200 of his boards needed help, the forty after them did not.
    const all = stages.map((stage, i) => record(stage, parTime(factsOf(stage)!.effort), { first: world.clock.now - (241 - i) * 12 * HOUR, clean: i >= 200, hints: i < 200 ? 5 : 0 }))
    const first = await synced(ada, { records: all.slice(0, 200), skill: true })
    expect([rungIn(first.skill), written('Ada')!.day]).toEqual([1, 0])
    const { skill } = await synced(ada, { since: 1, records: all.slice(200) })
    expect(rungIn(skill)).toBeGreaterThan(3)
    expect(written('Ada')).toMatchObject({ day: Math.floor(world.clock.now / DAY), rung: rungIn(skill) })
    // The same with boards that he has begun, for one request takes 64 of them.
    const ben = await world.join('Ben'), games = Array.from({ length: 64 }, (_, i) => gameOf(stages[i]!, 'aMove'))
    await synced(ben, { games })
    expect(written('Ben')!.day).toBe(0)
    await synced(ben, { since: 1, games: games.slice(1).map((game, i) => ({ ...game, stage: stages[70 + i]! })) })
    expect(written('Ben')!.day).toBeGreaterThan(0)
  })
  it('is the same for two devices that ask at the same moment, although one of them knows more', async () => {
    const [phone, desk] = [await world.join('Ada'), await world.join('Ada')], { DB } = world.env, alone = await world.join('Ben')
    for (const at of [phone, alone]) await live(at, 5)
    // While the phone is asking, the desk brings two boards of yesterday evening for which he needed much help, and is told his rung first.
    const records = ['7-1', '7-2'].map(stage => record(stage, 900_000, { first: world.clock.now - 9 * HOUR, clean: false, hints: 7 }))
    let there: Skill | null | undefined
    world.env.DB = { ...DB, async batch(list) { const results = await DB.batch(list); if (list.length === 4) { world.env.DB = DB; there = (await synced(desk, { records })).skill } return results as never } }
    const here = (await synced(phone)).skill, more = rungIn((await synced(alone)).skill)
    expect(rungIn(there)).toBeLessThan(more) // which the phone would have said, by what it had read
    expect([rungIn(here), written('Ada')!.rung]).toEqual([rungIn(there), rungIn(there)])
  })
  it('stands until he plays: whoever only looks at the game is offered the same every day', async () => {
    for (const [tempo, days] of [[1, 5], [1.3, 3], [0.7, 6]] as const) {
      const at = await world.join(`${tempo}`)
      await live(at, days, { tempo })
      const { day, rung, was, days: played } = (await synced(at)).skill!
      for (let i = 1; i <= 6; i++) {
        world.clock.now += DAY
        const { skill } = await synced(at)
        expect(rungIn(skill), `${tempo}`).toBe(rung)
        expect(skill, `${tempo}`).toMatchObject({ day: day + i, rung, was, days: played })
      }
    }
  })
  it.each([-30, -24, -21, 5])('moves on with every day on which he plays, also when his clock is %i hours ahead', async hours => {
    const { rungs } = await live(await world.join('Ada'), 8, { tempo: 1.2 })
    expect(new Set(rungs).size).toBeGreaterThan(5)
    // With the first three his boards are, by their own date, never of the day on which he was told the rung.
    expect((await live(await world.join('Ben'), 8, { tempo: 1.2, clock: hours * HOUR })).rungs).toEqual(rungs)
  })
  it('goes on from the one that he was told last, on both sides alike, by one step', async () => {
    const random = rng('d')
    let days = 0, steps = 0, finished = 0, jumps = 0
    for (let player = 0; player < 4; player++) {
      const at = await world.join(`Player ${player}`), luck = 0.35 + 0.15 * player, left: [stage: string, id: string][] = [], stages = random.shuffle(Array.from({ length: 144 }, (_, i) => stageId(1 + Math.floor(i / 12), 1 + i % 12)))
      // What his browser holds: the last skill that it was told, and the board that he has left since.
      let held: Skill | null = null, before = 1
      for (let day = 0; day < 20; day++) {
        world.clock.now = Date.UTC(2026, 11, 21 + day, 8)
        const expected = rungIn(held), { skill } = await synced(at), rung = rungIn(skill)
        // So his first look of the morning and the answer of the server agree, whatever he has left or finished on the day before. Only
        // when the boards say three rungs more he follows them: here because he has finished board after board that he had left.
        if (rung > expected) { jumps++; expect(rung, `player ${player}, day ${day}`).toBeGreaterThan(expected + 2) } else expect(rung, `player ${player}, day ${day}`).toBe(expected)
        if (day > 1 && rung === expected) expect(Math.abs(rung - before), `player ${player}, day ${day}`).toBeLessThanOrEqual(2)
        days++; steps += Number(rung !== before); before = rung; held = skill ?? null
        for (let i = random.int(3); i >= 0; i--) {
          world.clock.now += HOUR
          const [stage, id] = left.length && random() < 0.6 ? left.pop()! : [stages.pop()!, undefined], hints = random() < luck ? 0 : 2
          held = (await sendRun(at, play(stage, { pace: 2000 + random.int(4000), hints, ...(id && { id }) }).sent)).skill!
          await synced(at, { since: 1, games: [gameOf(stage, null, { base: 9999 })] })
          finished += Number(id !== undefined)
        }
        if (random() < 0.5) continue
        world.clock.now += HOUR
        const stage = stages.pop()!, { state, run } = halfway(stage, 25), { now } = world.clock
        await synced(at, { since: 1, games: [gameOf(stage, state)] })
        left.push([stage, run.id])
        held = learn(held!, fromGame({ stage, state, at: now }, factsOf(stage)!, { today: dateIn(0, now + DAY), day: today() })!)
      }
    }
    expect(steps).toBeGreaterThan(15)
    expect(finished).toBeGreaterThan(15)
    expect(jumps / days).toBeLessThan(0.06)
  })
  it.each<[string, (now: number) => { records?: ReturnType<typeof record>[]; games?: (ReturnType<typeof gameOf> & { state: string })[] }]>([
    ['finishes with nine hints', now => ({ records: Array.from({ length: 70 }, (_, i) => record(`d-${dateAt(i % 14)}-${2 + Math.floor(i / 14)}`, 900_000, { first: now - (14 - i % 14) * DAY + 9 * HOUR + i, clean: false, hints: 9 })) })],
    ['boards that he has left', now => ({ games: Array.from({ length: 40 }, (_, i) => { const stage = stageId(1 + Math.floor(i / 12), 1 + i % 12), { state } = halfway(stage, 30); return { ...gameOf(stage, state, { at: now - (14 - i % 14) * DAY + 9 * HOUR + i }), state } }) })],
  ])('does not fall because of a request with made-up %s, today or tomorrow, whether he asks for his skill or not', async (_name, make) => {
    const [ada, ben] = [await world.join('Ada'), await world.join('Ben')]
    for (const [name, at] of [['Ada', ada], ['Ben', ben]] as const) {
      const { all } = await live(at, 14, { tempo: 1.1 })
      expect(rungIn((await synced(at)).skill), name).toBe(12)
      world.clock.now += 4 * HOUR
      const lies = make(world.clock.now), until = { today: today(), day: dateAt(0) }
      // Each of them stands behind the honest board of its day. By all of them together he would be sent far down at once.
      const said = [...lies.records?.map(one => fromRecord(one, factsOf(one.stage)!, dateIn(0, one.first))) ?? [], ...lies.games?.map(one => fromGame(one, factsOf(one.stage)!, { ...until, day: dateIn(0, one.at) })!) ?? []]
      expect(rungIn(skillOf([...all, ...said])), name).toBeLessThanOrEqual(3)
      expect(rungIn((await synced(at, { ...lies, skill: true })).skill), name).toBe(12)
      world.clock.now += 20 * HOUR
      if (at === ada) expect(rungIn((await synced(at)).skill), name).toBeGreaterThanOrEqual(10)
      expect((await sendRun(at, play(`d-${today()}-2`, { pace: 1500 }).sent)).score.fit, name).toBe(0.64)
    }
  })
  it('follows his boards at once when they say much more: a strong guest signs in to a young account', async () => {
    const [desk, phone] = [await world.join('Ada'), await world.join('Ada')], { rungs } = await live(desk, 2, { from: '2027-01-02' })
    expect(rungs).toEqual([1, 2])
    const morning = rungIn((await synced(desk)).skill), { now } = world.clock
    expect(morning).toBeLessThanOrEqual(4)
    const records = Array.from({ length: 36 }, (_, i) => { const stage = stageId(1 + Math.floor(i / 4), 1 + i % 4); return record(stage, parTime(factsOf(stage)!.effort) * 0.8, { first: now - (40 - i) * 12 * HOUR, hints: 0 }) })
    expect(rungIn((await synced(phone, { records })).skill)).toBe(morning) // what he was told this morning stays
    world.clock.now += DAY
    expect(rungIn((await synced(phone)).skill)).toBeGreaterThanOrEqual(9)
    expect(written('Ada')!.from).toBe(numberOf(today())) // he has not played since yesterday, but this is another offer
  })
  it('of a day that has begun in the east already waits there, for whoever flies to the west', async () => {
    const ada = await world.join('Ada'), SEOUL = 540, { rungs } = await live(ada, 5, { zone: SEOUL }), yesterday = rungs.at(-1)!
    // In Seoul it is eight in the morning, in London still the evening of the day before.
    const { skill } = await synced(ada, { zone: SEOUL }), next = rungIn(skill, SEOUL), date = [today(SEOUL), today()]
    expect(date).toEqual(['2026-12-26', '2026-12-25'])
    expect(next).toBeGreaterThan(yesterday)
    expect(rungIn((await synced(ada)).skill)).toBe(yesterday)
    const { score } = await sendRun(ada, play(`d-${date[1]}-${yesterday}`, { pace: 3000 }).sent)
    expect(score.fit).toBe(1)
    world.clock.now += 3 * HOUR
    expect([today(), rungIn((await synced(ada)).skill)]).toEqual([date[0], next])
  })
  it('of a day on which he has only looked at the game waits there as well, although his boards say another one by now', async () => {
    const ben = await world.join('Ben'), SEOUL = 540, tempo = 0.7, { all } = await live(ben, 4, { tempo, zone: SEOUL }), { state, run } = halfway('6-5', 25), morning = world.clock.now
    world.clock.now = morning - 11 * HOUR
    await synced(ben, { zone: SEOUL, games: [gameOf('6-5', state)] })
    world.clock.now = morning
    await synced(ben, { zone: SEOUL })
    // He finishes a board that he had left. By his boards alone he would have been one rung further all the time.
    const done = play('6-5', { id: run.id, pace: paceOf('6-5', tempo) })
    await sendRun(ben, { ...done.sent, zone: SEOUL })
    await synced(ben, { zone: SEOUL, records: [record('6-5', done.sent.elapsed, { first: morning })], games: [gameOf('6-5', null, { base: 1 })] })
    world.clock.now += DAY
    const { day, rung, was } = (await synced(ben, { zone: SEOUL })).skill!
    expect(rungIn(skillOf([...all, { ...finishOf('6-5', done, morning), day: dateIn(SEOUL, morning) }]), SEOUL)).toBe(rung + 1)
    // The offer stands on the next day. In London it is still the day before.
    world.clock.now += DAY
    expect((await synced(ben, { zone: SEOUL })).skill).toMatchObject({ day: day + 1, rung, was })
    expect((await synced(ben)).skill).toMatchObject({ day, rung, was })
  })
  it('of a day without a network was the same on both devices, although one of them has settled the next day without knowing of its board', async () => {
    const [phone, desk] = [await world.join('Ada'), await world.join('Ada')]
    await live(phone, 5)
    const { rung, was } = (await synced(phone)).skill!, stage = `d-${today()}-${rung}`, { sent } = play(stage), evening = world.clock.now + 12 * HOUR
    expect(rung).not.toBe(was)
    world.clock.now += DAY
    expect((await synced(desk)).skill).toMatchObject({ rung, was })
    await synced(phone, { records: [record(stage, sent.elapsed, { first: evening })] })
    expect((await sendRun(phone, sent)).score.fit).toBe(1)
  })
  it('changes nothing in what the next board teaches: the day has begun with it, as with a run', () => {
    const random = rng('begins')
    let downs = 0
    for (let player = 0; player < 60; player++) {
      const luck = random(), next = (skill: Skill, day: number): Evidence => { const { rung } = fitRung(skill, { today: dateAt(day) }); return { ...USUAL[rung - 1]!, stage: `b${day}`, run: `r${day}`, at: day, day: dateAt(day), left: false, tempo: 0.5 + random(), hints: random() < luck ? 0 : 1, slips: 0, mode: 'classic', again: false } }
      let skill = emptySkill()
      for (let day = 0; day < 14; day++) {
        const run = next(skill, day), { rung } = fitRung(skill, { today: dateAt(day) }), told = asOffered(skill, { day: numberOf(dateAt(day)), rung, was: skill.rung })
        const { odds, pace, habit, doubt, ...plain } = learn(skill, run), after = learn(told, run)
        if (day) expect(after, `player ${player}, day ${day}`).toMatchObject(plain)
        // What was known has faded in the same way. It is rounded once more, and that is all: the odds are parts of 100,000.
        if (day) for (const [mine, theirs, most] of [[after.odds, odds, 500], [after.pace, pace, 2], [after.habit, habit, 2], [[after.doubt], [doubt], 20]] as const) mine.forEach((one, i) => expect(Math.abs(one - theirs[i]!), `player ${player}, day ${day}`).toBeLessThanOrEqual(most))
        downs += Number(rung < skill.rung)
        skill = learn(skill, run)
      }
    }
    expect(downs).toBeGreaterThan(20)
  })
  it('is the first one on his very first day, and tomorrow he goes on from the second, to which good boards have lifted him', async () => {
    const ada = await world.join('Ada')
    world.clock.now = Date.UTC(2027, 0, 3, 18)
    expect((await synced(ada)).skill).toBeNull()
    for (const stage of ['1-1', '1-2', '1-3', '2-1', '2-2', '2-3']) { await sendRun(ada, play(stage, { pace: paceOf(stage, 2) }).sent); world.clock.now += 1000 }
    const evening = await skillAt(ada), tomorrow = { today: dateIn(0, world.clock.now + DAY) }
    expect([written('Ada')!.rung, evening!.rung, evening!.was, evening!.days]).toEqual([1, 2, 1, 1])
    world.clock.now += 12 * HOUR
    const { skill } = await synced(ada)
    expect(skill!.rung).toBe(fitRung(evening!, tomorrow).rung)
    expect(skill!.rung).toBeGreaterThan(2)
    expect(skill).toMatchObject({ was: 1, days: 2 })
  })
})

describe('a board of a day', () => {
  const runs = (many: number, rung: number, more: Partial<Evidence> = {}): Evidence[] => Array.from({ length: many }, (_, i) =>
    ({ ...USUAL[rung - 1]!, stage: `b${rung}-${i}`, run: `r${rung}-${i}`, at: Date.UTC(2027, 0, 1 + i), day: dateAt(11 + i), left: false, tempo: 1, hints: 0, slips: 0, mode: 'classic', again: false, ...more }))
  /** Somebody whose rung goes up day by day, asked on the day after his last board. */
  const climbing = (days: number): Skill => { let skill = emptySkill(); for (const one of runs(days, 1)) { const { rung } = fitRung(skill, { today: one.day! }); skill = learn(skill, { ...one, ...USUAL[rung - 1]! }) } return skill }
  const on = (date: string, rung: number) => ({ date, rung })

  it('fits everybody as long as nobody knows him', () => {
    for (const skill of [null, emptySkill(), climbing(4)]) for (const { rung } of RUNGS) expect(fitOf(skill, on('2027-01-05', rung), '2027-01-05')).toBe(1)
  })
  it('counts less on the rungs below his own, and a little more above it', () => {
    // During a day with a run the rung stays, so here it can be set.
    const day = dateAt(22), fits = (rung: number) => RUNGS.map(board => fitOf({ ...climbing(12), rung, was: rung }, on(day, board.rung), day))
    expect(climbing(12).day).toBe(Date.parse(day) / DAY)
    expect(fits(1)).toEqual([1, 1.12, ...Array<number>(10).fill(1.25)])
    expect(fits(6)).toEqual([0.64, 0.64, 0.64, 0.64, 0.8, 1, 1.12, 1.25, 1.25, 1.25, 1.25, 1.25])
    // The larger boards ask for little more than the eighth rung, and the ninth for more than they do.
    expect(fits(8)).toEqual([...Array<number>(6).fill(0.64), 0.8, 1, 1.12, 1.05, 1.06, 1.08])
    expect(fits(9)).toEqual([...Array<number>(7).fill(0.64), 0.8, 1, 1, 1, 1])
    // But the ninth takes less time than they do, so to them it is a rung below.
    expect(fits(12)).toEqual([...Array<number>(8).fill(0.64), 0.8, 0.64, 0.8, 1])
  })
  it('of yesterday fits as well when it is on the rung of yesterday, and one of today does not', () => {
    const skill = climbing(6), [yesterday, day] = [dateAt(16), dateAt(17)], { rung: now } = fitRung(skill, { today: day })
    expect(now).toBeGreaterThan(skill.rung)
    expect([fitOf(skill, on(yesterday, skill.rung), day), fitOf(skill, on(yesterday, now), day), fitOf(skill, on(day, skill.rung), day)]).toEqual([1, 1, expect.any(Number)])
    expect(fitOf(skill, on(day, skill.rung), day)).toBeLessThan(1)
    // The same after another board on the new day.
    const later = learn(skill, { ...runs(1, 1)[0]!, ...USUAL[now - 1]!, run: 'x', at: Date.UTC(2027, 0, 7), day })
    expect([later.was, later.rung]).toEqual([skill.rung, now])
    expect([fitOf(later, on(yesterday, skill.rung), day), fitOf(later, on(day, now), day)]).toEqual([1, 1])
    expect(fitOf(later, on(day, skill.rung), day)).toBeLessThan(1)
  })
  it('of yesterday goes by the rung that is nearer to it, and what lies between them fits as well', () => {
    const [yesterday, day] = [dateAt(21), dateAt(22)], fits = (was: number, rung: number) => RUNGS.slice(0, 9).map(board => fitOf({ ...climbing(12), rung, was }, on(yesterday, board.rung), day))
    expect(fits(4, 6)).toEqual([0.64, 0.64, 0.8, 1, 1, 1, 1.12, 1.25, 1.25])
    expect(fits(6, 5)).toEqual([0.64, 0.64, 0.64, 0.8, 1, 1, 1.12, 1.25, 1.25])
    expect(fits(6, 6)).toEqual([0.64, 0.64, 0.64, 0.64, 0.8, 1, 1.12, 1.25, 1.25])
  })
  it('on the first day fits on the first rung, where he was sent, although good boards lift him at once', () => {
    const [day, next] = [dateAt(11), dateAt(12)], skill = [...runs(3, 1, { tempo: 2, day }), ...runs(3, 2, { tempo: 2, day })].reduce(learn, emptySkill()), { rung: own } = fitRung(skill, { today: next })
    expect([fitRung(skill, { today: day }).rung, own]).toEqual([2, 3])
    expect([1, 2, 3].map(rung => fitOf(skill, on(day, rung), day))).toEqual([1, 1, 1.12])
    // And so it does on the next day, before he has played on it and after that. Whoever took a harder one does not pay for it either.
    const later = learn(skill, { ...runs(1, 1)[0]!, ...USUAL[own - 1]!, run: 'x', at: Date.UTC(2027, 0, 2), day: next })
    for (const one of [skill, later]) expect([1, 2, 3, 4, 5].map(rung => fitOf(one, on(day, rung), next))).toEqual([1, 1, 1, 1.12, 1.25])
    expect(fitOf(skill, on(next, 1), next)).toBe(0.64)
    // Nothing of that for somebody who comes back after a long time and plays on his second day again. He was shown the eighth rung.
    const back = { ...skill, rung: 8, was: 9, shown: 8 }
    expect([fitOf(back, on(day, 7), next), fitOf(back, on(day, 8), next)]).toEqual([0.8, 1])
  })

  it('is worth 1,000 times what the run was and how well it fitted, and so it stands in the ranking of its day', async () => {
    const ada = await world.join('Ada')
    for (let i = 0; i < 9; i++) { await sendRun(ada, play(`d-${today()}-1`, { pace: 3000 }).sent); world.clock.now += DAY }
    const before = (await skillAt(ada))!, own = fitRung(before, { today: today() }).rung, date = today()
    expect(own).toBeGreaterThan(1)
    // The record of this finish is here first, and the board was left for a while: that is this very run, and no word about him before it.
    const { sent, facts } = play(`d-${date}-1`, { slips: 1 }), stage = sent.stage
    await synced(ada, { records: [record(stage, sent.elapsed, { first: world.clock.now })] })
    const { score, rank } = await sendRun(ada, sent), fit = fitOf(before, on(date, 1), date)
    expect(fit).toBeLessThan(1)
    expect(score).toEqual(scoreOf({ ...facts, fit }))
    expect([score.board, score.fit]).toEqual([DAY_WORTH, fit])
    expect(rank).toEqual({ before: null, after: 1, of: 1 })
    const { rows } = await (await ada.get('/api/ranking?span=day')).json() as Ranking
    expect(rows).toMatchObject([{ score: score.total, rung: 1, me: true }])
    // In the campaign nothing of all that.
    expect((await sendRun(ada, play('9-9').sent)).score).toMatchObject({ fit: 1, board: expect.any(Number) })
    expect((await sendRun(ada, play('9-8').sent)).score.board).not.toBe(DAY_WORTH)
  })
  it('that a newcomer has begun on his first day costs him nothing when he finishes it after midnight or in the morning', async () => {
    let lifted = 0, all = 0
    for (const [boards, pace] of [[5, 6000], [6, 4000], [8, 3000]] as const) for (const hours of [0, 7]) for (const first of ['the run', 'the sync', 'the board of today']) {
      const name = `${boards} boards, ${hours} hours, ${first}`, at = await world.join(name), evening = Date.UTC(2027, 0, 4, 21)
      world.clock.now = evening
      await synced(at)
      for (let i = 0; i < boards; i++) { await sendRun(at, play(stageId(1 + Math.floor(i / 4), 1 + i % 4), { pace }).sent); world.clock.now += 600_000 }
      // By these boards the third or fourth rung would fit him tomorrow. But today he is shown the first one.
      all++; lifted += Number(fitRung((await skillAt(at))!, { today: '2027-01-05' }).rung > 2)
      const { state, run } = halfway('d-2027-01-04-1', 20)
      await synced(at, { games: [gameOf('d-2027-01-04-1', state)] })
      world.clock.now = evening + (3 + hours) * HOUR + 300_000
      if (first !== 'the run') await synced(at)
      if (first === 'the board of today') await sendRun(at, play(`d-2027-01-05-${rungIn(await skillAt(at))}`).sent)
      const { score, late, best } = await sendRun(at, play('d-2027-01-04-1', { id: run.id }).sent)
      expect([score.fit, late, best], name).toEqual([1, undefined, true])
    }
    expect(lifted).toBe(all)
  })
  it('that was finished without a network is measured by the rung of its own day, however late it comes in', async () => {
    const ada = await world.join('Ada'), waiting: { stage: string; sent: ReturnType<typeof play>['sent']; first: number }[] = []
    let held: Skill | null = null, first = 0
    for (let day = 0; day < 8; day++) {
      world.clock.now = first = Date.UTC(2026, 11, 28 + day, 9)
      if (day < 4) held = (await synced(ada)).skill!
      // From the fourth day on his browser goes on by itself, from the last skill that it was told.
      const rung = rungIn(held), stage = `d-${today()}-${rung}`, done = play(stage, { pace: 3500 })
      if (day < 4) held = (await sendRun(ada, done.sent)).skill!
      else { waiting.push({ stage, sent: done.sent, first }); held = learn(held!, finishOf(stage, done, first)) }
    }
    world.clock.now += DAY
    expect(new Set(waiting.map(({ stage }) => stage.slice(13))).size).toBeGreaterThan(2)
    await synced(ada, { records: waiting.map(({ stage, sent, first }) => record(stage, sent.elapsed, { first })) })
    // The last one is still in time for the ranking of its day.
    for (const { stage, sent } of rng('any order').shuffle(waiting)) { const { score, late } = await sendRun(ada, sent); expect([score.fit, late], stage).toEqual([1, stage.startsWith('d-2027-01-04') ? undefined : true]) }
  })
  it('is never one of his first five that costs him something, also when it comes in after all the others', async () => {
    const ada = await world.join('Ada'), from = Date.UTC(2026, 11, 29, 9), played = ['1-1', '2-1', '3-1', 'd-2027-01-01-1', '4-1', '5-1', 'd-2027-01-04-1'].map((stage, day) => ({ ...play(stage, { pace: 3000 }).sent, first: from + day * DAY }))
    world.clock.now = from + 7 * DAY - HOUR
    await synced(ada, { records: played.map(({ stage, elapsed, first }) => record(stage, elapsed, { first })) })
    const fits = []
    for (const { first: _, ...sent } of played.toReversed()) fits.unshift((await sendRun(ada, sent)).score.fit)
    // The easy board of the fourth day was his fourth one. That of the last day was the seventh.
    expect(fits).toEqual([1, 1, 1, 1, 1, 1, 0.64])
  })
  it.each(['a run of his', 'only the record of a guest'])('that he plays once more is measured by the rung of today, also when %s tells of the first time', async first => {
    const ada = await world.join('Ada')
    for (let day = 0; day < 9; day++) { world.clock.now = Date.UTC(2026, 11, 26 + day, 9); await synced(ada); await sendRun(ada, play(`${1 + Math.floor(day / 2)}-${1 + day % 2}`, { pace: 6000 }).sent) }
    world.clock.now += DAY
    // He takes the board one rung above his own, and on the next day that is his own.
    const rung = rungIn((await synced(ada)).skill) + 1, stage = `d-${today()}-${rung}`, { sent } = play(stage, { pace: 3000 })
    if (first === 'a run of his') expect((await sendRun(ada, sent)).score.fit).toBe(1.12)
    await synced(ada, { records: [record(stage, sent.elapsed, { first: world.clock.now })] })
    world.clock.now += DAY
    expect(rungIn((await synced(ada)).skill)).toBe(rung)
    expect((await sendRun(ada, play(stage, { pace: 2500 }).sent)).score).toMatchObject({ again: 0.7, fit: 1 })
  })
  it('that he gets by the skill which he was told always fits, whatever happens on the way', async () => {
    const random = rng('offers')
    let days = 0, moves = 0, waited = 0, takenUp = 0
    for (let player = 0; player < 9; player++) {
      // In London it is nine in the morning, in Seoul one, when in UTC it is still the day before, and in California two.
      const [hour, zone, local] = ([[9, 0, 9], [-8, 540, 1], [10, -480, 2]] as const)[player % 3]!
      world.clock.now = Date.UTC(2027, 0, 4, hour)
      const at = await world.join(`Player ${player}`), luck = 0.3 + 0.6 * random()
      let since = 0, before = 1, campaign = 0, waiting: (() => Promise<void>)[] = []
      const other = () => stageId(1 + campaign % 12, 1 + Math.floor(campaign++ / 12)), left: [stage: string, id: string][] = []
      /** He begins a board and leaves it. */
      const leave = async (stage: string) => { const { state, run: { id } } = halfway(stage, 25); await synced(at, { since, zone, games: [gameOf(stage, state)] }); left.push([stage, id]) }
      for (let day = 0; day < 18; day++) {
        world.clock.now += DAY
        for (const send of random.shuffle(waiting.splice(0))) await send()
        const first = await synced(at, { since, zone, skill: true })
        ;({ cursor: since } = first)
        const date = today(zone), rung = rungIn(first.skill, zone), stage = `d-${date}-${rung}`
        moves += Number(rung !== before); before = rung
        // Now and then something else comes first: another board, or one that he had left. It moves nothing today.
        for (let i = random.int(3); i > 0; i--) {
          const [earlier, id] = random() < 0.6 && left.pop() || [], { score, late, skill } = await sendRun(at, { ...play(earlier ?? other(), { pace: 3000, hints: random.int(2), ...(id && { id }) }).sent, zone })
          if (day) expect(rungIn(skill, zone), `player ${player}, day ${day}, after ${earlier}`).toBe(rung)
          // The board of yesterday was offered to him as well.
          if (earlier?.startsWith('d-') && !late) expect(score.fit, `player ${player}, day ${day}, ${earlier}`).toBe(1)
          takenUp += Number(earlier !== undefined)
        }
        if (random() < 0.3) await leave(other())
        if (random() < 0.2) { await leave(stage); continue }
        const { sent } = play(stage, { pace: 1500 + random.int(5000), hints: random() < luck ? 0 : 2 }), finished = world.clock.now + 2 * HOUR, midnight = (25 - local) * HOUR
        async function send(): Promise<void> {
          const { score, late } = await sendRun(at, { ...sent, zone })
          expect([score.fit, late], `player ${player}, day ${day}, rung ${rung}`).toEqual([1, undefined])
          days++
        }
        // Some boards are finished after midnight, and some without a network: record and run come in the next morning, in any order.
        const luckOfDay = random()
        if (luckOfDay < 0.2) { world.clock.now += midnight; await send(); world.clock.now -= midnight }
        else if (luckOfDay < 0.4) { waited++; waiting = [send, async () => { await synced(at, { since, zone, records: [record(stage, sent.elapsed, { first: finished, clean: false })] }) }] }
        else await send()
      }
    }
    expect(days).toBeGreaterThan(100)
    expect(moves).toBeGreaterThan(20)
    expect(waited).toBeGreaterThan(15)
    expect(takenUp).toBeGreaterThan(30)
  })
})
