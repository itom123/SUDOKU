import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import campaign from '../../src/data/boards/campaign.json'
import { dateAt, pathOf, readDay } from '../../src/data/days.ts'
import { decode } from '../../src/engine/codec.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { solutionOf } from '../../src/engine/logic/hint.ts'
import { newGame, write } from '../../src/game/game.ts'
import { follow, joinRun, newRun, withHint } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import { parTime, scoreOf, type RunFacts } from '../../src/game/score.ts'
import {
  demandOf, emptySkill, FIRST_DAYS, fitRung, KEEP, LOST, fromFinish, fromGame, fromRecord, fromRun, learn, outlook, readSkill, USUAL, skillOf, TOP, type Evidence, type Skill,
} from '../../src/game/skill.ts'

const DAY = 86_400_000, FROM = 20_800
const date = (day: number): string => new Date((FROM + day) * DAY).toISOString().slice(0, 10)
let nth = 0
/** A board of a rung, finished at par without help on this day, if nothing else is said. */
const run = (day: number, rung: number, more: Partial<Evidence> = {}): Evidence =>
  ({ ...USUAL[rung - 1]!, stage: `b${++nth}`, run: `r${nth}`, at: (FROM + day) * DAY + nth, day: date(day), left: false, tempo: 1, hints: 0, slips: 0, mode: 'classic', again: false, ...more })
const rungOn = (skill: Skill, day: number): number => fitRung(skill, { today: date(day) }).rung
/** Somebody plays the board that is offered, or the one that he chooses by hand, once a day from day 1 on. */
function live(days: number, how: (rung: number, day: number) => Partial<Evidence>, choose = (offered: number): number => offered, skill = emptySkill(), from = 1) {
  const rungs: number[] = []
  for (let day = from; day < from + days; day++) { const offered = rungOn(skill, day), rung = choose(offered); rungs.push(offered); skill = learn(skill, run(day, rung, how(rung, day))) }
  return { skill, rungs, next: rungOn(skill, from + days) }
}
/** Finds everything up to a tier and needs a hint above it. */
const upTo = (tier: number, tempo: number) => (rung: number): Partial<Evidence> => (USUAL[rung - 1]!.tier <= tier ? { tempo } : { tempo: tempo / 2, hints: 2, mode: 'guided' })
const sum = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0)

describe('the start', () => {
  it('is the first rung, and it says so', () => {
    expect(fitRung(emptySkill(), { today: date(1) })).toMatchObject({ rung: 1, why: 'start' })
  })
  it('leads to the second rung on the same day when the first board went well, and to no other', () => {
    const skill = learn(emptySkill(), run(1, 1, { tempo: 1.2 }))
    expect(fitRung(skill, { today: date(1) })).toMatchObject({ rung: 2, why: 'up' })
    expect(rungOn([1, 1, 1, 1].reduce(all => learn(all, run(1, 2, { tempo: 3 })), skill), 1)).toBe(2)
  })
  it('keeps whoever is slow like a newcomer on the first rung for his first three boards', () => {
    for (const tempo of [0.15, 0.25, 0.35, 0.45]) expect(live(3, () => ({ tempo })).rungs).toEqual([1, 1, 1])
    // The same wins at an ordinary pace lead on, and so do more of them at a slow one: some people are only careful.
    expect(live(3, () => ({ tempo: 0.9 })).rungs[2]).toBeGreaterThan(1)
    expect(live(6, () => ({ tempo: 0.35 })).rungs[5]).toBeGreaterThan(1)
  })
  it('takes an expert to the top within ten days', () => {
    const { rungs } = live(10, () => ({ tempo: 2 }))
    expect(rungs.at(-1)).toBe(TOP)
  })
  it('gives nobody two rungs at once for being quick: only once he has done a board of tier 3', () => {
    const rungs = live(6, () => ({ tempo: 3 })).rungs
    expect(rungs.slice(0, 3)).toEqual([1, 2, 3])
    expect(rungs[3]).toBe(5)
    // Whoever cannot do the third does not get further.
    expect(Math.max(...live(6, upTo(2, 3)).rungs)).toBe(3)
  })
})

