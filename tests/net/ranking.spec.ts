import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { stageOf } from '../../src/data/boards.ts'
import { decode } from '../../src/engine/codec.ts'
import { solverFor } from '../../src/engine/solver.ts'
import { newRun, packRun } from '../../src/game/run.ts'
import { scoreOf, type Mode } from '../../src/game/score.ts'
import { emptySkill, type Skill } from '../../src/game/skill.ts'
import { zoneHere } from '../../src/net/api.ts'
import { createRankingApi, FRESH, onSkill, type Ranking, type RankRow, type SkillEar } from '../../src/net/ranking.ts'
import { sampleCard, sampleRanking } from '../../src/ui/ranking/sample.ts'
import { rankingRoutes } from '../../worker/src/ranking.ts'
import { readTape, strengthOf } from '../../worker/src/ranking-wire.ts'
import { cookieFor } from '../../worker/src/session.ts'
import { ADA, GRACE } from '../../worker/test/fake-library.ts'
import { judgeFile, openWorld, ORIGIN, playerOf } from '../../worker/test/world.ts'

const score = { total: 2240, board: 2000, tempo: 1.12, slips: 1, mode: 1, hints: 1, bare: 1, again: 1, fit: 1 }
const run = { stage: '3-6', elapsed: 841_000, run: '1x.y', player: 'p1' }
/** An api whose server always answers this. `seen` holds what was asked. */
function answering(status: number, body: unknown, seen: [string, RequestInit][] = [], now?: () => number, hear?: SkillEar) {
  return createRankingApi(async (url, init) => { seen.push([String(url), init!]); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) }, now, hear)
}

describe('an answer of the ranking', () => {
  it.each(['all', 'week', 'day'] as const)('comes back as it was sent (%s)', async span => {
    const sent = sampleRanking(span)
    expect(await answering(200, sent).ranking(span, '2026-12-27')).toEqual({ ok: true, value: sent })
  })
  it('gives a card with the twelve best runs', async () => {
    const card = sampleCard('p3')!
    expect(card.best).toHaveLength(12)
    expect(await answering(200, card).player('p3')).toEqual({ ok: true, value: card })
  })
  it('fills in what a server may leave out, and drops what it does not know', async () => {
    const row = { id: 'a', name: 'Ada', rank: 1, score: 10 }, answer = await answering(200, { span: 'all', of: 1, rows: [{ ...row, email: 'x' }] }).ranking('all', '')
    expect(answer).toEqual({ ok: true, value: { span: 'all', of: 1, until: null, mine: { shown: true, name: null }, rows: [{ ...row, me: false, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape: '', now: null, last: 0 } satisfies RankRow] } satisfies Ranking })
  })
  it('says which rung somebody has played on a day, where the server knows it', async () => {
    const row = { id: 'a', name: 'Ada', rank: 1, score: 10 }, answer = await answering(200, { span: 'day', of: 3, rows: [{ ...row, rung: 7 }, row, { ...row, rung: 'x' }] }).ranking('day', '2026-12-27')
    expect(answer.ok && answer.value.rows.map(({ rung }) => rung)).toEqual([7, undefined, undefined])
  })
  it('keeps the share of a board that is being played between nothing and full, and knows when it is not known', async () => {
    const rows = [0.4, 7, -1, null, 'x'].map((share, i) => ({ id: String(i), name: '', rank: i, score: 0, now: { stage: '1-1', share } }))
    const answer = await answering(200, { span: 'all', of: 5, rows }).ranking('all', '')
    expect(answer.ok && answer.value.rows.map(row => row.now?.share)).toEqual([0.4, 1, 0, null, null])
  })
  it.each<[string, unknown]>([
    ['nothing', ''], ['a page', '<!doctype html>'], ['null', 'null'], ['no rows', { span: 'all', of: 1 }], ['rows that are none', { span: 'all', of: 1, rows: {} }], ['another span', { span: 'year', of: 0, rows: [] }],
    ['a row without a name', { span: 'all', of: 1, rows: [{ id: 'a', rank: 1, score: 1 }] }], ['a rank that is no number', { span: 'all', of: 1, rows: [{ id: 'a', name: '', rank: '1', score: 1 }] }], ['a row that is null', { span: 'all', of: 1, rows: [null] }],
  ])('is a server error when it is %s', async (_name, body) => { expect(await answering(200, body).ranking('all', '')).toEqual({ ok: false, code: 'server_error' }) })
  it.each([[401, 'signed_out', 'signed_out'], [429, 'slow_down', 'slow_down'], [404, 'not_found', 'not_found'], [404, undefined, 'not_found'], [500, 'boom', 'server_error'], [502, undefined, 'server_error'], [400, 'bad_request', 'server_error']])('passes on %i %s', async (status, code, said) => {
    const api = answering(status, code ? { error: { code } } : '<html>')
    expect([await api.ranking('all', ''), await api.player('x'), await api.send(run), await api.show({ shown: true, name: null })]).toEqual(Array(4).fill({ ok: false, code: said }))
  })
  it('is offline when nothing comes back, and never throws', async () => {
    const broken = [() => { throw new TypeError('Failed to fetch') }, () => Promise.reject(new DOMException('late', 'TimeoutError')), async () => new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('network')) } }))]
    for (const send of broken) { const api = createRankingApi(send); for (const answer of [api.ranking('all', ''), api.player('x'), api.send(run), api.show({ shown: false, name: null })]) expect(await answer).toEqual({ ok: false, code: 'offline' }) }
  })
})

