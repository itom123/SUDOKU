/**
 * Puts the ranking of a day to the test. Everybody plays another board there: is it fair all the same? The invented players of
 * tools/prove-skill.ts live through some weeks with the boards that the game offers them, and are scored as the server does it.
 *
 *   node tools/safe-run.mjs worker/test/prove-ranking.ts [players] [seed] [raw]      some 40 seconds, 1,500 players
 *
 * It asks three things. Do players of all rungs, who each play their own board as well as they can, get about the same? Does anybody
 * gain by taking an easier board? Is somebody new put down? Par is taken as the daily event finds it with time (docs/DAILY.md,
 * "Calibration"); with `raw` it is that of the first day, by the formula alone. The same seed gives the same numbers.
 */
import { personOf, play, worldOf, type Outcome, type Person, type Road } from '../../tools/prove-skill.ts'
import { dateAt } from '../../src/data/days.ts'
import { rng, type Rng } from '../../src/engine/rng.ts'
import { MODES, parTime, scoreOf } from '../../src/game/score.ts'
import { emptySkill, fitRung, GOOD, learn, outlook, TOP, USUAL, type Evidence, type Skill } from '../../src/game/skill.ts'
import { fitOf } from '../src/ranking-wire.ts'

const [many = '1500', seed = 'proof', state = 'calibrated'] = process.argv.slice(2), PLAYERS = Number(many)
/** Three of ten are anybody; one is of each other kind that has a pace of its own. */
const MIX = ['steady', 'steady', 'steady', 'learning', 'uneven', 'careless', 'quick but shallow', 'slow but deep', 'newcomer', 'expert']
/** So many days they live; until this one the skill is still finding its way. */
const DAYS = 40, SETTLED = 13
const world = worldOf('lapses')

const mean = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0) / Math.max(1, list.length)
/** What so large a share of the list lies below. */
const part = (list: readonly number[], share: number): number => list.toSorted((a, b) => a - b)[Math.floor(share * list.length)] ?? NaN
const percent = (list: readonly unknown[]): number => 100 * list.filter(Boolean).length / Math.max(1, list.length)
const upTo = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i))

// The score -------------------------------------------------------------------------------------------------------------------

/** How much longer than the formula says these players take, by size and tier. */
let factors: { [kind: string]: number } = {}
const kindOf = ({ size, tier }: Road): string => `${size}-${tier}`
/** The time as it would be if par were right: src/data/calibration.json is made for real players, not for these. */
const timeOf = (road: Road, { seconds }: Outcome): number => 1000 * seconds / (factors[kindOf(road)] ?? 1)
/** What a finished board is worth. Notes have no say here: the invented players write them where a board needs them. */
const worth = (road: Road, outcome: Outcome, fit: number): number =>
  scoreOf({ effort: road.effort, size: road.size, tier: road.tier, elapsed: timeOf(road, outcome), slips: outcome.slips, hints: outcome.hints, mode: MODES[outcome.mode]!, bare: false, again: false, fit }).total

// Life ------------------------------------------------------------------------------------------------------------------------

/** A finished board of a day. `nth`: he had played so many before. */
interface Entry { kind: string; day: number; nth: number; rung: number; score: number; fit: number }
interface Someone { p: Person; kind: string; skill: Skill; r: Rng }
/**
 * Everybody plays the board that the game offers him, on most days, and after it a stage of the campaign: of the first level at
 * first, and one level higher with every third day, as far as his rung goes. `heard`: how long a board has taken him without help.
 */