describe('the rung', () => {
  /** What he can do is drawn anew for each player, and what happens on a day is chance. */
  function anybody(next: Rng) {
    const reach = 10 * next(), pace = 0.3 + 2 * next(), wild = next() < 0.3
    return (rung: number): Partial<Evidence> => {
      const well = wild ? next() < 0.5 : next() < 1 / (1 + Math.exp(2 * (USUAL[rung - 1]!.tier - reach))), tempo = pace * (0.85 + 0.3 * next())
      return well ? { tempo } : next() < 0.5 ? { left: true, tempo: null } : { tempo, hints: 1 + next.int(8), mode: 'guided' }
    }
  }
  /** Whether the last run points down, and how many of the last four do. */
  const bad = ({ low }: Skill): boolean => low % 2 === 1, howMany = ({ low }: Skill): number => [1, 2, 4, 8].filter(bit => low & bit).length

  it('moves by one a day; by two only in the first days or past the ninth; up only after a good run, down only after two bad ones of four', () => {
    let ups = 0, downs = 0, past = 0
    for (let player = 0; player < 400; player++) {
      const next = rng(`rung ${player}`), how = anybody(next)
      let skill = emptySkill(), day = 0
      for (let i = 0; i < 40; i++) {
        const before = rungOn(skill, day)
        day += 1 + (next() < 0.2 ? next.int(5) : 0)
        const { rung, why } = fitRung(skill, { today: date(day) }), by = rung - before
        expect(rung).toBeGreaterThanOrEqual(1)
        expect(rung).toBeLessThanOrEqual(TOP)
        expect(why).toBe(!i ? 'start' : ['two-down', 'down', 'same', 'up', 'two-up'][by + 2])
        if (Math.abs(by) === 2 && !(by > 0 && skill.days <= FIRST_DAYS)) { expect([before, rung].sort((a, b) => a - b)).toEqual([8, 10]); past++ }
        if (by > 0) { ups++; expect(bad(skill)).toBe(false) }
        // Where his chance is lost he goes down without them.
        if (by < 0 && outlook(skill, USUAL[before - 1]!).chance > LOST + 0.1) { downs++; expect(bad(skill)).toBe(true); expect(howMany(skill)).toBeGreaterThan(1) }
        skill = learn(skill, run(day, rung, how(rung)))
      }
    }
    expect(Math.min(ups, downs, past)).toBeGreaterThan(20)
  })
  it('asks for techniques one tier at a time, two in the first days', () => {
    for (let player = 0; player < 300; player++) {
      const next = rng(`tier ${player}`), how = anybody(next)
      let skill = emptySkill()
      for (let day = 1; day <= 30; day++) {
        const before = rungOn(skill, day - 1), { rung } = fitRung(skill, { today: date(day) })
        if (rung > before) expect(USUAL[rung - 1]!.tier).toBeLessThanOrEqual(skill.shown + (skill.days <= FIRST_DAYS ? 2 : 1))
        skill = learn(skill, run(day, rung, how(rung)))
      }
    }
  })
  it('does not climb on easy boards alone, however fast they are', () => {
    let skill = emptySkill()
    for (let day = 1; day <= 30; day++) skill = learn(skill, run(day, 1, { tempo: 2.5 }))
    expect(outlook(skill, USUAL[2]!).chance).toBeGreaterThan(0.8)
    expect(rungOn(skill, 31)).toBe(2)
  })
  it('stays the same during a day, whatever is played, and for as long as nothing is played', () => {
    const { skill, next } = live(20, upTo(4, 1)), here = rungOn(skill, 21)
    expect(here).toBe(next)
    let today = learn(skill, run(21, 9, { tempo: 3 }))
    for (let i = 0; i < 6; i++) today = learn(today, run(21, 9, { tempo: 3 }))
    expect(rungOn(today, 21)).toBe(here)
    // A board of the archive is offered by the same rung, and a week without a run is no reason for more than one step.
    expect(Math.abs(rungOn(today, 28) - here)).toBeLessThanOrEqual(1)
  })
  it('does not go down twice for the same bad runs', () => {
    let { skill, next } = live(25, upTo(6, 1))
    // A black day: he leaves many boards, easier ones too, and little remains of what was known.
    for (let i = 0; i < 6; i++) skill = learn(skill, run(26, next - i % 3, { left: true, tempo: null }))
    const rung = rungOn(skill, 27)
    expect(rung).toBe(next - 1)
    // A board far below his rung says nothing, and so nothing new points down, although the rung does not fit any more. One more that is left does.
    skill = learn(skill, run(27, 1))
    expect(outlook(skill, USUAL[rung - 1]!).chance).toBeLessThan(KEEP)
    expect(rungOn(skill, 28)).toBe(rung)
    expect(rungOn(learn(skill, run(28, rung, { left: true, tempo: null })), 29)).toBe(rung - 1)
  })
  it('passes the ninth in both directions when its techniques are out of reach', () => {
    const { rungs } = live(40, upTo(8, 1))
    expect(rungs).toContain(10)
    expect(rungs.filter(rung => rung === 9)).toEqual([])
    const { skill } = live(40, upTo(8, 1)), tired = live(12, rung => (rung > 7 ? { left: true, tempo: null } : {}), rung => rung, skill, 41)
    expect(tired.rungs).not.toContain(9)
    expect(tired.next).toBeLessThan(9)
  })
})

