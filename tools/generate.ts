/**
 * Makes the boards of the game: twelve levels of twelve stages, and daily boards for 53 weeks. What they have to be is written in
 * docs/LEVEL-PLAN.md and stands below as data.
 *
 *   node tools/generate.ts collect <9 | 10 | 12 | 15> [seconds] [workers]   random boards of one shape, kept where the plan has use for them
 *   node tools/generate.ts collect <stage> [seconds] [workers]              the same for one stage that chance seldom meets, as 12-5
 *   node tools/generate.ts pools                                            how many boards wait for each place
 *   node tools/generate.ts select                                           chooses, and writes src/data/boards/campaign.json and daily.json
 *
 * Collecting adds to scratch/generate/<level>.jsonl, so short runs add up; do not run the same shape twice at the same time.
 * After a selection: node tools/verify-boards.ts, then node tools/make-server-boards.ts.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { BoardFile } from '../src/data/boards.ts'
import type { Symmetry } from '../src/engine/dig.ts'
import { LADDER } from '../src/engine/logic/ladder.ts'
import type { TechniqueId } from '../src/engine/logic/types.ts'
import { rng, type Rng } from '../src/engine/rng.ts'
import { SHAPES, type Shape, type ShapeKey } from '../src/engine/shape.ts'

// The plan ------------------------------------------------------------------------------------------------------------------

/** Two numbers with all between them. */
export type Span = readonly [number, number]

export interface LevelPlan {
  level: number
  shape: ShapeKey
  /** The tier of the hardest rung: from this stage on it lies between these two. */
  tiers: readonly (readonly [stage: number, low: number, high: number])[]
  /** The least and the most givens. When the first number is the larger one, the givens fall from it to the second. */
  givens: Span
  /** The work of the first and of the last stage; between them it grows by the same share from stage to stage. */
  effort: Span
  /** The hardest rung itself, from this stage on. */
  hardest?: readonly (readonly [stage: number, id: TechniqueId])[]
  /** How many forcing chains a stage may need. None where nothing is said. */
  forcing?: Readonly<Record<number, Span>>
  /** From this stage on the hardest tier is needed at least twice. The first stage of a level needs it exactly once. */
  twice?: number
  /** Two neighbours must not need the same set of techniques from this tier up. */
  vary?: number
  /** No board may need a rung that counts on one solution. */
  plain?: boolean
}

/**
 * Tier 9 has two rungs, and one of them is kept for the last stages. So in level 9 neighbours are compared by what they need of
 * tiers 8 and 9 together: by tier 9 alone the first ten stages would all be the same.
 */
export const PLAN: readonly LevelPlan[] = [
  { level: 1, shape: '9', tiers: [[1, 1, 1]], givens: [34, 26], effort: [45, 85], hardest: [[1, 'hidden-single-box'], [5, 'hidden-single-line'], [9, 'naked-single']] },
  { level: 2, shape: '9', tiers: [[1, 2, 2]], givens: [25, 30], effort: [65, 105] },
  { level: 3, shape: '9', tiers: [[1, 3, 3]], givens: [25, 30], effort: [74, 115] },
  { level: 4, shape: '9', tiers: [[1, 4, 4]], givens: [25, 30], effort: [76, 125], vary: 4 },
  { level: 5, shape: '9', tiers: [[1, 5, 5]], givens: [25, 30], effort: [82, 145], twice: 5, vary: 5 },
  { level: 6, shape: '9', tiers: [[1, 6, 6]], givens: [25, 30], effort: [88, 170], twice: 5, vary: 6 },
  { level: 7, shape: '9', tiers: [[1, 7, 7]], givens: [25, 30], effort: [105, 230], twice: 5, vary: 7 },
  { level: 8, shape: '9', tiers: [[1, 8, 8]], givens: [25, 30], effort: [135, 700], twice: 5, vary: 8 },
  { level: 9, shape: '9', tiers: [[1, 9, 9]], givens: [24, 30], effort: [400, 2100], twice: 5, vary: 8, forcing: { 11: [0, 1], 12: [0, 1] } },
  { level: 10, shape: '10', tiers: [[1, 3, 5], [3, 6, 7], [6, 8, 8], [10, 8, 9]], givens: [36, 44], effort: [110, 2400], plain: true },
  { level: 11, shape: '12', tiers: [[1, 3, 5], [3, 6, 7], [6, 8, 8], [10, 9, 9]], givens: [54, 64], effort: [160, 3500], plain: true, forcing: { 12: [0, 1] } },
  { level: 12, shape: '15', tiers: [[1, 3, 5], [3, 6, 7], [6, 8, 8], [10, 9, 9]], givens: [92, 108], effort: [330, 8000], plain: true, forcing: { 12: [1, 1] } },
]

