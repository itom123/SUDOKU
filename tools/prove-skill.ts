/**
 * Puts src/game/skill.ts to the test. Invented players play real boards, day after day, and the rung that they are offered is
 * compared with the rung that fits them, which is found by letting each of them play all twelve rungs hundreds of times.
 *
 *   node tools/prove-skill.ts [players] [seed]            the whole proof with 2,000 players: some three minutes
 *   node tools/prove-skill.ts gate|rules|worlds|promise   a part of it: the gate alone, other rules beside the skill, other worlds, how honest the chances are
 *
 * It ends with 1 when fewer players than GATE says are within one rung after 10 and after 30 runs: in the usual world, in one with
 * ordinary lapses, and with the par of the first day.
 *
 * The players know nothing of the formulas that are tested. They have seconds, eyes and habits: how long one look for a pattern
 * takes them, how likely they see it, what they do when they are stuck, when they tire. The way through a board is that of the real
 * engine, with only the steps that it really needs, and with the other ways that are open to whoever does not see one of them.
 * What is assumed of people stands in LORE, `personOf` and `play`. Nobody has measured it on our players yet: when there are
 * enough real runs, they take the place of this file.
 *
 * It works in parts of some seconds, at most four at a time, each through tools/safe-run.mjs. The same seed gives the same numbers.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dateAt, pathOf, readDay, RUNGS } from '../src/data/days.ts'
import { decode } from '../src/engine/codec.ts'
import { nextStep } from '../src/engine/logic/grade.ts'
import { LADDER } from '../src/engine/logic/ladder.ts'
import { fillable } from '../src/engine/logic/singles.ts'
import { apply, copyOf, stateOf } from '../src/engine/logic/state.ts'
import type { LogicState, Step, TechniqueId } from '../src/engine/logic/types.ts'
import { rng, type Rng } from '../src/engine/rng.ts'
import type { Shape } from '../src/engine/shape.ts'
import { MODES, parTime } from '../src/game/score.ts'
import { ABOUT, emptySkill, fitRung, learn, TOP, USUAL, type Evidence } from '../src/game/skill.ts'

const at = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url))

// The boards ------------------------------------------------------------------------------------------------------------------

/** What leads on from a wall: under '' the pattern of the engine; under the patterns that he does not see, one after the other, what leads on without them. */
type Ways = { [unseen: string]: number[] | null }
export interface Road {
  rung: number; effort: number; tier: number; size: number
  /** For each digit: how many cells single digits can fill there, in boxes, in lines too, in single cells too. Null: a pattern gives the digit itself. */
  open: ([boxes: number, lines: number, cells: number] | null)[]
  /** What has to be found before the digit of this number. */
  walls: { [digit: number]: Ways[] }
}
interface Source { rung: number; givens: string; effort: number; tier: number }

const TECHNIQUES = LADDER.map(rung => rung.id)
const NUMBER = Object.fromEntries(TECHNIQUES.map((id, i) => [id, i])) as Record<TechniqueId, number>
const SINGLES = new Set<TechniqueId>(['hidden-single-box', 'hidden-single-line', 'naked-single'])

/** Would the step fall if this candidate were still there? Better one yes too many than one too few. */
function restsOn(shape: Shape, { technique, cells, digits, units, fins = [], links = [] }: Step, cell: number, digit: number): boolean {
  if (technique === 'bug') return true
  if (technique === 'naked-single') return cell === cells[0]
  const inUnits = digits.includes(digit) && units.some(unit => shape.units[unit]!.includes(cell))
  if (SINGLES.has(technique)) return inUnits
  return inUnits || cells.includes(cell) || fins.includes(cell) || links.some(({ from, to, strong }) => strong && (from.digit === to.digit
    ? digit === from.digit && shape.units.some(unit => [cell, ...from.cells, ...to.cells].every(one => unit.includes(one))) : from.cells.includes(cell)))
}
/** The engine takes every easy elimination that it meets. A person needs only those that a later step rests on. */
function needed(shape: Shape, steps: readonly Step[]): boolean[] {
  /** When a cell is filled, and when a candidate goes because of a digit: from then on no elimination is needed for it. */
  const filled = new Map<number, number>(), gone = new Map<number, number>()
  steps.forEach(({ place }, i) => place.forEach(({ cell, digit }) => {
    filled.set(cell, i)
    for (const peer of shape.peers[cell]!) if (!gone.has(peer * 16 + digit)) gone.set(peer * 16 + digit, i)
  }))
  const need = steps.map(({ place }) => place.length > 0)
  for (let j = steps.length - 1; j >= 0; j--) {
    need[j] ||= steps[j]!.drop.some(({ cell, digit }) => {
      const end = Math.min(steps.length - 1, filled.get(cell) ?? Infinity, gone.get(cell * 16 + digit) ?? Infinity)
      for (let k = j + 1; k <= end; k++) if (need[k] && restsOn(shape, steps[k]!, cell, digit)) return true
      return false
    })
  }
  return need
}
/** The patterns from here to the next digit for somebody who does not see some of them; null when there is no way. */
function around(state: LogicState, unseen: number[]): number[] | null {
  const rungs = LADDER.filter((_, i) => !unseen.includes(i)), here = copyOf(state), steps: Step[] = []
  for (let step = nextStep(here, Infinity, rungs); step; step = nextStep(here, Infinity, rungs)) {
    steps.push(step)
    apply(here, step)
    if (!step.place.length) continue
    const need = needed(state.shape, steps)
    return steps.filter(({ technique }, i) => need[i] && !SINGLES.has(technique)).map(({ technique }) => NUMBER[technique])
  }
  return null
}
function roadOf({ rung, givens, effort, tier }: Source): Road {
  const { shape, grid } = decode(givens)!, state = stateOf(shape, grid), walk = copyOf(state), steps: Step[] = []
  for (let step = nextStep(walk); step; step = nextStep(walk)) { steps.push(step); apply(walk, step) }
  const need = needed(shape, steps), open: Road['open'] = [], walls: Road['walls'] = {}
  steps.forEach((step, i) => {
    const single = SINGLES.has(step.technique), first = NUMBER[step.technique]
    if (!single && need[i]) {
      const ways: Ways = { '': [first], [first]: around(state, [first]) }
      for (const second of new Set(ways[first])) ways[`${first},${second}`] = around(state, [first, second])
      ;(walls[open.length] ??= []).push(ways)
    }
    for (const _ of step.place) open.push(single ? [fillable(state, 'box').size, fillable(state, 'line').size, fillable(state, 'cell').size] : null)
    apply(state, step)
  })
  return { rung, effort, tier, size: shape.n, open, walls }
}

