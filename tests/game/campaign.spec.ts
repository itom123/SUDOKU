import { describe, expect, it } from 'vitest'
import { SHAPES } from '../../src/engine/shape.ts'
import { rng } from '../../src/engine/rng.ts'
import {
  CHOICE, ENOUGH, LEVEL_COUNT, STAGE_COUNT, countStates, dailyId, dateOf, dayId, dayOf, finishedIn, isLevelOpen, nextStage, openLevels, openStages, placeOf, playNext, shapeOfLevel, stageId, stageStates,
} from '../../src/game/campaign.ts'
import { addFinish, type Records } from '../../src/game/records.ts'

const levels = Array.from({ length: 12 }, (_, i) => i + 1), ALL = levels.flatMap(level => levels.map(stage => stageId(level, stage)))
const stagesOf = (level: number, count: number, from = 1): string[] => Array.from({ length: count }, (_, i) => stageId(level, from + i))
const done = (...ids: string[]): Set<string> => new Set(ids)
const recordsOf = (ids: Iterable<string>, clean = false) => new Map(Array.from(ids, (stage, i) => [stage, { stage, first: i, best: 1, clean, plays: 1 }]))

describe('ids', () => {
  it('name every stage once', () => {
    expect([LEVEL_COUNT, STAGE_COUNT, new Set(ALL).size]).toEqual([12, 12, 144])
    for (const id of ALL) { const { level, stage } = placeOf(id)!; expect(stageId(level, stage)).toBe(id) }
  })
  it('are nothing else', () => {
    for (const id of ['', '0-1', '1-0', '13-1', '1-13', '01-1', '1-1 ', '1', '1-', '-1', '1-1-1', 'd-2026-12-27', 'd-2026-12-27-5', 'own']) expect(placeOf(id)).toBeNull()
  })
  it('of a day hold a day that exists and one of twelve rungs', () => {
    for (const date of ['2026-12-21', '2028-02-29', '2027-01-01', '2099-12-31']) for (const rung of levels) {
      expect(dayOf(dayId(date, rung))).toEqual({ date, rung })
      expect(dateOf(dayId(date, rung))).toBe(date)
    }
    expect(dayId('2026-12-27', 12)).toBe('d-2026-12-27-12')
    const wrong = ['d-2026-12-27', 'd-2026-12-27-0', 'd-2026-12-27-13', 'd-2026-12-27-05', 'd-2026-12-27-5 ', 'd-2026-12-27-5-1', 'd-2027-02-29-1', 'd-2026-13-01-1', 'd-2026-1-1-1', 'd-1999-12-27-1', 'x-2026-12-27-5', '1-1', '', 'own']
    for (const id of wrong) expect(dayOf(id), id).toBeNull()
    for (const id of wrong.slice(1)) expect(dateOf(id), id).toBeNull()
  })
  it('of a day have an old form without a rung, as long as the pages use it', () => {
    expect(dateOf(dailyId('2026-12-27'))).toBe('2026-12-27')
    expect(dateOf('d-2028-02-29')).toBe('2028-02-29')
    for (const id of ['d-2027-02-29', 'd-2026-13-01', 'd-2026-1-1', '2026-12-27', '1-1', 'd-', 'd-2026-12-27T00']) expect(dateOf(id)).toBeNull()
  })
  it('belong to boards that grow', () => {
    expect(levels.map(level => SHAPES[shapeOfLevel(level)].n)).toEqual([9, 9, 9, 9, 9, 9, 9, 9, 9, 10, 12, 15])
  })
})