function live(name: string, heard: (road: Road, ratio: number) => void = () => {}): { all: Someone[]; entries: Entry[] } {
  const entries: Entry[] = [], all = upTo(PLAYERS, (player): Someone => {
    const kind = MIX[player % MIX.length]!, p = personOf(kind, world.world, rng(`who ${seed} ${name} ${player}`)), r = rng(`days ${seed} ${name} ${player}`), left: Evidence[] = []
    let skill = emptySkill(), nth = 0
    for (let day = 0; day < DAYS; day++) {
      if (r() > p.plays) continue
      // That a board was left shows only when the next day has come.
      skill = left.splice(0).reduce(learn, skill)
      const date = dateAt(day), { rung } = fitRung(skill, { today: date }), road = world.pick(rung, r), before = skill, outcome = play(p, road, r, { learns: true }), { effort, tier, size } = road
      const one: Evidence = { stage: `b${day}`, run: `r${day}`, at: day, day: date, left: outcome.left, tempo: outcome.left ? null : parTime(effort) / timeOf(road, outcome), hints: outcome.hints, slips: outcome.slips, mode: MODES[outcome.mode]!, again: false, effort, tier, size }
      if (outcome.left) left.push(one)
      else {
        const fit = fitOf(before, { date, rung }, date)
        entries.push({ kind, day, nth, rung, score: worth(road, outcome, fit), fit })
        skill = learn(skill, one)
      }
      const stage = world.pick(Math.min(rung, 1 + Math.floor(nth++ / 3)), r), other = play(p, stage, r)
      for (const [board, { left, hints, seconds }] of [[road, outcome], [stage, other]] as const) if (!left && !hints) heard(board, 1000 * seconds / parTime(board.effort))
      p.stage = Math.min(10.5, p.stage + p.learns * Math.max(0.2, 1 - p.stage / 12))
      p.slow *= 1 - p.learns / 10
    }
    return { p, kind, skill: left.reduce(learn, skill), r }
  })
  return { all, entries }
}
if (state === 'calibrated') for (let round = 0; round < 4; round++) {
  const ratios: { [kind: string]: number[] } = {}
  live(`calibration ${round}`, (road, ratio) => (ratios[kindOf(road)] ??= []).push(ratio))
  factors = Object.fromEntries(Object.entries(ratios).map(([kind, list]) => [kind, Math.min(2, Math.max(0.5, part(list, 0.5)))]))
}
const { all, entries } = live('life')

// Everybody on his own board --------------------------------------------------------------------------------------------------

const text = (value: number, digits = 0, width = 6): string => (Number.isFinite(value) ? value.toFixed(digits) : '-').padStart(width)
console.log(`${PLAYERS} players, seed "${seed}", par ${state}: ${Object.entries(factors).map(([kind, factor]) => `${kind} x ${factor.toFixed(2)}`).sort().join(', ') || 'as the formula says'}\n`)

/** Each run is compared with the others of its day: 0 is the first, 1 the last. */
const places = new Map<Entry, number>(), days = upTo(DAYS, day => entries.filter(one => one.day === day).sort((a, b) => b.score - a.score))
for (const list of days) list.forEach((one, i) => places.set(one, (i + 0.5) / list.length))
const settled = entries.filter(({ day }) => day >= SETTLED), scoresOf = (list: readonly Entry[]): number[] => list.map(({ score }) => score), firstTenth = (list: readonly Entry[]): number => percent(list.map(one => places.get(one)! < 0.1))
const byRung = upTo(TOP, i => settled.filter(({ rung }) => rung === i + 1)), middle = part(scoresOf(settled), 0.5), known = byRung.filter(list => list.length >= 100)
console.log(`Everybody on the rung that he is offered, days ${SETTLED + 1} to ${DAYS}\nrung   runs |  mean   25%   50%   75%   90% | of 100 in the first tenth of a day | in the upper half`)
byRung.forEach((list, i) => console.log(`${text(i + 1, 0, 4)} ${text(list.length)} | ${text(mean(scoresOf(list)), 0, 5)} ${[0.25, 0.5, 0.75, 0.9].map(share => text(part(scoresOf(list), share), 0, 5)).join(' ')} | ${text(firstTenth(list), 0, 18)} ${text(percent(list.map(one => places.get(one)! < 0.5)), 0, 33)}`))

// Another board than his own --------------------------------------------------------------------------------------------------

