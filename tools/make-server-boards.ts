/**
 * What the server has to know of every board to judge a run: the givens, the one solution, the effort and the tier, as [givens,
 * solution, effort, tier]. The boards of the campaign go into worker/src/boards.json, which is made again whenever they change:
 *
 *   node tools/make-server-boards.ts
 *
 * Those of the days would make the Worker larger with every day, so the build writes them beside the game, one file for each day:
 * /judge/YYYY-MM-DD.json (vite.config.ts). Nobody but the Worker can read them.
 *
 * The same boards always give the same file. When a board is wrong, nothing is written and the file that is there stays.
 * The solutions must never get into the browser, so nothing in src/ may read these files.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DayFile } from '../src/data/days.ts'
import { decode, encode } from '../src/engine/codec.ts'
import { solverFor } from '../src/engine/solver.ts'

/** The parts of the board files that are read here. */
interface Source { givens: string; effort: number; tier: number }
export interface Campaign { levels: { level: number; shape: string; stages: (Source & { id: string })[] }[] }
export interface Daily { days: Source[][] }

export type ServerBoard = [givens: string, solution: string, effort: number, tier: number]
/** `days`: seven lists, Monday to Sunday, as in src/data/boards.ts. */
export interface ServerBoards { stages: { [id: string]: ServerBoard }; days: ServerBoard[][] }

const LEVELS = 12, STAGES = 12, WEEK = 7, WEEKS = 53

function solved({ givens, effort, tier }: Source, name: string, shape?: string): ServerBoard {
  const board = decode(givens)
  if (!board || (shape && board.shape.key !== shape)) throw new Error(`${name} is no board of its shape`)
  if (!(Number.isFinite(effort) && effort > 0)) throw new Error(`${name} has no effort`)
  if (!(Number.isInteger(tier) && tier > 0)) throw new Error(`${name} has no tier`)
  const { count, solution } = solverFor(board.shape)(board.grid, { limit: 2 })
  if (count !== 1 || !solution) throw new Error(`${name} has ${count ? 'more than one solution' : 'no solution'}`)
  return [encode(board.grid), encode(solution), effort, tier]
}

export function makeServerBoards({ levels }: Campaign, { days }: Daily): ServerBoards {
  const stages: ServerBoards['stages'] = {}
  for (const { shape, stages: list } of levels) for (const stage of list) stages[stage.id] = solved(stage, stage.id, shape)
  const wanted = Array.from({ length: LEVELS * STAGES }, (_, i) => `${Math.floor(i / STAGES) + 1}-${i % STAGES + 1}`)
  if (Object.keys(stages).join() !== wanted.join()) throw new Error('The campaign is not 1-1 to 12-12, each once and in order')
  if (days.length !== WEEK || days.some(list => list.length !== WEEKS)) throw new Error(`There are not ${WEEKS} daily boards for each of ${WEEK} weekdays`)
  return { stages, days: days.map((list, day) => list.map((board, week) => solved(board, `day ${day + 1}, week ${week + 1}`))) }
}
/** What /judge/YYYY-MM-DD.json holds: the twelve boards of a day, the first rung first. */
export const judgeOf = ({ date, boards }: DayFile): ServerBoard[] => boards.map(board => solved(board, `${date} rung ${board.rung}`, board.shape))

/** One board to a line, so that a change can be seen. */
export function textOf({ stages, days }: ServerBoards): string {
  const lines = (list: string[]) => list.join(',\n')
  return `{"stages":{\n${lines(Object.entries(stages).map(([id, board]) => `${JSON.stringify(id)}:${JSON.stringify(board)}`))}\n},"days":[\n${lines(days.map(list => `[\n${lines(list.map(board => JSON.stringify(board)))}\n]`))}\n]}\n`
}

if (import.meta.main) {
  const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url)), read = (path: string): unknown => JSON.parse(readFileSync(at(path), 'utf8'))
  const target = at('worker/src/boards.json'), started = performance.now()
  const text = textOf(makeServerBoards(read('src/data/boards/campaign.json') as Campaign, read('src/data/boards/daily.json') as Daily))
  // Written beside its place first: nobody ever finds half a file.
  writeFileSync(`${target}.new`, text)
  renameSync(`${target}.new`, target)
  console.log(`worker/src/boards.json: ${(text.length / 1024).toFixed(0)} kB in ${((performance.now() - started) / 1000).toFixed(1)} s`)
}