describe('reach and pace', () => {
  it('are two things: a careful player gets the same boards as a quick one who finds as much', () => {
    for (const tier of [3, 5, 7]) {
      const quick = live(30, upTo(tier, 1.6)).next, careful = live(30, upTo(tier, 0.4)).next
      expect(Math.abs(quick - tier)).toBeLessThanOrEqual(1)
      expect(Math.abs(careful - tier)).toBeLessThanOrEqual(1)
    }
  })
  it('do not send somebody who is quick at easy boards to hard ones', () => {
    const { rungs } = live(30, upTo(3, 2.5))
    expect(rungs.slice(10).filter(rung => rung > 4).length).toBeLessThan(3)
  })
  it('let a large board cost time without being harder than its techniques', () => {
    // The tenth rung asks for the techniques of the eighth and for more of them, the ninth for a tier more: so it is the harder one, although it has the lower number.
    const { skill } = live(20, upTo(7, 1)), chance = (rung: number) => outlook(skill, USUAL[rung - 1]!).chance
    for (const [easier, harder] of [[8, 10], [10, 11], [11, 12], [12, 9]] as const) expect(chance(easier)).toBeGreaterThan(chance(harder) + 0.01)
    expect(outlook(skill, USUAL[9]!).tempo).toBeGreaterThan(outlook(skill, USUAL[8]!).tempo)
    // On paper it is more than half again as much work as the eighth.
    expect(USUAL[9]!.effort).toBeGreaterThan(1.5 * USUAL[7]!.effort)
  })
  it('do not send anybody to a board that he would sit at for hours, unless he has shown that he does', () => {
    const minutes = (rung: number, tempo: number) => parTime(USUAL[rung - 1]!.effort) / 60_000 / tempo, chance = (skill: Skill) => outlook(skill, USUAL[TOP - 1]!).chance
    // He finds everything, but on the fifth rung he sits for half an hour already, and has never sat for longer.
    const slow = (rung: number) => live(30, () => ({ tempo: 0.25 }), () => rung).skill
    expect(minutes(TOP, 0.25)).toBeGreaterThan(150)
    expect(chance(live(30, () => ({ tempo: 1 }), () => 8).skill)).toBeGreaterThan(0.9)
    expect(chance(slow(8))).toBeLessThan(0.6)
    // A lover of the largest board finishes each one, in three hours. He is told so, and gets it.
    const lover = live(20, () => ({ tempo: minutes(TOP, 1) / 180 }), () => TOP)
    expect(chance(lover.skill)).toBeGreaterThan(0.85)
    expect(lover.next).toBe(TOP)
    // Whoever does every board that he is offered comes to the top, however slow he is. It takes him longer.
    expect(live(120, () => ({ tempo: 0.2 })).next).toBe(TOP)
    // A clock that ran on over night has shown nothing of the kind.
    const night = learn(slow(8), run(31, 8, { tempo: 1 / 60 }))
    expect(chance(night)).toBeLessThan(0.65)
  })
})