/** The boards of each rung: those of the first days, and those of the campaign that would pass for one. */
const DAYS = 21
function sources(): Source[] {
  const read = (path: string): unknown => JSON.parse(readFileSync(at(path), 'utf8'))
  const days = Array.from({ length: DAYS }, (_, i) => readDay(read(pathOf(dateAt(i))), dateAt(i)).boards).flat()
  const { levels } = read('src/data/boards/campaign.json') as { levels: { level: number; stages: Omit<Source, 'rung'>[] }[] }
  return [...days, ...levels.flatMap(({ level, stages }) => { const { tier, effort: [low, high] } = RUNGS[level - 1]!; return stages.filter(board => board.tier === tier && board.effort >= low && board.effort <= high).map(board => ({ ...board, rung: level })) })]
    .map(({ rung, givens, effort, tier }) => ({ rung, givens, effort, tier }))
}
/** Working the ways out takes ten seconds, so they are kept as long as boards, ladder and this file stay the same. */
function roadsByRung(): Road[][] {
  const boards = sources(), text = JSON.stringify([boards, LADDER.map(({ id, rating }) => [id, rating])]) + roadOf + around + needed + restsOn
  const folder = at('scratch/prove-skill/roads/'), file = `${folder}${createHash('sha256').update(text).digest('hex').slice(0, 12)}.json`
  if (!existsSync(file)) { rmSync(folder, { recursive: true, force: true }); mkdirSync(folder, { recursive: true }); writeFileSync(file, JSON.stringify(boards.map(roadOf))) }
  const roads = JSON.parse(readFileSync(file, 'utf8')) as Road[]
  return Array.from({ length: TOP + 1 }, (_, i) => roads.filter(({ rung }) => rung === i))
}

// The players -----------------------------------------------------------------------------------------------------------------

/**
 * For each technique how late people learn it, from 0 to 10, and how many seconds one look for it takes a practised player on a 9 x 9
 * board. The order is that of books and apps, not that of our ladder: many know the X-wing long before the hidden triple.
 */
const LORE: Readonly<Record<TechniqueId, readonly [late: number, look: number]>> = {
  'hidden-single-box': [0, 0], 'hidden-single-line': [0.6, 0], 'naked-single': [0.8, 0], pointing: [1.8, 9], claiming: [2.2, 11],
  'naked-pair': [2.2, 18], 'hidden-pair': [3, 32], 'naked-triple': [3.2, 32], 'hidden-triple': [4, 50], 'naked-quad': [4.8, 55], 'hidden-quad': [6.2, 100],
  'x-wing': [3.8, 45], swordfish: [5, 80], jellyfish: [6.4, 120], 'finned-x-wing': [6.6, 90], 'finned-swordfish': [7.4, 130], 'finned-jellyfish': [8.2, 170],
  skyscraper: [4.8, 55], 'two-string-kite': [5, 60], 'turbot-fish': [5.4, 70], 'empty-rectangle': [5.6, 70], 'xy-wing': [4.6, 55], 'xyz-wing': [5.4, 70], 'w-wing': [6, 75],
  'unique-rectangle-1': [5, 40], 'unique-rectangle-2': [5.8, 55], 'unique-rectangle-3': [6.6, 75], 'unique-rectangle-4': [6.4, 60], bug: [5.8, 45],
  'simple-colouring': [6, 90], 'x-chain': [7, 130], 'xy-chain': [7.2, 140], 'als-xz': [8.6, 170], aic: [8, 180], 'grouped-aic': [8.8, 230], 'forcing-chain': [8.4, 260],
}
const LATE = TECHNIQUES.map(id => LORE[id][0]), LOOK = TECHNIQUES.map(id => LORE[id][1])
/** Seconds of a practised player for a look at all boxes, all lines, all single cells of a 9 x 9 board, and for writing a digit. */
const BOXES = 15, LINES = 38, CELLS = 50, WRITE = 1.2
/** From this technique on nobody works without notes. */
const NOTED = NUMBER['naked-pair']

