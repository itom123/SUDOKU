import { bit, type Shape } from '../../engine/shape.ts'

/** For every digit the boxes that hold it, as a bit mask, digit d at place d: what the maps on the keys of the pad show. */
export function boxesOf({ n, size, boxOf }: Shape, digits: ArrayLike<number>): number[] {
  const out = Array.from({ length: n + 1 }, () => 0)
  for (let cell = 0; cell < size; cell++) if (digits[cell]) out[digits[cell]!]! |= bit(boxOf[cell]! + 1)
  return out
}