describe('a run', () => {
  const { skill } = live(20, upTo(5, 1)), of = (one: Partial<Evidence>, rung = 5) => outlook(learn(skill, run(21, rung, one)), USUAL[rung - 1]!)
  it('without help makes him look stronger, one with a hint or one that he leaves weaker', () => {
    const now = outlook(skill, USUAL[4]!).chance, hints = [1, 2, 4].map(many => of({ hints: many, mode: 'guided' }).chance)
    expect(of({}).chance).toBeGreaterThan(now)
    expect(hints[0]).toBeLessThan(now - 0.02)
    // One can be a whim. The more there are, the less so.
    expect(hints).toEqual([...hints].sort((a, b) => b - a))
    expect(hints[0]! - hints[2]!).toBeGreaterThan(0.02)
    expect(of({ left: true, tempo: null }).chance).toBeLessThan(now - 0.02)
  })
  it('that was not clean, and of which nobody knows the hints, counts like one with a hint and never like a win', () => {
    const now = outlook(skill, USUAL[4]!).chance, unknown = of({ hints: null }).chance
    expect(unknown).toBeLessThan(now - 0.02)
    expect(unknown).toBeGreaterThan(of({ hints: 4 }).chance)
    expect(learn(emptySkill(), run(1, 5, { hints: null })).shown).toBe(0)
  })
  it('does not count a slip beside the time that it has cost', () => {
    expect(learn(skill, run(21, 5, { slips: 6, stage: 'x', run: 'x' }))).toEqual(learn(skill, run(21, 5, { slips: 0, stage: 'x', run: 'x' })))
  })
  it('counts trying as help where the game says at once what is wrong', () => {
    const tried = of({ slips: 4, mode: 'guided' }).chance
    expect(tried).toBeLessThan(outlook(skill, USUAL[4]!).chance)
    expect(tried).toBe(of({ hints: 1 }).chance)
    // Each one more is one hint more, or a habit of one hint on each board would explain them all.
    expect(of({ slips: 6, hints: 1, mode: 'guided' }).chance).toBe(of({ hints: 4 }).chance)
    // Three wrong digits slip from anybody's hand on 81 cells, and more of them where there are more cells.
    expect(of({ slips: 3, mode: 'guided' }).chance).toBe(of({}).chance)
    expect(of({ slips: 8, mode: 'guided' }, TOP).chance).toBe(of({}, TOP).chance)
    expect(of({ slips: 40, mode: 'classic' }).chance).toBe(of({}).chance)
  })
  it('does not carry somebody up who fills the boards by trying', () => {
    // He sees single digits and those that are locked. Of the patterns beyond that, so many on a board of each rung, he guesses every second one wrong, and the game tells him.
    const patterns = [0, 0, 2, 3, 4, 5, 6, 10, 14, 15, 18, 19], next = rng('trying')
    const after = Array.from({ length: 40 }, () => live(20, rung => ({ tempo: 0.8, slips: Array.from({ length: patterns[rung - 1]! }, () => Number(next() < 0.5)).reduce((all, one) => all + one, 0), mode: 'guided' })).next)
    expect(after.filter(rung => rung > 7).length).toBeLessThan(8)
  })
  it('tells little when the clock ran on while he was away', () => {
    const pace = outlook(skill, USUAL[4]!).pace, after = (tempo: number) => Math.abs(Math.log2(of({ tempo }).pace / pace))
    expect(after(1 / 30)).toBeLessThan(0.1)
    // Taking twice as long is no such accident: that moves the pace more than half an hour on the telephone does.
    expect(after(0.5)).toBeGreaterThan(after(1 / 30))
  })
  it('in a time that nothing explains is believed when it is no longer the only one: his times have changed for good', () => {
    const { skill } = live(40, upTo(5, 1)), pace = (one: Skill) => Math.log2(outlook(one, USUAL[4]!).pace)
    for (const times of [0.15, 0.4, 5]) expect(Math.abs(pace(live(6, upTo(5, times), rung => rung, skill, 41).skill) - pace(skill) - Math.log2(times)), `${times} times as fast`).toBeLessThan(0.5)
  })
  it('on a board that he knows counts for little', () => {
    const now = outlook(skill, USUAL[4]!), known = of({ tempo: 1.6, again: true }), fresh = of({ tempo: 1.6 })
    expect(known.pace - now.pace).toBeLessThan((fresh.pace - now.pace) / 2)
    expect(known.pace).toBeGreaterThan(now.pace)
  })
  it('may hold any numbers without doing harm', () => {
    const next = rng('extremes'), pick = <T>(...list: T[]): T => list[next.int(list.length)]!
    for (let player = 0; player < 200; player++) {
      let one = emptySkill(), day = 0
      for (let i = 0; i < 40; i++) {
        day += pick(0, 0, 1, 1, 2, 59, 60, 61, 4000)
        one = learn(one, run(day, 1 + next.int(TOP), { ...(next() < 0.1 && { day: pick('', 'yesterday', '2027-13-45') }), tempo: pick(null, 0, -1, NaN, Infinity, 1e-9, 0.01, 1, 99, 1e9), hints: pick(null, 0, 0, 1, 60, 5000), slips: pick(0, 3, 9999), left: next() < 0.2, again: next() < 0.2, mode: pick(null, 'strict', 'classic', 'guided'), effort: pick(1, 45, 300, 9000) }))
        expect(readSkill(JSON.parse(JSON.stringify(one)))).toEqual(one)
        const { chance, tempo } = fitRung(one, { today: date(day + 1) })
        expect(chance > 0 && chance < 1 && tempo > 0 && tempo < Infinity).toBe(true)
      }
    }
  })
})