/** Monday to Sunday. No two days share an effort, so every week climbs from day to day. */
export const WEEK: readonly { tier: number; givens: Span; effort: Span }[] = [
  { tier: 1, givens: [30, 32], effort: [50, 66] },
  { tier: 2, givens: [25, 30], effort: [72, 83] },
  { tier: 3, givens: [25, 30], effort: [84, 94] },
  { tier: 4, givens: [25, 30], effort: [95, 106] },
  { tier: 5, givens: [25, 30], effort: [107, 121] },
  { tier: 6, givens: [25, 30], effort: [122, 145] },
  { tier: 8, givens: [25, 30], effort: [200, 420] },
]

const STAGES = 12, WEEKS = 53
/** So far a board may lie from the effort that its stage aims at. */
const TOLERANCE = 0.04
/** How many of the twelve boards should have each figure. */
const FIGURES: Readonly<Record<'square' | 'other', Readonly<Partial<Record<Symmetry, number>>>>> = {
  square: { turn: 6, 'left-right': 2, 'up-down': 2, quarter: 2 },
  other: { turn: 6, 'left-right': 3, 'up-down': 3 },
}
/** The figures of the days, over and over. Six and seven have no common divisor, so each weekday goes through all of them. */
const DAY_FIGURES: readonly Symmetry[] = ['turn', 'left-right', 'turn', 'up-down', 'turn', 'quarter']
/** The number of the file. Raise it when boards are exchanged after players have them. */
const VERSION = 1

// What a place asks of its board ----------------------------------------------------------------------------------------------

/**
 * A board in a pool. `kin` is the same for all boards with the same solution, however it is turned: see kinOf. A `step` fits
 * nowhere; it came near to the stage that it names, and the next climb can go on from there.
 */
export interface Candidate extends BoardFile { kin: string; step?: string }

/** One stage or one weekday. */
export interface Place {
  id: string
  shape: ShapeKey
  /** The level in whose file its boards wait. */
  pool: number
  tiers: Span
  givens: Span
  effort: Span
  /** The effort to aim at. */
  target: number
  /** Steps of the hardest tier. */
  uses: Span
  forcing: Span
  /** Must do without the rungs that count on one solution. */
  plain: boolean
  hardest?: TechniqueId
}

const ANY: Span = [1, Infinity], NONE: Span = [0, 0]
const upTo = (count: number): number[] => Array.from({ length: count }, (_, i) => i)
const within = ([low, high]: Span, value: number): boolean => value >= low && value <= high
export const isSquare = (shape: ShapeKey): boolean => SHAPES[shape].r === SHAPES[shape].c