describe('what is open', () => {
  it('at the start: three stages of level 1 and the examination of every other level', () => {
    expect([CHOICE, ENOUGH]).toEqual([3, 6])
    expect(openStages(done(), 1)).toEqual([1, 2, 3])
    for (const level of levels.slice(1)) expect([isLevelOpen(done(), level), openStages(done(), level)]).toEqual([false, [1]])
    expect(countStates(stageStates(new Map(), done()))).toEqual({ locked: 130, open: 14, started: 0, done: 0, clean: 0 })
  })
  it('in an open level: the first three that are not finished', () => {
    expect(openStages(done('1-2'), 1)).toEqual([1, 3, 4])
    expect(openStages(done('1-1', '1-2', '1-3', '1-5'), 1)).toEqual([4, 6, 7])
    expect(openStages(done(...stagesOf(1, 11)), 1)).toEqual([12])
    expect(openStages(done(...stagesOf(1, 12)), 1)).toEqual([])
  })
  it('six finished stages open the next level, five do not', () => {
    expect(isLevelOpen(done(...stagesOf(1, 5)), 2)).toBe(false)
    expect(isLevelOpen(done(...stagesOf(1, 6)), 2)).toBe(true)
    expect(isLevelOpen(done('1-1', '1-3', '1-5', '1-7', '1-9', '1-11'), 2)).toBe(true)
    expect(isLevelOpen(done(...stagesOf(1, 12)), 3)).toBe(false)
  })
  it('the examination opens its level at once, for whoever starts high', () => {
    const expert = done('9-1')
    expect([...openLevels(expert)]).toEqual([1, 9])
    expect(openStages(expert, 9)).toEqual([2, 3, 4])
    expect(openStages(expert, 10)).toEqual([1])
    expect(finishedIn(expert, 9)).toBe(1)
  })
  it('never closes again, whatever is finished next', () => {
    const random = rng('open')
    for (let round = 0; round < 40; round++) {
      const now = done()
      let before = stageStates(new Map(), now)
      for (const id of random.shuffle([...ALL]).slice(0, 60)) {
        now.add(id)
        const after = stageStates(recordsOf(now), done())
        for (const [stage, state] of before) if (state !== 'locked') expect(after.get(stage)).not.toBe('locked')
        before = after
      }
    }
  })
})

describe('the opening rules once more, stage by stage', () => {
  type Done = (level: number, stage: number) => boolean
  const isOpen = (is: Done, level: number): boolean => {
    let before = 0
    for (const stage of levels) if (level > 1 && is(level - 1, stage)) before++
    return level === 1 || is(level, 1) || before >= 6
  }
  /** What may be played: in a closed level its first stage, in an open one whatever has fewer than three unfinished stages before it. */
  const mayPlay = (is: Done, level: number, stage: number): boolean => {
    let left = 0
    for (let other = 1; other < stage; other++) if (!is(level, other)) left++
    return isOpen(is, level) ? !is(level, stage) && left < 3 : stage === 1
  }
  const isIn = (set: Set<string>): Done => (level, stage) => set.has(`${level}-${stage}`)
  const agree = (set: Set<string>, among = levels): void => {
    const is = isIn(set), states = among === levels ? stageStates(recordsOf(set), done()) : null
    for (const level of among) {
      const open = levels.filter(stage => mayPlay(is, level, stage))
      if (isLevelOpen(set, level) !== isOpen(is, level) || openStages(set, level).join() !== open.join()) throw new Error(`Level ${level} with ${[...set]}`)
      for (const stage of levels) if (states && states.get(`${level}-${stage}`) !== (is(level, stage) ? 'done' : open.includes(stage) ? 'open' : 'locked')) throw new Error(`${level}-${stage} with ${[...set]}`)
    }
  }
  it('agree for every set of finished stages in a level, and for every number of them in the level before', () => {
    for (let mask = 0; mask < 4096; mask++) {
      const here = levels.filter(stage => mask >> (stage - 1) & 1)
      agree(done(...here.map(stage => stageId(3, stage)), ...stagesOf(2, mask % 13, 1)), [2, 3, 4])
      if (mask % 16 === 0) agree(done(...here.map(stage => stageId(12, stage)), ...here.map(stage => stageId(1, stage))))
    }
  })
  it('never leave a player without a board, and name every level as it opens, on any way through the campaign', () => {
    const random = rng('ways')
    for (let round = 0; round < 12; round++) {
      let records: Records = new Map(), level = 1
      while (records.size < 144) {
        const set = new Set(records.keys()), is = isIn(set), all = levels.flatMap(at => levels.filter(stage => mayPlay(is, at, stage) && !is(at, stage)).map(stage => stageId(at, stage)))
        expect(all.length).toBeGreaterThan(0)
        // Some go on with what is offered, some jump about, some stay in one level as long as they can
        const offered = playNext(records, new Map())!, id = round % 3 === 0 ? offered : round % 3 === 1 ? all[random.int(all.length)]! : all.find(one => placeOf(one)!.level === level) ?? all[random.int(all.length)]!
        expect(all).toContain(offered)
        level = placeOf(id)!.level
        const { records: after, opened, firstTime } = addFinish(records, { stage: id, elapsed: 1, clean: false }, records.size)
        expect(firstTime).toBe(true)
        expect(opened).toEqual(levels.filter(at => isOpen(isIn(new Set(after.keys())), at) && !isOpen(is, at)))
        records = after
        if (records.size % 9 === 0) agree(new Set(records.keys()))
      }
      expect(playNext(records, new Map())).toBeNull()
      expect(openLevels(records).size).toBe(12)
    }
  })
})

