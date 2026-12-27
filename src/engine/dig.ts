import type { Shape } from './shape.ts'
import type { Rng } from './rng.ts'
import { isUnique } from './solver.ts'

export type Symmetry = 'turn' | 'left-right' | 'up-down' | 'quarter'

/** The cells that are given or empty together. */
export function orbit(shape: Shape, cell: number, symmetry: Symmetry): number[] {
  const { n } = shape
  const row = Math.floor(cell / n), col = cell % n, last = n - 1
  const at = (r: number, c: number) => r * n + c
  const all = symmetry === 'turn' ? [cell, at(last - row, last - col)]
    : symmetry === 'left-right' ? [cell, at(row, last - col)]
    : symmetry === 'up-down' ? [cell, at(last - row, col)]
    : [cell, at(col, last - row), at(last - row, last - col), at(last - col, row)]
  return [...new Set(all)]
}

/** Empties orbits in random order while the solution stays the only one, down to `floor` givens. */
export function dig(shape: Shape, solution: ArrayLike<number>, random: Rng, symmetry: Symmetry, floor: number, maxNodes = 4000): Uint8Array {
  const grid = Uint8Array.from(solution)
  let givens = shape.size
  const seen = new Set<number>()
  for (const cell of random.shuffle(Array.from({ length: shape.size }, (_, i) => i))) {
    if (seen.has(cell)) continue
    const cells = orbit(shape, cell, symmetry)
    cells.forEach(c => seen.add(c))
    if (givens - cells.length < floor) continue
    const kept = cells.map(c => grid[c]!)
    cells.forEach(c => { grid[c] = 0 })
    if (isUnique(shape, grid, maxNodes)) givens -= cells.length
    else cells.forEach((c, i) => { grid[c] = kept[i]! })
  }
  return grid
}
