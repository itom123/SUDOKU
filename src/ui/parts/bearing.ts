/**
 * The empty side of a sign, left and right, in thousandths of its size: measured in JetBrains Mono at 600. At 700 no side differs by
 * more than 5 and no middle by more than 1. A 1 stands 17 to the right of the middle of its place, a 4 stands 10 to the left.
 */
const SIDES: Readonly<Record<string, readonly [left: number, right: number]>> = {
  0: [71, 71], 1: [85, 51], 2: [62, 67], 3: [62, 77], 4: [69, 89], 5: [74, 74], 6: [58, 58], 7: [65, 58], 8: [68, 68], 9: [58, 58],
  A: [39, 39], B: [81, 57], C: [76, 69], D: [79, 70], E: [91, 76], F: [84, 68], '-': [140, 140], '–': [78, 78], ':': [209, 209],
}
/** For the class ink-big: what stands empty before the first sign of this number and after its last one, in em. */
export const bearings = (text: string): { '--before': number; '--after': number } =>
  ({ '--before': (SIDES[text.at(0) ?? '']?.[0] ?? 0) / 1000, '--after': (SIDES[text.at(-1) ?? '']?.[1] ?? 0) / 1000 })