describe('the states for the dial', () => {
  it('put a result before a game under way, and that before all else', () => {
    const records = new Map([...recordsOf(['1-1']), ...recordsOf(['1-2'], true)]), games = done('1-1', '1-3', '5-9')
    const states = stageStates(records, games)
    expect([...states.keys()]).toEqual(ALL)
    expect(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '5-9', '5-1', '5-2'].map(id => states.get(id))).toEqual(['done', 'clean', 'started', 'open', 'open', 'locked', 'started', 'open', 'locked'])
    expect(countStates(states, 1)).toEqual({ locked: 7, open: 2, started: 1, done: 1, clean: 1 })
    expect(Object.values(countStates(states)).reduce((sum, count) => sum + count)).toBe(144)
  })
})

describe('the next stage', () => {
  it('is the one after, then what was left out, then the level above', () => {
    expect(nextStage(done('1-1'), '1-1')).toBe('1-2')
    expect(nextStage(done('1-2'), '1-2')).toBe('1-3')
    expect(nextStage(done('1-1', '1-2', '1-3', '1-5'), '1-5')).toBe('1-6')
    expect(nextStage(done(...stagesOf(1, 10, 3)), '1-12')).toBe('1-1')
    expect(nextStage(done(...stagesOf(1, 12)), '1-12')).toBe('2-1')
    expect(nextStage(done('9-1'), '9-1')).toBe('9-2')
    expect(nextStage(done(...stagesOf(12, 12)), '12-12')).toBe('1-1')
    expect(nextStage(done(), 'd-2026-12-27')).toBe('1-1')
  })
  it('leads through all 144 from the first to the last', () => {
    const now = done(), way: string[] = []
    for (let id = nextStage(now, ''); id; id = nextStage(now, id)) { way.push(id); now.add(id) }
    expect(way).toEqual(ALL)
    expect(nextStage(now, '3-3')).toBeNull()
  })
  it('is always open and never finished, wherever the player jumps', () => {
    const random = rng('next')
    for (let round = 0; round < 60; round++) {
      const now = done(...random.shuffle([...ALL]).slice(0, random.int(144)))
      const id = nextStage(now, ALL[random.int(144)]!)!
      expect(now.has(id)).toBe(false)
      expect(stageStates(recordsOf(now), done()).get(id)).toBe('open')
    }
  })
  it('for the front page: the game left last, else the one after the last result', () => {
    const game = (stage: string, moved: number): [string, { stage: string; at: number }] => [stage, { stage, at: moved }]
    expect(playNext(new Map(), new Map())).toBe('1-1')
    expect(playNext(recordsOf(['1-1', '7-1']), new Map())).toBe('7-2')
    expect(playNext(recordsOf(['1-1', '7-1']), new Map([game('1-3', 5), game('2-1', 9), game('d-2026-12-27', 20)]))).toBe('2-1')
    expect(playNext(recordsOf(ALL), new Map())).toBeNull()
    expect(playNext(recordsOf(ALL), new Map([game('4-4', 1)]))).toBe('4-4')
  })
})