describe('a habit', () => {
  const hint = (many: number): Partial<Evidence> => (many ? { hints: many, mode: 'guided' } : {})
  it('of a hint on every board, or on every second one, holds nobody down', () => {
    for (const every of [1, 2, 3]) expect(live(20, (_, day) => ({ tempo: 1.2, ...hint(Number(day % every === 0)) })).next, `on every ${every}`).toBe(TOP)
    // Nor does it matter which boards he takes.
    expect(live(40, () => ({ tempo: 1.2, ...hint(1) }), () => TOP).next).toBe(TOP)
  })
  it('is one hint on a board at most: whoever has more of them on harder boards needs them, and is not carried up', () => {
    // None on the first rung, and one or two more for each tier. Or two on every board: nobody knows what he could do without them.
    for (const [first, more] of [[0, 1], [0, 2], [1, 1], [2, 2], [2, 0]] as const)
      expect(Math.max(...live(60, rung => ({ tempo: 1, ...hint(first + more * (USUAL[rung - 1]!.tier - 1)) })).rungs), `${first} and ${more} more for each tier`).toBeLessThan(6)
  })
  it('is what he takes on easy boards: where he needs more than that, the rung is too high as before', () => {
    // Two hints more for each tier beyond the fourth.
    const needs = (always: number) => live(40, rung => { const beyond = Math.max(0, USUAL[rung - 1]!.tier - 4); return { tempo: beyond ? 0.5 : 1, ...hint(always + 2 * beyond) } }).rungs.slice(12)
    for (const always of [0, 1]) for (const rung of needs(always)) { expect(rung, `${always} always`).toBeGreaterThanOrEqual(3); expect(rung, `${always} always`).toBeLessThanOrEqual(5) }
  })
  it('is not the habit of somebody who takes his hint at once when he is stuck: he loses no time, and still goes no further', () => {
    const { rungs } = live(40, rung => { const beyond = USUAL[rung - 1]!.tier - 4; return { tempo: 1.2, ...hint(Math.max(0, beyond)) } })
    for (const rung of rungs.slice(12)) expect(rung).toBeLessThanOrEqual(5)
  })
  it('of a newcomer does not lift him: he is slow, and nobody knows whether he could do without', () => {
    for (const many of [1, 2, 4]) expect(live(7, () => ({ tempo: 0.25, ...hint(many) })).rungs, `${many} on every board`).toEqual(Array(7).fill(1))
  })
  it('of being called away does not hold him down for long either', () => {
    // Everybody here does all that he has the time for, and leaves one board in three. After two weeks they are far up.
    const away = rng('away'), rungs = Array.from({ length: 100 }, () => live(14, () => (away() < 1 / 3 ? { left: true, tempo: null } : { tempo: 1 })).next)
    expect(sum(rungs) / rungs.length).toBeGreaterThan(7)
  })
  it('of doing every board leads up again, even when the first harder ones went wrong', () => {
    const { rungs, next } = live(40, (_, day) => ([2, 3, 4].includes(day) ? { left: true, tempo: null } : { tempo: 1 }))
    expect(Math.max(...rungs.slice(0, 5))).toBeLessThan(3)
    expect(next).toBe(TOP)
  })
})

describe('days without a run', () => {
  const { skill, next } = live(30, upTo(6, 1))
  it('make what is known less certain, and do not lower the rung by themselves', () => {
    const week = fitRung(skill, { today: date(37) }), year = fitRung(skill, { today: date(400) })
    expect(year.chance).toBeLessThan(week.chance)
    expect(year.rung).toBe(next)
  })
  it('of half a year begin new first days, in which he finds back quickly', () => {
    const back = learn(skill, run(230, next))
    expect([skill.days, back.days]).toEqual([30, 1])
    expect(learn(skill, run(80, next)).days).toBe(31)
    // He has forgotten much: the rung follows within a week of boards.
    expect(live(8, upTo(3, 0.6), rung => rung, skill, 230).next).toBeLessThanOrEqual(5)
  })
})

describe('somebody else', () => {
  const strong = live(40, () => ({ tempo: 1.5 })).skill
  it('may sit there one day: a child with the device of its father is offered the first rungs within two weeks, whatever it plays', () => {
    // It does the first rung alone at its own pace, and chooses it by hand every day. So it never fails on the rung that it is offered.
    for (const tempo of [0.15, 0.25]) {
      const { rungs } = live(14, () => ({ tempo }), () => 1, strong, 41)
      expect(rungs[0]).toBe(TOP)
      expect(rungs.at(-1), `at ${tempo} of par`).toBeLessThanOrEqual(3)
    }
    // Or it takes what it is offered, and leaves what it cannot do.
    expect(live(16, rung => (rung > 1 ? { left: true, tempo: null } : { tempo: 0.25 }), rung => rung, strong, 41).next).toBeLessThanOrEqual(3)
  })
  it('is not suspected at once: one slow evening, or a week of easy boards, takes nothing from a strong player', () => {
    expect(rungOn(learn(strong, run(41, TOP, { tempo: 0.2 })), 42)).toBe(TOP)
    expect(live(10, () => ({ tempo: 1.5 }), () => 3, strong, 41).next).toBe(TOP)
  })
})