export interface Person {
  /** How far he has come in the lore, and what he knows better or worse than that says. */
  stage: number; gap: number[]
  /** His time against a practised player; the same for looking for patterns only. */
  slow: number; search: number
  /** Wrong digits for each digit. */
  slip: number
  /** So many rounds he looks before he is stuck. Then he takes a hint, guesses, or leaves the board. */
  rounds: number; stuck: readonly [hint: number, guess: number, leave: number]
  /** So often he asks for a digit although he is not stuck. */
  lazy: number
  /** Lapses, which say nothing of his strength: so often he takes a hint on a board that he does not need, and so often he is called away and leaves the board. */
  curious: number; called: number
  /** Minutes until he tires, and until he has had enough of a board. */
  fresh: number; sits: number
  /** How much his time and his eye change from day to day. */
  moodTime: number; moodEye: number
  /** So often the clock runs on while he is away. */
  breaks: number
  mode: number
  /** The share of days on which he plays, and what he learns with each board. */
  plays: number; learns: number
}
const normal = (r: Rng): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
const between = (r: Rng, low: number, high: number): number => low + (high - low) * r()

/** How each kind differs from anybody. `steady` is anybody, from one who has just learned the rules to one who knows it all. */
export const KINDS: Readonly<Record<string, { stage?: readonly [number, number]; more?: (r: Rng, anybody: Person) => Partial<Person> }>> = {
  steady: {},
  learning: { stage: [0.8, 5], more: r => ({ learns: between(r, 0.03, 0.09) }) },
  uneven: { more: r => ({ moodTime: between(r, 0.25, 0.45), moodEye: between(r, 0.5, 1) }) },
  careless: { more: (r, { slow }) => ({ slip: between(r, 0.025, 0.06), stuck: [0.3, 0.6, 0.1], slow: 0.8 * slow }) },
  'quick but shallow': { stage: [0.8, 3.5], more: r => ({ slow: between(r, 0.4, 0.75) }) },
  'slow but deep': { stage: [5.5, 10], more: r => ({ slow: between(r, 1.7, 3.2) }) },
  newcomer: { stage: [0.2, 1.3], more: (r, { sits }) => ({ slow: between(r, 2, 4), stuck: [0.45, 0.2, 0.35], sits: 0.45 * sits, learns: between(r, 0.01, 0.05) }) },
  expert: { stage: [9.2, 10.5], more: r => ({ slow: between(r, 0.4, 0.8) }) },
  'hints for all': { more: r => ({ stuck: [0.97, 0, 0.03], lazy: between(r, 0.05, 0.4) }) },
  'back after half a year': {},
  'a hint on every board': { more: () => ({ curious: 1 }) },
  'a hint on every second': { more: () => ({ curious: 0.5 }) },
}
/** What fits those who take hints as a habit is a matter of taste: here it is the rung on which they need no more than always. So they stand apart, and no headline counts them. */
const APART = ['hints for all', 'a hint on every board', 'a hint on every second'], USUAL_KINDS = Object.keys(KINDS).filter(kind => !APART.includes(kind))
/** The run after which that player is away for half a year. */
const AWAY = 20, HALF_A_YEAR = 180

export function personOf(kind: string, world: World, r: Rng): Person {
  const { stage: [from, to] = [0.6, 10], more } = KINDS[kind]!, stage = between(r, from, to), hint = r(), guess = r(), leave = 0.4 * r(), all = hint + guess + leave
  const anybody: Person = {
    stage, gap: TECHNIQUES.map(() => 0.6 * normal(r)),
    // Who knows more is quicker as a rule, by a factor of three from one end to the other, and with many exceptions.
    slow: 2.1 * Math.exp(0.3 * normal(r) - 0.11 * stage), search: Math.exp(0.3 * normal(r)), slip: 0.008 * Math.exp(0.6 * normal(r)),
    rounds: 2 + r.int(3), stuck: [hint / all, guess / all, leave / all], lazy: 0, curious: 0, called: 0, fresh: between(r, 20, 60), sits: 100 * Math.exp(0.4 * normal(r)),
    moodTime: 0.12, moodEye: 0.15, breaks: 0.07, mode: r() < 0.72 ? 1 : r() < 0.4 ? 0 : 2, plays: between(r, 0.6, 1), learns: 0.004 * r(),
  }
  const person = { ...anybody, ...more?.(r, anybody) }
  return { ...person, ...world.people?.(person, r) }
}