const TRIES = 400, date = dateAt(DAYS)
type Fit = (skill: Skill, own: number, rung: number) => number
const RULES: Readonly<Record<string, Fit>> = {
  'without any fit': () => 1,
  'the root of the effort (first draft)': (_, own, rung) => Math.min(1.25, Math.sqrt(USUAL[rung - 1]!.effort / USUAL[own - 1]!.effort)),
  'the fit of the game': (skill, _, rung) => fitOf(skill, { date, rung }, date),
}
const NAMES = Object.keys(RULES), gains = NAMES.map(() => ({ one: [] as number[], best: [] as number[], up: [] as number[], ninth: [] as number[] }))
for (const { p, skill, r } of all.slice(0, 600)) {
  // The first finished board counts, so whoever leaves one goes on with the next easier one.
  const own = fitRung(skill, { today: date }).rung, tried = upTo(TOP, i => upTo(TRIES, () => { const road = world.pick(i + 1, r), outcome = play(p, road, r); return outcome.left ? null : worth(road, outcome, 1) }))
  Object.values(RULES).forEach((fit, i) => {
    const hoped: number[] = []
    tried.forEach((list, at) => { const by = fit(skill, own, at + 1); hoped.push(mean(list.map(score => (score === null ? hoped[at - 1] ?? 0 : score * by)))) })
    const over = hoped.map(score => score / hoped[own - 1]!), { one, best, up, ninth } = gains[i]!
    if (own > 1) { one.push(over[own - 2]!); best.push(Math.max(...over.slice(0, own - 1))) }
    if (own < TOP) up.push(over[own]!)
    if (own > 9) ninth.push(over[8]!)
  })
}
const more = (list: readonly number[]): number => percent(list.map(gain => gain > 1.03)), change = (list: readonly number[]): number => 100 * (mean(list) - 1)
console.log(`\nWhat another board brings over his own, on average, and how many of a hundred gain more than 3 percent by it\n${''.padEnd(38)}one rung easier | the best easier | one rung harder | from 10-12 to 9`)
NAMES.forEach((name, i) => { const { one, best, up, ninth } = gains[i]!; console.log(`${name.padEnd(38)}${[one, best, up, ninth].map(list => `${text(change(list), 0, 5)}% ${text(more(list), 0, 4)}  `.padEnd(15)).join(' | ')}`) })

// Somebody new ----------------------------------------------------------------------------------------------------------------

const fresh = entries.filter(({ kind, nth }) => kind === 'newcomer' && nth < 5), usual = part(scoresOf(entries), 0.5)
/** What he would get on a board of the middle that is the same for all. */
const same = upTo(600, i => { const r = rng(`same ${seed} ${i}`), p = personOf('newcomer', world.world, r), road = world.pick(5, r), outcome = play(p, road, r); return outcome.left ? 0 : worth(road, outcome, 1) })
console.log(`\nA newcomer gets ${text(part(scoresOf(fresh), 0.5), 0, 0)} with his first five boards (the median of all is ${text(usual, 0, 0)}). On one board for all, of rung 5, he would get ${text(part(same, 0.5), 0, 0)}, and ${text(percent(same.map(score => !score)), 0, 0)} of 100 would not finish it.`)

// Wanted ----------------------------------------------------------------------------------------------------------------------

const say = (what: string, value: string, good: boolean): void => { console.log(`  ${good ? 'yes' : 'NO '}  ${what.padEnd(88)} ${value}`); if (!good) process.exitCode = 1 }
/** Hardly anybody stays on the ninth rung, because the game leads him on to the larger boards. So this is what its boards bring to all those whom it fits. */
const able = all.filter(({ skill }) => outlook(skill, USUAL[8]!).chance >= GOOD), onNinth = able.flatMap(({ p, r }) => upTo(100, () => { const road = world.pick(9, r), outcome = play(p, road, r); return outcome.left ? [] : [worth(road, outcome, 1)] }).flat())
const spread = known.map(list => 100 * (part(scoresOf(list), 0.5) / middle - 1)), second = part(scoresOf(byRung[1]!), 0.5), ninth = part(onNinth, 0.5), { one, best } = gains.at(-1)!
console.log('\nWanted\n')
say('the medians of all rungs lie within 10 percent of the common one', `${text(Math.min(...spread), 0, 0)} to +${text(Math.max(...spread), 0, 0)}`, spread.every(by => Math.abs(by) <= 10))
say(`players of rung 2, and the ${able.length} whom rung 9 fits, get about the same: within 15 percent`, `${text(second, 0, 0)} and ${text(ninth, 0, 0)}`, Math.abs(second / ninth - 1) <= 0.15)
say('no rung has more than twice its share of the first tenth of a day', text(Math.max(...known.map(firstTenth)), 0, 0), known.every(list => firstTenth(list) <= 20))
say('an easier board costs, on average', `${text(change(one), 0, 0)} and ${text(change(best), 0, 0)} percent`, change(one) < -3 && change(best) < -3)
say('fewer than five of a hundred gain more than 3 percent by the best easier board', text(more(best), 1, 0), more(best) < 5)
say('nobody pays for a board that the game has offered him', `${entries.filter(({ fit }) => fit !== 1).length} of ${entries.length}`, entries.every(({ fit }) => fit === 1))
say('a newcomer gets more than three quarters of the usual score from the first board on', text(part(scoresOf(fresh), 0.5) / usual, 2, 0), part(scoresOf(fresh), 0.5) / usual > 0.75)
