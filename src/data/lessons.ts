import { decode } from '../engine/codec.ts'
import type { Shape } from '../engine/shape.ts'
import { LADDER } from '../engine/logic/ladder.ts'
import type { Step, TechniqueId } from '../engine/logic/types.ts'

export interface Position { shape: Shape; givens: Uint8Array; grid: Uint8Array; cand: Uint16Array; step: Step }
interface File { lessons: { id: TechniqueId; positions: { givens: string; grid: string; cand: string; step: Step }[] }[] }

/** The families in rising order. Two halves of a pair stand in one room of the index. */
export const FAMILIES = [
  { id: 'singles', lessons: ['hidden-single-box', 'hidden-single-line', 'naked-single'] },
  { id: 'intersections', lessons: ['pointing', 'claiming'] },
  { id: 'subsets', lessons: ['naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad'] },
  { id: 'fish', lessons: ['x-wing', 'swordfish', 'jellyfish', 'finned-x-wing', 'finned-swordfish', 'finned-jellyfish'] },
  { id: 'one-digit', lessons: ['skyscraper', 'two-string-kite', 'turbot-fish', 'empty-rectangle'] },
  { id: 'wings', lessons: ['xy-wing', 'xyz-wing', 'w-wing'] },
  { id: 'rectangles', lessons: ['unique-rectangle-1', 'unique-rectangle-2', 'unique-rectangle-3', 'unique-rectangle-4', 'bug'] },
  { id: 'chains', lessons: ['simple-colouring', 'x-chain', 'xy-chain', 'als-xz', 'aic', 'grouped-aic', 'forcing-chain'] },
] as const satisfies readonly { id: string; lessons: readonly TechniqueId[] }[]

/** All lessons in one row, as they stand on the ring. */
export const ORDER: readonly TechniqueId[] = FAMILIES.flatMap(f => [...f.lessons])
export const isLesson = (id: string): id is TechniqueId => LADDER.some(r => r.id === id)
export const levelOf = (id: TechniqueId): number => LADDER.find(r => r.id === id)!.tier

let file: Promise<File> | undefined
/** The positions of a lesson: the first is the example, the others are for the player. */
export async function positionsOf(id: TechniqueId): Promise<Position[]> {
  file ??= import('./lessons.json').then(m => m.default as unknown as File)
  const lesson = (await file).lessons.find(l => l.id === id)
  return (lesson?.positions ?? []).map(p => {
    const { shape, grid } = decode(p.grid)!
    return { shape, givens: decode(p.givens)!.grid, grid, cand: Uint16Array.from({ length: shape.size }, (_, i) => parseInt(p.cand.slice(i * 3, i * 3 + 3), 16)), step: p.step }
  })
}
/** The cells that a figure of a lesson shows: those of its pattern, or for a single the digits that take the other places away. */
export function patternOf({ shape, grid, step }: Position): Set<number> {
  const { cell, digit } = step.place[0] ?? { cell: -1, digit: 0 }
  if (step.technique === 'naked-single') return new Set([...shape.peers[cell]!].filter(peer => grid[peer]))
  if (step.technique.startsWith('hidden-single')) return new Set(shape.units[step.units[0]!]!.filter(other => !grid[other] && other !== cell).flatMap(other => [...shape.peers[other]!].filter(peer => grid[peer] === digit)))
  return new Set([...step.cells, ...(step.fins ?? []), ...(step.links ?? []).flatMap(({ from, to }) => [...from.cells, ...to.cells])])
}
