import { randomUUID } from 'node:crypto'
import { newGame, note, undo, write, type Game } from '../../src/game/game.ts'
import { follow, GRACE, joinRun, newRun, packRun, withHint, type Run } from '../../src/game/run.ts'
import { pack } from '../../src/game/save.ts'
import type { Mode, RunFacts } from '../../src/game/score.ts'
import type { RunAnswer, RunRequest } from '../src/ranking-wire.ts'
import type { StageRecord } from '../src/wire.ts'
import type { Browser } from './local.ts'
import { boardOf } from './world.ts'

export interface Way { pace?: number; mode?: Mode; slips?: number; hints?: number; noted?: boolean; id?: string; order?: (cells: number[]) => number[] }
/** Plays a board to its end with the rules of the game, as the page does it: `slips` digits wrong at first, the last `hints` digits by hint. */
export function play(stage: string, { pace = 4000, mode = 'classic', slips = 0, hints = 0, noted = true, id = randomUUID(), order = cells => cells }: Way = {}) {
  const board = boardOf(stage), { shape: { n }, givens, solution, effort, tier, day } = board
  let game = newGame({ stage, ...board }), run: Run = newRun(mode, id), clock = 0
  const act = (next: Game, by: 'player' | 'hint' = 'player') => { const timed = { ...next, elapsed: clock }; run = follow(run, game, timed, by); game = timed }
  const empty = order([...givens.keys()].filter(cell => !givens[cell]))
  if (noted) act(note(game, [empty[0]!], 1, 'corner'))
  empty.forEach((cell, i) => {
    clock += pace
    if (i < slips) { act(write(game, [cell], solution[cell]! % n + 1, 'off')); clock += GRACE + 1; act(undo(game, 'off')) }
    const byHint = i >= empty.length - hints
    if (byHint) run = withHint(run)
    act(write(game, [cell], solution[cell]!, 'off'), byHint ? 'hint' : 'player')
  })
  // On a board of a day nobody knows yet, below five runs, which rung would have fitted.
  const sent: RunRequest = { stage, elapsed: clock, run: packRun(run) }, facts: RunFacts = { effort, size: n, tier, elapsed: clock, slips, hints, mode: hints ? 'guided' : mode, bare: !noted, again: false, ...(day && { fit: 1 }) }
  return { sent, facts, run, game }
}
/** A board in progress with `digits` written, saved as the game saves it. */
export function halfway(stage: string, digits: number, wrong = 0) {
  const board = boardOf(stage), empty = [...board.givens.keys()].filter(cell => !board.givens[cell])
  let game = newGame({ stage, ...board }), run = newRun('classic', randomUUID())
  const act = (next: Game) => { run = follow(run, game, next); game = next }
  empty.slice(0, digits).forEach((cell, i) => act(write(game, [cell], i < wrong ? board.solution[cell]! % board.shape.n + 1 : board.solution[cell]!, 'off')))
  if (empty[digits] !== undefined) { act(write(game, [empty[digits]], 1, 'off')); act(undo(game, 'off')) } // taken back, so it is empty
  return { game, run, state: joinRun(pack(game), run), share: Math.round(digits / empty.length * 100) / 100 }
}
export const record = (stage: string, best: number, more: Partial<StageRecord> = {}): StageRecord => ({ stage, first: 1, best, clean: true, plays: 1, ...more })

/** The whole answer to a run. */
export async function sendRun(at: Browser, run: RunRequest): Promise<RunAnswer> {
  const response = await at.post('/api/run', run)
  if (!response.ok) throw new Error(`run: ${response.status} ${await response.text()}`)
  return response.json() as Promise<RunAnswer>
}
/** The answer without the skill, which is a matter of its own: skill.spec.ts. */
export async function send(at: Browser, run: RunRequest): Promise<RunAnswer> {
  const { skill: _, ...answer } = await sendRun(at, run)
  return answer
}
