# The plan of the 144 boards (binding for tools/generate.ts)

From `docs/research/04-difficulty.md` (sections 3 to 5 and 8) and our own measurements of 27 December with `grade()` (effort: 1 = an easy single on a 9 x 9 board).

| Level | Board | Hardest tier | Givens | Effort, stage 1 to stage 12 |
|---|---|---|---|---|
| 1 | 9 x 9 | 1 | 34 falling to 26 | 45 to 85 |
| 2 | 9 x 9 | 2 | 25 to 30 | 65 to 105 |
| 3 | 9 x 9 | 3 | 25 to 30 | 74 to 115 |
| 4 | 9 x 9 | 4 | 25 to 30 | 76 to 125 |
| 5 | 9 x 9 | 5 | 25 to 30 | 82 to 145 |
| 6 | 9 x 9 | 6 | 25 to 30 | 88 to 170 |
| 7 | 9 x 9 | 7 | 25 to 30 | 105 to 230 |
| 8 | 9 x 9 | 8 | 25 to 30 | 135 to 700 |
| 9 | 9 x 9 | 9 | 24 to 30 | 400 to 2,100 |
| 10 | 10 x 10 | stages 1-2: 3 to 5; 3-5: 6 to 7; 6-9: 8; 10-12: 8 to 9 | 36 to 44 | 110 to 2,400 |
| 11 | 12 x 12 | stages 1-2: 3 to 5; 3-5: 6 to 7; 6-9: 8; 10-12: 9 | 54 to 64 | 160 to 3,500 |
| 12 | 15 x 15 | stages 1-2: 3 to 5; 3-5: 6 to 7; 6-9: 8; 10-12: 9 | 92 to 108 | 330 to 8,000 |

Rules:

1. Effort rises from stage to stage in every level, without exception and in even steps on a logarithmic scale; within a tolerance of 4 percent take the board that fits the other rules best. The last board of level 12 is the hardest of the campaign.
2. Stage 1 of every level is the entrance: the new tier is needed exactly once, everything else is easier. In levels 5 to 9 the stages 5 to 12 need the new tier at least twice.
3. Every technique of a tier that occurs often enough appears as the hardest one at least once in its level. In levels 4 to 9 no two neighbours ask for the same set of new techniques.
4. Boards that need a uniqueness technique (rectangles, BUG) must also be solvable by the full ladder without any uniqueness technique. Levels 10 to 12 need none.
5. Symmetry gives each board its figure. In every level at least three kinds occur: a half turn (about half of the boards), mirrored left to right, mirrored up and down; a quarter turn where the board is made of square boxes. The twelve figures of a level must look different: no two share more than 80 percent of their givens' places.
6. No board twice, also not turned, mirrored or with its digits exchanged.
7. The unit "forcing-chain" occurs at most once on any board and only in level 9 stages 11 and 12 and the last stages of levels 11 and 12.
8. Daily boards: Monday tier 1 (30 to 32 givens), Tuesday 2, Wednesday 3, Thursday 4, Friday 5, Saturday 6, Sunday 8. 53 boards for each day.