describe('a run', () => {
  const counted = { score, rank: { before: 7, after: 5, of: 23 }, best: true }
  it('is answered with the score of the server, also when it was sent before', async () => {
    expect(await answering(200, counted).send(run)).toEqual({ ok: true, value: counted })
    expect(await answering(409, counted).send(run)).toEqual({ ok: true, value: counted })
    expect(await answering(200, { score, rank: null, best: false }).send(run)).toEqual({ ok: true, value: { score, rank: null, best: false } })
    expect(await answering(200, { score, rank: { before: null, after: 5, of: 23 }, best: true }).send(run)).toMatchObject({ value: { rank: { before: null } } })
    expect(await answering(409, { error: { code: 'already_sent' } }).send(run)).toEqual({ ok: false, code: 'already_sent' })
  })
  it('does not count, and the server says why', async () => {
    for (const why of ['log', 'givens', 'order', 'unsolved', 'long', 'fast', 'closed', 'taken']) expect(await answering(422, { error: { code: 'not_counted', why } }).send(run)).toEqual({ ok: false, code: 'not_counted', why })
    expect(await answering(422, { error: { code: 'not_counted', why: 'something new' } }).send(run)).toEqual({ ok: false, code: 'not_counted', why: 'log' })
  })
  it('on a board whose day is over is taken all the same, and the answer says so', async () => {
    const late = { score: { ...score, fit: 0.8 }, rank: null, best: false, late: true }
    expect(await answering(200, late).send({ ...run, stage: 'd-2026-12-21-5' })).toEqual({ ok: true, value: late })
    expect(await answering(200, { ...late, late: 'yes' }).send(run)).toEqual({ ok: true, value: { ...late, late: undefined } })
  })
  it('brings the skill that the server has made of it to whoever listens, for the player it belongs to', async () => {
    const heard: [string, string, Skill | null][] = [], hear: SkillEar = (player, stage, skill, sent) => { expect(Math.abs(Date.now() - sent)).toBeLessThan(5000); heard.push([player, stage, skill]) }, skill = emptySkill(), asked = (body: object) => answering(200, body, [], undefined, hear)
    expect(await asked({ ...counted, skill }).send(run)).toEqual({ ok: true, value: { ...counted, skill } })
    await asked({ ...counted, skill: null }).send(run)
    await asked({ ...counted, skill: { v: 99 } }).send(run) // of another version, so it is as good as none
    expect(heard).toEqual([['p1', '3-6', skill], ['p1', '3-6', null], ['p1', '3-6', null]])
    await asked(counted).send(run) // nothing new
    await asked({ ...counted, skill }).send({ stage: '3-6', elapsed: 1, run: 'z' }) // nobody knows whose it is
    await answering(422, { error: { code: 'not_counted', why: 'fast' }, skill }, [], undefined, hear).send(run)
    expect(heard).toHaveLength(3)
    // The one api of the game tells the session, which has put itself on the line
    onSkill(hear)
    await answering(200, { ...counted, skill }).send(run)
    expect(heard).toHaveLength(4)
    onSkill(() => {})
  })
  it('that was answered with nothing of use is not lost', async () => { expect(await answering(200, { ok: true }).send(run)).toEqual({ ok: false, code: 'server_error' }) })
})

