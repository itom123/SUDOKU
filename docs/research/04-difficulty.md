# 04 Difficulty: grading by human logic, and a technique ladder for 12 levels

Date: 2026-12-27. Scope: how to grade by human logic, exact technique definitions, a mapping of techniques to levels, large boards, solving times, how to find the puzzles.

How to read the marks:

- A link after a claim is its source. Source code was read as raw files, not summaries.
- **[MEASURED]** = measured for this report with a purpose-written generic solver and generator (method and checks in section 9).
- **[DESIGN]** = our proposal, not a fact.
- **UNVERIFIED** = we could not read a source for it. All such items are collected in section 10.

## 0. What to decide from this report

1. A puzzle's level is **the smallest technique set that solves it**. `S1 ⊂ S2 ⊂ … ⊂ S9`; a puzzle belongs to level L when `S_L` solves it and `S_(L-1)` does not. This test hardly depends on the order in which techniques are tried: reversing the order changed the answer in 1 of 45,824 tests **[MEASURED]**.
2. The nine 9x9 levels gate on: singles / locked candidates / pairs / triples and quads / single-digit patterns and basic fish / wings / uniqueness and finned X-Wing / X- and XY-chains / AIC and ALS, with forcing chains only in the last stages of level 9. Table in section 3.
3. Inside a level, order the 12 stages by **LoadScore**: the sum over solving steps of (technique points × share of candidates still on the board). This is the scheme SudokuWiki adopted on 1 October 2025 ([SudokuWiki][sw-grade]). Bands per level in section 4.
4. Do **not** use the number of givens as a difficulty measure. It correlates with human time at only r = 0.25 to 0.27 ([Pelánek, table 3][pel]), and in our sample the median is 27 or 28 givens in all nine classes **[MEASURED]**. Use givens only as a look-and-feel limit.
5. Large boards get **easier techniques and more work**: 10x10 up to wings, 12x12 up to X-Wing / Skyscraper / XY-Wing, 15x15 up to triples and at most one X-Wing or Skyscraper. No chains, no uniqueness arguments there.
6. Keep level (tier) and SE rating as two separate fields; never derive the level from the highest rating used (section 3.1).
7. Everything can be generated offline in minutes to an hour on one core. The rarest 9x9 class (level 4) still appears about once in 800 random symmetrical puzzles **[MEASURED]**. No clever search is needed for this ladder; ship a fixed, checked pack.

## 1. How others grade

### 1.1 Sudoku Explainer (Nicolas Juillerat): the hardest single step

SE solves with the easiest available technique each time; the puzzle's rating is the rating of the hardest step used. Pelánek calls this the "Serate" metric and describes it as the "maximal difficulty of a used logic technique" ([Pelánek][pel]). The forum's Patterns Game adds EP (hardest step up to the first placement) and ED (hardest step up to the first elimination) ([forum][pg]).

Search order in the original program: hidden single, direct pointing/claiming, direct hidden pair, naked single, direct hidden triplet, pointing/claiming, naked pair, X-Wing, hidden pair, naked triplet, Swordfish, hidden triplet, XY-Wing, XYZ-Wing, unique rectangles and loops, naked quad, Jellyfish, hidden quad, BUG, aligned pair exclusion, chains and cycles, aligned triplet exclusion, Nishio, multiple forcing chains, dynamic forcing chains, dynamic +, nested ([Solver.java][se-solver]).

Generator presets of SE ([GenerateDialog.java][se-gen]): Easy 1.0–1.2, Medium 1.3–1.5, Hard 1.6–2.5, Fiendish 2.6–6.0, Diabolical 6.1–11.0. So SE's "Medium" means "needs a hidden single in a row or column".

Chain ratings grow with length. From [ChainingHint.java][se-len]: `L = number of distinct implications − 2`; add 0.1 for every threshold in 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128 … that L exceeds. A four-node X-chain (Turbot Fish) has L = 4 and stays at 6.6; six nodes 6.7; eight nodes 6.8 (derived from the code).

### 1.2 HoDoKu (Bernhard Hobiger): a sum and a level

Each technique has a level (Easy, Medium, Hard, Unfair, Extreme) and a score. The scores of all steps are summed. The puzzle's level is at least that of its hardest step, and rises if the sum passes that level's maximum. When creating a puzzle for a given level, a puzzle whose sum is too low is thrown away ([manual, chapter 4][hd-cre]).

Default maxima in the code: Easy 800, Medium 1000, Hard 1600, Unfair 1800, Extreme unlimited; read identically in several GitHub mirrors ([Options.java][hd-opt], [mirror][hd-opt2]). Other values left in a comment: 600 / 1500 / 3500 / 5000.

HoDoKu gives naked singles 4 points and hidden singles 14, the reverse of SE's order (hidden 1.2 to 1.5, naked 2.3). The manual explains why: with pencil and paper hidden singles are easy and naked singles are slow; with a program that fills in all candidates it is the other way round ([HoDoKu singles][hd-singles]). **Consequence: the grade depends on whether the game shows automatic notes.** Our levels 1 to 3 should be graded and introduced for play without automatic notes.

### 1.3 SudokuWiki (Andrew Stuart): points × candidate density, on a log scale

New scheme since 1 October 2025 ([Grading Puzzles][sw-grade]):

- `F = C / 727 × 20`, C = candidates on the board at that step.
- Step score = points × F. Naked singles F, hidden singles 2F (however many are found in that step).
- Points: pointing 20, line/box 20, naked pair 5, naked triple 10, hidden pair 10, hidden triple 25, naked quad 40, hidden quad 60, X-Wing 30, simple colouring 50, Y-Wing 50, Swordfish 50, XYZ-Wing 60, X-Cycle 60 + chain length, XY-Chain 50 + length, Jellyfish 80, UR type 1 20, UR types 2–5 50, BUG 30, finned X-Wing 160, finned Swordfish 190, AIC 100 + length, ALS 140, Sue de Coq 180, digit and Nishio forcing chains 120 + length, cell and unit forcing chains 180 + length.
- Points no longer depend on how many candidates a step removes.
- Grade = `2 × log5(sum)`: Kids < 3, Gentle 3–4, Moderate 4–5, Tough 5–7, Diabolical 7–9, Extreme 9+.

Strategy groups on the site: Basic (naked, hidden, intersections); Tough (X-Wing, simple colouring, W-Wing, Y-Wing, Swordfish, XYZ-Wing, BUG …); Diabolical (X-Cycles, 3D Medusa, Jellyfish, unique rectangles, WXYZ-Wing, XY-Chains, APE …); Extreme (grouped X-Cycles, finned fish, AIC, ALS, Death Blossom, Sue de Coq, the four forcing chains …) ([side menu][sw-inc]; families by theme on [Strategy Families][sw-fam]).

His quality rules, worth copying ([paper][sw-pdf]): one solution; no guessing; **reject a puzzle that is trivial all the way through except for one very hard bottleneck**; minimal; symmetrical; about 27 givens on average and never more than 30. He also states Nikoli's limit of 32 givens.

