/**
 * What a guest has scored on this device. It is reckoned as the server does it, but never sent, and does not count later:
 * it goes when the guest signs in or deletes his data.
 */
import { ref } from 'vue'
import { stageOf } from '../../data/boards.ts'
import { isOpen } from '../../data/days.ts'
import { decode } from '../../engine/codec.ts'
import { STAGE_COUNT, dayOf, placeOf } from '../../game/campaign.ts'
import { boardOf } from '../../game/daily.ts'
import { replay, slipsOf, type Entry, type Run } from '../../game/run.ts'
import { MODES, parTime, scoreOf, type Mode } from '../../game/score.ts'
import type { RankRow, Span, Trace } from '../../net/ranking.ts'
import { strengthOf, tapeSign } from '../../../worker/src/ranking-wire.ts'
import { fitFor, session } from '../app/session.ts'
import { EMPTY } from './tape.ts'

interface Kept { stage: string; score: number; strength: number; mode: Mode; hints: number; slips: number; tempo: number; at: number; trace?: Trace }
const KEY = 'ag-sudoku:scores', DAY = 86_400_000

const isKept = (one: Partial<Kept> | null): boolean => typeof one?.stage === 'string' && (placeOf(one.stage) ?? dayOf(one.stage)) !== null && MODES.includes(one.mode!) && [one.score, one.strength, one.hints, one.slips, one.tempo, one.at].every(Number.isFinite)
/** Null when this browser keeps nothing. */
function read(): Kept[] | null {
  try { const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(list) ? list.filter(isKept) : [] } catch { return null }
}
const runs = ref<readonly Kept[]>(read() ?? [])
function write(list: readonly Kept[]): void {
  runs.value = list
  try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY) } catch { /* it lasts until the page closes */ }
}
export const emptyDevice = (): void => { if (runs.value.length) write([]) }

/** Monday 00:00 UTC of the week in which this moment lies. The first of January 1970 was a Thursday. */
export const weekOf = (at: number): number => Math.floor((at / DAY + 3) / 7) * 7 * DAY - 3 * DAY

export async function keepOnDevice({ stage, elapsed, run }: { stage: string; elapsed: number; run: Run }, now = Date.now()): Promise<void> {
  const day = dayOf(stage), fit = fitFor(stage), file = day ? await boardOf(stage) : stageOf(stage), board = file && decode(file.givens)
  if (!file || !board) return
  // The board is finished, so its solution is what stands on it.
  const solution = board.grid.slice()
  for (const { cell, digit } of run.log) solution[cell] = digit
  runs.value = read() ?? runs.value // another tab may have added something
  const before = runs.value.filter(kept => (day ? dayOf(kept.stage)?.date === day.date : kept.stage === stage))
  // Of the twelve boards of a day the first one counts that is finished, and only as long as the day is open.
  if (solution.includes(0) || (day && (before.length || !isOpen(day.date, now)))) return
  const facts = replay({ shape: board.shape, givens: board.grid, solution, effort: file.effort, tier: file.tier }, run, Math.round(elapsed), before.length > 0)
  if (typeof facts === 'string') return
  const { total } = scoreOf({ ...facts, ...(fit !== undefined && { fit }) })
  const kept: Kept = {
    stage, score: total, strength: strengthOf(total, file.effort), mode: facts.mode, hints: facts.hints, slips: facts.slips, tempo: parTime(file.effort, facts) / Math.max(1, facts.elapsed), at: now,
    ...(day && { trace: traceOf({ log: run.log, mode: facts.mode }, solution) }),
  }
  // The best run of a board stays, and all of the last week.
  write([...runs.value, kept].filter((one, _, all) => one.at > now - 8 * DAY || !all.some(other => other.stage === one.stage && other.score > one.score)))
}
/** The course of a finished run, as the server shows it to the others: when each digit that stayed was written, and when a slip was made. */
export function traceOf({ log, mode }: Pick<Run, 'log' | 'mode'>, solution: ArrayLike<number>): Trace {
  const stayed = new Map(log.map(entry => [entry.cell, entry])), moments = (entries: Iterable<Entry>, kind: 0 | 1): Trace => Array.from(entries, ({ at }) => [Math.floor(at / 1000), kind])
  return [...moments(stayed.values(), 0), ...moments(slipsOf(log, solution, mode), 1)].sort((a, b) => a[0] - b[0])
}

/** The row of the guest, as the server would write it. Boards whose record is gone count no more. `day`: the date, where one day is meant. */
export function deviceRow(span: Span, day: string, name: string, now = Date.now()): RankRow {
  const best = new Map<string, Kept>()
  for (const run of runs.value) {
    const date = dayOf(run.stage)?.date
    if (!session.records.has(run.stage) || (span === 'day' ? date !== day : date !== undefined) || (span === 'week' && run.at < weekOf(now))) continue
    if (run.score > (best.get(run.stage)?.score ?? 0)) best.set(run.stage, run)
  }
  const all = [...best.values()], first = span === 'day' ? all[0] : undefined, mean = (of: (run: Kept) => number) => (all.length ? all.reduce((sum, run) => sum + of(run), 0) / all.length : 0)
  const tape = Array.from(EMPTY)
  for (const { stage, mode, strength } of all) { const place = placeOf(stage); if (place) tape[(place.level - 1) * STAGE_COUNT + place.stage - 1] = tapeSign(mode, strength) }
  return {
    id: '', name, me: true, rank: 0, score: all.reduce((sum, run) => sum + run.score, 0), boards: all.length, clean: all.filter(run => !run.slips && !run.hints).length,
    slips: Math.round(mean(run => run.slips) * 10) / 10, tempo: Math.round(mean(run => run.tempo) * 100) / 100,
    modes: MODES.map(mode => all.filter(run => run.mode === mode).length) as [number, number, number],
    tape: span === 'day' ? '' : tape.join(''), now: null, last: Math.max(0, ...all.map(run => run.at)), ...(span === 'day' && { trace: first?.trace ?? [] }), ...(first && { rung: dayOf(first.stage)!.rung }),
  }
}
