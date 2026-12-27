# 05 Engine: generating, solving, verifying and hinting 9x9 to 15x15 boards

27 December 2026. All code in the appendix was run and tested, except the two worker files, which were only type-checked.

## 1. Decisions

1. **Generate all 144 puzzles offline, in Node, and ship them as data.** The phone never generates. It only solves the open puzzle once and computes hints.
2. **Use one engine for every size:** bitmasks, naked and hidden singles, fewest-candidates branching. One 292-line file covers 9x9, 10x10, 12x12 and 15x15.
3. **Dig by logic, not by uniqueness alone.** Only 2.1% of fully dug 15x15 puzzles could be solved by the 14 technique groups tested, so hints would run dry on the other 98%. Digging with the logic grader as the gate costs about 25 ms per 15x15 puzzle and leaves about as many givens (median 89 against 88).
4. **Do not ship solutions.** Ship givens plus a 32-bit checksum. The worker derives the solution when a board opens. All 144 puzzles are then 10.0 KB raw, 5.1 KB with Brotli.
5. **Give every search a node budget.** Search cost is heavy-tailed. During digging, a check that spends its budget counts as "keep the clue".
6. **Use one worker per open board, and terminate it when the board size changes.** Mixing sizes in one V8 process made the 15x15 solver 2.2 times slower.
7. **Make hints replay the grader from the current board.** Store no solution path. Every hint is a plain `Step` record that the interface turns into words and highlights.

## 2. How this was measured, and its limits