### 1.4 sudoku.coach: eleven names, one ladder

Difficulties in the site's public script: Very Easy, Easy, Moderately Easy, Moderate, Moderately Hard, Hard, Vicious, Fiendish, Devilish, Hell, Beyond Hell ([script][sc-js], [campaign][sc-camp]). The campaign unlocks each difficulty after these lessons (same script):

| Unlocks | After |
|---|---|
| Very Easy, Easy | first technique (hidden single in a box) |
| Moderately Easy | hidden single in lines |
| Moderate | naked single |
| Moderately Hard | hidden pair |
| Hard | locked candidates, naked pair, hidden triple and quad, naked triple and quad |
| Vicious | X-Wing, Skyscraper, 2-String Kite, Crane, Swordfish |
| Fiendish | Y-Wing, Empty Rectangle, XYZ-Wing, finned X-Wing, W-Wing, Unique Rectangle |
| Devilish | BUG+1, finned Swordfish, simple colouring, Jellyfish, X-Chain, finned Jellyfish, WXYZ-Wing |
| Hell | 3D Medusa, XY-Chain, AIC |
| Beyond Hell | cell and region forcing chains |

This is almost the ladder proposed in section 3.

### 1.5 Sudoku of the Day: first use costs more

Cost of first use / later uses: single 100/100, candidate lines 350/200, naked pair 750/500, hidden pair 1500/1200, naked triple 2000/1400, hidden triple 2400/1600, X-Wing 2800/1600, forcing chains 4200/2100, naked quad 5000/4000, hidden quad 7000/5000, Swordfish 8000/6000. Bands overlap on purpose: Beginner 3600–4500, Easy 4300–5500, Medium 5300–6900, Tricky 6500–9300, Fiendish 8300–14000, Diabolical 11000–25000 ([Sudoku of the Day][sotd]).

### 1.6 What predicts human time (Pelánek)

Data: 1,089 puzzles with about 131 solvers each (fed-sudoku.eu) and 731 puzzles with about 1,307 solvers each (sudoku.org.uk) ([Pelánek][pel]). Correlation with mean solving time, first site / second site:

| Metric | r |
|---|---|
| Backtracking steps | 0.16 / 0.25 |
| Number of givens | 0.25 / 0.27 |
| Dependency (how many steps are open) | 0.67 / 0.69 |
| Refutation sum | 0.68 / 0.83 |
| Hardest step (SE) | 0.70 / 0.86 |
| Linear mix of four metrics (SE, Fowler, refutation, dependency) | **0.84 / 0.95** |

Two separate causes of difficulty: the complexity of single steps, and the dependency between steps. Dependency = mean number of places where a simple step is possible, averaged over the first k steps; k = 20 to 30 works best. Among puzzles that need only singles, dependency works better than the other metrics (r up to 0.74 / 0.80), and some of these puzzles are more than twice as difficult as others. **So level 1 must be ordered by openness, not by technique.**

## 2. Technique table (complete definitions)

### 2.1 Terms

- Board N×N, boxes R rows × C columns, N = R·C. **Unit** = row, column or box (3N units). **Peers** of a cell = all cells that share a unit with it; "sees" = is a peer.
- **Candidate** (c, d) = digit d still possible in unsolved cell c.
- **Strong link** a = b: at least one of the two is true. Sources: a unit where d has exactly two candidate cells (**conjugate pair**), or a cell with exactly two candidates (**bivalue cell**).
- **Weak link** a – b: at most one is true. Sources: same digit in cells that see each other, or two digits in the same cell. Every strong link of these kinds also works as a weak link; not the reverse ([HoDoKu chains][hd-chains]).
- **Group node**: 2 or more candidates of d that lie in one box and one line, treated as "one of these is d".
- "Eliminate" always means: remove the candidate from the named cells **if it is there**. A pattern that eliminates nothing is not a step.

Ratings: SE = original Sudoku Explainer code ([rules folder][se-rules]); "none" = SE has no such rule and reaches the result through a chain. HoDoKu = score and level from [Options.java][hd-opt].

### 2.2 Singles and intersections

| Technique | Exact pattern | Exact result | SE | HoDoKu |
|---|---|---|---|---|
| Full house | A unit has one unsolved cell | Place the missing digit | 1.0 | 4 Easy |
| Hidden single, box | In a box, d has exactly one candidate cell | Place d there | 1.2 | 14 Easy |
| Hidden single, line | In a row or column, d has exactly one candidate cell | Place d there | 1.5 | 14 Easy |
| Naked single | A cell has exactly one candidate | Place it | 2.3 | 4 Easy |
| Pointing (locked candidates 1) | In box b all candidates of d (2 or more) lie in one line l | Eliminate d from l outside b | 2.6 | 50 Medium |
| Claiming (locked candidates 2) | In line l all candidates of d (2 or more) lie in one box b | Eliminate d from b outside l | 2.8 | 50 Medium |

SE also has "direct" versions, used when the pattern gives a hidden single at once: direct pointing 1.7, direct claiming 1.9, direct hidden pair 2.0, direct hidden triplet 2.5 ([DirectLockingHint and DirectHiddenSetHint][se-rules]).

### 2.3 Subsets (k cells, k digits, one unit)

| Technique | Exact pattern | Exact result | SE | HoDoKu |
|---|---|---|---|---|
| Naked pair | 2 cells of a unit whose candidates together are exactly 2 digits | Eliminate both digits from the other cells of that unit | 3.0 | 60 Medium |
| Naked triple | 3 cells, together exactly 3 digits (a cell may hold only 2 of them) | Same, 3 digits | 3.6 | 80 Medium |
| Naked quad | 4 cells, together exactly 4 digits | Same, 4 digits | 5.0 | 120 Hard |
| Hidden pair | 2 digits whose candidate cells in a unit are together exactly 2 cells | Eliminate all other digits from those 2 cells | 3.4 | 70 Medium |
| Hidden triple | 3 digits, together exactly 3 cells | Same, 3 cells | 4.0 | 100 Medium |
| Hidden quad | 4 digits, together exactly 4 cells | Same, 4 cells | 5.4 | 150 Hard |

- **Locked pair / triple**: the naked subset lies in a box and a line at once; eliminate from both units. HoDoKu 40 / 60.
- In a unit with m unsolved cells, a naked k-subset and a hidden (m−k)-subset are the same fact. So the largest size ever needed is floor(m/2).
- Hidden quads are almost never needed: 13 puzzles in 141,672 ([SudokuWiki][sw-inc]); 0.01 % **[MEASURED]**. Do not promise the player one.

### 2.4 Fish (one digit d)

General rule: choose n **base** lines of one direction and n **cover** lines of the other. If every candidate of d in the base lines lies in the cover lines, eliminate d from the cover lines outside the base lines. A base line does not need a candidate at every crossing ([HoDoKu fish][hd-fish]). Always search rows→columns and columns→rows.