/** `alone`: he has done it himself, or would have. A hint that he did not need takes nothing from that, and being called away neither. */
export interface Outcome { left: boolean; seconds: number; slips: number; hints: number; mode: number; alone: boolean }
/** One board from the first digit to the last, or until he leaves it. With `learns` he gets better by it. `known`: he remembers it. */
export function play(p: Person, road: Road, r: Rng, { learns = false, known = false } = {}): Outcome {
  const { open, walls } = road, size = (road.size / 9) ** 2, slow = p.slow * Math.exp(p.moodTime * normal(r)) * (known ? 0.75 : 1), eye = p.moodEye * normal(r) + (known ? 1 : 0)
  let seconds = 0, slips = 0, hints = 0, mode = p.mode, noted = false, alone = true
  const tired = (): number => 1 + Math.min(0.6, Math.max(0, seconds / 60 - p.fresh) * 0.012)
  const spend = (time: number): void => { seconds += time * slow * tired() }
  const sees = (technique: number): number => 0.97 / (1 + Math.exp(2.2 * (LATE[technique]! - p.stage - p.gap[technique]! - eye)))
  /** What he knows well he also finds quicker. */
  const quick = (technique: number): number => Math.exp(-0.22 * Math.max(-1, Math.min(3, p.stage + p.gap[technique]! - LATE[technique]!)))
  const end = (left: boolean, own = alone && !left): Outcome => ({ left, seconds, slips, hints, mode, alone: own })
  /** He is stuck. False: he leaves the board. A hint makes the run guided, as in the game. */
  function helped(): boolean {
    const what = r()
    if (what < p.stuck[0]) { hints++; mode = 2; alone = false; seconds += 20; return true }
    if (what >= p.stuck[0] + p.stuck[1]) return false
    // Where the game says at once what is wrong, trying is help too.
    if (mode === 2) alone = false
    if (r() < 0.5) spend(35)
    else { slips++; spend(mode === 2 ? 45 : 130 * (0.5 + r())) }
    return true
  }
  /** One look for each pattern of a way, and then for those of the ways around it. */
  function finds(ways: Ways): boolean {
    let unseen = ''
    for (let way = ways[''] ?? null, tries = 0; way && tries < 3; tries++) {
      const missed = way.find(technique => {
        const chance = sees(technique)
        if (chance < 0.03) { spend(12); return true }
        spend(LOOK[technique]! * p.search * quick(technique) * Math.sqrt(size) * (0.5 + r()))
        if (r() >= chance) return true
        if (learns) p.gap[technique]! += 0.06 * Math.max(0, 1 - p.gap[technique]!)
        return false
      })
      if (missed === undefined) return true
      unseen += unseen && ','
      unseen += missed
      way = ways[unseen] ?? null
    }
    return false
  }
  for (let digit = 0; digit < open.length; digit++) {
    for (const ways of walls[digit] ?? []) {
      const pattern = ways['']![0]!
      if (!noted && pattern >= NOTED) { noted = true; spend((mode === 2 ? 8 : 45) * size) }
      let found = false
      // Whoever has got used to being helped does not look twice.
      for (let round = 0; round < p.rounds && !found && !(round && r() < 3 * p.lazy); round++) { found = finds(ways); if (!found) spend(15) }
      if (found) continue
      const before = hints
      if (!helped()) return end(true)
      // A hint shows the pattern. Whoever is near to it learns from that.
      if (learns && hints > before && LATE[pattern]! < p.stage + 2) p.gap[pattern]! += 0.25 * Math.max(0, 1.5 - p.gap[pattern]!)
    }
    if (r() < p.lazy) { hints++; mode = 2; seconds += 12; continue }
    const cells = open[digit]
    /** Among `many` cells he sees one more easily than a single one, and sooner. */
    const spots = (technique: number, many: number, look: number): boolean => {
      const seen = many > 0 && r() < 1 - (1 - sees(technique)) ** many
      if (seen) spend(look * size / (many + 1) * -Math.log(1 - r()))
      return seen
    }
    for (let round = 0; cells; round++) {
      if (spots(0, cells[0], BOXES)) break
      spend(BOXES * size)
      if (spots(1, cells[1], LINES)) break
      spend(0.6 * LINES * size)
      if (spots(2, cells[2], CELLS)) break
      spend(0.4 * CELLS * size)
      if (round < p.rounds) continue
      if (!helped()) return end(true)
      break
    }
    spend(WRITE)
    if (r() < p.slip * (tired() > 1.1 ? 1.6 : 1)) {
      slips++
      // Marked at once, seen as a broken rule, or found much later. Sometimes half the board has to go.
      spend(mode === 2 && r() < 0.5 ? 6 : mode > 0 && r() < 0.45 ? 10 : 40 + 120 * r())
      if (r() < 0.06) seconds *= 1.3
    }
    if (seconds > 60 * p.sits && r() < 0.03) return end(true)
  }
  if (r() < p.breaks) seconds += 200 * Math.exp(normal(r))
  if (r() < p.curious) { hints++; mode = 2 }
  return end(r() < p.called, alone)
}

// The truth -------------------------------------------------------------------------------------------------------------------

const TRIES = 300
const median = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1] ?? 0

