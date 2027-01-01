/**
 * A ranking of players who do not exist, for tests and for looking at the page. Their runs are drawn by chance from a fixed
 * seed and scored with the real formula, so that the tapes look like those of real players. The product never uses this file.
 */
import { STAGES } from '../../data/boards.ts'
import { rng } from '../../engine/rng.ts'
import { dayId } from '../../game/campaign.ts'
import { factsOf } from '../../game/daily.ts'
import { MODES, parTime, scoreOf, type Kind, type Mode, type Score } from '../../game/score.ts'
import type { BestRun, PlayerCard, Ranking, RankRow, Span, Trace } from '../../net/ranking.ts'
import { ROWS, strengthOf, tapeSign, TRACE } from '../../../worker/src/ranking-wire.ts'

export interface SampleOptions {
  players?: number
  /** My own rank of all time; 0: I have no run yet, null: I am not in the ranking. */
  me?: number | null
  seed?: string
  /** How far the best of them have come, 0 to 1 of the campaign. */
  reach?: number
  now?: number
  /** The day whose ranking is asked for, YYYY-MM-DD; else that of `now`. On another day everybody has played another board. */
  day?: string
}
interface Run { stage: string; at: number; index: number; score: Score; elapsed: number; slips: number; hints: number; mode: Mode; effort: number }
interface Player { id: string; name: string; runs: Run[]; day: { rung: number; elapsed: number; slips: number; hints: number; score: Score; mode: Mode; trace: Trace }; now: RankRow['now'] }

/** Long ones, equal ones, several scripts, and signs that a page must not take for its own. */
const NAMES = ['Mira', 'tomasz_k', '서연', 'O. Lindqvist', '小林', 'Alex', 'Bartholomew Featherstone', 'jun', 'Nadia', '阿远', 'Alex', 'Pi', '하늘을나는스도쿠고래', 'R. Achterberg', 'noor', 'Ødegaard', '<b>Eve</b>', 'Ines', 'K', '김민준', 'theo', 'Wren Abernathy-Oyelaran', '林', 'Sol']
const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 27, 14, 5)
const dateOf = (at: number): string => new Date(at).toISOString().slice(0, 10)

export function samplePlayers({ players = 23, seed = 'ranking', reach = 1, now = NOW, day = dateOf(now) }: SampleOptions = {}): Player[] {
  return Array.from({ length: players }, (_, p) => {
    let random = rng(`${seed}-${p}`)
    const between = (a: number, b: number) => a + (b - a) * random()
    // The first of them have come far; most are somewhere in the first levels.
    const far = (1 - p / Math.max(8, players)) ** 1.6 * reach, count = Math.max(1, Math.round(STAGES.length * Math.min(1, far * between(0.8, 1.08))))
    const speed = between(0.5, 1.3) * (0.75 + 0.5 * far), care = between(0.1, 1.6) * (1.3 - far), courage = between(0, 1), bold = random() < 0.3
    /** Most values lie near 1, a few far from it. */
    const about = (spread: number) => Math.exp(spread * (random() + random() + random() - 1.5) * 2)
    const play = (effort: number, spread = 0.6, ofDay?: Kind & { fit: number }) => {
      const luck = random(), mode: Mode = luck < courage * 0.75 ? 'strict' : luck < 0.93 ? 'classic' : 'guided'
      const elapsed = Math.round(parTime(effort, ofDay) / speed * about(spread))
      const slips = Math.floor(-Math.log(1 - random()) * care * 0.9), hints = mode === 'guided' ? Math.floor(between(0, 4)) : 0
      return { mode, elapsed, slips, hints, score: scoreOf({ effort, elapsed, slips, hints, mode, bare: bold && random() < 0.4, again: random() < 0.06 && !ofDay, ...ofDay }) }
    }
    const runs = STAGES.map(({ id, effort }, index): Run => ({ stage: id, index, effort, at: now - Math.round((count - index) * between(0.2, 0.5) * DAY), ...play(effort) }))
      // In the last level that is open some boards are still missing.
      .filter(({ index }) => index < count - 5 || (index < count + 4 && random() < 0.6))
    const next = STAGES[Math.min(count, STAGES.length - 1)]!, rung = Math.min(12, Math.max(1, Math.round(12 * Math.sqrt(far) + between(-1, 1))))
    const playing = random() < 0.16 ? { stage: random() < 0.15 ? dayId(dateOf(now), rung) : next.id, share: Math.round(between(0.05, 0.95) * 100) / 100 } : null
    // Whoever has come far has harder boards on a day too, and now and then he takes one that is not his. What his board asks for is what boards of its rung ask for.
    random = rng(`${seed}-${p}-${day}`)
    const { effort, tier, size, empty } = factsOf(dayId(day, rung))!, own = play(effort, 0.4, { size, tier, fit: random() < 0.1 ? 0.8 : random() < 0.1 ? 1.12 : 1 })
    // A few digits take long to find, and others follow from them at once.
    const steps = Array.from({ length: Math.min(TRACE, empty) }, () => about(1.3)), whole = sum(steps)
    let clock = 0
    const trace: Trace = steps.map((step): Trace[number] => [Math.round((clock += step) / whole * own.elapsed / 1000), 0])
    for (let i = 0; i < own.slips; i++) trace.push([Math.round(between(0.05, 0.95) * own.elapsed / 1000), 1])
    trace.sort((a, b) => a[0] - b[0])
    return { id: `p${p}`, name: NAMES[p % NAMES.length]!, runs, day: { ...own, rung, trace }, now: playing }
  })
}
const sum = (numbers: readonly number[]) => numbers.reduce((all, one) => all + one, 0)