| Technique | Exact pattern | SE | HoDoKu |
|---|---|---|---|
| X-Wing | n = 2 | 3.2 | 140 Hard |
| Swordfish | n = 3 | 3.8 | 150 Hard |
| Jellyfish | n = 4 | 5.2 | 160 Hard |
| Finned fish | As above, but some base candidates ("fins") lie outside the cover lines, all fins in **one box** f. Eliminate d only from cells that are in a cover line, outside the base lines, **and in box f** (they see every fin) | none | X-Wing 130 Hard, Swordfish 200 Unfair, Jellyfish 250 Unfair |
| Sashimi fish | A finned fish in which some base line has fewer than two candidates left once the fins are removed. Same elimination | none | X-Wing 150 Hard, Swordfish 240 Unfair, Jellyfish 260 Unfair |

### 2.5 Single-digit chains and patterns (one digit d)

Skyscraper, kite and turbot are X-chains with exactly four nodes, a = b – c = e, and eliminate d from **every cell that sees both a and e**. Original SE has no rule by these names; it finds a four-node chain as a forcing X-chain, 6.6. The Sukaku Explainer fork adds a rule: 4.0 for row/row or column/column (Skyscraper), 4.1 for row/column (kite), 4.2 when a box link is used, 4.3 with an empty box ([TurbotFishHint][su-turbot]).

| Technique | Exact pattern | Exact elimination | HoDoKu |
|---|---|---|---|
| Skyscraper | Two parallel lines each have exactly two candidates of d; one from each lies in the same cross line; the other two (a, e) do not | Cells that see both a and e | 130 Hard |
| 2-String Kite | A row has exactly two candidates (r,c1),(r,c2); a column c has exactly two (r1,c),(r2,c); (r,c1) and (r1,c) are different cells of one box | Cell (r2,c2) | 150 Hard |
| Turbot Fish | Any two conjugate pairs a=b and c=e, in rows, columns or boxes, with b seeing c | Cells that see both a and e | 120 Hard |
| Empty Rectangle | In box b every candidate of d lies in one row r or one column c of the box, with at least one on each arm away from the crossing. Outside b's band and stack there is a conjugate pair in a column c2: (r,c2) and (r2,c2). Mirror case: a conjugate pair in a row r2: (r2,c) and (r2,c2) | Cell (r2,c). Mirror case: cell (r,c2) | 120 Hard |
| Simple colouring | Join all conjugate pairs of d into graphs; give each connected graph two alternating colours. **Trap**: an uncoloured candidate sees both colours. **Wrap**: two cells of one colour see each other | Trap: eliminate that candidate. Wrap: eliminate d from all cells of that colour | 150 Hard |
| X-Chain | 6 or more nodes, a = b – c = … – y = z, first and last link strong | Cells that see both ends | 260 Unfair; SE 6.6 + length |

### 2.6 Wings and pair chains

| Technique | Exact pattern | Exact elimination | SE | HoDoKu |
|---|---|---|---|---|
| XY-Wing (Y-Wing) | Pivot cell {x,y}; two wing cells {x,z} and {y,z}, each sees the pivot | z from cells that see both wings | 4.2 | 160 Hard |
| XYZ-Wing | Pivot {x,y,z}; wings {x,z} and {y,z}, each sees the pivot | z from cells that see the pivot **and** both wings | 4.4 | 180 Hard |
| W-Wing | Two cells with the same pair {x,y} that do not see each other; a unit where x has exactly two candidates p, q, with p seeing the first cell and q the second (p, q are not these cells). Grouped form: every x in that unit sees at least one of the two cells | y from cells that see both pair cells | none (7.1 as a chain, derived) | 150 Hard |
| Remote Pair | Four or more cells with the same pair {a,b}, joined so that neighbours see each other; colour them alternately | a and b from every other cell that sees two cells of opposite colour | none | 110 Hard |
| XY-Chain | Bivalue cells c1 … ck (k ≥ 4), each sees the next and shares a linking digit with it; inside each cell the entering and leaving digits differ; the free digit at both ends is the same z | z from cells that see both c1 and ck | 6.6 + length | 260 Unfair |

### 2.7 Uniqueness (every technique in this section relies on the puzzle having one solution)

A candidate rectangle: four unsolved cells on exactly two rows, two columns and **two boxes**, all containing digits a and b, none of them a given ([HoDoKu uniqueness][hd-ur]). SE: 4.5 for four cells; loops of 6 cells 4.6, 8 cells 4.7, 10 or more 5.0. HoDoKu: 100 Hard for every type.

| Technique | Exact pattern | Exact result | SE |
|---|---|---|---|
| UR type 1 | Three cells are exactly {a,b}, the fourth has extra digits | Eliminate a and b from the fourth | 4.5 |
| UR type 2 | Two cells are exactly {a,b}; the other two are on one line and are both exactly {a,b,x} | Eliminate x from every cell that sees both of those two | 4.5 |
| UR type 3 | Two cells exactly {a,b}; the other two ("roof") lie on one line and have extras; E = all extras together. In a unit that contains both roof cells there are k further cells whose candidates together with E are exactly k+1 digits | Eliminate those k+1 digits from the rest of that unit | 4.6 (k+1 = 2), 4.7, 4.8 |
| UR type 4 | As type 3, but in a unit that contains both roof cells, digit a appears only in the roof cells | Eliminate b from both roof cells | 4.5 |
| BUG+1 | Every unsolved cell has two candidates, except one cell with three. Every digit appears exactly twice in every unit where it is still open, except one digit x, which appears three times in the units of the three-candidate cell | Place x in that cell | 5.6 (HoDoKu 100 Hard) |

Also dependent on uniqueness, if ever added: UR types 5 and 6, hidden rectangle, avoidable rectangle, extended rectangles and loops, BUG types 2 to 4, Gurth's theorem ([HoDoKu][hd-ur], [SudokuWiki families][sw-fam]). **Nothing else in this report depends on uniqueness.**

Caution for the engine: after earlier eliminations a rectangle cell may have lost a or b. The argument still holds if no given blocks that digit from the cell; HoDoKu makes this an option ("allow missing candidates") ([HoDoKu][hd-ur]). Keep it off in the grader.

### 2.8 Chains with several digits, ALS, forcing chains

