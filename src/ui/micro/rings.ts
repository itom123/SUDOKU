import { SHAPES, type ShapeKey } from '../../engine/shape.ts'

/**
 * The picture that a finished board leaves. Its cells are sorted by their distance from the cell that was filled last; the
 * digits in this order are the rings of the picture, a high digit a strong ring. Another board, or another last cell, is
 * another picture. The answer is the strength of the ring, 0 to 1, at a share 0 to 1 of the way from the middle to the edge.
 */
export function ringsOf(key: ShapeKey, digits: ArrayLike<number>, last: number): (share: number) => number {
  const { n, size } = SHAPES[key], row = Math.floor(last / n), col = last % n
  const order = Array.from({ length: size }, (_, cell) => cell).sort((a, b) => {
    const far = (cell: number) => Math.hypot(Math.floor(cell / n) - row, cell % n - col), turn = (cell: number) => Math.atan2(cell % n - col, row - Math.floor(cell / n))
    return far(a) - far(b) || turn(a) - turn(b)
  })
  // 27 rings on every board: each is the mean of its digits, then stretched between the weakest and the strongest.
  const RINGS = 27, sums = new Float64Array(RINGS), counts = new Float64Array(RINGS)
  order.forEach((cell, i) => { const at = Math.min(RINGS - 1, Math.floor(i / size * RINGS)); sums[at]! += digits[cell]!; counts[at]!++ })
  const means = Array.from(sums, (sum, i) => sum / counts[i]!), low = Math.min(...means), high = Math.max(...means)
  const rings = means.map(v => (high > low ? (v - low) / (high - low) : 0.5))
  return share => {
    const at = Math.max(0, Math.min(RINGS - 1.001, share * RINGS - 0.5)), i = Math.floor(at), k = at - i, soft = k * k * (3 - 2 * k)
    return rings[i]! * (1 - soft) + rings[Math.min(RINGS - 1, i + 1)]! * soft
  }
}