export function stagesOf({ level, shape, tiers, givens: [from, to], effort: [first, last], hardest, forcing, twice = Infinity, plain = false }: LevelPlan): Place[] {
  const { n, size } = SHAPES[shape]
  return upTo(STAGES).map(i => {
    const stage = i + 1, share = i / (STAGES - 1), fallen = Math.round(from + (to - from) * share)
    const givens: Span = from > to ? [fallen, fallen] : [from, to]
    // No digit costs less than an easy single, so a board cannot ask for less than that for each empty cell.
    const target = Math.max(first * (last / first) ** share, (size - givens[1]) * n / 9)
    const [, low, high] = tiers.findLast(([since]) => since <= stage)!, theme = hardest?.findLast(([since]) => since <= stage)?.[1]
    return {
      id: `${level}-${stage}`, shape, pool: level, tiers: [low, high], givens, target, effort: [target * (1 - TOLERANCE), target * (1 + TOLERANCE)],
      // Level 1 has nothing easier than its own tier.
      uses: stage === 1 && level > 1 ? [1, 1] : stage >= twice ? [2, Infinity] : ANY,
      forcing: forcing?.[stage] ?? NONE, plain, ...(theme ? { hardest: theme } : {}),
    }
  })
}
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
export const DAY_PLACES: readonly Place[] = WEEK.map(({ tier, givens, effort }, day) => ({
  id: DAYS[day]!, shape: '9', pool: tier, tiers: [tier, tier], givens, effort, target: Math.sqrt(effort[0] * effort[1]), uses: ANY, forcing: NONE, plain: false,
}))
export const PLACES: readonly Place[] = [...PLAN.flatMap(stagesOf), ...DAY_PLACES]

/** The hardest rung that a board needs. */
export const topOf = ({ techniques }: BoardFile): TechniqueId => LADDER.findLast(({ id }) => techniques[id])!.id
export const givensOf = ({ givens }: BoardFile): number => givens.length - givens.split('.').length + 1
/** The steps of the hardest tier. */
export const usesOf = ({ techniques, tier }: BoardFile): number => LADDER.reduce((sum, rung) => sum + (rung.tier === tier ? techniques[rung.id] ?? 0 : 0), 0)
export const isPlain = ({ techniques }: BoardFile): boolean => !LADDER.some(({ id, uniqueness }) => uniqueness && techniques[id])

export const fits = (place: Place, board: BoardFile): boolean =>
  within(place.tiers, board.tier) && within(place.effort, board.effort) && within(place.givens, givensOf(board)) && within(place.uses, usesOf(board))
  && within(place.forcing, board.techniques['forcing-chain'] ?? 0) && (!place.plain || isPlain(board)) && (!place.hardest || topOf(board) === place.hardest)

/**
 * A mark of a solution that stays the same when the board is turned or mirrored, when digits change their names, and when rows,
 * columns or whole bands change places. So two boards with different marks are no copies of each other. It counts how each line
 * passes into every other one: read as "this digit becomes that one", the digits run in circles, and their lengths stay.
 */
export function kinOf({ n, r, c }: Shape, solution: ArrayLike<number>): string {
  const circles = (from: number[], to: number[]): string => {
    const next = new Map(from.map((digit, i) => [digit, to[i]!])), lengths: number[] = []
    for (const start of from) {
      let length = 0
      for (let at = start; next.has(at); length++) { const then = next.get(at)!; next.delete(at); at = then }
      if (length) lengths.push(length)
    }
    return lengths.sort((a, b) => a - b).join('.')
  }
  const marksOf = (lines: number[][], band: number): string => lines.map((line, i) => lines
    .flatMap((other, j) => (i === j ? [] : [(Math.floor(i / band) === Math.floor(j / band) ? '=' : '') + circles(line, other)])).sort().join()).sort().join(' ')
  const rows = marksOf(upTo(n).map(row => upTo(n).map(i => solution[row * n + i]!)), r), columns = marksOf(upTo(n).map(col => upTo(n).map(i => solution[i * n + col]!)), c)
  return createHash('sha256').update((r === c ? [rows, columns].sort() : [rows, columns]).join('|')).digest('base64url').slice(0, 16)
}

// The pools -------------------------------------------------------------------------------------------------------------------

const at = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url))
const poolFile = (pool: number): string => at(`scratch/generate/${pool}.jsonl`)
export function readPool(pool: number): Candidate[] {
  if (!existsSync(poolFile(pool))) return []
  // A whole line ends with a string. The last one can be cut when a run was stopped.
  return readFileSync(poolFile(pool), 'utf8').split('\n').filter(line => line.endsWith('"}')).map(line => JSON.parse(line) as Candidate)
}