describe('the skill of a list', () => {
  const next = rng('devices')
  const list = Array.from({ length: 60 }, (_, i) => run(1 + Math.floor(i / 1.5), 1 + next.int(9), { tempo: 0.4 + next(), hints: next() < 0.2 ? 2 : 0, left: next() < 0.1 }))
  const inOrder = list.reduce(learn, emptySkill())
  it('is the same in whatever order two devices bring the runs, and however often', () => {
    expect(skillOf(list)).toEqual(inOrder)
    for (let i = 0; i < 20; i++) expect(skillOf(next.shuffle([...list, ...list.slice(next.int(60))]))).toEqual(inOrder)
  })
  it('does not depend on the order of runs of the same moment either', () => {
    const twins = [run(1, 1, { at: 5 }), run(1, 3, { at: 5, hints: 4 }), run(1, 2, { at: 5, tempo: 0.3 })]
    for (let i = 0; i < 6; i++) expect(skillOf(next.shuffle([...twins]))).toEqual(skillOf(twins))
  })
  it('goes on from a kept skill as if it had never been away', () => {
    const half = readSkill(JSON.parse(JSON.stringify(skillOf(list.slice(0, 30)))))!
    expect(list.slice(30).reduce(learn, half)).toEqual(inOrder)
  })
  it('counts a board that was left and finished later as finished', () => {
    const left = run(2, 3, { left: true, tempo: null }), done = { ...left, left: false, tempo: 0.5, at: left.at + DAY, day: date(3) }
    for (const both of [[left, done], [done, left]]) expect(skillOf([run(1, 1, { at: 1, stage: 'a', run: 'a' }), ...both])).toEqual(skillOf([run(1, 1, { at: 1, stage: 'a', run: 'a' }), done]))
  })
  it('takes a record only where there is no run of the same board', () => {
    const real = run(3, 4), record: Evidence = { ...real, run: null, hints: 1, mode: null }
    expect(skillOf([record, real])).toEqual(skillOf([real]))
    expect(skillOf([record]).runs).toBe(1)
    // One that was only begun does not speak for the whole board.
    expect(skillOf([record, { ...real, left: true, run: 'other' }]).runs).toBe(2)
  })
})