describe('what is asked', () => {
  it('goes to our own origin, and a run outlives the page', async () => {
    const seen: [string, RequestInit][] = [], api = answering(200, {}, seen)
    await api.ranking('all', '2026-12-27'); await api.ranking('week', '2026-12-27'); await api.ranking('day', '2026-12-27'); await api.player('a/b c'); await api.send(run); await api.send({ stage: '1-1', elapsed: 1, run: 'z' }); await api.show({ shown: true, name: 'Ada' })
    expect(seen.map(([url, init]) => [url, init.method ?? 'GET', init.body])).toEqual([
      ['/api/ranking?span=all', 'GET', undefined], ['/api/ranking?span=week', 'GET', undefined], ['/api/ranking?span=day&day=2026-12-27', 'GET', undefined], ['/api/player?id=a%2Fb%20c', 'GET', undefined],
      ['/api/run', 'POST', JSON.stringify({ stage: '3-6', elapsed: 841_000, run: '1x.y', zone: zoneHere(), player: 'p1' })], ['/api/run', 'POST', JSON.stringify({ stage: '1-1', elapsed: 1, run: 'z', zone: zoneHere() })], ['/api/ranking/me', 'POST', '{"shown":true,"name":"Ada"}'],
    ])
    for (const [, init] of seen) expect(init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', signal: expect.any(AbortSignal) })
    expect(seen.slice(4).every(([, init]) => init.keepalive)).toBe(true)
  })
  it('is remembered for 15 seconds, for each span and day on its own', async () => {
    let time = 1000
    const seen: [string, RequestInit][] = [], api = answering(200, sampleRanking('all'), seen, () => time)
    await Promise.all([api.ranking('all', ''), api.ranking('all', ''), api.ranking('all', '')])
    time += FRESH - 1; await api.ranking('all', '')
    expect(seen).toHaveLength(1)
    await api.ranking('day', '2026-12-27'); await api.ranking('day', '2026-12-28')
    expect(seen).toHaveLength(3)
    time += 1; await api.ranking('all', '')
    expect(seen).toHaveLength(4)
  })
  it('is asked again after a failure, after a new run, after a change of the name and for another player', async () => {
    let good = false
    const seen: string[] = [], api = createRankingApi(async url => { seen.push(String(url)); return good ? new Response(JSON.stringify(String(url).endsWith('/run') ? { score, rank: null, best: true } : sampleRanking('all'))) : new Response('', { status: 500 }) })
    const looks = () => seen.filter(url => url.includes('span')).length
    await api.ranking('all', ''); await api.ranking('all', ''); expect(looks()).toBe(2)
    good = true
    await api.ranking('all', ''); await api.ranking('all', ''); expect(looks()).toBe(3)
    await api.send(run); await api.ranking('all', ''); expect(looks()).toBe(4)
    await api.show({ shown: true, name: null }); await api.ranking('all', ''); expect(looks()).toBe(5)
    api.forget(); await api.ranking('all', ''); expect(looks()).toBe(6)
  })
  it('does not bring back an answer that was forgotten on its way', async () => {
    const answers: (() => void)[] = [], api = createRankingApi(() => new Promise(done => answers.push(() => done(new Response(JSON.stringify(sampleRanking('all')))))))
    const first = api.ranking('all', '')
    api.forget()
    answers[0]!(); await first
    void api.ranking('all', '')
    expect(answers).toHaveLength(2)
  })
})

describe('with the real server', () => {
  const world = { close: async () => {} } as Awaited<ReturnType<typeof openWorld>>
  beforeAll(async () => { Object.assign(world, await openWorld()) })
  afterAll(() => world.close())

  /** A browser in which somebody is signed in, and its calls. */
  async function join(user: typeof ADA) {
    const at = await world.signedIn(user), player = (await playerOf(at))!, routes = new Map(rankingRoutes({ cookie: cookieFor(false), now: () => world.clock.now }))
    // Until the routes stand in app.ts they are asked here.
    const wired = (await at.get('/api/ranking')).status !== 404
    const api = createRankingApi(async (url, init = {}) => {
      const path = String(url), headers = { ...(init.headers as { [name: string]: string }), ...(init.method === 'POST' && { Origin: ORIGIN }) }
      if (wired) return at.send(path, { method: init.method ?? 'GET', ...(init.body && { body: init.body }) }, headers)
      const request = new Request(ORIGIN + path, { method: init.method ?? 'GET', ...(init.body && { body: init.body }), headers: { ...headers, Cookie: Array.from(at.jar, pair => pair.join('=')).join('; ') } })
      try { return await routes.get(new URL(request.url).pathname)![1]({ request, env: world.env, origin: ORIGIN }) } catch (error) { if (error instanceof Response) return error; throw error }
    }, () => world.clock.now)
    return { at, api, player }
  }
  /** A board played to its end without a slip, `pace` ms for each digit. */
  function finished(stage: string, givens: string, pace: number, mode: Mode = 'classic') {
    const { shape, grid } = decode(givens)!, solution = solverFor(shape)(grid, { limit: 1 }).solution!, empty = Array.from(grid.keys()).filter(cell => !grid[cell])
    return { stage, elapsed: empty.length * pace, run: packRun({ ...newRun(mode), log: empty.map((cell, i) => ({ at: (i + 1) * pace, cell, digit: solution[cell]! })) }) }
  }
  it('both sides mean the same: scores, ranks, tapes, traces, cards and names', async () => {
    const ada = await join(ADA), grace = await join(GRACE), { givens, effort } = stageOf('1-1')!
    expect(await ada.api.ranking('all', '')).toMatchObject({ ok: true, value: { of: 1, rows: [{ me: true, boards: 0, score: 0 }], mine: { shown: true, name: null } } })
    const mine = finished('1-1', givens, 5000), { total } = scoreOf({ effort, elapsed: mine.elapsed, slips: 0, hints: 0, mode: 'classic', bare: true, again: false })
    const first = await ada.api.send({ ...mine, player: ada.player.id })
    expect(first).toMatchObject({ ok: true, value: { score: { total }, rank: { before: null, after: 1, of: 1 }, best: true } })
    // The same run again gets the same answer.
    expect(await ada.api.send({ ...mine, player: ada.player.id })).toEqual(first)
    expect(await grace.api.send(finished('1-1', givens, 2000, 'strict'))).toMatchObject({ ok: true, value: { rank: { after: 1, of: 2 } } })

    const all = await ada.api.ranking('all', '')
    if (!all.ok) throw new Error(all.code)
    expect(all.value.rows.map(row => [row.me, row.rank, row.boards, [...row.modes]])).toEqual([[false, 1, 1, [1, 0, 0]], [true, 2, 1, [0, 1, 0]]])
    expect(readTape(all.value.rows[1]!.tape)[0]).toEqual({ mode: 'classic', strength: strengthOf(total, effort) }); expect(all.value.rows[1]!.score).toBe(total)
    const card = await ada.api.player(all.value.rows[0]!.id)
    expect(card).toMatchObject({ ok: true, value: { rank: 1, me: false, best: [{ stage: '1-1', mode: 'strict', slips: 0 }] } })
    expect(await ada.api.player('nobody')).toEqual({ ok: false, code: 'not_found' })

    const day = '2027-01-04', [board] = judgeFile(day)[3]!, daily = finished(`d-${day}-4`, board, 4000)
    expect(await ada.api.send(daily)).toMatchObject({ ok: true, value: { rank: { after: 1, of: 1 } } })
    const today = await ada.api.ranking('day', day)
    if (!today.ok) throw new Error(today.code)
    expect(today.value.rows[0]).toMatchObject({ me: true, rung: 4 })
    expect(today.value.rows[0]!.trace).toHaveLength([...board].filter(sign => sign === '.').length); expect(today.value.rows[0]!.trace!.at(-1)).toEqual([daily.elapsed / 1000, 0])
    expect(today.value.until).toBeGreaterThan(world.clock.now)
    // The day of one board is over, that of the other has not begun
    expect(await ada.api.send(finished('d-2026-12-22-4', judgeFile('2026-12-22')[3]![0], 4000))).toMatchObject({ ok: true, value: { rank: null, best: false, late: true } })
    expect(await ada.api.send(finished('d-2027-01-09-4', judgeFile('2027-01-09')[3]![0], 4000))).toEqual({ ok: false, code: 'not_counted', why: 'closed' })
    expect(await ada.api.send(finished('1-2', stageOf('1-2')!.givens, 100))).toEqual({ ok: false, code: 'not_counted', why: 'fast' })
    expect(await ada.api.send({ ...finished('1-2', stageOf('1-2')!.givens, 5000), player: grace.player.id })).toEqual({ ok: false, code: 'signed_out' })

    expect(await ada.api.show({ shown: true, name: 'Countess' })).toEqual({ ok: true, value: true })
    grace.api.forget(); expect(await grace.api.ranking('all', '')).toMatchObject({ value: { rows: [{ me: true }, { name: 'Countess' }] } })
    expect(await ada.api.show({ shown: false, name: null })).toEqual({ ok: true, value: true })
    expect(await ada.api.ranking('all', '')).toMatchObject({ value: { of: 1, rows: [{ me: false }], mine: { shown: false } } })
    await ada.at.post('/api/logout', {}); ada.api.forget()
    expect(await ada.api.ranking('all', '')).toEqual({ ok: false, code: 'signed_out' })
  })
})
