/** Random play with pointer, pad and keyboard, reloads and hints, compared after every wish with the plain model in plain.ts. */
import { describe, expect, it } from 'vitest'
import { hintFor } from '../../src/engine/logic/hint.ts'
import { SHAPES, type ShapeKey } from '../../src/engine/shape.ts'
import { dig } from '../../src/engine/dig.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill } from '../../src/engine/solver.ts'
import { isFinished, newGame, withTime, type Board, type Game } from '../../src/game/game.ts'
import { EMPTY_HAND } from '../../src/game/input.ts'
import { GRACE, LONGEST, follow, newRun, packRun, slipsIn, unpackRun } from '../../src/game/run.ts'
import { Plain, difference, wish } from './plain.ts'

function boardOf(key: ShapeKey, seed: string): Board {
  const shape = SHAPES[key], random = rng(seed), solution = fill(shape, random)
  return { stage: '1-1', shape, givens: dig(shape, solution, random, 'turn', Math.round(shape.size * (0.4 + random() * 0.1))), solution }
}
/** Plays one board, a steady player until it is finished, and says in how many positions it was so. */
function play(key: ShapeKey, seed: string, wishes: number, steady: number): number {
  const board = boardOf(key, seed), random = rng(`${seed} play`), auto = random() < 0.4, model = new Plain(board, auto), trail: string[] = []
  const hint = (game: Game) => { const found = hintFor(board.shape, board.givens, game.digits, board.solution); return found.kind === 'step' ? found.path[random.int(found.path.length)]! : null }
  let now = { game: newGame(board, auto), hand: EMPTY_HAND }, finished = 0
  // Beside the game goes its run. Every digit has stood since some time, and a wrong one that stood too long was a slip.
  let clock = 0, run = newRun('classic'), digits = model.now.cells.map(cell => cell.digit)
  const since = new Map<number, number>(), slips = new Set<string>()
  const judge = (cell: number, stood: number) => { const digit = digits[cell]!; if (digit && digit !== board.solution[cell] && stood > GRACE) slips.add(`${digit} in ${cell}`) }
  for (let i = 0; i < wishes || (steady && !finished && i < 9 * wishes); i++) {
    const next = wish(now, model, random, { steady, hint }), found = (trail.push(next.what), difference(next.play, model))
    if (found) throw new Error(`${seed}, wish ${i}: ${found}, after ${trail.slice(-6).join(' | ')}`)
    clock += random.int(random() < 0.8 ? GRACE : 60_000)
    const game = withTime(next.play.game, clock)
    if (run.log.length < LONGEST - board.shape.size) {
      run = follow(run, now.game, game)
      model.now.cells.forEach(({ digit }, cell) => { if (digit !== digits[cell]) { judge(cell, clock - (since.get(cell) ?? 0)); since.set(cell, clock) } })
      digits = model.now.cells.map(cell => cell.digit)
    }
    now = { ...next.play, game }
    finished += Number(isFinished(now.game))
  }
  digits.forEach((_, cell) => { if (!board.givens[cell]) judge(cell, Infinity) })
  expect(slipsIn(run.log, board.solution)).toBe(slips.size)
  expect(run.log.reduce((all, { cell, digit }) => all.with(cell, digit), [...board.givens])).toEqual(digits)
  expect(unpackRun(packRun(run))).toEqual(run)
  return finished
}

describe.each([['9', 900], ['10', 800], ['12', 600], ['15', 400]] as [ShapeKey, number][])('board %s', (key, wishes) => {
  it('goes as in the plain model, with a player who does anything at any time', () => {
    for (let round = 0; round < 2; round++) play(key, `wild ${key} ${round}`, wishes, 0)
  })
  it('goes as in the plain model to the last digit and beyond', () => {
    expect(play(key, `steady ${key}`, wishes, 0.93)).toBeGreaterThan(0)
  })
})