describe('what is stored', () => {
  const board = USUAL[4]!, facts: RunFacts = { effort: board.effort, elapsed: 400_000, slips: 1, hints: 0, mode: 'classic', bare: false, again: false }
  it('by the server in a row of runs says the same as the finish itself', () => {
    for (const hints of [0, 1, 2, 3, 5, 8, 12, 20]) for (const again of [false, true]) {
      const all: RunFacts = { ...facts, hints, again, mode: hints ? 'guided' : 'strict' }, at = 1_800_000_000_000
      const row = { id: 'a', stage: '5-6', at, tempo: parTime(board.effort) / 400_000, slips: 1, mode: hints ? 2 : 0, parts: JSON.parse(JSON.stringify(scoreOf(all))) }
      expect(fromRun(row, board)).toEqual(fromFinish({ stage: '5-6', run: 'a', at }, all, board))
    }
  })
  it('by the browser in a record says how fast, and whether the game has helped', () => {
    const record = { stage: '5-6', first: 1_800_000_000_000, best: 400_000, clean: true, plays: 1 }
    expect(fromRecord(record, board)).toMatchObject({ run: null, left: false, hints: 0, again: false, at: record.first, tempo: parTime(board.effort) / 400_000 })
    expect(fromRecord({ ...record, clean: false, plays: 3 }, board, date(4))).toMatchObject({ hints: null, again: true, day: date(4) })
    expect([0, 3].map(hints => fromRecord({ ...record, clean: false, hints }, board).hints)).toEqual([0, 3])
    // So a guest, of whom only records are known, comes down like anybody else when the boards are too hard for him.
    let skill = live(12, upTo(6, 1)).skill, day = 13
    const from = rungOn(skill, day)
    for (; day < 20; day++) skill = learn(skill, fromRecord({ stage: `7-${day}`, first: (FROM + day) * DAY, best: 900_000, clean: false, plays: 1 }, USUAL[from - 1]!, date(day)))
    expect(rungOn(skill, day)).toBeLessThan(from)
  })
  describe('is measured by one par', () => {
    /** The game after the calibration has found that all boards of nine rows take twice as long as the formula says. */
    async function calibrated() {
      vi.resetModules()
      vi.doMock('../../src/data/calibration.json', () => ({ default: { day: '2027-01-20', factors: Object.fromEntries(USUAL.slice(0, 8).map(({ tier }) => [`9-${tier}`, 2])) } }))
      return { ...await import('../../src/game/score.ts'), ...await import('../../src/game/skill.ts') }
    }
    afterEach(() => { vi.doUnmock('../../src/data/calibration.json'); vi.resetModules() })

    it('whether it comes as a run of the server, as a finish or as a record', async () => {
      const game = await calibrated(), elapsed = 900_000, at = 1_800_000_000_000, stage = 'd-2027-01-15-5', done: RunFacts = { ...board, elapsed, slips: 0, hints: 0, mode: 'classic', bare: false, again: false }
      const run = game.fromRun({ id: 'a', stage, at, tempo: game.parTime(board.effort, board) / elapsed, slips: 0, mode: 1, parts: game.scoreOf(done) }, board)
      expect(run.tempo).toBeCloseTo(2 * parTime(board.effort) / elapsed, 2)
      expect(game.fromFinish({ stage, run: 'a', at }, done, board)).toEqual(run)
      expect(game.fromRecord({ stage, first: at, best: elapsed, clean: true, plays: 1 }, board).tempo).toBe(run.tempo)
    })
    it('so that a guest and a player with the same boards are offered the same, and minutes are minutes', async () => {
      const game = await calibrated(), offered = (asRecord: boolean): number[] => {
        let one = game.emptySkill()
        return Array.from({ length: 14 }, (_, day) => {
          const { rung } = game.fitRung(one, { today: date(day) }), board = game.USUAL[rung - 1]!, elapsed = 5 * parTime(board.effort), stage = `b${day}`, at = (FROM + day) * DAY
          one = game.learn(one, asRecord ? game.fromRecord({ stage, first: at, best: elapsed, clean: true, plays: 1 }, board, date(day))
            : { ...game.fromRun({ id: stage, stage, at, tempo: game.parTime(board.effort, board) / elapsed, slips: 0, mode: 1, parts: { hints: 1, again: 1 } }, board), day: date(day) })
          return rung
        })
      }
      expect(offered(true)).toEqual(offered(false))
      expect(offered(true).at(-1)).toBeGreaterThan(3)
      // The same pace against par takes twice the minutes now, and nobody sits for hours.
      const { skill } = live(10, () => ({ tempo: 0.2 }), () => 5)
      expect(game.outlook(skill, USUAL[5]!).chance).toBeLessThan(outlook(skill, USUAL[5]!).chance - 0.1)
    })
  })
  it('of a board in progress says that it was left, from the next day on and once a tenth of it is filled', () => {
    const { givens, effort, tier } = campaign.levels[4]!.stages[5]!, { shape, grid } = decode(givens)!, solution = solutionOf(shape, grid)!
    const cells = [...grid.keys()].filter(cell => !grid[cell]), facts = { effort, tier, size: shape.n, empty: cells.length }
    const saved = (many: number) => {
      let game = newGame({ stage: '5-6', shape, givens: grid, solution }), run = withHint(newRun('classic'))
      for (const cell of cells.slice(0, many)) { const after = write(game, [cell], solution[cell]!); run = follow(run, game, after); game = after }
      return { stage: '5-6', state: joinRun(pack(game), run), at: 1_800_000_000_000 }
    }
    const half = saved(cells.length / 2)
    expect(fromGame(half, facts, { day: date(2), today: date(3) })).toMatchObject({ left: true, tempo: null, hints: 1, mode: 'guided', stage: '5-6', effort, tier, size: 9, day: date(2) })
    expect(fromGame(half, facts, { day: date(2), today: date(2) })).toBeNull()
    // Without a date of his own the last move counts in UTC: 15 January 2027.
    expect(fromGame(half, facts, { today: '2027-01-15' })).toBeNull()
    expect(fromGame(half, facts, { today: '2027-01-16' })).toMatchObject({ left: true })
    expect(fromGame(saved(3), facts, { day: date(2), today: date(3) })).toBeNull()
    expect(fromGame({ ...half, state: 'A' }, facts, { day: date(2), today: date(3) })).toBeNull()
  })
  it('of a skill is read back whole, or not at all', () => {
    const { skill } = live(12, upTo(4, 1)), text = JSON.stringify(skill), damaged = (change: object) => readSkill({ ...skill, ...change })
    expect(text.length).toBeLessThan(500)
    expect(readSkill(JSON.parse(text))).toEqual(skill)
    expect(readSkill({ ...skill, more: 1 })).toEqual(skill)
    for (const change of [{ v: 2 }, { odds: skill.odds.slice(1) }, { odds: skill.odds.map(() => 0) }, { pace: skill.pace.map(String) }, { habit: undefined }, { habit: skill.habit.map(one => -one - 1) }, { longest: 0.5 }, { doubt: NaN }, { rung: 13 }, { was: 0 }, { day: 1.5 }, { low: 16 }, { runs: undefined }])
      expect(damaged(change)).toBeNull()
    for (const none of [null, undefined, 'x', 7, []]) expect(readSkill(none)).toBeNull()
  })
})