/** A place takes no more boards with the same figure and the same hardest rung than this, so the rare ones do not drown. */
const ENOUGH = 30

/** Remembers what waits for some places, and says of a board whether one of them has use for it. */
export function sorter(places: readonly Place[]): (board: Candidate) => boolean {
  const counts = new Map<string, number>(), known = new Set<string>()
  return board => {
    // A climb brings many boards with the same solution, and only one of them can be chosen.
    const open = places.filter(place => fits(place, board) && !known.has(`${place.id} ${board.kin}`))
    const keys = open.map(({ id }) => `${id} ${board.symmetry} ${topOf(board)}`)
    if (keys.every(key => (counts.get(key) ?? 0) >= ENOUGH)) return false
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
    for (const { id } of open) known.add(`${id} ${board.kin}`)
    return true
  }
}

/** Starts workers and adds what they find to the pools. */
async function collect(what: string, seconds: number, workers: number): Promise<void> {
  const shape = PLACES.find(({ id }) => id === what)?.shape ?? what, places = PLACES.filter(place => place.shape === shape)
  if (!places.length) throw new Error(`${what} is neither a shape nor a stage`)
  const wants = sorter(places), steps = new Set<string>(), name = Date.now().toString(36)
  for (const pool of new Set(places.map(place => place.pool))) for (const board of readPool(pool)) { if (board.step) steps.add(board.givens); else wants(board) }
  mkdirSync(at('scratch/generate'), { recursive: true })
  let made = 0, found = 0, kept = 0
  const take = (line: string): void => {
    const board = JSON.parse(line) as Candidate | { made: number }
    if ('made' in board) { made += board.made; return }
    found++
    if (board.step ? steps.has(board.givens) : !wants(board)) return
    if (board.step) steps.add(board.givens)
    kept++
    appendFileSync(poolFile(places.find(place => place.id === board.step || fits(place, board))!.pool), `${line}\n`)
  }
  await Promise.all(upTo(workers).map(i => new Promise<void>((done, fail) => {
    const worker = spawn(process.execPath, [at('tools/safe-run.mjs'), at('tools/generate-worker.ts'), what, String(seconds), `${name}-${i}`], { stdio: ['ignore', 'pipe', 'inherit'] })
    createInterface({ input: worker.stdout }).on('line', take)
    worker.on('close', code => (code ? fail(new Error(`A worker ended with ${code}`)) : done()))
  })))
  console.log(`${what}: ${made} boards made, ${found} of use, ${kept} added`)
}

/** What waits for each place: how many boards, with which figures, and which hardest rungs. */
function showPools(): void {
  const count = (list: string[]): string => [...new Set(list)].map(one => `${one} ${list.filter(other => other === one).length}`).join(', ')
  for (const pool of new Set(PLACES.map(place => place.pool))) {
    const boards = readPool(pool).filter(({ step }) => !step)
    console.log(`\n${pool}.jsonl: ${boards.length} boards`)
    for (const place of PLACES) if (place.pool === pool) {
      const here = boards.filter(board => fits(place, board))
      console.log(`  ${place.id.padEnd(9)} effort ${place.target.toFixed(0).padStart(4)}  ${String(here.length).padStart(4)}  ${count(here.map(board => board.symmetry))}  |  ${count(here.map(topOf))}`)
    }
  }
}

// The choice ------------------------------------------------------------------------------------------------------------------

/** No two boards of a level may share more than this part of their givens' places. */
const LIKENESS = 0.8
export function likeness(a: string, b: string): number {
  let shared = 0, ofA = 0, ofB = 0
  for (let i = 0; i < a.length; i++) { const inA = a[i] !== '.', inB = b[i] !== '.'; if (inA) ofA++; if (inB) ofB++; if (inA && inB) shared++ }
  return shared / Math.min(ofA, ofB)
}
const BROKEN = 1000
/** Boards with many places in common look like one board. Up to six in ten nobody minds. The same solution twice is as bad as the same figure. */
function crowdOf(boards: readonly Candidate[]): number {
  let price = 0
  boards.forEach((a, i) => boards.slice(0, i).forEach(b => {
    const share = likeness(a.givens, b.givens)
    price += a.kin === b.kin || share > LIKENESS ? BROKEN : 60 * Math.max(0, share - 0.6)
  }))
  return price
}