/** The players of a world, their boards, and what par should be: the time of a practised player who knows everything. */
export function worldOf(name: string) {
  const world = WORLDS[name]!, roads = roadsByRung(), pick = (rung: number, r: Rng): Road => { const list = roads[rung]!; return list[r.int(list.length)]! }
  const practised: Person = { ...personOf('steady', WORLDS.usual!, rng('practised')), stage: 11, gap: TECHNIQUES.map(() => 0), slow: 1, search: 1, slip: 0.008, rounds: 3, stuck: [1, 0, 0], sits: Infinity, fresh: 40, mode: 1 }
  // The factors that the daily event finds with time, within its bounds of 0.5 and 2.
  const factors = roads.map((_, i) => { const r = rng(`par ${i}`); return Math.min(2, Math.max(0.5, median(Array.from({ length: 500 }, () => { const road = pick(Math.max(1, i), r); return play(practised, road, r).seconds / (parTime(road.effort) / 1000) })))) })
  const parOf = ({ rung, effort }: Road): number => parTime(effort) / 1000 * factors[rung]!

  /** Par over the time of each board of a rung that he finishes without help. It goes on until `enough` is known, 300 times at most. */
  function tryOut(p: Person, rung: number, r: Rng, enough: (tempos: number[], tries: number) => boolean): { alone: number; tempo: number } {
    const tempos: number[] = []
    let tries = 0
    do {
      const road = pick(rung, r), { alone, seconds } = play(p, road, r)
      tries++
      if (alone) tempos.push(parOf(road) / seconds)
    } while (tries < TRIES && !(tries % 25 === 0 && enough(tempos, tries)))
    return { alone: tempos.length / tries, tempo: median(tempos) }
  }
  /**
   * The rung that fits him: the highest that he can do himself at least seven times in ten, and at about par. What he does without
   * need has no say. Whoever is slower than par on boards of single digits is measured by that pace of his own. `skips`: the ninth does
   * not fit him, but one above it does.
   */
  function truthOf(p: Person, r: Rng): { rung: number; skips: boolean } {
    const least = (world.about ?? ABOUT) * Math.min(1, tryOut(p, 1, r, (_, tries) => tries >= 150).tempo)
    const fits = (rung: number): boolean => {
      // Three standard errors on the wrong side of one limit, or on the right side of both, are enough.
      const { alone, tempo } = tryOut(p, rung, r, (tempos, tries) => {
        const over = (tempos.length / tries - 0.7) / Math.sqrt(0.21 / tries), pace = Math.log2(median(tempos) / least) * Math.sqrt(tempos.length) / 0.6
        return over < -3 || (tempos.length > 20 && (pace < -3 || (over > 3 && pace > 3)))
      })
      return alone >= 0.7 && tempo >= least
    }
    let rung = TOP
    while (rung > 1 && !fits(rung)) rung--
    return { rung, skips: rung > 9 && !fits(9) }
  }
  return { world, pick, parOf, truthOf }
}

/** Everything that differs from the usual world. */
export interface World {
  says: string
  people?: (p: Person, r: Rng) => Partial<Person>
  /** The par that the rules see is the one of today, not what it should be. */
  raw?: boolean
  /** Another meaning of "about par" for the truth. */
  about?: number
  /** Beside the board of the day he often plays one again that he has finished before. */
  again?: boolean
}
const WORLDS: Readonly<Record<string, World>> = {
  usual: { says: 'as described' },
  curious: { says: 'one board in five gets a hint that he does not need', people: () => ({ curious: 0.2 }) },
  called: { says: 'one board in five is left, because something calls him away', people: () => ({ called: 0.2 }) },
  lapses: { says: 'one in ten gets such a hint, and one in ten is left like that', people: () => ({ curious: 0.1, called: 0.1 }) },
  asking: { says: 'he takes a hint as soon as he does not see a pattern, and loses no time by looking', people: ({ search }) => ({ rounds: 1, stuck: [0.95, 0, 0.05], search: 0.3 * search }) },
  trying: { says: 'everybody plays guided, and tries a digit where he is stuck', people: () => ({ mode: 2, stuck: [0, 0.95, 0.05] }) },
  rough: { says: 'time and eye change much more from day to day, one clock in five runs on', people: p => ({ moodTime: p.moodTime + 0.15, moodEye: p.moodEye + 0.3, breaks: 0.2 }) },
  patchy: { says: 'what somebody knows depends much less on how far he has come', people: (p, r) => ({ gap: p.gap.map(gap => gap + normal(r)) }) },
  impatient: { says: 'one round less before he is stuck, and he leaves twice as often', people: ({ rounds, stuck: [hint, guess, leave] }) => { const all = 1 + leave; return { rounds: rounds - 1, stuck: [hint / all, guess / all, 2 * leave / all] } } },
  stubborn: { says: 'three rounds more before he is stuck', people: ({ rounds }) => ({ rounds: rounds + 3 }) },
  searchers: { says: 'looking for patterns takes twice as long', people: ({ search }) => ({ search: 2 * search }) },
  again: { says: 'on every third day he also plays a known board once more', again: true },
  raw: { says: 'par as it stands today, wrong by up to a factor of two between the rungs', raw: true },
  strict: { says: 'about par means 0.85 of his own pace, not two thirds', about: 0.85 },
}
/** Of 100 players so many have to be within one rung of the right one after 10 and after 30 runs, or the proof has failed. */
const GATE: Readonly<Record<string, readonly [ten: number, thirty: number]>> = { usual: [87, 94], lapses: [75, 87], raw: [78, 93] }

// The rules that are compared -------------------------------------------------------------------------------------------------

/** What a rule gets to know of a board: no more than browser and server keep. */
interface Seen { day: number; nth: number; road: Road; par: number; outcome: Outcome; again: boolean }
interface Rule { offer(day: number): { rung: number; chance?: number }; learn(seen: Seen): void }

const dateOf = (day: number): string => new Date((20_000 + day) * 86_400_000).toISOString().slice(0, 10)
const evidenceOf = ({ day, nth, road: { effort, tier, size }, par, outcome: { left, seconds, hints, slips, mode }, again }: Seen): Evidence =>
  ({ stage: `board ${nth}`, run: `run ${nth}`, at: nth, day: dateOf(day), left, tempo: left ? null : par / seconds, hints, slips, mode: MODES[mode]!, again, effort, tier, size })
