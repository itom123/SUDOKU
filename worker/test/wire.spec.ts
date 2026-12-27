import { describe, expect, it } from 'vitest'
import { dateAt } from '../../src/data/days.ts'
import { isStage, isState, isZone, LIMITS, readSettings, readSync } from '../src/wire.ts'

describe('stage ids', () => {
  it('are the 144 boards of the campaign', () => {
    const all = Array.from({ length: 12 }, (_, level) => Array.from({ length: 12 }, (_, stage) => `${level + 1}-${stage + 1}`)).flat()
    expect(all.every(isStage)).toBe(true)
    const near = Array.from({ length: 16 }, (_, level) => Array.from({ length: 16 }, (_, stage) => `${level}-${stage}`)).flat()
    expect(near.filter(isStage)).toEqual(all)
  })
  it('are the twelve boards of each day that exists', () => {
    for (const day of ['2026-12-27', '2028-02-29', '2027-01-01', '2099-12-31']) {
      const ids = Array.from({ length: 16 }, (_, rung) => `d-${day}-${rung}`)
      expect(ids.filter(isStage)).toEqual(ids.slice(1, 13))
      for (const id of [`d-${day}`, `d-${day}-01`, `d-${day}-`, `d-${day}-1-1`, `d-${day}-1 `, `d-${day}--1`, `D-${day}-1`, `${day}-1`]) expect(isStage(id), id).toBe(false)
    }
    for (const day of ['2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31', '2027-1-1', '1999-01-01', '3000-01-01', '20270101', '2027-01-01T00']) expect(isStage(`d-${day}-1`), day).toBe(false)
  })
  it('are nothing else', () => {
    for (const id of ['', '1', '1-', '-1', '01-1', '1-01', '1-1 ', ' 1-1', '1-1\n', '1-1-1', '１-１', '1–1', '13-1', '1-13', "1-1' OR '1'='1", '__proto__', null, undefined, 11, ['1-1'], { toString: () => '1-1' }])
      expect(isStage(id), String(id)).toBe(false)
  })
})

describe('packed games', () => {
  it('are visible ASCII up to 16 kB, or null', () => {
    for (const state of [null, 'a', 'aB3-_~.', 'x'.repeat(LIMITS.state)]) expect(isState(state)).toBe(true)
    for (const state of ['', ' ', 'a b', 'a\n', 'é', '\0', 'x'.repeat(LIMITS.state + 1), 5, undefined, {}]) expect(isState(state)).toBe(false)
  })
})