/** What the search looks at, worked out once for each board. */
interface Look { board: Candidate; top: TechniqueId; fresh: string; givens: number }

/**
 * Twelve boards for a level, each within the bounds of its stage. Among them a rule that is broken costs 1,000: effort that does
 * not rise, a technique of the level that is never the hardest, neighbours that need the same, a figure that is missing. The
 * rest is taste: close to the aim, a change from stage to stage, and rather first the fuller boards and the easier ones of the
 * new techniques. From random choices each stage in turn takes the board that goes best with the other eleven, until none
 * changes any more.
 */
export function choose(plan: LevelPlan, pool: readonly Candidate[], random: Rng, tries = 60): Candidate[] {
  const places = stagesOf(plan), from = plan.vary ?? 6, [fewest, most] = plan.givens
  const looks = pool.map((board): Look => ({ board, givens: givensOf(board), top: topOf(board), fresh: LADDER.filter(({ id, tier }) => tier >= from && board.techniques[id]).map(({ id }) => id).join() }))
  const lists = places.map(place => looks.filter(({ board }) => fits(place, board)))
  const missing = places.filter((_, i) => !lists[i]!.length)
  if (missing.length) throw new Error(`There is no board yet for ${missing.map(({ id }) => id).join(', ')}`)
  const found = new Set(lists.flat().map(({ top }) => top)), wanted = LADDER.filter(({ id, tier }) => tier === plan.level && found.has(id)).map(({ id }) => id)
  const figures = Object.entries(FIGURES[isSquare(plan.shape) ? 'square' : 'other']) as [Symmetry, number][]

  const priceOf = (picks: readonly Look[]): number => {
    let price = 0
    for (let i = 0; i < picks.length; i++) {
      const { board, top, fresh, givens } = picks[i]!, before = picks[i - 1], share = i / (STAGES - 1)
      price += (Math.log(board.effort / places[i]!.target) * 80) ** 2 + 4 * ((most - givens) / (most - fewest) - share) ** 2
      if (wanted.length > 1 && wanted.includes(top)) price += 3 * (wanted.indexOf(top) / (wanted.length - 1) - share) ** 2
      if (!before) continue
      if (before.board.effort >= board.effort) price += BROKEN
      if (before.fresh === fresh) price += plan.vary ? BROKEN : 2
      if (before.top === top) price += 2
      if (before.board.symmetry === board.symmetry) price += 3
    }
    for (const id of wanted) { let count = 0; for (const { top } of picks) if (top === id) count++; price += count ? count * count / 4 : BROKEN }
    for (const [figure, share] of figures) {
      let count = 0
      for (const { board } of picks) if (board.symmetry === figure) count++
      price += !count || (figure === 'turn' && Math.abs(count - share) > 1) ? BROKEN : 3 * (count - share) ** 2
    }
    return price
  }

  let best: Look[] | null = null, least = Infinity
  for (let attempt = 0; attempt < tries; attempt++) {
    const picks = lists.map(list => list[random.int(list.length)]!)
    let price = priceOf(picks)
    for (let again = true; again;) {
      again = false
      for (const i of random.shuffle(upTo(STAGES))) for (const look of lists[i]!) {
        const before = picks[i]!
        picks[i] = look
        const now = priceOf(picks)
        if (now < price) { price = now; again = true } else picks[i] = before
      }
    }
    price += crowdOf(picks.map(({ board }) => board))
    if (price < least) { best = picks; least = price }
  }
  if (!best || least >= BROKEN) throw new Error(`Level ${plan.level}: no choice keeps every rule (price ${least.toFixed(0)}). Collect more boards.`)
  return best.map(({ board }) => board)
}