const within = (rung: number): number => Math.min(TOP, Math.max(1, Math.round(rung)))
const wentWell = ({ outcome: { left, hints, seconds }, par }: Seen, timed: boolean): boolean => !left && !hints && (!timed || par / seconds >= ABOUT)

const lastResult = (timed: boolean) => (): Rule => {
  let rung = 1
  return { offer: () => ({ rung }), learn(seen) { rung = within(seen.road.rung + (wentWell(seen, timed) ? 1 : -1)) } }
}
/** Each board counts as one rung above it when it went well, else as two below it: so the mean comes to rest where two of three are won. */
const meanOfTen = (timed: boolean) => (): Rule => {
  const marks: number[] = []
  return { offer: () => ({ rung: marks.length ? within(marks.reduce((all, one) => all + one, 0) / marks.length) : 1 }), learn(seen) { marks.push(seen.road.rung + (wentWell(seen, timed) ? 1 : -2)); if (marks.length > 10) marks.shift() } }
}
/** The first draft of docs/DAILY.md: one number for all, the work of a board that he plays at par. */
function oneNumber(): Rule {
  let theta = Math.log2(70), variance = 2.25, today = 0, asked = 0, rung = 1, bad = 0, shown = 0
  return {
    offer(day) {
      if (day === asked || !shown) return { rung }
      asked = day
      const fits = ({ effort, tier }: { effort: number; tier: number }, i: number) => theta - Math.log2(effort) >= Math.max(0.52 * Math.sqrt(variance + 0.81), Math.log2(0.85) / 0.6) && (i < 9 ? tier <= shown + 1 : shown >= 6)
      const wanted = 1 + USUAL.findLastIndex(fits)
      if (wanted > rung) rung++; else if (wanted < rung && bad > 1) rung = Math.max(1, rung - 1)
      return { rung }
    },
    learn({ day, road: { effort, tier, size }, par, outcome: { left, seconds, hints, slips, mode } }) {
      const work = Math.log2(effort), empty = 0.6 * size * size, noise = left ? 1.8 : [0.8, 0.9, 1.3][mode]!
      const seen = left ? work - 1 : work + Math.min(1.5, Math.log2(par / seconds) / 0.6 - (0.45 * slips + 0.35 * hints) * 50 / empty)
      variance = Math.min(2.25, variance + 0.02 * (day - today)); today = day
      const gain = variance / (variance + noise * noise) / (Math.abs(seen - theta) > 3 * Math.sqrt(variance + noise * noise) ? 3 : 1)
      bad = seen < Math.log2(USUAL[rung - 1]!.effort) - 0.4 ? bad + 1 : 0
      theta += gain * (seen - theta); variance *= 1 - gain
      if (!left && !hints) shown = Math.max(shown, tier)
    },
  }
}
const RULES: Readonly<Record<string, () => Rule>> = {
  skill() {
    let skill = emptySkill()
    return { offer: day => fitRung(skill, { today: dateOf(day) }), learn(seen) { skill = learn(skill, evidenceOf(seen)) } }
  },
  'last result': lastResult(false), 'last result, timed': lastResult(true),
  'mean of ten': meanOfTen(false), 'mean of ten, timed': meanOfTen(true),
  'one number (draft)': oneNumber,
}

// The trials ------------------------------------------------------------------------------------------------------------------

const RUNS = 40, LOOKS = [10, 30] as const
/**
 * One player with one rule. `off`: the rung offered less the true one, after 10 and after 30 runs; `steps`: the same in steps of his
 * own ladder. `turns`: changes of direction. `there`: the run in which he was first offered the rung that is his after 30 runs.
 */
interface Trial { kind: string; off: number[]; steps: number[]; offers: number[]; days: number; turns: number; alone: boolean[]; done: boolean[]; there: number; promised: [rung: number, chance: number, alone: boolean][] }

