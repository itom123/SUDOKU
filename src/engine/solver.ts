import { popcount, type Shape } from './shape.ts'
import type { Rng } from './rng.ts'

export interface SolveResult {
  /** Solutions found, never more than the limit asked for. */
  count: number
  /** The first solution. */
  solution: Uint8Array | null
  nodes: number
  /** The node budget ran out: `count` is then only a lower bound. */
  aborted: boolean
}
export interface SolveOptions { limit?: number; maxNodes?: number; random?: Rng }

/**
 * Depth-first search over candidate masks. Before each guess, naked and hidden singles are followed to the end; the guess
 * is made at the cell with the fewest candidates. With `random` the digits are tried in random order.
 */
export function createSolver(shape: Shape) {
  const { n, size, full, units, peers } = shape
  // One layer of candidates for each open guess. A placed cell keeps its single bit and is marked in `done`.
  const layers: Uint16Array[] = [], marks: Uint8Array[] = []
  const layer = (depth: number) => {
    while (layers.length <= depth) { layers.push(new Uint16Array(size)); marks.push(new Uint8Array(size)) }
    return depth
  }
  const queue = new Int16Array(size * 2)

  /** Follows every single; returns the number of placed cells, or -1 at a contradiction. */
  function settle(masks: Uint16Array, done: Uint8Array, placed: number): number {
    for (;;) {
      let head = 0, tail = 0
      for (let cell = 0; cell < size; cell++) {
        const m = masks[cell]!
        if (!m) return -1
        if (!done[cell] && !(m & (m - 1))) { done[cell] = 1; queue[tail++] = cell }
      }
      while (head < tail) {
        const cell = queue[head++]!, b = masks[cell]!
        placed++
        for (const peer of peers[cell]!) {
          const m = masks[peer]!
          if (!(m & b)) continue
          const left = m & ~b
          if (!left) return -1
          masks[peer] = left
          if (!done[peer] && !(left & (left - 1))) { done[peer] = 1; queue[tail++] = peer }
        }
      }
      if (placed === size) return placed
      let moved = false
      for (let u = 0; u < units.length; u++) {
        const unit = units[u]!
        let once = 0, twice = 0, settled = 0
        for (let i = 0; i < n; i++) {
          const cell = unit[i]!, m = masks[cell]!
          twice |= once & m; once |= m
          if (done[cell]) settled |= m
        }
        if (once !== full) return -1
        const hidden = once & ~twice & ~settled
        if (!hidden) continue
        for (let i = 0; i < n; i++) {
          const cell = unit[i]!, only = masks[cell]! & hidden
          if (!only || done[cell]) continue
          if (only & (only - 1)) return -1
          masks[cell] = only
          moved = true
        }
      }
      if (!moved) return placed
    }
  }

  return function solve(grid: ArrayLike<number>, { limit = 2, maxNodes = Infinity, random }: SolveOptions = {}): SolveResult {
    const result: SolveResult = { count: 0, solution: null, nodes: 0, aborted: false }
    layer(0)
    const root = layers[0]!
    for (let cell = 0; cell < size; cell++) root[cell] = grid[cell] ? 1 << (grid[cell]! - 1) : full
    marks[0]!.fill(0)

    const dive = (depth: number, before: number): boolean => {
      const masks = layers[depth]!, done = marks[depth]!
      result.nodes++
      if (result.nodes > maxNodes) { result.aborted = true; return true }
      const placed = settle(masks, done, before)
      if (placed < 0) return false
      if (placed === size) {
        result.count++
        result.solution ??= Uint8Array.from(masks, m => 32 - Math.clz32(m))
        return result.count >= limit
      }
      let best = -1, fewest = 99
      const from = random ? random.int(size) : 0
      for (let i = 0; i < size; i++) {
        const cell = from + i < size ? from + i : from + i - size
        if (done[cell]) continue
        const count = popcount(masks[cell]!)
        if (count < fewest) { fewest = count; best = cell; if (count === 2) break }
      }
      const options: number[] = []
      for (let m = masks[best]!; m; m &= m - 1) options.push(m & -m)
      if (random) random.shuffle(options)
      layer(depth + 1)
      for (const option of options) {
        layers[depth + 1]!.set(masks); marks[depth + 1]!.set(done)
        layers[depth + 1]![best] = option
        if (dive(depth + 1, placed)) return true
      }
      return false
    }
    dive(0, 0)
    return result
  }
}

export type Solver = ReturnType<typeof createSolver>
const solvers = new Map<string, Solver>()
export function solverFor(shape: Shape): Solver {
  let solver = solvers.get(shape.key)
  if (!solver) solvers.set(shape.key, solver = createSolver(shape))
  return solver
}
/** True only when there is exactly one solution and the search was not cut short. */
export function isUnique(shape: Shape, grid: ArrayLike<number>, maxNodes?: number): boolean {
  const { count, aborted } = solverFor(shape)(grid, { limit: 2, ...(maxNodes ? { maxNodes } : {}) })
  return count === 1 && !aborted
}
/** A full valid board, by random search with restarts. */
export function fill(shape: Shape, random: Rng): Uint8Array {
  const empty = new Uint8Array(shape.size)
  for (;;) {
    const { solution } = solverFor(shape)(empty, { limit: 1, maxNodes: shape.size * 4, random })
    if (solution) return solution
  }
}