function rowOf({ id, name, runs, day, now }: Player, span: Span, week: number): Omit<RankRow, 'rank' | 'me'> {
  const all = span === 'day' ? [{ ...day, effort: 0, at: week, index: -1, stage: '' }] : runs.filter(run => span === 'all' || run.at >= week), count = Math.max(1, all.length)
  const tape = Array.from({ length: STAGES.length }, () => '0')
  for (const { index, mode, score, effort } of all) if (index >= 0) tape[index] = tapeSign(mode, strengthOf(score.total, effort))
  return {
    id, name, score: sum(all.map(run => run.score.total)), boards: all.length, clean: all.filter(run => !run.slips && !run.hints).length,
    slips: Math.round(sum(all.map(run => run.slips)) / count * 10) / 10, tempo: Math.round(sum(all.map(run => (run.score.tempo - 0.5) / Math.max(0.01, 1.5 - run.score.tempo))) / count * 100) / 100,
    modes: MODES.map(mode => all.filter(run => run.mode === mode).length) as [number, number, number], tape: span === 'day' ? '' : tape.join(''), now, last: Math.max(0, ...all.map(run => run.at)),
    ...(span === 'day' && { trace: day.trace, rung: day.rung }),
  }
}
export function sampleRanking(span: Span, options: SampleOptions = {}): Ranking {
  const { me = 7, now = NOW, day = dateOf(now) } = options, week = now - 6.6 * DAY, players = samplePlayers(options)
  const ranked = (of: Span) => players.map(player => rowOf(player, of, week)).filter(row => row.boards).sort((a, b) => b.score - a.score)
  // I am one and the same player, whatever is counted.
  const own = me ? (span === 'all' ? ranked(span) : ranked('all'))[me - 1]?.id : undefined
  const rows = ranked(span).map((row, i): RankRow => ({ ...row, rank: i + 1, me: row.id === own, ...(row.id === own && { name: 'Kestrel' }) }))
  const mine = rows.find(row => row.me)
  const blank: RankRow = { id: own ?? 'me', name: 'Kestrel', me: true, rank: rows.length + 1, score: 0, boards: 0, clean: 0, slips: 0, tempo: 0, modes: [0, 0, 0], tape: span === 'day' ? '' : '0'.repeat(STAGES.length), now: null, last: 0 }
  return {
    // As the server counts: with my own row, which stands last before my first run.
    span, of: rows.length + Number(me !== null && !mine), until: span === 'all' ? null : span === 'week' ? Date.UTC(2026, 11, 28) : Date.parse(day) + 37 * 3_600_000, mine: { shown: me !== null, name: null },
    rows: [...rows.slice(0, ROWS), ...(me !== null && !mine ? [blank] : mine && mine.rank > ROWS ? [mine] : [])],
  }
}
export function sampleCard(id: string, options: SampleOptions = {}): PlayerCard | null {
  const row = [...sampleRanking('all', options).rows].find(one => one.id === id), player = samplePlayers(options).find(one => one.id === id)
  if (!row) return null
  const best = [...(player?.runs ?? [])].sort((a, b) => b.score.total - a.score.total).slice(0, 12).map(({ stage, score, elapsed, slips, mode, at }): BestRun => ({ stage, score, elapsed, slips, mode, at }))
  return { ...row, best }
}
