import { SHAPES } from '../engine/shape.ts'
import { decode, symbol } from '../engine/codec.ts'

/**
 * The great board. The twelve levels are its rows, their twelve stages its columns. A finished stage writes its sign, and all
 * 144 make this valid 12 x 12 board. It was made once with
 * `fill(SHAPES['12'], rng('great-board'))`, and it never changes again: players hold parts of it.
 */
export const GREAT_SHAPE = SHAPES['12']
export const GREAT_SEED = 'great-board'
export const GREAT: Readonly<Uint8Array> = decode(`
  1273 B69A C584
  5B4C 3178 2A69
  9A68 5C42 1B37
  869B A45C 3172
  3C24 97B1 68A5
  715A 6823 94CB
  A489 C267 53B1
  B316 4589 A72C
  27C5 13AB 8946
  45B2 8A16 7C93
  6831 79C4 B25A
  C9A7 2B35 4618`)!.grid

/** The cell of a stage of the campaign, `7-3`; -1 for a daily board. */
export function greatCell(id: string): number {
  const [level, stage] = id.split('-').map(Number)
  return level && stage && id.split('-').length === 2 ? (level - 1) * GREAT_SHAPE.n + stage - 1 : -1
}
/** The sign that a stage writes; empty for a daily board. */
export const greatSign = (id: string): string => symbol(GREAT[greatCell(id)] ?? 0)