function trial(kind: string, seed: string, rule: Rule, { world, pick, parOf, truthOf }: ReturnType<typeof worldOf>): Trial {
  const p = personOf(kind, world, rng(`who ${seed}`)), r = rng(`days ${seed}`), out: Trial = { kind, off: [], steps: [], offers: [], days: 0, turns: 0, alone: [], done: [], there: 0, promised: [] }
  let day = 0, nth = 0, last = 0, truth = 1, left: Seen[] = []
  /** That a board was left shows only when the next day has come. */
  const morning = (): void => { left.forEach(rule.learn); left = [] }
  function sit(road: Road, again: boolean): Outcome {
    const outcome = play(p, road, r, { learns: true, known: again }), seen: Seen = { day, nth: nth++, road, par: world.raw ? parTime(road.effort) / 1000 : parOf(road), outcome, again }
    if (outcome.left) left.push(seen); else rule.learn(seen)
    return outcome
  }
  const known: Road[] = []
  for (let run = 1; run <= RUNS; run++) {
    if (kind === 'back after half a year' && run === AWAY + 1) { day += HALF_A_YEAR; p.stage -= 0.8; p.slow *= 1.25; p.learns = 0.04 }
    do day++; while (r() > p.plays)
    morning()
    const { rung, chance } = rule.offer(day), road = pick(rung, r), before = out.offers.at(-1) ?? rung, move = Math.sign(rung - before)
    if (move && last && move !== last) out.turns++
    last = move || last
    const { left: gaveUp, alone } = sit(road, false)
    out.offers.push(rung); out.alone.push(alone); out.done.push(!gaveUp)
    if (chance !== undefined) out.promised.push([rung, chance, alone])
    if (world.again && known.length && r() < 1 / 3) sit(known[r.int(known.length)]!, true)
    if (!gaveUp) known.push(road)
    p.stage = Math.min(10.5, p.stage + p.learns * Math.max(0.2, 1 - p.stage / 12))
    p.slow *= 1 - p.learns / 10
    if (!LOOKS.some(look => look === run)) continue
    // The board of tomorrow is the one that has to fit.
    morning()
    const fits = truthOf(p, rng(`truth ${seed} ${run}`)), off = rule.offer(day + 1).rung - fits.rung, passes = fits.rung > 9 ? fits.skips && fits.rung + off < 9 : fits.rung < 9 && fits.rung + off > 9
    truth = fits.rung
    out.off.push(off)
    out.steps.push(off - Number(passes) * Math.sign(off))
  }
  out.days = day - (kind === 'back after half a year' ? HALF_A_YEAR : 0)
  // Whoever never gets there has a number that lies beyond the last run: JSON knows no infinity.
  out.there = 1 + out.offers.findIndex(rung => rung >= truth) || RUNS + 1
  return out
}

/** So many players of one kind in one world, spread over processes. */
interface Job { rule: string; world: string; kind: string; from: number; to: number; seed: string }
const PART = 50, HANDS = 4
function work(jobs: readonly Job[]): Promise<Map<string, Trial[]>> {
  // Whoever comes first works out the ways through the boards; the others find them there.
  roadsByRung()
  const found = new Map<string, Trial[]>(), left = [...jobs], queue = Array.from({ length: HANDS }, async () => {
    for (let job = left.shift(); job; job = left.shift()) {
      const { rule, world, kind, from, to, seed } = job, child = spawn(process.execPath, [at('tools/safe-run.mjs'), fileURLToPath(import.meta.url), 'part', rule, world, kind, String(from), String(to), seed], { stdio: ['ignore', 'pipe', 'inherit'] })
      let text = ''
      child.stdout.on('data', piece => { text += piece })
      const code = await new Promise<number | null>(done => child.on('close', done))
      if (code) throw new Error(`A part ended with ${code}`)
      const key = `${rule} | ${world}`
      found.set(key, [...found.get(key) ?? [], ...JSON.parse(text) as Trial[]])
    }
  })
  return Promise.all(queue).then(() => found)
}
const jobsFor = (rule: string, world: string, players: number, seed: string, kinds = USUAL_KINDS): Job[] => kinds.flatMap(kind => {
  const each = Math.ceil(players / USUAL_KINDS.length)
  return Array.from({ length: Math.ceil(each / PART) }, (_, i) => ({ rule, world, kind, seed, from: i * PART, to: Math.min(each, (i + 1) * PART) }))
})

// The report ------------------------------------------------------------------------------------------------------------------

const share = (list: readonly unknown[]): number => 100 * list.filter(Boolean).length / Math.max(1, list.length)
const mean = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0) / Math.max(1, list.length)
const near = (list: readonly Trial[], look: 0 | 1, of: 'off' | 'steps' = 'off'): number => share(list.map(trial => Math.abs(trial[of][look]!) <= 1))
const text = (value: number, digits = 0, width = 6): string => value.toFixed(digits).padStart(width)
/** The value that this share of the list does not go beyond. */
const part = (list: number[], share: number): number => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))]!

