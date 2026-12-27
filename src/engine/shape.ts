/**
 * The board. A shape is a square of n = r * c cells a side, cut into boxes of r rows and c columns.
 * Cells are numbered row by row from 0. Digits are 1..n; a set of digits is a bit mask, digit d at bit d - 1.
 * Units are numbered rows 0..n-1, columns n..2n-1, boxes 2n..3n-1.
 */
export type ShapeKey = '9' | '10' | '12' | '15'

export interface Shape {
  readonly key: ShapeKey
  readonly n: number
  /** Rows in a box. */
  readonly r: number
  /** Columns in a box. */
  readonly c: number
  readonly size: number
  readonly full: number
  readonly units: readonly (readonly number[])[]
  readonly rowOf: Uint8Array
  readonly colOf: Uint8Array
  readonly boxOf: Uint8Array
  readonly peers: readonly (readonly number[])[]
}

export type UnitKind = 'row' | 'col' | 'box'

function build(key: ShapeKey, r: number, c: number): Shape {
  const n = r * c
  const size = n * n
  const rowOf = new Uint8Array(size), colOf = new Uint8Array(size), boxOf = new Uint8Array(size)
  const units: number[][] = Array.from({ length: 3 * n }, () => [])
  const boxesAcross = n / c
  for (let cell = 0; cell < size; cell++) {
    const row = Math.floor(cell / n), col = cell % n
    const box = Math.floor(row / r) * boxesAcross + Math.floor(col / c)
    rowOf[cell] = row; colOf[cell] = col; boxOf[cell] = box
    units[row]!.push(cell); units[n + col]!.push(cell); units[2 * n + box]!.push(cell)
  }
  const peers = Array.from({ length: size }, (_, cell) => {
    const seen = new Set<number>([...units[rowOf[cell]!]!, ...units[n + colOf[cell]!]!, ...units[2 * n + boxOf[cell]!]!])
    seen.delete(cell)
    return [...seen].sort((a, b) => a - b)
  })
  return { key, n, r, c, size, full: (1 << n) - 1, units, rowOf, colOf, boxOf, peers }
}

export const SHAPES: Readonly<Record<ShapeKey, Shape>> = {
  '9': build('9', 3, 3),
  '10': build('10', 2, 5),
  '12': build('12', 3, 4),
  '15': build('15', 3, 5),
}

export const unitKind = (shape: Shape, unit: number): UnitKind => (unit < shape.n ? 'row' : unit < 2 * shape.n ? 'col' : 'box')
export const unitIndex = (shape: Shape, unit: number): number => unit % shape.n
export const unitsOf = (shape: Shape, cell: number): [number, number, number] =>
  [shape.rowOf[cell]!, shape.n + shape.colOf[cell]!, 2 * shape.n + shape.boxOf[cell]!]
export const sees = (shape: Shape, a: number, b: number): boolean =>
  a !== b && (shape.rowOf[a] === shape.rowOf[b] || shape.colOf[a] === shape.colOf[b] || shape.boxOf[a] === shape.boxOf[b])

export const bit = (digit: number): number => 1 << (digit - 1)
export function popcount(mask: number): number {
  mask -= (mask >> 1) & 0x55555555
  mask = (mask & 0x33333333) + ((mask >> 2) & 0x33333333)
  return (((mask + (mask >> 4)) & 0x0f0f0f0f) * 0x01010101) >> 24
}
/** The lowest digit of a set; 0 for the empty set. */
export const lowest = (mask: number): number => (mask ? 32 - Math.clz32(mask & -mask) : 0)
export function digitsOf(mask: number): number[] {
  const out: number[] = []
  for (; mask; mask &= mask - 1) out.push(lowest(mask))
  return out
}

/** Candidates that the rows, columns and boxes leave open; 0 at a filled cell. */
export function candidatesOf(shape: Shape, grid: ArrayLike<number>): Uint16Array {
  const { n, size, full, rowOf, colOf, boxOf } = shape
  const used = new Uint16Array(3 * n)
  for (let cell = 0; cell < size; cell++) {
    const digit = grid[cell]!
    if (!digit) continue
    const b = bit(digit)
    used[rowOf[cell]!]! |= b; used[n + colOf[cell]!]! |= b; used[2 * n + boxOf[cell]!]! |= b
  }
  const out = new Uint16Array(size)
  for (let cell = 0; cell < size; cell++)
    if (!grid[cell]) out[cell] = full & ~(used[rowOf[cell]!]! | used[n + colOf[cell]!]! | used[2 * n + boxOf[cell]!]!)
  return out
}

/** Cells whose digit stands twice in one of their units. */
export function conflictsOf(shape: Shape, grid: ArrayLike<number>): Set<number> {
  const out = new Set<number>()
  for (const unit of shape.units) {
    const at = new Map<number, number>()
    for (const cell of unit) {
      const digit = grid[cell]!
      if (!digit) continue
      const other = at.get(digit)
      if (other === undefined) at.set(digit, cell)
      else { out.add(other); out.add(cell) }
    }
  }
  return out
}