- Ryzen 9 7900X, Node 26.13.1 (V8 14.6), one physical core (logical CPUs 4 and 5, mask 0x30, read back from inside the process). Every run was under one minute.
- **Node counts are exact and repeat. Times are not.** Other programs were using the same core: a sample just after one batch showed 44 to 91% load. Treat times as good to about a factor of two.
- "Node" means one call of the search function, including its full propagation pass.
- No phone was tested. Phone figures below are the PC figure times 4, the slowdown Lighthouse uses to turn a high-end desktop into a mid-tier phone ([Lighthouse](https://raw.githubusercontent.com/GoogleChrome/lighthouse/main/docs/throttling.md)).
- The web search tool was down, so I read pages at addresses I already knew. Newer work may be missing.

## 3. Data model

A board has N = R x C digits. **R is rows per box and C is columns per box.**

| Level | Board | R x C | Cells | Units | Peers per cell | Boxes side by side / stacked |
|---|---|---|---|---|---|---|
| 1 to 9 | 9x9 | 3 x 3 | 81 | 27 | 20 | 3 / 3 |
| 10 | 10x10 | 2 x 5 | 100 | 30 | 22 | 2 / 5 |
| 11 | 12x12 | 3 x 4 | 144 | 36 | 28 | 3 / 4 |
| 12 | 15x15 | 3 x 5 | 225 | 45 | 36 | 3 / 5 |

- Cell index `i = row * N + column`. Box index `floor(row / R) * R + floor(column / C)`.
- Unit ids: rows `0..N-1`, columns `N..2N-1`, boxes `2N..3N-1`. Hints use these ids.
- Digit d is bit `1 << (d - 1)`. A cell's candidates fit in a `Uint16`, and a cell index fits in a `Uint8` (largest is 224).
- The solver keeps only the digits still missing in each unit. A cell's candidates are `free[row] & free[column] & free[box]`, so undo is three OR operations.
- Open cells sit in a sparse set: `open[0..n-1]` are open and the rest is the undo trail. Nothing is copied when the search branches.
- The grader keeps an explicit candidate mask per cell, because pairs, fish and wings remove candidates that unit masks cannot express.

## 4. Solver

Loop: place naked singles, place hidden singles, stop on a contradiction, then branch on the cell with the fewest candidates. If every cell has three or more, branch on a digit with two places left in a unit. Stop at the second solution.

**Nodes needed to prove uniqueness** on fully dug 180 degree puzzles (2,000 each for 9x9, 10x10 and 12x12; 1,442 for 15x15), as median / 95th percentile / maximum:

| Solver | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| Recommended | 1 / 9 / 27 | 3 / 15 / 57 | 15 / 85 / 531 | 231 / 1,379 / 17,065 |
| Same, without the two-place branch | 1 / 9 / 27 | 3 / 15 / 57 | 15 / 85 / 531 | 231 / 1,379 / 17,401 |
| Naked singles only | 19 / 111 / 889 | 61 / 383 / 3,991 | 1,091 / 7,707 / 94,411 | median 57,439; 2 of 14 passed 2,000,000 |
| Dancing Links (cheaper nodes) | 55 / 135 / 820 | 70 / 247 / 1,087 | 279 / 1,569 / 13,434 | 4,212 / 39,570 / 876,909 |

**Time for the recommended solver**, with one board size per process:

| | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| Mean | 0.016 ms | 0.018 ms | 0.080 ms | 1.55 ms |
| 95th percentile | 0.066 ms | 0.034 ms | 0.22 ms | 4.97 ms |
| Maximum | 0.51 ms | 8.8 ms | 6.4 ms | 59 ms |

What this means:

- **Hidden singles are essential.** The tdoku author found the same: his basic solver without them managed 1.9 puzzles a second on 17-clue puzzles, against 291,835.7 for JCZSolve ([tdoku](https://t-dillon.github.io/tdoku/)).
- **The two-place branch earned almost nothing on these puzzles.** You can delete it, but rerun the tests if you do.
- **Dancing Links is a good independent checker.** On 15x15 its mean time was 3.4 to 3.5 ms, against 1.3 to 4.0 ms for the bitmask solver, depending on what else the process had run. Use it in the build as the second opinion, not in the game. Method: [Knuth, 2000](https://arxiv.org/abs/cs/0011047).
- **tdoku's and JCZSolve's speed does not carry over.** tdoku gets it from 256-bit vectors shaped around 3x3 boxes ([tdoku](https://t-dillon.github.io/tdoku/)). At 0.016 ms per 9x9 puzzle there is nothing left to gain. I could not read the JCZSolve source, so its internals are UNVERIFIED here.

### V8 slows down when sizes are mixed

Same 1,442 puzzles, same 628,402 nodes, three alternating pairs of runs:

| | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Only a 15x15 solver exists | 1.61 ms | 1.43 ms | 1.65 ms |
| 9x9, 10x10 and 12x12 were solved first | 3.96 ms | 3.35 ms | 3.16 ms |

CPU time matched wall time, so this is not contention. The likely cause is that V8 stops specialising the solver for one board size. That cause, and Safari's behaviour, are UNVERIFIED.

## 5. Filling a random grid

Put shuffled digits in the boxes on the diagonal. The first min(R, C) of them share no row or column: 3, 2, 3 and 3 boxes for the four sizes. Then run the same solver with random tie-breaks, random digit order, a 400-node budget and restarts.

| 3,000 grids each | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| Mean | 0.020 ms | 0.049 ms | 0.083 ms | 0.22 ms |
| Maximum | 0.32 ms | 0.27 ms | 0.37 ms | 0.76 ms |
| Most attempts needed | 1 | 1 | 2 | 2 |

All 12,000 grids were valid. The method does not promise that every grid is equally likely, which does not matter here.

## 6. How far givens can be dug

Remove symmetric groups in random order and keep each removal only if the puzzle stays unique. **One pass is enough:** if removing a group breaks uniqueness now, it will also break it later, when there are fewer givens.

**Givens left after one pass**, as minimum / median / maximum:

| Symmetry | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| None | 20 / 24 / 28 | 29 / 33 / 37 | 44 / 48 / 52 | 76 / 82 / 86 |
| 180 degrees | 23 / 28 / 34 | 30 / 36 / 42 | 46 / 52 / 58 | 82 / 88 / 95 |
| Left-right mirror | 23 / 28 / 34 | 32 / 36 / 44 | 46 / 54 / 60 | 81 / 88 / 94 |
| Mirror on both axes | 24 / 32 / 42 | 32 / 40 / 52 | 48 / 60 / 68 | 84 / 94 / 106 |

Samples are 300 to 3,000 puzzles, except 15x15: 45, 141, 204 and 722 in row order. A longer 180 degree run of 1,442 gave 80 / 88 / 96, at 17 ms per dig on average and 218 ms at worst.

- **The left-right mirror costs little or nothing in givens,** and it matches the brand's single centre axis.
- Diagonal symmetry does not fit levels 10 to 12, because reflecting a rectangular box on a diagonal does not give a box of the same shape.
- With no fixed cells on even boards, 10x10 and 12x12 puzzles always have an even number of givens under 180 degrees or one mirror, and a multiple of four under both mirrors.
- **Going lower is slow.** Putting groups back and digging again for up to 45 seconds moved 15x15 from 80 to 76 and 12x12 from 46 to 44. 10x10 stayed at 30.

### Where uniqueness checks explode

**10x10 and 12x12: nowhere in the useful range.** The worst single checks took 203 nodes (10x10) and 986 nodes (12x12).

**15x15, during 180 degree digging** (budget 20,000 nodes):

| Givens left | Checks | Removal works | Nodes mean | 99th percentile | Maximum |
|---|---|---|---|---|---|
| 108 to 113 | 2,578 | 74.0% | 4.7 | 11 | 39 |
| 102 to 107 | 3,034 | 62.9% | 6.8 | 40 | 171 |
| 96 to 101 | 4,428 | 43.2% | 20 | 194 | 916 |
| 90 to 95 | 10,298 | 17.9% | 84 | 829 | 3,217 |
| 84 to 89 | 13,127 | 6.2% | 170 | 1,730 | budget spent once |
| 78 to 83 | 1,126 | 1.9% | 272 | 3,781 | 17,101 |

**15x15, extremely low.** I took a posted 48-clue puzzle and added random correct clues back (12 variants per row, one solution grid only, cap 400,000 nodes):

| Givens | Nodes mean | Maximum |
|---|---|---|
| 48 (the posted puzzle) | 1,528,347 | one puzzle, 2.9 to 6.2 seconds |
| 50 | at least 285,000 | cap reached |
| 55 | at least 62,900 | cap reached |
| 60 | 6,981 | 40,397 |
| 65 | 707 | 4,625 |
| 70 | 19 | 75 |

So on 15x15 the cost becomes unpredictable below about 65 givens and unusable in an inner loop below about 55. Ordinary digging stops near 80, well clear of it. What matters is how many spare clues a puzzle has, not the count alone: the boards above with 70 givens were easier than normal puzzles dug down to 88.

**Boards that are not unique also have a heavy tail.** With 60 to 85 random givens on 15x15 the median was 32 to 78 nodes, yet 23 of 12,000 runs spent 100,000 nodes. Norvig saw the same shape on 9x9: a 0.01 second average, and one puzzle that took 188.79 seconds ([Norvig](https://norvig.com/sudoku.html)).

### Fewest clues known

| Board | Fewest clues | Status |
|---|---|---|
| 9x9 | 17 | Proven ([McGuire et al.](https://arxiv.org/abs/1201.0749)) |
| 9x9, 180 degrees | 18 | Believed, not proven ([Wikipedia](https://en.wikipedia.org/wiki/Mathematics_of_Sudoku)) |
| 10x10 (2x5) | 22 | Puzzle posted by "ton", 1 April 2017 ([forum](http://forum.enjoysudoku.com/minimum-givens-on-larger-puzzles-t4801.html)) |
| 12x12 (3x4) | 30 | Same post |
| 15x15 (3x5) | 48 | Same post |

I solved all three posted puzzles with both solvers, and each has exactly one solution. They are the lowest I found, not proven minimums. They have no required symmetry, so do not use them as targets.

### Suggested givens

| Level | First stage | Last stage |
|---|---|---|
| 10 (10x10) | 48 | 34 to 38 |
| 11 (12x12) | 72 | 50 to 54 |
| 12 (15x15) | 115 | 85 to 91 |

The last-stage ranges are the measured 10th to 90th percentiles for 180 degrees. The first-stage values are my suggestion.

## 7. Logic grader and hints

**One finder per technique, tried cheapest first, each returning a `Step`:** technique, digits, pattern cells, units, and either a placement or a list of removals. The grader loops over finders and records the hardest one needed. The hint calls the same loop and shows one step. They cannot disagree, because they are the same code.

Order tested (14 groups): hidden single, naked single, pointing and claiming, naked pair, hidden pair, naked triple, hidden triple, X-wing, XY-wing, XYZ-wing, swordfish, naked quad, hidden quad, jellyfish.

| | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| Fully dug puzzles solved by logic | 80.7% | 67.3% | 32.5% | 2.1% |
| Puzzles tested | 1,500 | 1,500 | 1,500 | 532 |

**No step was wrong** in 254,728: none placed a wrong digit or removed a right one.

### Reaching a target difficulty

- **Digging with a technique limit does not guarantee the technique is needed.** With everything up to jellyfish allowed, 0 of 118 dug 15x15 puzzles needed a jellyfish. On 9x9, a limit of "locked candidates" gave puzzles that needed one only 10% of the time.
- Simon Tatham's generator uses the same loop (remove symmetric groups while the solver stays within the target grade, retry until the grade matches) and calls it "nasty" but hard to avoid ([solo.c](https://raw.githubusercontent.com/ghewgill/puzzles/master/solo.c), MIT licence).
- **Hill climbing works better.** Put back 1 to 5 groups, dig again, and keep the result if its weighted technique score is not lower. One 40-second run on 15x15 reached 88 givens needing two naked quads, a hidden quad, an XYZ-wing and a jellyfish. One 12-second run on 9x9 reached 24 givens with three XY-wings, two XYZ-wings and a swordfish. That is one run per size, so it shows the method works, not how often. Weights used, in the order listed above: 0, 0, 1, 3, 4, 7, 8, 9, 12, 13, 16, 14, 15, 24. They are my guess, so replace them with the difficulty research.
- Forty seconds for each of 144 puzzles would be 96 minutes on one core.

### Rules for hints

1. **Check for mistakes first.** Logic from a wrong board proves nothing. If a digit is wrong, say so and stop.
2. **Start from the board, not from the player's notes.** Many players note only some candidates, and a hint built on those would claim things that are not proven.
3. **Remember removals already shown** in a `proven` mask per cell, and replay them silently. Otherwise the same hint returns forever.
4. **Use the player's notes only to skip steps already done,** and only when the app itself filled in all candidates.
5. **Reveal a cell only when no technique applies.** With logic-gated puzzles this never happened.

Test: 390 games (150, 100, 80 and 60 by size) were played using hints alone. All 390 finished in 31,776 hint calls, with no reveals, no repeated hints and no wrong digits. All 390 planted mistakes were caught.

| One hint call | 9x9 | 10x10 | 12x12 | 15x15 |
|---|---|---|---|---|
| Median | 0.003 ms | 0.004 ms | 0.006 ms | 0.011 ms |
| 95th percentile | 0.014 ms | 0.011 ms | 0.040 ms | 0.24 ms |
| Maximum, two runs | 8.8 and 0.3 ms | 0.5 and 1.6 ms | 0.5 and 0.7 ms | 9.2 and 0.7 ms |

The maximums do not repeat, so they are one-off pauses (compiling, garbage collection or other programs), not slow hints.

### Turning a step into words

Keep text out of the engine. Map `tech` to one message per language, with cells, digits and units as parameters:

| `tech` | English pattern |
|---|---|
| hiddenSingle | In {unit}, {digit} fits only in {cell}. |
| nakedSingle | {cell} can only be {digit}. |
| pointing | In {box}, {digit} lies only in {line}. Remove it from the rest of {line}. |
| claiming | In {line}, {digit} lies only in {box}. Remove it from the rest of {box}. |
| naked pair, triple, quad | In {unit}, {cells} hold only {digits}. Remove these from the other cells. |
| hidden pair, triple, quad | In {unit}, {digits} fit only in {cells}. Remove everything else from those cells. |
| xWing, swordfish, jellyfish | {digit} sits in the same {n} columns in these {n} rows (or the reverse). Remove it from the rest of those lines. |
| xyWing, xyzWing | Whatever {hinge} is, one of the wings is {digit}. Remove it from cells that see every cell that could hold it. |

Show it in three taps: the unit, then the pattern cells, then the result. Korean particles change with the digit before them, so Korean needs a small function rather than a fixed string (UNVERIFIED; ask a native reader).

## 8. Storage

Measured on 144 real puzzles, 14,376 cells, all restored exactly:

| Format | Raw | gzip | Brotli |
|---|---|---|---|
| JSON with givens and solutions as text | 35,701 | 14,048 | 11,947 |
| **Givens as run-length text plus checksum** | **10,016** | **5,809** | **5,097** |
| Solution and mask, XOR, base64 | 12,671 | 9,495 | 9,420 |
| Solution and mask, XOR, binary | 9,156 | 9,179 | 9,160 |

- **Text format:** givens are `1` to `9` and `A` to `F`. Runs of blanks are `a` (1) to `z` (26). Upper and lower case never clash.
- **The smallest format is also the one with no solutions in it.** Nothing needs hiding. Deriving and checking all 144 solutions took 56 ms on this PC, and the slowest single puzzle took 12 ms.
- The checksum catches damaged data and wrong versions. It is not security: anyone can run a solver, and nothing on a static site can stop that.
- If you ever need to ship solutions, XOR with a keystream seeded by the puzzle id is enough to stop accidental spoilers. `pack.ts` includes it.
- Key saved games by puzzle id and checksum, so a replaced puzzle never loads an old save.

## 9. Worker

- **Why:** a task over 50 ms blocks input ([web.dev](https://web.dev/articles/optimize-long-tasks)). The worst 15x15 solve was 59 ms here, or 154 ms with mixed sizes. Times four, that is 0.24 to 0.6 seconds. Hints alone would nearly always fit on the main thread (9.2 ms at worst, about 37 ms on a phone), but opening a board would not.
- **Vite syntax:** `new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })`. The `new URL` must be written inside the call ([Vite](https://vite.dev/guide/features.html)).
- **Browser support for module workers:** Chrome 80, Firefox 114, Safari and iOS 15 ([MDN data](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Worker.json)).
- **Messages are copied** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers)). A 15x15 board with its masks is about 1.1 KB, so transfers and shared memory are not worth it.
- **Cancel with `terminate()`** and start a new worker. The search is synchronous, so it cannot read a cancel message.
- **Keep the solution inside the worker.** The page asks "which cells are wrong?" and never holds the answer.
- **Without the JIT compiler** (a pessimistic stand-in for a slow device), 15x15 solves took 51 ms on average and 116 ms at worst over 12 puzzles.

## 10. Build pipeline

For each stage: fill a grid, dig with the logic gate, climb toward the target score, then accept only if every check passes.

1. The bitmask solver and Dancing Links both find exactly one solution, and it matches.
2. The grader finishes without a reveal, and the hardest technique is the one the stage asks for.
3. The givens have the declared symmetry and lie in the stage's range.
4. The solver needs at most 2,000 nodes, so opening the board stays quick on a phone.
5. Text and checksum survive a round trip.
6. No two puzzles in the campaign share a solution grid after relabelling digits.

Seed every puzzle from its id, so the build gives the same 144 puzzles each time. Keep heavy runs off logical CPUs 10 and 11 on this PC.

## 11. Tried and rejected

- **Branching on digits with three places left.** Same median, 95th percentile and maximum node counts on 7,442 dug puzzles, and the same 1,528,347 on the 48-clue puzzle, so it appears never to fire.
- **Breaking ties by lowest cell index.** It cut the 48-clue puzzle from 1,528,347 to 222,263 nodes, but raised the mean on ordinary 15x15 puzzles from 436 to 743.
- **Breaking ties by most-constrained neighbours.** 268,699 nodes on the 48-clue puzzle, but a mean of 468 on ordinary ones, at higher cost per node.
- **Searching only for a different solution instead of counting to two.** Same puzzles every time. It was 1.35 times faster on 9x9 and no faster on 15x15 (0.96). Either is fine.

## 12. Unverified

- Real phone timings, and any timing in Safari or Firefox.
- The two worker files in a browser. They pass strict type checking only.
- Why V8 slows down with mixed sizes.
- JCZSolve's internal design.
- Whether 22, 30 and 48 clues are still the lowest known.
- The FNV-1a constants are from memory. This does not affect correctness, because the build and the game use the same function.
- How the 14 technique groups map to what players find hard. That belongs to the difficulty research.

## 13. Sources

- tdoku article: https://t-dillon.github.io/tdoku/ and code (BSD-2-Clause): https://github.com/t-dillon/tdoku
- Knuth, Dancing Links: https://arxiv.org/abs/cs/0011047
- Norvig, Solving Every Sudoku Puzzle: https://norvig.com/sudoku.html
- McGuire, Tugemann, Civario, There is no 16-Clue Sudoku: https://arxiv.org/abs/1201.0749
- Record low-clue puzzles: http://forum.enjoysudoku.com/minimum-givens-on-larger-puzzles-t4801.html
- Mathematics of Sudoku: https://en.wikipedia.org/wiki/Mathematics_of_Sudoku
- Simon Tatham, solo.c (MIT): https://raw.githubusercontent.com/ghewgill/puzzles/master/solo.c
- Lighthouse throttling: https://raw.githubusercontent.com/GoogleChrome/lighthouse/main/docs/throttling.md
- Long tasks: https://web.dev/articles/optimize-long-tasks
- Web Workers: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers
- Worker support data: https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/Worker.json
- Vite workers: https://vite.dev/guide/features.html

## Appendix: reference code

Tested: 340 small boards against a separate brute-force counter and Dancing Links, 600 boards from 12x12 to 16x16 against Dancing Links, and the 390 hint-only games. No failures. All files pass `tsc --strict` (5.9.3). Imports use the `.ts` ending, so set `allowImportingTsExtensions` in `tsconfig.json`. The `opts` argument of `createSolver` exists only for the comparison in section 4 and can go.

### engine.ts: geometry, solver, grid filler, digger

```ts
// engine.ts - geometry, solver, filler, digger for N = R x C boards (N <= 16). No dependencies.
// Runs unchanged in Node >= 22.18 (type stripping) and in a Web Worker.

export interface Geo {
  readonly R: number; // rows in one box
  readonly C: number; // columns in one box
  readonly N: number; // board size and number of digits
  readonly cells: number;
  readonly full: number; // bits 0..N-1 set
  readonly rowOf: Uint8Array;
  readonly colOf: Uint8Array;
  readonly boxOf: Uint8Array;
  readonly units: Uint8Array; // 3N lines of N cells: rows, then columns, then boxes
}

export function makeGeo(R: number, C: number): Geo {
  const N = R * C, cells = N * N;
  if (N > 16) throw new Error('N must be 16 or less');
  const rowOf = new Uint8Array(cells), colOf = new Uint8Array(cells), boxOf = new Uint8Array(cells);
  const units = new Uint8Array(3 * N * N), fill = new Uint8Array(3 * N);
  for (let i = 0; i < cells; i++) {
    const r = (i / N) | 0, c = i % N;
    const b = ((r / R) | 0) * R + ((c / C) | 0); // N / C = R boxes stand side by side
    rowOf[i] = r; colOf[i] = c; boxOf[i] = b;
    for (const u of [r, N + c, 2 * N + b]) units[u * N + fill[u]++] = i;
  }
  return { R, C, N, cells, full: (1 << N) - 1, rowOf, colOf, boxOf, units };
}

/** Small seeded generator (mulberry32): the same seed gives the same puzzle on every machine. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SolveResult {
  count: number; // 0, 1, or `limit`
  nodes: number;
  aborted: boolean; // true: node budget spent, `count` is only a lower bound
  solution: Uint8Array | null; // first solution found, digits 1..N
}

const POP = new Uint8Array(1 << 16);
for (let i = 1; i < POP.length; i++) POP[i] = POP[i >> 1] + (i & 1);

export function createSolver(g: Geo, opts: { hidden?: boolean; bilocal?: boolean } = {}) {
  const useHidden = opts.hidden !== false, useBilocal = opts.bilocal !== false;
  const { N, cells, full, rowOf, colOf, boxOf, units } = g;
  const N2 = 2 * N, U = 3 * N;
  const free = new Int32Array(U); // digits still missing in each unit
  const bitAt = new Int32Array(cells); // 0 = open, else the placed bit
  const open = new Uint8Array(cells); // sparse set: open[0..n-1] are the open cells,
  const pos = new Uint8Array(cells); //  open[n..] is the undo trail
  let n = 0, nodes = 0, nodeLimit = Infinity, found = 0, limit = 2, aborted = false;
  let biUnit = -1, biBit = 0;
  let out: Uint8Array | null = null;
  let rnd: (() => number) | null = null;

  function place(i: number, bit: number): void {
    const k = pos[i], last = --n, j = open[last];
    open[k] = j; pos[j] = k; open[last] = i; pos[i] = last;
    bitAt[i] = bit;
    free[rowOf[i]] &= ~bit; free[N + colOf[i]] &= ~bit; free[N2 + boxOf[i]] &= ~bit;
  }

  function undoTo(mark: number): void {
    while (n < mark) {
      const i = open[n++], bit = bitAt[i];
      bitAt[i] = 0;
      free[rowOf[i]] |= bit; free[N + colOf[i]] |= bit; free[N2 + boxOf[i]] |= bit;
    }
  }

  const mask = (i: number): number => free[rowOf[i]] & free[N + colOf[i]] & free[N2 + boxOf[i]];

  /** Naked and hidden singles until nothing moves. False = contradiction. */
  function propagate(): boolean {
    for (;;) {
      let moved = false;
      for (let k = n - 1; k >= 0; k--) {
        const i = open[k], m = mask(i);
        if (m === 0) return false;
        if ((m & (m - 1)) === 0) { place(i, m); moved = true; }
      }
      if (n === 0) return true;
      if (moved) continue;
      biUnit = -1;
      if (!useHidden) return true;
      for (let u = 0; u < U; u++) {
        const need = free[u];
        if (need === 0) continue;
        let once = 0, twice = 0, more = 0;
        const s = u * N, e = s + N;
        for (let k = s; k < e; k++) {
          const i = units[k];
          if (bitAt[i] !== 0) continue;
          const m = mask(i);
          more |= twice & m; twice |= once & m; once |= m;
        }
        if (once !== need) return false; // a digit has no place left
        const h = once & ~twice;
        if (h !== 0) {
          for (let k = s; k < e; k++) {
            const i = units[k];
            if (bitAt[i] !== 0) continue;
            const b = mask(i) & h;
            if (b === 0) continue;
            if ((b & (b - 1)) !== 0) return false; // two digits want the same cell
            place(i, b); moved = true;
          }
        } else if (biUnit < 0) {
          const two = twice & ~more;
          if (two !== 0) { biUnit = u; biBit = two & -two; }
        }
      }
      if (!moved) return true;
    }
  }

  function search(): void {
    if (++nodes > nodeLimit) { aborted = true; return; }
    const mark = n;
    if (propagate()) {
      if (n === 0) {
        if (found++ === 0) {
          out = new Uint8Array(cells);
          for (let i = 0; i < cells; i++) out[i] = 32 - Math.clz32(bitAt[i]);
        }
      } else {
        let best = 99, bi = -1, bm = 0, ties = 0;
        for (let k = 0; k < n; k++) {
          const i = open[k], m = mask(i), c = POP[m];
          if (c < best) { best = c; bi = i; bm = m; ties = 1; if (c === 2 && rnd === null) break; }
          else if (rnd !== null && c === best && rnd() * ++ties < 1) { bi = i; bm = m; }
        }
        if (best > 2 && useBilocal && biUnit >= 0) { // one digit, two places
          const s = biUnit * N, bit = biBit;
          let a = -1, b = -1;
          for (let k = s; k < s + N; k++) {
            const i = units[k];
            if (bitAt[i] === 0 && (mask(i) & bit) !== 0) { if (a < 0) a = i; else b = i; }
          }
          if (rnd !== null && rnd() < 0.5) { const t = a; a = b; b = t; }
          const here = n;
          place(a, bit); search(); undoTo(here);
          if (found < limit && !aborted) { place(b, bit); search(); undoTo(here); }
        } else {
          const here = n;
          while (bm !== 0 && found < limit && !aborted) {
            let bit = bm & -bm;
            if (rnd !== null) for (let skip = (rnd() * POP[bm]) | 0, t = bm; skip >= 0; skip--) { bit = t & -t; t ^= bit; }
            bm ^= bit;
            place(bi, bit); search(); undoTo(here);
          }
        }
      }
    }
    undoTo(mark);
  }

  /** Reset and place the givens (0 = empty). False if two givens clash. */
  function load(values: ArrayLike<number>): boolean {
    free.fill(full); bitAt.fill(0); n = cells;
    for (let i = 0; i < cells; i++) { open[i] = i; pos[i] = i; }
    for (let i = 0; i < cells; i++) {
      if (values[i] === 0) continue;
      const bit = 1 << (values[i] - 1);
      if ((mask(i) & bit) === 0) return false;
      place(i, bit);
    }
    return true;
  }

  function begin(lim: number, budget: number, random: (() => number) | null): void {
    limit = lim; nodeLimit = budget; rnd = random; nodes = 0; found = 0; aborted = false; out = null;
  }
  const result = (): SolveResult => ({ count: found, nodes, aborted, solution: out });

  return {
    /** Count solutions up to `lim` (2 = uniqueness test). */
    solve(values: ArrayLike<number>, lim = 2, budget = Infinity, random: (() => number) | null = null): SolveResult {
      begin(lim, budget, random);
      if (load(values)) search();
      return result();
    },
    /**
     * `values` = puzzle after the cells in `gone` were emptied, `solution` = its known answer, and the
     * puzzle was unique before. count = 1 if a different solution exists now. Same verdict as counting to 2;
     * measured 1.35x faster at 9x9 and no faster at 15x15, so plain solve(values, 2) is a fair replacement.
     */
    otherSolution(values: ArrayLike<number>, solution: ArrayLike<number>, gone: number[], budget = Infinity): SolveResult {
      begin(1, budget, null);
      if (!load(values)) return result();
      for (const x of gone) {
        const right = 1 << (solution[x] - 1), here = n;
        for (let m = mask(x) & ~right; m !== 0 && found === 0 && !aborted; m &= m - 1) {
          place(x, m & -m); search(); undoTo(here);
        }
        if (found > 0 || aborted) break;
        place(x, right);
      }
      return result();
    },
  };
}

export type Solver = ReturnType<typeof createSolver>;

function shuffle<T>(a: T[], r: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/** Random full grid. Seeds the boxes that share no row and no column, then searches with random order and restarts. */
export function fillGrid(g: Geo, s: Solver, r: () => number, budget = 400): { grid: Uint8Array; tries: number; nodes: number } {
  const { R, C, N, cells } = g;
  let nodes = 0;
  for (let tries = 1; ; tries++) {
    const start = new Uint8Array(cells);
    for (let d = 0; d < Math.min(R, C); d++) { // boxes (d, d) are independent
      const digits = shuffle(Array.from({ length: N }, (_, k) => k + 1), r);
      for (let k = 0; k < N; k++) start[(d * R + ((k / C) | 0)) * N + d * C + (k % C)] = digits[k];
    }
    const res = s.solve(start, 1, budget, r);
    nodes += res.nodes;
    if (res.solution) return { grid: res.solution, tries, nodes };
  }
}

export type Symmetry = 'rot180' | 'mirror' | 'flip' | 'cross' | 'none';

/** Groups of cells that must be given or empty together. */
export function orbits(g: Geo, sym: Symmetry): number[][] {
  const { N, cells } = g, seen = new Uint8Array(cells), list: number[][] = [];
  const images = (i: number): number[] => {
    const r = (i / N) | 0, c = i % N, at = (y: number, x: number) => y * N + x;
    if (sym === 'rot180') return [i, at(N - 1 - r, N - 1 - c)];
    if (sym === 'mirror') return [i, at(r, N - 1 - c)]; // left-right, one vertical axis
    if (sym === 'flip') return [i, at(N - 1 - r, c)];
    if (sym === 'cross') return [i, at(r, N - 1 - c), at(N - 1 - r, c), at(N - 1 - r, N - 1 - c)];
    return [i];
  };
  for (let i = 0; i < cells; i++) {
    if (seen[i]) continue;
    const o = [...new Set(images(i))];
    for (const x of o) seen[x] = 1;
    list.push(o);
  }
  return list;
}

export interface DigStats { checks: number; aborts: number; nodes: number; maxNodes: number }

/** Remove orbits in random order while the puzzle stays unique. A check that spends its budget counts as "keep". */
export function dig(g: Geo, s: Solver, solution: Uint8Array, sym: Symmetry, r: () => number,
  o: { minGivens?: number; budget?: number; onCheck?: (left: number, res: SolveResult, us: number) => void } = {}) {
  const puzzle = Uint8Array.from(solution);
  const st: DigStats = { checks: 0, aborts: 0, nodes: 0, maxNodes: 0 };
  let left = g.cells;
  const min = o.minGivens ?? 0, budget = o.budget ?? 20000;
  for (const orbit of shuffle(orbits(g, sym), r)) {
    if (left - orbit.length < min) continue;
    for (const x of orbit) puzzle[x] = 0;
    const t = o.onCheck ? performance.now() : 0;
    const res = s.otherSolution(puzzle, solution, orbit, budget);
    if (o.onCheck) o.onCheck(left - orbit.length, res, (performance.now() - t) * 1000);
    st.checks++; st.nodes += res.nodes; if (res.nodes > st.maxNodes) st.maxNodes = res.nodes;
    if (res.aborted) st.aborts++;
    if (res.count > 0 || res.aborted) for (const x of orbit) puzzle[x] = solution[x];
    else left -= orbit.length;
  }
  return { puzzle, givens: left, stats: st };
}

const SYM = '123456789ABCDEFG';
export const toText = (v: ArrayLike<number>): string => Array.from(v, d => (d ? SYM[d - 1] : '.')).join('');
export const fromText = (t: string): Uint8Array => Uint8Array.from(t, ch => (ch === '.' || ch === '0' ? 0 : SYM.indexOf(ch) + 1));

export function isValidGrid(g: Geo, v: ArrayLike<number>): boolean {
  for (let u = 0; u < 3 * g.N; u++) {
    let m = 0;
    for (let k = 0; k < g.N; k++) m |= 1 << (v[g.units[u * g.N + k]] - 1);
    if (m !== g.full) return false;
  }
  return true;
}
```

### logic.ts: logic grader

```ts
// logic.ts - logic grader. Every technique returns a Step (plain data); the same finder serves grading and hints.
import type { Geo } from './engine.ts';

export type Tech = 'nakedSingle' | 'hiddenSingle' | 'pointing' | 'claiming' | 'nakedPair' | 'hiddenPair' | 'nakedTriple'
  | 'hiddenTriple' | 'nakedQuad' | 'hiddenQuad' | 'xWing' | 'swordfish' | 'jellyfish' | 'xyWing' | 'xyzWing';

export interface Step {
  tech: Tech;
  digits: number; // bitmask of the digits the pattern is about
  cells: number[]; // pattern cells (highlight strongly)
  units: number[]; // unit ids 0..3N-1 the argument uses (highlight softly)
  put?: { cell: number; bit: number };
  del: { cell: number; bits: number }[];
}

export interface State { v: Uint8Array; cand: Uint16Array } // v: 0 = empty, else the digit; cand: bitmask

const POP = new Uint8Array(1 << 16);
for (let i = 1; i < POP.length; i++) POP[i] = POP[i >> 1] + (i & 1);

export function createLogic(g: Geo) {
  const { N, cells, full, rowOf, colOf, boxOf, units } = g;
  const peers: Uint8Array[] = [], sees = new Uint8Array(cells * cells);
  for (let i = 0; i < cells; i++) {
    const p = new Set<number>();
    for (const u of [rowOf[i], N + colOf[i], 2 * N + boxOf[i]]) for (let k = 0; k < N; k++) p.add(units[u * N + k]);
    p.delete(i);
    peers.push(Uint8Array.from(p));
    for (const j of p) sees[i * cells + j] = 1;
  }

  function start(v: ArrayLike<number>): State {
    const s: State = { v: Uint8Array.from(v), cand: new Uint16Array(cells) };
    for (let i = 0; i < cells; i++) {
      if (s.v[i]) continue;
      let m = full;
      for (const p of peers[i]) if (s.v[p]) m &= ~(1 << (s.v[p] - 1));
      s.cand[i] = m;
    }
    return s;
  }

  function apply(s: State, st: Step): void {
    if (st.put) {
      const { cell, bit } = st.put;
      s.v[cell] = 32 - Math.clz32(bit); s.cand[cell] = 0;
      for (const p of peers[cell]) s.cand[p] &= ~bit;
    }
    for (const d of st.del) s.cand[d.cell] &= ~d.bits;
  }

  function nakedSingle(s: State): Step | null {
    for (let i = 0; i < cells; i++) if (s.v[i] === 0 && POP[s.cand[i]] === 1)
      return { tech: 'nakedSingle', digits: s.cand[i], cells: [i], units: [], put: { cell: i, bit: s.cand[i] }, del: [] };
    return null;
  }

  const ORDER = Uint8Array.from({ length: 3 * N }, (_, k) => (k < N ? 2 * N + k : k - N)); // boxes first: easiest to see
  function hiddenSingle(s: State): Step | null {
    for (const u of ORDER) {
      let once = 0, twice = 0;
      for (let k = u * N; k < u * N + N; k++) { const m = s.cand[units[k]]; twice |= once & m; once |= m; }
      const h = once & ~twice;
      if (h === 0) continue;
      const bit = h & -h;
      for (let k = u * N; k < u * N + N; k++) if (s.cand[units[k]] & bit)
        return { tech: 'hiddenSingle', digits: bit, cells: [units[k]], units: [u], put: { cell: units[k], bit }, del: [] };
    }
    return null;
  }

  /** Box/line intersections. Pointing: a box has the digit in one line only. Claiming: a line has it in one box only. */
  function locked(s: State): Step | null {
    for (const claiming of [false, true]) for (let b = 2 * N; b < 3 * N; b++) for (let l = 0; l < 2 * N; l++) {
      const src = claiming ? l : b, dst = claiming ? b : l, of = claiming ? boxOf : l < N ? rowOf : colOf;
      const id = claiming ? b - 2 * N : l < N ? l : l - N;
      let inside = 0, rest = 0;
      for (let k = src * N; k < src * N + N; k++) { const i = units[k]; if (of[i] === id) inside |= s.cand[i]; else rest |= s.cand[i]; }
      let only = inside & ~rest;
      if (only === 0) continue;
      const other = claiming ? (l < N ? rowOf : colOf) : boxOf, oid = claiming ? (l < N ? l : l - N) : b - 2 * N;
      for (; only !== 0; only &= only - 1) {
        const bit = only & -only, del: Step['del'] = [];
        for (let k = dst * N; k < dst * N + N; k++) { const i = units[k]; if (other[i] !== oid && s.cand[i] & bit) del.push({ cell: i, bits: bit }); }
        if (del.length) {
          const c: number[] = [];
          for (let k = src * N; k < src * N + N; k++) if (s.cand[units[k]] & bit) c.push(units[k]);
          return { tech: claiming ? 'claiming' : 'pointing', digits: bit, cells: c, units: [src, dst], del };
        }
      }
    }
    return null;
  }

  const NAKED: Tech[] = ['nakedPair', 'nakedTriple', 'nakedQuad'], HIDDEN: Tech[] = ['hiddenPair', 'hiddenTriple', 'hiddenQuad'];
  function nakedSet(s: State, size: number): Step | null {
    for (const u of ORDER) {
      const c: number[] = []; let open = 0;
      for (let k = u * N; k < u * N + N; k++) { const i = units[k]; if (s.v[i] === 0) { open++; if (POP[s.cand[i]] <= size) c.push(i); } }
      if (open <= size) continue;
      const pick: number[] = [];
      const go = (from: number, m: number): Step | null => {
        if (pick.length === size) {
          const del: Step['del'] = [];
          for (let k = u * N; k < u * N + N; k++) { const i = units[k]; if (s.cand[i] & m && !pick.includes(i)) del.push({ cell: i, bits: s.cand[i] & m }); }
          return del.length ? { tech: NAKED[size - 2], digits: m, cells: [...pick], units: [u], del } : null;
        }
        for (let k = from; k <= c.length - (size - pick.length); k++) {
          const mm = m | s.cand[c[k]];
          if (POP[mm] > size) continue;
          pick.push(c[k]); const r = go(k + 1, mm); pick.pop();
          if (r) return r;
        }
        return null;
      };
      const r = go(0, 0);
      if (r) return r;
    }
    return null;
  }

  const at = new Int32Array(N); // position masks of each digit inside a unit
  function hiddenSet(s: State, size: number): Step | null {
    for (const u of ORDER) {
      at.fill(0);
      for (let k = 0; k < N; k++) for (let m = s.cand[units[u * N + k]]; m; m &= m - 1) at[31 - Math.clz32(m & -m)] |= 1 << k;
      const ds: number[] = [];
      for (let d = 0; d < N; d++) if (at[d] && POP[at[d]] <= size) ds.push(d);
      const go = (from: number, left: number, where: number, m: number): Step | null => {
        if (left === 0) {
          const del: Step['del'] = [], cs: number[] = [];
          for (let w = where; w; w &= w - 1) { const i = units[u * N + 31 - Math.clz32(w & -w)]; cs.push(i); if (s.cand[i] & ~m) del.push({ cell: i, bits: s.cand[i] & ~m }); }
          return del.length ? { tech: HIDDEN[size - 2], digits: m, cells: cs, units: [u], del } : null;
        }
        for (let k = from; k <= ds.length - left; k++) {
          const w = where | at[ds[k]];
          if (POP[w] > size) continue;
          const r = go(k + 1, left - 1, w, m | (1 << ds[k]));
          if (r) return r;
        }
        return null;
      };
      const r = go(0, size, 0, 0);
      if (r) return r;
    }
    return null;
  }

  const FISH: Tech[] = ['xWing', 'swordfish', 'jellyfish'];
  const line = new Int32Array(N);
  function fish(s: State, size: number): Step | null {
    for (let d = 0; d < N; d++) for (const byRow of [true, false]) {
      const bit = 1 << d, cellAt = (a: number, b: number) => (byRow ? a * N + b : b * N + a), L: number[] = [];
      for (let a = 0; a < N; a++) {
        let m = 0;
        for (let b = 0; b < N; b++) if (s.cand[cellAt(a, b)] & bit) m |= 1 << b;
        line[a] = m; if (m && POP[m] <= size) L.push(a);
      }
      const pick: number[] = [];
      const go = (from: number, m: number): Step | null => {
        if (pick.length === size) {
          const del: Step['del'] = [], cs: number[] = [], us = pick.map(a => (byRow ? a : N + a));
          for (let w = m; w; w &= w - 1) {
            const b = 31 - Math.clz32(w & -w); us.push(byRow ? N + b : b);
            for (let a = 0; a < N; a++) if (s.cand[cellAt(a, b)] & bit) { if (pick.includes(a)) cs.push(cellAt(a, b)); else del.push({ cell: cellAt(a, b), bits: bit }); }
          }
          return del.length ? { tech: FISH[size - 2], digits: bit, cells: cs, units: us, del } : null;
        }
        for (let k = from; k <= L.length - (size - pick.length); k++) {
          const mm = m | line[L[k]];
          if (POP[mm] > size) continue;
          pick.push(L[k]); const r = go(k + 1, mm); pick.pop();
          if (r) return r;
        }
        return null;
      };
      const r = go(0, 0);
      if (r) return r;
    }
    return null;
  }

  /** XY-wing (hinge has 2 digits) and XYZ-wing (hinge has 3). */
  function wing(s: State, three: boolean): Step | null {
    for (let h = 0; h < cells; h++) {
      const H = s.cand[h];
      if (POP[H] !== (three ? 3 : 2)) continue;
      const w: number[] = [];
      for (const p of peers[h]) if (POP[s.cand[p]] === 2 && s.cand[p] !== H && (three ? (s.cand[p] & ~H) === 0 : POP[s.cand[p] & H] === 1)) w.push(p);
      for (let a = 0; a < w.length; a++) for (let b = a + 1; b < w.length; b++) {
        const A = s.cand[w[a]], B = s.cand[w[b]], z = A & B;
        if (A === B || POP[z] !== 1 || (three ? (A | B) !== H : (H & z) !== 0 || ((A | B) & H) !== H)) continue;
        const del: Step['del'] = [];
        for (const p of peers[w[a]]) if (s.cand[p] & z && p !== h && sees[p * cells + w[b]] && (!three || sees[p * cells + h])) del.push({ cell: p, bits: z });
        if (del.length) return { tech: three ? 'xyzWing' : 'xyWing', digits: A | B, cells: [h, w[a], w[b]], units: [], del };
      }
    }
    return null;
  }

  /** Cheapest first. The array index is the technique's rank, so "allow up to rank k" is a slice. */
  const FINDERS: ((s: State) => Step | null)[] = [
    hiddenSingle, nakedSingle, locked, s => nakedSet(s, 2), s => hiddenSet(s, 2), s => nakedSet(s, 3), s => hiddenSet(s, 3),
    s => fish(s, 2), s => wing(s, false), s => wing(s, true), s => fish(s, 3), s => nakedSet(s, 4), s => hiddenSet(s, 4), s => fish(s, 4),
  ];

  function nextStep(s: State, maxRank = FINDERS.length - 1): { rank: number; step: Step } | null {
    for (let k = 0; k <= maxRank; k++) { const step = FINDERS[k](s); if (step) return { rank: k, step }; }
    return null;
  }

  function grade(v: ArrayLike<number>, maxRank = FINDERS.length - 1, keep = false) {
    const s = start(v), used = new Array<number>(FINDERS.length).fill(0), steps: Step[] = [];
    let hardest = -1, open = 0;
    for (let i = 0; i < cells; i++) if (s.v[i] === 0) open++;
    while (open > 0) {
      const n = nextStep(s, maxRank);
      if (!n) return { solved: false, hardest, used, steps, state: s };
      apply(s, n.step); used[n.rank]++; if (n.rank > hardest) hardest = n.rank;
      if (n.step.put) open--;
      if (keep) steps.push(n.step);
    }
    return { solved: true, hardest, used, steps, state: s };
  }

  return { start, apply, nextStep, grade, ranks: FINDERS.length };
}
```

### hint.ts: hints

```ts
// hint.ts - what to show when the player asks for help. Uses the same finders as the grader.
import type { createLogic, Step } from './logic.ts';

export type Hint =
  | { kind: 'mistake'; cells: number[] } // digits on the board that contradict the solution
  | { kind: 'step'; rank: number; step: Step }
  | { kind: 'reveal'; cell: number; digit: number } // no technique in the set applies
  | { kind: 'done' };

/**
 * proven = per cell, digits removed by hints already shown for this puzzle (the store adds step.del to it).
 * notes  = the player's notes, only when the app filled in all candidates; pass null for free-hand notes.
 * Steps the player already has are replayed silently, so a hint is always new and always provable.
 */
export function hintFor(L: ReturnType<typeof createLogic>, board: Uint8Array, solution: Uint8Array,
  proven: Uint16Array, notes: Uint16Array | null): Hint {
  const wrong: number[] = [];
  for (let i = 0; i < board.length; i++) if (board[i] !== 0 && board[i] !== solution[i]) wrong.push(i);
  if (wrong.length) return { kind: 'mistake', cells: wrong };
  const s = L.start(board);
  for (;;) {
    const n = L.nextStep(s);
    if (!n) break;
    const known = !n.step.put && n.step.del.every(d => (proven[d.cell] & d.bits) === d.bits
      || (notes !== null && notes[d.cell] !== 0 && (notes[d.cell] & d.bits) === 0));
    if (!known) return { kind: 'step', ...n };
    L.apply(s, n.step);
  }
  const open = Array.from(board.keys()).filter(i => board[i] === 0);
  if (!open.length) return { kind: 'done' };
  const size = (m: number) => { let c = 0; for (; m; m &= m - 1) c++; return c; };
  const cell = open.reduce((a, b) => (size(s.cand[b]) < size(s.cand[a]) ? b : a));
  return { kind: 'reveal', cell, digit: solution[cell] };
}
```

### pack.ts: storage

```ts
// pack.ts - storage forms for the campaign. Text form = givens only; packed form = solution + given mask, XOR masked.
import { rng } from './engine.ts';
const SYM = '123456789ABCDEFG';

/** Givens as digits 1-9A-F, runs of blanks as a-z (a = 1 blank ... z = 26). Case separates the two alphabets. */
export function toRuns(v: ArrayLike<number>): string {
  let s = '', run = 0;
  const flush = () => { while (run > 0) { const k = Math.min(run, 26); s += String.fromCharCode(96 + k); run -= k; } };
  for (let i = 0; i < v.length; i++) if (v[i]) { flush(); s += SYM[v[i] - 1]; } else run++;
  flush();
  return s;
}
export function fromRuns(s: string, cells: number): Uint8Array {
  const v = new Uint8Array(cells); let i = 0;
  for (const ch of s) { const c = ch.charCodeAt(0); if (c >= 97) i += c - 96; else v[i++] = SYM.indexOf(ch) + 1; }
  if (i !== cells) throw new Error('bad puzzle text');
  return v;
}
/** FNV-1a, 32 bit. Detects damage and wrong versions; it is not a security feature. */
export function fnv1a(v: ArrayLike<number>, h = 0x811c9dc5): number {
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v[i], 0x01000193);
  return h >>> 0;
}
/** Solution at 4 bits a cell, then the given mask at 1 bit a cell, XORed with a keystream seeded by the puzzle id. */
export function pack(sol: Uint8Array, giv: Uint8Array, id: number): Uint8Array {
  const n = sol.length, h = (n + 1) >> 1, out = new Uint8Array(h + ((n + 7) >> 3));
  for (let i = 0; i < n; i++) { out[i >> 1] |= (sol[i] - 1) << ((i & 1) * 4); if (giv[i]) out[h + (i >> 3)] |= 1 << (i & 7); }
  return mask(out, id);
}
export function unpack(b: Uint8Array, n: number, id: number): { sol: Uint8Array; giv: Uint8Array } {
  const p = mask(b, id), h = (n + 1) >> 1, sol = new Uint8Array(n), giv = new Uint8Array(n);
  for (let i = 0; i < n; i++) { sol[i] = ((p[i >> 1] >> ((i & 1) * 4)) & 15) + 1; if ((p[h + (i >> 3)] >> (i & 7)) & 1) giv[i] = sol[i]; }
  return { sol, giv };
}
function mask(b: Uint8Array, id: number): Uint8Array { const r = rng(id ^ 0x5bd1e995), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b[i] ^ ((r() * 256) | 0); return o; }
```

### engine.worker.ts: worker, type-checked only

```ts
// engine.worker.ts - all solving and hinting. The solution never leaves this thread.
import { makeGeo, createSolver } from './engine.ts';
import { createLogic } from './logic.ts';
import { fromRuns, fnv1a } from './pack.ts';
import { hintFor, type Hint } from './hint.ts';

export type Request =
  | { op: 'open'; R: number; C: number; givens: string; check: number } // -> Uint8Array of givens
  | { op: 'wrong'; board: Uint8Array } // -> number[] of cells that contradict the solution
  | { op: 'hint'; board: Uint8Array; proven: Uint16Array; notes: Uint16Array | null }; // -> Hint

let game: { logic: ReturnType<typeof createLogic>; solution: Uint8Array } | null = null;

function run(q: Request): Uint8Array | number[] | Hint {
  if (q.op === 'open') {
    const g = makeGeo(q.R, q.C), givens = fromRuns(q.givens, g.cells);
    const r = createSolver(g).solve(givens, 2, 2_000_000);
    if (r.aborted || r.count !== 1 || !r.solution || fnv1a(r.solution) !== q.check) throw new Error('puzzle failed its check');
    game = { logic: createLogic(g), solution: r.solution };
    return givens;
  }
  if (!game) throw new Error('no puzzle open');
  const { logic, solution } = game;
  if (q.op === 'wrong') return Array.from(q.board.keys()).filter(i => q.board[i] !== 0 && q.board[i] !== solution[i]);
  return hintFor(logic, q.board, solution, q.proven, q.notes);
}

self.onmessage = (e: MessageEvent<{ id: number; req: Request }>) => {
  const { id, req } = e.data;
  try { self.postMessage({ id, value: run(req) }); } catch (err) { self.postMessage({ id, error: String(err) }); }
};
```

### engine.client.ts: main thread side, type-checked only

```ts
// engine.client.ts - main thread side. One worker per open board.
import type { Request } from './engine.worker.ts';
import type { Hint } from './hint.ts';

export class EngineClient {
  private worker: Worker | null = null;
  private next = 1;
  private waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();

  private call<T>(req: Request): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
        const p = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        if (e.data.error !== undefined) p?.fail(new Error(e.data.error)); else p?.ok(e.data.value);
      };
      this.worker.onerror = () => this.close('engine failed');
    }
    const id = this.next++, w = this.worker;
    return new Promise<T>((ok, fail) => { this.waiting.set(id, { ok: ok as (v: unknown) => void, fail }); w.postMessage({ id, req }); });
  }

  /** Call when the player leaves a board. Also drops the JIT profile of the old board size. */
  close(reason = 'closed'): void {
    this.worker?.terminate(); this.worker = null;
    for (const p of this.waiting.values()) p.fail(new Error(reason));
    this.waiting.clear();
  }

  open(R: number, C: number, givens: string, check: number): Promise<Uint8Array> { this.close(); return this.call({ op: 'open', R, C, givens, check }); }
  wrong(board: Uint8Array): Promise<number[]> { return this.call({ op: 'wrong', board }); }
  hint(board: Uint8Array, proven: Uint16Array, notes: Uint16Array | null = null): Promise<Hint> { return this.call({ op: 'hint', board, proven, notes }); }
}
```

### dlx.ts: Dancing Links, build-time cross-check

```ts
// dlx.ts - Knuth's Dancing Links with typed arrays, as a baseline for the comparison.
import type { Geo } from './engine.ts';

export function dlxCount(g: Geo, v: ArrayLike<number>, limit: number, budget = Infinity) {
  const { N, cells, rowOf, colOf, boxOf } = g;
  const cols = 4 * cells, max = 1 + cols + 4 * cells * N;
  const L = new Int32Array(max), Rr = new Int32Array(max), U = new Int32Array(max), D = new Int32Array(max), H = new Int32Array(max);
  const S = new Int32Array(cols + 1), rowStart = new Int32Array(cells * N).fill(-1);
  for (let c = 0; c <= cols; c++) { L[c] = c - 1; Rr[c] = c + 1; U[c] = D[c] = c; }
  L[0] = cols; Rr[cols] = 0;
  let p = cols + 1;
  for (let i = 0; i < cells; i++) for (let d = 0; d < N; d++) {
    const hs = [1 + i, 1 + cells + rowOf[i] * N + d, 1 + 2 * cells + colOf[i] * N + d, 1 + 3 * cells + boxOf[i] * N + d];
    rowStart[i * N + d] = p;
    for (let k = 0; k < 4; k++) {
      const h = hs[k], x = p + k;
      H[x] = h; U[x] = U[h]; D[x] = h; D[U[h]] = x; U[h] = x; S[h]++;
      L[x] = p + ((k + 3) & 3); Rr[x] = p + ((k + 1) & 3);
    }
    p += 4;
  }
  const cover = (c: number) => {
    Rr[L[c]] = Rr[c]; L[Rr[c]] = L[c];
    for (let i = D[c]; i !== c; i = D[i]) for (let j = Rr[i]; j !== i; j = Rr[j]) { U[D[j]] = U[j]; D[U[j]] = D[j]; S[H[j]]--; }
  };
  const uncover = (c: number) => {
    for (let i = U[c]; i !== c; i = U[i]) for (let j = L[i]; j !== i; j = L[j]) { S[H[j]]++; U[D[j]] = j; D[U[j]] = j; }
    Rr[L[c]] = c; L[Rr[c]] = c;
  };
  const covered = new Uint8Array(cols + 1);
  for (let i = 0; i < cells; i++) if (v[i]) {
    const x = rowStart[i * N + v[i] - 1];
    for (let k = 0; k < 4; k++) { if (covered[H[x + k]]) return { count: 0, nodes: 0, aborted: false }; covered[H[x + k]] = 1; cover(H[x + k]); }
  }
  let count = 0, nodes = 0, aborted = false;
  const search = (): void => {
    if (Rr[0] === 0) { count++; return; }
    if (++nodes > budget) { aborted = true; return; }
    let c = Rr[0], best = S[c];
    for (let j = Rr[c]; j !== 0 && best > 1; j = Rr[j]) if (S[j] < best) { best = S[j]; c = j; }
    if (best === 0) return;
    cover(c);
    for (let r = D[c]; r !== c && count < limit && !aborted; r = D[r]) {
      for (let j = Rr[r]; j !== r; j = Rr[j]) cover(H[j]);
      search();
      for (let j = L[r]; j !== r; j = L[j]) uncover(H[j]);
    }
    uncover(c);
  };
  search();
  return { count, nodes, aborted };
}
```