const HEAD = `${'within one rung of the truth, after'.padEnd(36)}10 runs 30 runs | in his own steps | mean distance | changes in 10 days | without help | finished`
function line(name: string, list: readonly Trial[]): string {
  const distance = (look: 0 | 1) => mean(list.map(({ off }) => Math.abs(off[look]!)))
  return `${name.padEnd(36)}${text(near(list, 0), 1, 7)} ${text(near(list, 1), 1, 7)} | ${text(near(list, 0, 'steps'), 1, 7)} ${text(near(list, 1, 'steps'), 1, 7)}  | ${text(distance(0), 2)} ${text(distance(1), 2)} | ${text(mean(list.map(({ turns, days }) => 10 * turns / days)), 2, 18)} | ${text(share(list.flatMap(({ alone }) => alone)), 0, 12)} | ${text(share(list.flatMap(({ done }) => done)), 0, 8)}`
}
/** What the order asks for, and what came out. */
function wanted(list: readonly Trial[]): void {
  const of = (kind: string) => list.filter(trial => trial.kind === kind), three = (kind: string, how: 'done' | 'alone') => share(of(kind).map(trial => trial[how].slice(0, 3).every(Boolean)))
  const say = (what: string, value: number, digits: number, good: boolean) => console.log(`  ${good ? 'yes' : 'NO '}  ${what.padEnd(88)} ${text(value, digits)}`)
  say('after 10 runs at least 90 percent within one rung', near(list, 0), 1, near(list, 0) >= 90)
  say('after 30 runs at least 97 percent within one rung', near(list, 1), 1, near(list, 1) >= 97)
  say('the same, counted in steps of his own ladder (8 and 10 are neighbours when 9 does not fit)', near(list, 1, 'steps'), 1, near(list, 1, 'steps') >= 97)
  const turns = of('steady').map(({ turns, days }) => 10 * turns / days), there = of('expert').map(trial => trial.there)
  say(`a steady player: fewer than one change of direction in ten days (${text(share(turns.map(many => many >= 1)), 0, 0)} of 100 have more)`, mean(turns), 2, mean(turns) < 1)
  say('nine of ten experts are on their rung with this run (wanted: 12)', part(there, 0.9), 0, part(there, 0.9) <= 12)
  for (const kind of ['newcomer', 'quick but shallow']) say(`first three boards finished: ${kind} (wanted: 90; himself: ${text(three(kind, 'alone'), 0, 0)})`, three(kind, 'done'), 1, three(kind, 'done') >= 90)
}
/** Is a chance of 75 percent worth 75 percent? */
function promises(list: readonly Trial[]): void {
  const all = list.flatMap(({ promised }) => promised.map(([rung, chance, alone], i) => ({ rung, chance, alone, run: i + 1 })))
  const row = (name: string, some: typeof all) => { if (some.length > 50) console.log(`${name.padEnd(36)}${text(100 * mean(some.map(({ chance }) => chance)), 0, 7)} ${text(share(some.map(({ alone }) => alone)), 0, 8)} ${text(some.length, 0, 9)}`) }
  console.log(`\n${'chance to do it himself'.padEnd(36)}promised happened    boards`)
  for (const [from, to] of [[1, 5], [6, 10], [11, 20], [21, RUNS]] as const) row(`runs ${from} to ${to}`, all.filter(({ run }) => run >= from && run <= to))
  for (const low of [0, 0.6, 0.7, 0.8, 0.9]) row(low ? `promised from ${low}` : 'promised less than 0.6', all.filter(({ chance }) => chance >= low && chance < (low ? low + 0.1 : 0.6)))
  RUNGS.forEach((_, i) => row(`rung ${i + 1}`, all.filter(({ rung }) => rung === i + 1)))
}

async function main(what: string, players: number, seed: string): Promise<void> {
  const all = what === 'all', some = Math.ceil(players / 2), rivals = all || what === 'rules' ? Object.keys(RULES).filter(rule => rule !== 'skill') : []
  const worlds = Object.keys(WORLDS).filter(world => world !== 'usual' && (all || what === 'worlds' || (what === 'gate' && world in GATE)))
  const found = await work([...jobsFor('skill', 'usual', players, seed, Object.keys(KINDS)), ...rivals.flatMap(rule => jobsFor(rule, 'usual', some, seed)), ...worlds.flatMap(world => jobsFor('skill', world, some, seed))])
  const get = (rule: string, world = 'usual') => found.get(`${rule} | ${world}`)!, everybody = get('skill'), list = everybody.filter(({ kind }) => !APART.includes(kind)), title = (words: string) => `\n${HEAD.replace('within one rung of the truth, after', words.padEnd(35))}`
  console.log(`${list.length} players, seed "${seed}". A figure near 95 percent is good to ${(100 * Math.sqrt(0.05 * 0.95 / list.length)).toFixed(1)} points.\n\nWanted\n`)
  wanted(list)
  console.log(title('the skill, by kind of player'))
  for (const kind of Object.keys(KINDS)) console.log(line(APART.includes(kind) ? `(apart) ${kind}` : kind, everybody.filter(trial => trial.kind === kind)))
  if (rivals.length) console.log(`\n${HEAD}\n${line('skill', list)}`)
  for (const rule of rivals) console.log(line(rule, get(rule)))
  if (worlds.length) console.log(title('the skill in other worlds'))
  for (const world of worlds) console.log(`${line(world, get('skill', world))}   ${WORLDS[world]!.says}`)
  if (all || what === 'promise') promises(list)

  console.log('\nThe gate\n')
  for (const [world, [ten, thirty]] of Object.entries(GATE)) {
    const there = world === 'usual' ? list : found.get(`skill | ${world}`)
    if (!there) continue
    const good = near(there, 0) >= ten && near(there, 1) >= thirty
    console.log(`  ${good ? 'yes' : 'NO '}  ${`${world}: at least ${ten} and ${thirty} of 100 within one rung after 10 and 30 runs`.padEnd(88)} ${text(near(there, 0), 1)} ${text(near(there, 1), 1)}`)
    if (!good) process.exitCode = 1
  }
}

if (import.meta.main) {
  const [first = 'all', ...rest] = process.argv.slice(2)
  if (first === 'part') {
    const [rule, world, kind, from, to, seed] = rest as [string, string, string, string, string, string], there = worldOf(world)
    console.log(JSON.stringify(Array.from({ length: +to - +from }, (_, i) => trial(kind, `${seed} ${kind} ${+from + i}`, RULES[rule]!(), there))))
  } else if (['all', 'gate', 'rules', 'worlds', 'promise'].includes(first)) await main(first, Number(rest[0] ?? 2000), rest[1] ?? 'proof')
  else await main('all', Number(first) || 2000, rest[0] ?? 'proof')
}