describe('the twelve rungs', () => {
  it('stand for the boards of the days', () => {
    for (let day = 0; day < 7; day++) {
      const { boards } = readDay(JSON.parse(readFileSync(new URL(`../../${pathOf(dateAt(day))}`, import.meta.url), 'utf8')), dateAt(day))
      boards.forEach(({ effort, tier, givens }, i) => {
        const usual = USUAL[i]!, size = Math.sqrt(givens.length)
        expect([tier, size]).toEqual([usual.tier, usual.size])
        expect(Math.abs(demandOf({ effort, tier, size }) - demandOf(usual))).toBeLessThan(0.25)
      })
    }
  })
  it('ask for more from one to the next, but for the ninth, which is the hardest of all', () => {
    const asked = USUAL.map(demandOf), hardest = Math.max(...asked)
    expect(asked.indexOf(hardest)).toBe(8)
    const others = asked.filter(one => one !== hardest)
    expect(others).toEqual([...others].sort((a, b) => a - b))
    expect(asked.slice(0, 9).map(Math.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})

describe('the file', () => {
  it('asks no clock, no chance and no language', () => {
    const text = readFileSync(new URL('../../src/game/skill.ts', import.meta.url), 'utf8')
    expect(text).not.toMatch(/Date\.now|new Date|Math\.random|Intl|toLocale|getTimezone|localeCompare|performance\.|localStorage|process\./)
  })
  it('works without rounding errors that add up: the odds stay whole numbers with the same sum', () => {
    const { skill } = live(300, upTo(5, 1))
    expect(skill.odds.every(Number.isInteger)).toBe(true)
    expect(Math.abs(sum(skill.odds) - 100_000)).toBeLessThan(100)
  })
})

describe('invented players', () => {
  // Only a guard for the unit tests, in a simple world. The proof with real boards, and with people who look, tire and leave, is tools/prove-skill.ts.
  const alone = (tier: number, reach: number): number => 1 / (1 + Math.exp((tier - reach) / 0.45))
  /** Somebody who finds what lies within his reach, and needs longer the nearer a board comes to its end. */
  function invent(next: Rng) {
    const reach = 1 + 7.5 * next(), pace = 2 ** (-1.6 + 2.4 * next()), normal = () => next() + next() + next() + next() + next() + next() - 3
    return {
      // The ninth and what lies behind it are left to the real proof: here every rung is harder than the one before.
      truth: Math.max(1, ...[1, 2, 3, 4, 5, 6, 7, 8].filter(tier => alone(tier, reach) >= 0.7)),
      how(rung: number): Partial<Evidence> {
        const { tier } = USUAL[rung - 1]!, tempo = pace * 2 ** (0.5 * normal() - 0.5 * Math.max(0, tier - reach + 1))
        return next() < alone(tier + (rung > 9 ? 0.4 : 0), reach) ? { tempo } : { tempo, hints: 1 + next.int(3), mode: 'guided' }
      },
    }
  }
  /** The share of players who are offered a rung within one of the right one after ten and after thirty runs. `lapses`: so often he has a hint without need, and so often he is called away. */
  function near(lapses: number): [ten: number, thirty: number] {
    const count = [0, 0], many = 400
    for (let player = 0; player < many; player++) {
      const next = rng(`player ${player}`), chance = rng(`lapse ${player}`), { truth, how } = invent(next)
      const lapse = (rung: number): Partial<Evidence> => { const one = how(rung), luck = chance(); return luck < lapses ? { ...one, hints: (one.hints ?? 0) + 1, mode: 'guided' } : luck < 2 * lapses ? { left: true, tempo: null } : one }
      const ten = live(10, lapse), thirty = live(20, lapse, rung => rung, ten.skill, 11)
      ;[ten, thirty].forEach(({ next }, i) => { if (Math.abs(Math.min(next, 9) - truth) <= 1) count[i]!++ })
    }
    return count.map(one => one / many) as [number, number]
  }
  it('are offered a rung within one of the right one, more than nine of ten', () => {
    for (const share of near(0)) expect(share).toBeGreaterThan(0.9)
  })
  it('are found as well when one board in ten has a hint for no reason, and one in ten is left for none', () => {
    const [ten, thirty] = near(0.1)
    expect(ten).toBeGreaterThan(0.8)
    expect(thirty).toBeGreaterThan(0.9)
  })
  it('get nearly what the skill promises: where it says seventy to eighty percent they win three of five boards or more', () => {
    let boards = 0, won = 0, hoped = 0
    for (let player = 0; player < 300; player++) {
      const { how } = invent(rng(`promise ${player}`))
      let skill = emptySkill()
      for (let day = 1; day <= 40; day++) {
        const { rung, chance } = fitRung(skill, { today: date(day) }), what = how(rung)
        if (day > 5 && chance >= 0.7 && chance < 0.8) { boards++; won += Number(!what.hints); hoped += chance }
        skill = learn(skill, run(day, rung, what))
      }
    }
    expect(boards).toBeGreaterThan(500)
    expect(won / boards).toBeGreaterThan(0.6)
    expect(Math.abs(won - hoped) / boards).toBeLessThan(0.2)
  })
})