describe('a sync request', () => {
  const record = { stage: '1-1', first: 1, best: 2, clean: true, plays: 3 }, game = { stage: '1-1', state: 'x', elapsed: 1, at: 2, base: 3 }
  const good = { since: 0, records: [record, { ...record, stage: '1-2', hints: 0 }], games: [game], settings: { value: { theme: 'dark' }, at: 1 }, zone: 540, skill: true }
  const with_ = (more: object) => readSync({ ...good, ...more })

  it('is read as it is', () => {
    expect(readSync(good)).toEqual(good)
    expect(readSync({ since: 5, records: [], games: [] })).toEqual({ since: 5, records: [], games: [] })
  })
  it('loses fields that nobody knows', () => {
    expect(with_({ player_id: 'someone', records: good.records.map(one => ({ ...one, player_id: 'x' })), games: [{ ...game, rev: 9 }] })).toEqual(good)
  })
  it.each<[string, object]>([
    ['no cursor', { since: undefined }], ['a cursor below 0', { since: -1 }], ['a cursor as text', { since: '0' }], ['half a cursor', { since: 0.5 }], ['an endless cursor', { since: 1e300 }],
    ['no records', { records: undefined }], ['records as object', { records: { length: 0 } }], 
    ['a record that is null', { records: [null] }], ['a bad stage', { records: [{ ...record, stage: '13-1' }] }], ['a time as text', { records: [{ ...record, best: '2' }] }],
    ['a broken time', { records: [{ ...record, best: 2.5 }] }], ['a time below 0', { records: [{ ...record, first: -1 }] }], ['clean as number', { records: [{ ...record, clean: 1 }] }],
    ['no plays', { records: [{ ...record, plays: undefined }] }], ['hints that are none', { records: [{ ...record, hints: null }] }], ['hints below 0', { records: [{ ...record, hints: -1 }] }], ['a stage twice in the records', { records: [record, record] }],
    ['no games', { games: null }], ['a stage twice in the games', { games: [game, { ...game, state: 'y' }] }],
    ['a game without state', { games: [{ ...game, state: undefined }] }], ['a state that is too long', { games: [{ ...game, state: 'x'.repeat(LIMITS.state + 1) }] }],
    ['a state as object', { games: [{ ...game, state: { a: 1 } }] }], ['a game without base', { games: [{ ...game, base: undefined }] }],
    ['a player as number', { player: 5 }], ['a player without name', { player: '' }], ['a zone west of all', { zone: -721 }], ['a zone as text', { zone: '60' }], ['half a minute', { zone: 0.5 }], ['a skill of his own', { skill: { v: 1 } }],
    ['settings that are null', { settings: null }], ['settings as list', { settings: { value: [], at: 1 } }], ['settings without time', { settings: { value: {} } }],
    ['settings that are too long', { settings: { value: { a: 'é'.repeat(LIMITS.settings / 2) }, at: 1 } }],
  ])('is refused with %s', (_name, more) => { expect(with_(more)).toBeNull() })
  it.each([null, undefined, [], 'x', 5, {}])('is not %j', value => { expect(readSync(value)).toBeNull() })
  it('may be as long as agreed, and no longer', () => {
    const stages = Array.from({ length: 201 }, (_, index) => `d-${dateAt(Math.floor(index / 12))}-${index % 12 + 1}`)
    const holding = (records: number, games: number) => with_({ records: stages.slice(0, records).map(stage => ({ ...record, stage })), games: stages.slice(0, games).map(stage => ({ ...game, stage })) })
    expect(holding(200, 64)).not.toBeNull()
    expect(holding(201, 64)).toBeNull()
    expect(holding(200, 65)).toBeNull()
  })
  it('loses the boards of days that nobody can have played, and nothing else', () => {
    // The boards of all days from 2000 to 2099 would be 7 GB for one account. A database of the free plan holds 500 MB.
    const days = Array.from({ length: 36_525 * 12 }, (_, index) => `d-${new Date(Date.UTC(2000, 0, 1 + Math.floor(index / 12))).toISOString().slice(0, 10)}-${index % 12 + 1}`), now = Date.UTC(2027, 0, 4)
    const kept = { records: [] as string[], games: [] as string[] }
    for (let from = 0; from < days.length; from += 64) {
      const some = days.slice(from, from + 64), request = readSync({ since: 0, records: [record, ...some.map(stage => ({ ...record, stage }))], games: some.map(stage => ({ ...game, stage })) }, now)!
      expect(request.records.shift()).toEqual(record)
      for (const list of ['records', 'games'] as const) kept[list].push(...request[list].map(one => one.stage))
    }
    // From the first day with boards to a month from now, for clocks that are ahead.
    const real = Array.from({ length: 12 * (14 + 31) }, (_, index) => `d-${dateAt(Math.floor(index / 12))}-${index % 12 + 1}`)
    expect(kept.records).toEqual(real)
    expect(kept.games).toEqual(real)
  })
  it('loses the boards of the first hours, whose ids had no rung, and nothing else', () => {
    const and = <T extends object>(list: readonly T[], one: T, ...stages: string[]) => [...stages.map(stage => ({ ...one, stage })), ...list]
    expect(with_({ records: and(good.records, record, 'd-2026-12-27', 'd-2028-02-29', 'd-2026-12-27'), games: and(good.games, game, 'd-2026-12-27') })).toEqual(good)
    for (const stage of ['7', 'd-2027-02-29', 'd-2026-12-27T00', 'd-2026-12-27 ', 'd-', 'D-2026-12-27', '2026-12-27', 'd-2026-12-27-0', 'd-2026-12-27-1-1'])
      expect([with_({ records: and(good.records, record, stage) }), with_({ games: and(good.games, game, stage) })], stage).toEqual([null, null])
  })
  it('knows the clocks of all countries, and no others', () => {
    for (const zone of [-720, -570, 0, 330, 345, 840]) expect(isZone(zone)).toBe(true)
    for (const zone of [-721, 841, 0.5, NaN, Infinity, '0', null, undefined]) expect(isZone(zone)).toBe(false)
  })
  it('counts the settings in bytes', () => {
    expect(readSettings({ value: { a: 'x'.repeat(LIMITS.settings - 8) }, at: 1 })).not.toBeNull()
    expect(readSettings({ value: { a: 'x'.repeat(LIMITS.settings - 7) }, at: 1 })).toBeNull()
  })
})