| Technique | Exact pattern | Exact result | SE | HoDoKu |
|---|---|---|---|---|
| AIC (alternating inference chain, nice loop) | Nodes are candidates; links alternate strong, weak, …, strong (4 nodes or more). At least one end is true | (1) Ends have the same digit d: eliminate d from cells that see both ends. (2) Ends are d1 in cell p and d2 in cell q, p sees q: eliminate d2 from p and d1 from q. (3) Both ends in the same cell: eliminate all other digits of that cell | 7.0 + length | 280 Unfair |
| Continuous loop | The two ends are themselves weakly linked | Every weak link becomes strong: for a link on d between two cells, eliminate d from all cells that see both; for a link inside a cell, eliminate that cell's other digits | 6.5 one-digit or pair-only, 7.0 mixed, + length | 280 Unfair |
| Grouped AIC | Nodes may be group nodes. Strong: in a unit all candidates of d lie in exactly two nodes. Weak: every cell of one node sees every cell of the other | As AIC; "sees an end" means sees all cells of that node | none | 300 Unfair |
| ALS-XZ | An almost locked set = n cells of one unit with n+1 digits (a bivalue cell is n = 1). Two sets A, B without a common cell. x is a **restricted common** digit: every x in A sees every x in B. z ≠ x is another digit in both | Eliminate z from every cell outside A and B that sees all z in A and all z in B. With two restricted commons, additionally: both of them from cells that see all their places, and every other digit of A (of B) from cells that see all its places in A (in B) | none | 300 Unfair |
| Sue de Coq | C = 2 or more unsolved cells in the crossing of a box and a line, with candidate set V, size of V ≥ size of C + 2. Line cells CR outside the box with candidates VR; box cells CB outside C with candidates VB; VR and VB share no digit of V, and each shares a digit with V. Count condition: cells in C + CR + CB = digits in V + digits of VR not in V + digits of VB not in V | From the rest of the line eliminate VR and (V without VB). From the rest of the box eliminate VB and (V without VR) | none | 250 Unfair |
| Nishio | Assume d in cell c and follow **only digit d**: remove it from peers; a unit with one place left takes d | If a unit has no place left, or two places are forced in one unit: eliminate d from c | 7.5 + length | none |
| Contradiction chain | Assume candidate p is true. Follow: true → every weakly linked candidate false; false → its strong-link partner true. Each step uses only the step before it | If any candidate becomes both true and false: eliminate p | 7.0 + length | 500 Extreme |
| Cell forcing chain | Take a cell. Follow the chains from each of its candidates in turn | A candidate false in all branches is eliminated; a candidate true in all branches is placed | 8.0 + length | 500 Extreme |
| Region forcing chain | Same, from every place of a digit in one unit | Same | 8.0 + length | 500 Extreme |
| Dynamic / nested chains, nets | Steps may rely on several earlier consequences | Same | 8.5, 9.0, 9.5 and up, + length | 700 Extreme |

SE's other rules, not needed here: aligned pair exclusion 6.2, aligned triplet exclusion 7.5, BUG types 2 and 4 5.7, type 3 5.8–6.0 ([rules folder][se-rules]).

## 3. The ladder for the nine 9x9 levels [DESIGN], with measured rates

Set `S_L` = everything in levels 1 to L. Sample: 118,785 random puzzles with 180 degree symmetry in which no symmetrical pair of givens can be removed **[MEASURED]**.

| Level | Word | New techniques (the gate) | SE of the gate | Share of random puzzles | Found per second, one core |
|---|---|---|---|---|---|
| 1 | Medium | Hidden single in box and line, naked single | 1.2–2.3 | 66.96 % | 400 |
| 2 | Tricky | Pointing, claiming | 2.6–2.8 | 6.86 % | 41 |
| 3 | Hard | Naked pair, hidden pair | 3.0–3.4 | 2.83 % | 17 |
| 4 | Very hard | Naked and hidden triple, naked quad (hidden quad accepted) | 3.6–5.4 | **0.13 %** | 0.75 |
| 5 | Expert | X-Wing, Swordfish, Skyscraper, 2-String Kite, Turbot Fish, Empty Rectangle, simple colouring | 3.2–3.8; 6.6 as chains | 6.25 % | 37 |
| 6 | Fiendish | XY-Wing, XYZ-Wing, W-Wing (Remote Pair accepted) | 4.2–4.4 | 6.37 % | 38 |
| 7 | Diabolical | UR types 1–4, BUG+1, finned and sashimi X-Wing, Jellyfish | 4.5–5.6 | 1.21 % | 7 |
| 8 | Extreme | X-Chain, XY-Chain, finned and sashimi Swordfish | 6.6–7.0 | 4.17 % | 25 |
| 9 | Master | AIC, grouped AIC, ALS-XZ, Sue de Coq, finned Jellyfish; stages 11–12: one cell, region or contradiction chain | 7.0–8.3 | 4.81 % (+ 0.42 % beyond) | 29 (+ 2.5) |

Levels 10 to 12 (Master 10x10, Master 12x12, Grandmaster 15x15) are in section 5.4.

Which gate technique really appears (share of the class) **[MEASURED]**:

- L2: pointing 97 %, claiming 19 %. L3: naked pair 84 %, hidden pair 27 %. L4: naked triple 85 %, hidden triple 15 %, naked quad 1 %.
- L5: Skyscraper / kite / turbot 94 %, X-Wing 18 %, Empty Rectangle 5 %, Swordfish 3 %, colouring 2 %.
- L6: XY-Wing 73 %, W-Wing 33 %, XYZ-Wing 12 %.
- L7: UR1 43 %, BUG+1 28 %, finned X-Wing 13 %, UR3 8 %, UR2 8 %, UR4 6 %, Jellyfish under 0.5 %.
- L8: XY-Chain 94 %, finned Swordfish 11 %, X-Chain 4 %. L9: AIC 100 %, grouped 9 %, ALS-XZ 2 %.

So the generator must **choose** for variety; random picking gives nearly the same technique twelve times. Proposed theme per stage:

| Level | Stages 1–4 | Stages 5–8 | Stages 9–12 |
|---|---|---|---|
| 1 | Box singles, 34–36 givens | Line singles, 30–32 givens | Naked singles needed, 26–28 givens |
| 2 | One pointing | Claiming | Both, 2 or more walls |
| 3 | One naked pair | Hidden pair | Both plus locked candidates |
| 4 | One naked triple | Hidden triple | Triple plus hidden pair; naked quad once |
| 5 | Skyscraper, X-Wing, kite, turbot (one each) | X-Wing + locked, Empty Rectangle, colouring | Swordfish, then two patterns in one puzzle |
| 6 | XY-Wing, W-Wing, XYZ-Wing (one each) | Pairs of wings | Wings plus level 5 patterns |
| 7 | UR1, BUG+1, UR2, UR4 | Finned X-Wing, UR3, UR1 twice | UR plus wings; Jellyfish once |
| 8 | XY-Chain of 4–5 cells | X-Chain; finned Swordfish | Two or more chains |
| 9 | Short AIC | Grouped AIC, ALS-XZ, Sue de Coq | Several AICs; stages 11–12 one forcing chain |

Notes:

- **Uniqueness.** Only level 7 is gated by it. All 572 level 7 puzzles in a further sample could also be solved without any uniqueness step: 482 with the level 8 set, 89 with the level 9 set, 1 with a forcing chain **[MEASURED]**. Require this for every level 7 puzzle, so players who reject uniqueness arguments are not stuck. State on the rules page that every puzzle has exactly one solution; that makes the argument legitimate.
- **Forcing chains.** Of 204 puzzles beyond level 9 (from 47,140), one yielded to Remote Pair / Sue de Coq, 176 of the other 203 (87 %) to contradiction, cell and region chains; 27 (1 in 1,750) needed more **[MEASURED]**. Reject those 27: they are nets, close to trial and error.
- Published figures show the same shape: classical top-down generation gives 41.8 % puzzles that need singles only ([Berthier, table 3][berthier]). SudokuWiki found 48.4 % singles only, 17.6 % needing pairs, 6.5 % diabolical and 4.0 % extreme among 141,672 random puzzles ([SudokuWiki][sw-inc]).

### 3.1 One number per technique, and one trap

An engine table usually stores one rating per technique. Use SE where SE has a rule (section 2). For the rest: Skyscraper 4.0, 2-String Kite 4.1, Turbot Fish 4.2, Empty Rectangle 4.3 ([Sukaku Explainer][su-turbot]); and as our own values **[DESIGN]** simple colouring 4.3, W-Wing 4.4, Remote Pair 4.4, finned X-Wing 5.3, finned Swordfish 5.9, finned Jellyfish 6.4, grouped AIC 7.3, ALS-XZ 7.4, Sue de Coq 7.5.

**Trap: rating order is not level order.** X-Wing (3.2, level 5) is below hidden triple (4.0, level 4); unique rectangle (4.5, level 7) is below naked quad (5.0, level 4). A grader that always takes the lowest rating first and reports the hardest technique it used will sometimes use an X-Wing where a triple was enough, and grade too high. Among 6,802 puzzles that need more than singles this happened in 1.0 %, but in 5.1 % of level 3 and in 5 of 37 puzzles of level 4 **[MEASURED]**. It never graded too low.

Fix: store the level (tier) next to the rating, and grade by sets: solve with tiers 1 to L only, and take the smallest L that finishes. Use the rating for display and for choosing hints, not for the level.

## 4. The second measure: twelve smooth stages inside a level

### 4.1 Definitions to implement

Solve with `S_L` in **rounds**. In each round:

1. If box hidden singles exist, place all of them (one round). Otherwise all line hidden singles. Otherwise all naked singles.
2. If there is no single, apply the first technique in **ladder order** that eliminates something (one step), then return to 1.

Ladder order (leave out what is not in `S_L`): pointing, claiming, naked pair, hidden pair, naked triple, hidden triple, X-Wing, Swordfish, Skyscraper / kite / turbot, Empty Rectangle, simple colouring, XY-Wing, XYZ-Wing, W-Wing, naked quad, hidden quad, Jellyfish, UR 1, UR 2, UR 3, UR 4, BUG+1, finned X-Wing, finned Swordfish, X-Chain, XY-Chain, AIC, grouped AIC, ALS-XZ, finned Jellyfish, then Remote Pair, Sue de Coq, forcing chains. The LoadScore bands in 4.2 belong to this order; another order gives other scores.

Record:

- `LoadScore` = Σ points × F, with F = 20 × C / 727 and C the candidates on the board before the round. Points: hidden-single round 2, naked-single round 1, all others as in 1.3. Two are ours, because the site's list has no entry: Skyscraper / kite / turbot / Empty Rectangle 64 (an X-Cycle of length 4), W-Wing 50.
- `walls` = number of maximal runs of non-single steps (how often the player is stuck).
- `gateSteps` = steps that use a technique new in level L.
- `open25` = placing one digit at a time, the number of cells on offer for the easiest available kind of single, averaged over the first 25 placements (Pelánek's dependency idea).

Because our rounds differ from SudokuWiki's, LoadScore ranks our puzzles but is **not** comparable with that site's published grades.

### 4.2 Measured spread per level

LoadScore from 37,573 puzzles; walls, givens and open25 from the 118,785 sample **[MEASURED]**.

| Level | LoadScore p10 / median / p90 | Walls p10 / median / p90 | Givens p10 / median / p90 | open25 p10 / median / p90 |
|---|---|---|---|---|
| 1 | 59 / 91 / 128 | 0 | 26 / 28 / 30 | 1.8 / 2.6 / 4.4 |
| 2 | 150 / 235 / 431 | 1 / 1 / 2 | 26 / 27 / 30 | 1.5 / 2.0 / 2.9 |
| 3 | 154 / 335 / 634 | 1 / 1 / 2 | 25 / 27 / 29 | 1.4 / 2.0 / 2.8 |
| 4 | 216 / 456 / 682 | 1 / 1 / 3 | 25 / 27 / 29 | 1.5 / 2.0 / 2.9 |
| 5 | 197 / 412 / 829 | 1 / 1 / 3 | 26 / 28 / 30 | 1.5 / 2.2 / 3.4 |
| 6 | 200 / 500 / 1,075 | 1 / 2 / 4 | 26 / 28 / 30 | 1.5 / 2.1 / 3.2 |
| 7 | 172 / 643 / 1,399 | 1 / 2 / 4 | 26 / 28 / 30 | 1.4 / 2.0 / 3.1 |
| 8 | 417 / 1,024 / 1,966 | 1 / 3 / 5 | 26 / 28 / 30 | 1.4 / 2.0 / 3.0 |
| 9 | 1,177 / 2,440 / 5,185 | 2 / 3 / 6 | 25 / 27 / 29 | 1.4 / 1.9 / 2.8 |

The median rises about 27-fold from level 1 to level 9, with a small dip at level 5. Each level spans a factor of 2 to 8, enough for twelve clearly rising stages.

### 4.3 Stage rule [DESIGN]

1. For each level collect at least 1,200 puzzles of that class (levels 4 and 7: at least 600).
2. Stage s aims at the quantile `5 % + (s − 1) × 90 % / 11` of LoadScore inside the class.
3. Among puzzles within ±3 % of that quantile, take the one that fits the stage theme and has `open25` no higher than the previous stage plus 0.3.
4. Shape rules:
   - Stage 1 of every level is a lesson: exactly one gate step, one wall, everything else from lower levels.
   - Levels 5 to 9, stages 5 to 12: at least 2 walls. This enforces Stuart's rule against a trivial puzzle with one hard bottleneck.
   - Never two consecutive stages with the same set of gate techniques in levels 5 to 9.
5. Level 1 is ordered by `open25` falling from about 4.4 to 1.8, and by givens falling from 36 to 26. To get 30 or more givens, stop digging early. At 32 givens 93.6 % of puzzles need singles only and 59 % of those need only box hidden singles; for fully dug puzzles the second figure is 16.5 % **[MEASURED]**.
6. Givens: 9x9 between 24 and 30, except the first eight stages of level 1 (up to 36). 180 degree symmetry always.

Difficulty then forms a sawtooth: every level starts easier than the previous level ended, and ends harder. That is intended: a new idea is met in a clean puzzle first.

## 5. Large boards: 10x10, 12x12, 15x15

### 5.1 What rectangular boxes change

A box of R rows × C columns crosses a row in C cells and a column in R cells. A band holds R boxes side by side; a stack holds C boxes.

| | 9x9 (3x3) | 10x10 (2x5) | 12x12 (3x4) | 15x15 (3x5) |
|---|---|---|---|---|
| Cells | 81 | 100 | 144 | 225 |
| Peers of a cell | 20 | 22 | 28 | 36 |
| Box ∩ row / box ∩ column | 3 / 3 | 5 / 2 | 4 / 3 | 5 / 3 |
| Different digits a naked single must see | 8 of 20 | 9 of 22 | 11 of 28 | 14 of 36 |
| Largest subset ever needed | 4 | 5 | 6 | 7 |
| Largest basic fish ever needed | 4 | 5 | 6 | 7 |
| Largest group node, row / column | 3 / 3 | 5 / 2 | 4 / 3 | 5 / 3 |

(Peers = 2(N−1) + (R−1)(C−1). The rest follows from the same counting.)

- **Singles, subsets, wings, chains, ALS, colouring**: no change. They use only "unit" and "sees".
- **Locked candidates**: same rule. In a row the pointing cells are up to C, and the elimination covers N−C cells; in a column up to R and N−R. On 10x10 a band has only two boxes, so along rows pointing in one box and claiming in the other row of the band are the same deduction. Name it once.
- **Fish**: same rule. Fins must still share one box with the eliminated cells: up to C−1 fins when rows are the base, R−1 when columns are (only one on 10x10).
- **Empty Rectangle**: same rule; the empty part is (R−1)×(C−1) cells: 4 on 10x10, 6 on 12x12, 8 on 15x15.
- **Unique rectangle, BUG+1**: valid on any box shape; the four cells must still cover exactly two boxes. We leave them out of levels 10 to 12.
- **Sue de Coq**: along columns on 10x10 the crossing has exactly two cells.

These definitions were run on 2x5, 3x4 and 3x5 boards without one false elimination **[MEASURED]**.

### 5.2 Givens

Lowest known counts: 10x10 (2x5) 22, 12x12 (3x4) 30, 15x15 (3x5) 48, 16x16 55 ([forum][mingiv]; 30, 48 and 55 repeated in the 2019 [summary table][mingiv2]). These are record hunts, not playable targets.

Puzzles with 180 degree symmetry from which no pair can be removed **[MEASURED]**, next to the public database of menneske.no:

| Board | Our mean (range) | Singles only | menneske.no |
|---|---|---|---|
| 9x9 | 27.5 (22–34), 20,000 puzzles | 66.7 % | |
| 10x10 | 36.4 (32–46), 6,000 | 49.0 % | 154,743 puzzles, 30–48, most at 36 and 38 ([source][mn25]) |
| 12x12 | 52.2 (46–60), 3,000 | 9.4 % | 10,907 puzzles, 44–64, most at 52 and 54 ([source][mn34]) |
| 15x15 | 88.1 (80–96), 1,500 | 0.2 % | 79–108, most at 88 and 90 ([source][mn35]) |

A fully dug 15x15 is therefore never a pleasant puzzle. **Stop digging early.** Share of puzzles by class at a fixed number of givens, in percent **[MEASURED]** (class numbers as in section 3):

| Board, givens | 1 singles | 2 locked | 3 pairs | 4 triples | 5 fish etc. | 6 wings | harder |
|---|---|---|---|---|---|---|---|
| 10x10, 44 | 95.0 | 0.9 | 0.4 | 0.01 | 1.3 | 1.2 | 1.2 |
| 10x10, 42 | 89.6 | 2.1 | 1.0 | 0.07 | 2.1 | 2.4 | 2.8 |
| 10x10, 40 | 80.6 | 4.1 | 2.2 | 0.1 | 3.5 | 3.6 | 5.9 |
| 10x10, 38 | 67.0 | 6.6 | 4.2 | 0.1 | 5.0 | 4.3 | 12.8 |
| 12x12, 68 | 97.5 | 0.6 | 0.3 | 0.01 | 0.5 | 0.5 | 0.6 |
| 12x12, 64 | 91.4 | 2.2 | 1.0 | 0.1 | 1.7 | 1.5 | 2.0 |
| 12x12, 60 | 71.8 | 7.2 | 3.2 | 0.4 | 3.8 | 3.7 | 10.0 |
| 12x12, 58 | 57.5 | 10.4 | 5.3 | 0.7 | 4.0 | 5.0 | 17.2 |
| 15x15, 118 | 99.0 | 0.2 | 0.1 | 0 | 0.2 | (in harder) | 0.5 |
| 15x15, 112 | 96.0 | 1.0 | 0.5 | 0.07 | 0.6 | (in harder) | 1.9 |
| 15x15, 106 | 80.9 | 5.7 | 2.7 | 0.5 | 1.8 | (in harder) | 8.5 |
| 15x15, 102 | 58.1 | 9.6 | 6.6 | 1.2 | 3.0 | (in harder) | 21.5 |

With 180 degree symmetry, 10x10 and 12x12 have no centre cell, so their givens are always even; 9x9 and 15x15 can be odd.

### 5.3 What makes a large board hard for a person

- **More cells to fill**: 53 on a 9x9 with 28 givens, 60 on 10x10 with 40, 84 on 12x12 with 60, 119 on 15x15 with 106.
- **More candidates to look at** (median at the start) **[MEASURED]**: 9x9 about 190; 10x10 at 40 givens 200–211; 12x12 at 60 302–312; 15x15 at 106 436–458.
- **Longer scans**: a naked single needs 14 different digits found among 36 peers, not 8 among 20.
- **Longer dependency**: median rounds of singles in a singles-only puzzle 21 (9x9), 20 (10x10 at 40), 27 (12x12 at 60), 32 (15x15 at 106), 38 (15x15 at 102) **[MEASURED]**.
- **Unfamiliar symbols**: players know 1–9 as a set; "which of 1–9, A–F is missing" is new work. No study was found for this: UNVERIFIED, but plan for it.
- **Mistakes cost more**, because they surface later (reasoned, not measured).

Interface consequences for the final levels [DESIGN]: highlight all copies of the chosen symbol, show remaining counts for each symbol, highlight row + column + box, notes for all symbols, unlimited undo, save after every move, optional error check.

LoadScore confirms that work replaces technique: a 15x15 at 102 givens that needs only pairs has median 1,431 and p90 2,632, above a 9x9 of level 8 (median 1,024) and reaching level 9 (median 2,440) **[MEASURED]**.

### 5.4 Levels 10 to 12 [DESIGN]

| Level | Stages 1–3 | Stages 4–6 | Stages 7–9 | Stages 10–12 | LoadScore, first → last |
|---|---|---|---|---|---|
| 10: 10x10 | 44 givens, singles (class 1) | 42, locked candidates (2) | 40, pairs or triples (3–4) | 38, one X-Wing, Skyscraper, kite or XY-Wing (5–6) | 60 → 1,000 |
| 11: 12x12 | 68–64, class 1 | 62, class 2 | 60, class 3–4 | 58, class 5–6, one or two gate steps | 120 → 1,900 |
| 12: 15x15 | 118–112, class 1 | 108, class 2 | 106–104, class 3 | 102, class 3–4 with several walls; stage 12 one X-Wing or Skyscraper (class 5) | 170 → 3,000 or more |

Not fair on these boards: Jellyfish and larger fish, quads and larger subsets as the only way forward, uniqueness, any chain longer than a Skyscraper. If a puzzle needs one of these, reject it. The last puzzle of the game should be long, clean and finishable, with a LoadScore above the level 9 median.

## 6. Solving times

Published data:

- **SudokuWiki daily competition**, 330 puzzles, 2,000 to 3,000 submissions each. Average minutes per puzzle, read from the chart in figure 4: Gentle about 16–25, Moderate about 16–34, Tough about 24–46, Diabolical about 31–60 and more. About 10 % of solvers struggle with Gentle puzzles and 10 % find some Diabolical ones easy ([paper, pages 7–8][sw-pdf]).
- **fed-sudoku.eu** (experienced solvers): mean 8 minutes; puzzle means run from about 3 to 30 minutes, most between 5 and 12. **sudoku.org.uk** (general public): mean 23 minutes; puzzle means from about 10 to 43 minutes, with peaks near 18 and 33 ([Pelánek, figure 3][pel]). Experienced players need about one third of the public's time (8 : 23), though the two sites used different puzzles.
- No published times for 10x10, 12x12 or 15x15 were found: UNVERIFIED.

Par time for the game **[DESIGN]**, fitted by eye to the ranges above: `minutes = 0.30 × empty cells + 0.8 × √LoadScore`; experienced players × 0.35. First stage to last stage:

| Level | General player | Experienced |
|---|---|---|
| 1 | 20–26 min | 7–9 min |
| 2 | 26–33 | 9–12 |
| 3 | 26–36 | 9–13 |
| 4 | 28–37 | 10–13 |
| 5 | 27–39 | 9–14 |
| 6 | 27–42 | 10–15 |
| 7 | 26–46 | 9–16 |
| 8 | 32–51 | 11–18 |
| 9 | 44–74 | 15–26 |
| 10 (10x10) | 23–44 | 8–15 |
| 11 (12x12) | 32–61 | 11–21 |
| 12 (15x15) | 43–81 | 15–28 |

The large-board values are extrapolations and may be too low. Because the game does no tracking, times cannot be corrected later from data: show par only after a puzzle is solved, as a range, and never as a countdown.

## 7. Finding the puzzles

### 7.1 Random generation

Two published methods to copy:

- **HoDoKu** ([SudokuGenerator.java][hd-gen], [BackgroundGenerator.java][hd-bg]): random full grid; visit all cells in random order; remove the cell and its 180 degree partner; if the solution is no longer unique put both back; try every cell once. Rate the result; repeat until the level fits, at most 20,000 tries.
- **SE** ([Generator.java][se-generator]): the same idea with a chosen symmetry; it "actually repeatedly generates random grids with the given symmetries until the difficulty is between the given bounds".

Speed in plain JavaScript, one core, including digging and classification **[MEASURED]**: 9x9 about 590 puzzles per second; 10x10 at 40 givens 630; 12x12 at 60 370 (classes 1–6); 15x15 at 106 230 and at 102 170 (classes 1–5). Fully dug 15x15: 27 per second.

Time to collect 1,200 puzzles per level: level 4 about 27 minutes, level 7 about 3 minutes, the other seven levels under 80 seconds each.

Fast uniqueness test: after removing a given v from cell c of a puzzle that was unique, only ask "is there a solution with c ≠ v?". For a symmetrical pair, ask it once for each of the two cells. This replaces counting to two.

**Generators are biased.** Top-down and bottom-up methods favour puzzles with few givens and are easier than the true average: mean SE 3.50 (bottom-up), 3.77 (top-down), 4.73 (estimated true mean); mean givens 23.9, 24.4, 26.6 ([Berthier, tables 2 and 4][berthier]). For us this is harmless, since we select by class.

**Symmetry makes puzzles easier.** Without symmetry (10,766 puzzles, mean 24.4 givens) level 9 rises from 4.8 % to 12.8 %, beyond level 9 from 0.4 % to 1.7 %, level 4 from 0.13 % to 0.49 % **[MEASURED]**. The visual identity requires symmetry, so keep it and accept the lower rate.

### 7.2 Directed search, if a class is ever too rare

- **{−n,+m} vicinity search**: from a known good puzzle remove n givens, add m others, keep results that are unique (and minimal), rate, repeat from the best. The forum player "eleven" ran {−1+2} at 14,000 per hour, {−2+1} at 2,000 and {−2+2} at 600 per core, and reported 42 minimal puzzles with 39 givens after ten weeks; earlier work had found two ([forum][tama]). For hard puzzles "coloin" described "a repetitive {-2+2} process. Selecting the hardest … and repeating" ([forum][hard]), which is hill climbing on the rating. The same threads report the weakness: the search falls back into the same clusters and yields equivalent puzzles, so remove duplicates by canonical form.
- **Fixed pattern**: keep the pattern of givens and change only the digits; this is the forum's Patterns Game ([rules][pg]).
- **Measured gain for symmetrical puzzles** (remove one symmetrical pair, add another): 3.3 to 3.9 % of trial swaps keep one solution. Share of these in the target class, against random generation: level 7 4.4 % against 1.2 % (3.6 times), level 8 8.3 % against 4.2 %, level 9 12.5 % against 4.8 %, beyond level 9 2.6 % against 0.42 % (6 times) **[MEASURED]**. Useful for a rare theme (UR3, Jellyfish, Sue de Coq), not needed otherwise.
- **Theme search** as in HoDoKu's batch mode: ask for one named step with only singles before and after it (its option ":3") ([manual][hd-cre]). Ideal for stage 1 of each level.

## 8. Acceptance test for each of the 144 puzzles [DESIGN]

1. Exactly one solution, confirmed by two independently written solvers.
2. 180 degree symmetry; givens inside the limits of sections 4.3 and 5.4.
3. Solved by `S_L`; not solved by `S_(L-1)` (for levels 10 to 12: the classes named in 5.4).
4. Every step of the stored path is replayed and never removes a digit of the solution.
5. LoadScore inside the stage's band, and higher than the previous stage's.
6. Walls, gate steps and theme as in 4.3.
7. Level 7: also solvable without uniqueness techniques, with the level 9 set or one forcing chain.
8. No two puzzles are equivalent under relabelling, reflection and permutation (compare a canonical form).
9. The hint engine uses the same ordered technique list as the grader, so a hint never shows something harder than the level promises.

## 9. How the measurements were made

A generic solver and grader (JavaScript, any R×C box, candidate bit masks) was written in a temporary folder outside the project. It is not a deliverable; the build team should write its own from section 2.

- **Soundness**: after every test solve, the true solution was compared with all remaining candidates. Zero false eliminations on 1,886 puzzles across all four board sizes with the main ladder, and zero on 1,230 more with Remote Pair, Sue de Coq and forcing chains applied early. The extra eliminations of continuous loops, of ALS-XZ with two restricted commons and the full Nishio net were **not** implemented; their definitions come from the sources only.
- **One solution** was cross-checked with a separate plain backtracker: 76 of 76 correct. The BUG+1 test used in the study was compared with the strict definition in 2.7: 74 of 74 the same.
- **Against the literature**: our run without symmetry gave a mean of 24.38 givens and 42.5 % singles-only puzzles; Berthier's top-down values are 24.38 and 41.76 % ([Berthier][berthier]).
- A repeat run with another seed moved class shares by at most 0.3 percentage points.
- Implementation limits that affect the class borders: chains up to 16 nodes, ALS up to 4 cells, W-Wing in its grouped form, UR without missing candidates, forcing chains static (no nets).
- The rates in section 3 exclude Remote Pair and Sue de Coq; adding them moved 1 of 204 puzzles.

## 10. Unverified or limited

- Web search was unavailable (the tool's key had expired); sources were reached by direct address. Newer forum work may be missing. A forum member's signature says the forum has a new home at forum.sudoked.com since November 2026 ([thread][mingiv2]).
- HoDoKu defaults were read from GitHub mirrors, not from the original SourceForge repository; SE likewise.
- sudoku.coach's own explanation of its difficulty rating is drawn by script and could not be read; only names and campaign order are confirmed.
- Which exact SE rating a finned fish, ALS-XZ, Sue de Coq or W-Wing receives inside SE was not run; "none" means only that SE has no rule of that name.
- Solving-time ranges for SudokuWiki and Pelánek were read from charts, so they are approximate. Pelánek's data are from 2006 to 2009; the SudokuWiki competition is undated in the paper.
- No data on times or perceived difficulty for 10x10, 12x12 and 15x15 were found.
- The points for Skyscraper-type steps and W-Wing in LoadScore, the par-time formula and the difficulty words are our choices, not tested with players. Test at least levels 5, 9 and 12 with real people before release.

## 11. Sources

- Sudoku Explainer, original code (Nicolas Juillerat, LGPL), mirror: https://github.com/blindlf/SudokuExplainer
- Sukaku Explainer (fork): https://github.com/SudokuMonster/SukakuExplainer
- HoDoKu manual and technique guide: https://hodoku.sourceforge.net/en/techniques.php ; code mirror: https://github.com/1to9only/HoDoKu
- SudokuWiki: https://www.sudokuwiki.org/Grading_Puzzles ; https://www.sudokuwiki.org/Strategy_Families ; https://www.sudokuwiki.org/The_Relative_Incidence_of_Sudoku_Strategies ; https://www.sudokuwiki.org/Sudoku_Creation_and_Grading.pdf
- Pelánek, "Difficulty Rating of Sudoku Puzzles: An Overview and Evaluation" (2014): https://arxiv.org/abs/1403.7373
- Berthier, "Unbiased Statistics of a CSP - A Controlled-Bias Generator": https://arxiv.org/abs/1111.4083
- sudoku.coach: https://sudoku.coach/en/campaign ; https://sudoku.coach/en/learn
- Sudoku of the Day: https://www.sudokuoftheday.com/difficulty
- New Sudoku Players' Forum: threads linked in the text
- menneske.no: https://menneske.no/sudoku/eng/

[se-solver]: https://github.com/blindlf/SudokuExplainer/blob/master/src/main/java/diuf/sudoku/solver/Solver.java
[se-gen]: https://github.com/blindlf/SudokuExplainer/blob/master/src/main/java/diuf/sudoku/gui/GenerateDialog.java
[se-rules]: https://github.com/blindlf/SudokuExplainer/tree/master/src/main/java/diuf/sudoku/solver/rules
[se-len]: https://github.com/SudokuMonster/SukakuExplainer/blob/master/diuf/sudoku/solver/rules/chaining/ChainingHint.java
[se-generator]: https://github.com/SudokuMonster/SukakuExplainer/blob/master/diuf/sudoku/generator/Generator.java
[su-turbot]: https://github.com/SudokuMonster/SukakuExplainer/blob/master/diuf/sudoku/solver/rules/TurbotFishHint.java
[hd-opt]: https://github.com/1to9only/HoDoKu/blob/master/src/sudoku/Options.java
[hd-opt2]: https://github.com/yoki123/hodoku/blob/master/src/sudoku/Options.java
[hd-cre]: https://hodoku.sourceforge.net/en/docs_cre.php
[hd-singles]: https://hodoku.sourceforge.net/en/tech_singles.php
[hd-fish]: https://hodoku.sourceforge.net/en/tech_fishg.php
[hd-ur]: https://hodoku.sourceforge.net/en/tech_ur.php
[hd-chains]: https://hodoku.sourceforge.net/en/tech_chains.php
[hd-gen]: https://github.com/1to9only/HoDoKu/blob/master/src/generator/SudokuGenerator.java
[hd-bg]: https://github.com/1to9only/HoDoKu/blob/master/src/generator/BackgroundGenerator.java
[sw-grade]: https://www.sudokuwiki.org/Grading_Puzzles
[sw-fam]: https://www.sudokuwiki.org/Strategy_Families
[sw-inc]: https://www.sudokuwiki.org/The_Relative_Incidence_of_Sudoku_Strategies
[sw-pdf]: https://www.sudokuwiki.org/Sudoku_Creation_and_Grading.pdf
[sc-js]: https://sudoku.coach/js/jCfXtZf-1776367508519.js
[sc-camp]: https://sudoku.coach/en/campaign
[sotd]: https://www.sudokuoftheday.com/difficulty
[pel]: https://arxiv.org/abs/1403.7373
[berthier]: https://arxiv.org/abs/1111.4083
[pg]: http://forum.enjoysudoku.com/patterns-game-1-5-t5760.html
[mingiv]: http://forum.enjoysudoku.com/minimum-givens-on-larger-puzzles-t4801.html
[mingiv2]: http://forum.enjoysudoku.com/minimum-givens-on-larger-puzzles-t4801-15.html
[tama]: http://forum.enjoysudoku.com/high-clue-tamagotchis-t30020.html
[hard]: http://forum.enjoysudoku.com/the-hardest-sudokus-new-thread-t6539-30.html
[mn25]: https://menneske.no/sudoku/2x5/eng/showstartcount.html
[mn34]: https://menneske.no/sudoku/3x4/eng/showstartcount.html
[mn35]: https://menneske.no/sudoku/3x5/eng/showstartcount.html