/** Boards for 53 weeks of one weekday: the figures in turn, and of the hardest rungs always the one that came least so far. */
export function chooseDays(day: number, pool: readonly Candidate[], random: Rng): Candidate[] {
  const place = DAY_PLACES[day]!, uses = new Map<TechniqueId, number>()
  const figureOf = (week: number): Symmetry => DAY_FIGURES[(week * WEEK.length + day) % DAY_FIGURES.length]!
  const left = random.shuffle(pool.filter(board => fits(place, board)))
  const chosen = upTo(WEEKS).map(week => {
    const ofFigure = left.filter(board => board.symmetry === figureOf(week))
    if (!ofFigure.length) throw new Error(`There are too few boards for ${place.id}: ${figureOf(week)}`)
    const next = ofFigure.reduce((best, board) => ((uses.get(topOf(board)) ?? 0) < (uses.get(topOf(best)) ?? 0) ? board : best))
    uses.set(topOf(next), (uses.get(topOf(next)) ?? 0) + 1)
    left.splice(left.indexOf(next), 1)
    return next
  })
  // The rare rungs came first, so the order is drawn once more: each week a board of its figure, if possible with another rung than the week before.
  const weeks: Candidate[] = []
  for (const week of upTo(WEEKS)) {
    const ofFigure = random.shuffle(chosen.filter(board => board.symmetry === figureOf(week) && !weeks.includes(board))), before = weeks.at(-1)
    weeks.push(ofFigure.find(board => !before || topOf(board) !== topOf(before)) ?? ofFigure[0]!)
  }
  return weeks
}

/** One board to a line, so that a change can be seen. */
const lineOf = ({ givens, rating, tier, effort, symmetry, techniques }: BoardFile, id?: string): string =>
  JSON.stringify({ ...(id ? { id } : {}), givens, rating, tier, effort, symmetry, techniques })
const listOf = (lines: string[]): string => `[\n${lines.join(',\n')}\n]`
const head = (): string => `"version":${VERSION},"made":"${new Date().toISOString().slice(0, 10)}"`

function select(): void {
  const taken = new Set<string>(), free = (pool: number): Candidate[] => readPool(pool).filter(({ kin, step }) => !step && !taken.has(kin))
  const keep = (boards: Candidate[]): Candidate[] => { for (const { kin } of boards) taken.add(kin); return boards }
  const levels = PLAN.map(plan => {
    const pool = free(plan.level), boards = keep(choose(plan, pool, rng(`level ${plan.level}`)))
    console.log(`level ${plan.level}: from ${pool.length} boards; ${boards.map(board => `${topOf(board)} ${board.effort}`).join(', ')}`)
    return `{"level":${plan.level},"shape":"${plan.shape}","stages":${listOf(boards.map((board, i) => lineOf(board, `${plan.level}-${i + 1}`)))}}`
  })
  const days = DAY_PLACES.map(({ id, pool }, day) => {
    const boards = keep(chooseDays(day, free(pool), rng(id))), tops = boards.map(topOf)
    console.log(`${id}: ${[...new Set(tops)].map(top => `${top} ${tops.filter(other => other === top).length}`).join(', ')}`)
    return listOf(boards.map(board => lineOf(board)))
  })
  const files = { campaign: `{${head()},"levels":${listOf(levels)}}\n`, daily: `{${head()},"days":${listOf(days)}}\n` }
  mkdirSync(at('src/data/boards'), { recursive: true })
  for (const [name, text] of Object.entries(files)) {
    // Written beside its place first: nobody ever finds half a file.
    const target = at(`src/data/boards/${name}.json`)
    writeFileSync(`${target}.new`, text)
    renameSync(`${target}.new`, target)
  }
}

if (import.meta.main) {
  const [what, which = '9', seconds = '45', workers = '6'] = process.argv.slice(2)
  if (what === 'collect') await collect(which, Number(seconds), Math.min(6, Number(workers)))
  else if (what === 'pools') showPools()
  else if (what === 'select') select()
  else { console.log('collect <shape or stage> [seconds] [workers] | pools | select'); process.exitCode = 1 }
}
