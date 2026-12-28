# The board of the day

Every day brings new boards, made ahead by a scheduled job. All days of the past stay open to play. Each player gets the board that fits what he can do, worked out from his runs.

## What a player sees

- Every day has **twelve boards, one for each rung**: rungs 1 to 9 are 9 x 9 with the hardest tier 1 to 9, rung 10 is 10 x 10, 11 is 12 x 12, 12 is 15 x 15 (as the levels of the campaign, docs/LEVEL-PLAN.md, but in the middle of each level's range of effort; only rung 1 stands where its level begins, at effort 47 to 57, because it is the first board of somebody new). The player gets **the one that fits him**; nothing has to be chosen.
- `/daily` is the instrument with the days of a month. A mark is as long as the board of its day is hard, and full as soon as one board of the day was finished. Twins: weekday and board size, days played. **The level stands with the figure that it speaks of**, between the figure and the ring, in a wide window under the name of the month: `Level 5 for you`, or `to start`, `chosen`, `fixed`, `begun`, `played`. The arrows beside it go to an easier board and to a harder one. They point down and up, because left and right belong to the days; the keys `-` and `+` do the same. A choice holds for this day only, and until the page is closed. On his very first day, when nobody knows how strong he is, the level that he chose last also goes for the other days of this visit: whoever asks for level 8 and solves it is not led back to level 1. On a day with a board under way or finished the arrows show the other boards of that day, and its mark stays that of his own one.
- **The archive** is the ring itself: every day since the beginning can be opened and played, today and years later. A day of the past is offered on the rung that fits the player now. Turning past the first mark goes to the month before, past the last one to the month after. A press on the name of the month leads to today, and so does the mark `Daily` on top. When midnight passes while today stands under the needle, the new day takes its place. The last day that was not played is a tap on its mark. Where the scale does not reach that far, `not played` stands at its left end and `today` at its right one.
- **All months** (`/daily/months`) lie under the large number and under `days played`: the same instrument with a mark for each month, as long as the share of its days that were played, and in the place of the figure the calendar of the month, with the played days full. The hub opens a month on the last day in it that was not played, and a press on a day of the calendar on this one; a day to come says there when it opens. So a certain day of last year is a press, a turn and a press away.
- Under the hub's word stands on one visit that the rung has changed since the last time: `one level up`, or `a little easier today`. The same rung is never told twice, however many days he only looks, and nothing is told that is not true of the board that he had last: after a harder one that he had chosen himself nothing has gone up. It never blames anybody.
- **After a board:** its score with the factor `level` when it is not 1, the rank in the ranking of its day, and one line: the day is over and the board is in no ranking, or it was not the first one of its day, or when the board of tomorrow opens. Below stands one way on: today's board if it still waits, else the last day before this one that was not played, and when all days are played, the campaign.
- **The mark `Daily`** on top of every page has a small square in the colour of the level as long as the board of today was not played.
- A link to `/play/d-YYYY-MM-DD-R` opens this very board for everybody. A result that is passed on carries it.

## Ids

`d-YYYY-MM-DD-R` with R = 1 to 12 is a board of a day, and the only form. One finished rung makes the day played. Several rungs of one day may be played; for the ranking of the day the first finished one counts.

**In its first hours online**, on 27 December 2026, the game had one board for each day, and its id had no rung: `d-2026-12-27`. Those boards are gone, and what was played on them counts no more: such a day is open like any other. No ranking ever had them. But a page from then may still be open, or be started once more, and a saved file may hold them. So browser and server leave such an id out without a word, and keep all that came with it. In the database the rows stay, and a run from then still tells how strong the player is.

## Where the boards come from

- `daily/YYYY/YYYY-MM-DD.json`: `{ date, made, boards: [{ rung, shape, givens, symmetry, rating, tier, effort, techniques }] }`, twelve boards, no solutions. The build copies them to `/daily/YYYY-MM-DD.json` and writes `/daily/index.json` with the first day, the last day and the gaps between them. Browsers ask each time whether their copy is still the right one, because the boards of a coming day can be replaced.
- What the server judges them with lies beside them: `/judge/YYYY-MM-DD.json` holds `[givens, solution, effort, tier]` for each rung. The build writes it (`judgeOf` in `tools/make-server-boards.ts`), and the Worker gives it to nobody. `worker/src/boards.json` holds the campaign, so the Worker does not grow with every day.
- **Stock:** there are 31 days ahead after each event, and half a month is left when the next one comes. When a day has begun without a file all the same (nothing ran for a month), browser and server take the boards of an earlier day by one rule, `sourceOf` in `src/data/days.ts`: the days up to the last file before it are gone through again, from the first one on. With files for 21 December to 10 January and for 15 to 18 January, 11 January has the boards of 21 December, 12 January those of 22 December, and 19 January, the day after the last file, those of 21 December once more. So a day is never empty, both always mean the same board, and no answer changes when the stock grows again.
- `tools/daily.ts`: `ensure --ahead 31` makes what is missing, in calls of under a minute through `safe-run`. Each board gets a planned figure first (rings, spirals, waves, vases and others) and is emptied along it; nothing comes from the pools of the campaign. `check` proves every file: one solution, by logic and without a forcing chain, also for whoever does not count on there being only one; tier, givens and effort in the range of its rung; no figure that reads as a sign, and none that comes back, turned or mirrored too: two of a day share at most 70 percent of their places, two within 14 days at most 85; no board twice in all days and the campaign. `measure` and `calibrate` see below, `status` says in one line how many days are in stock.

## How well does a board fit: `src/game/skill.ts`

One file for browser and server, pure, tested. It answers one question: which of the twelve boards will this player probably do himself, in about his usual time?

**Three things, not one.** The first draft gave a player one number, the work of a board that he plays at par. Tried on invented players it put 28 of 100 within one rung of the right one after 30 runs: whoever is careful went down to the first rung, because one number cannot tell slow from weak. So three things are kept apart:

- **Reach:** how hard the techniques are that he finds by himself, counted in tiers.
- **Pace:** par / time where nothing holds him up.
- **Habit:** how often he takes a hint on a 9 x 9 board that he could do without, one on each board at most.

For each reach from 0.5 to 11, in steps of a half, the skill keeps how likely it is, and which pace and which habit go with it. A mean with an error is not enough: a win without help says "at least so far", and with a bell curve players stood still for weeks although they won every board.

**What fits somebody who takes hints anyway?** The hardest board on which he needs no more help than he always takes. A hint out of curiosity, or a board that is left because the train arrives, says nothing of his strength. Counted as weakness, one hint without need on every second board kept an expert on the first rung for good.

**What to expect of a board** (`outlook`):

```
demand   = tier + 0.4 * log2(effort * 9 / size / usual effort of that tier)
patterns = 1 - 62 * (size / 9)^3 / effort            the part of the work that is not plain filling; 0 in tier 1
time     = his own * (1 + 1.7 * patterns * 2^(1.2 * (demand - reach)))
patience = 120 minutes, or three times the longest board that he has finished
chance   = (0.03 + 0.94 / (1 + e^((demand - reach) / 0.42))) / (1 + (minutes / patience)^4)
```

- **0.4:** every hard step has to be found. The boards of rungs 10 to 12 have about three times as many of them as those of rung 8, and that makes them half a tier harder, not more. So 15 x 15 costs time without being hard, and the ninth rung, with a tier of its own, is the hardest of all.
- **0.42:** the chance falls from 90 to 50 percent when a board asks for one tier more. Three in a hundred are won by luck, and three in a hundred go wrong by accident.
- **1.7 and 1.2:** at the edge of his reach a player needs nearly three looks for a pattern, not one. That shows little where one pattern is hidden among fifty plain digits, and it doubles the time of a board that is full of them. So time on the low rungs tells of the pace, and time on the high ones of the reach.
- **120 minutes:** nobody sits for hours before the board of a day, unless he has shown that he does. This is for slow players, who would be sent to three hours of 15 x 15 else. Three times the longest board, because from one rung to the next a board can take twice as long: so whoever finishes everything comes to the top, however slow he is. At a fifth of par, half an hour for the first rung, that takes some 100 boards.

Par is that of `parTime` with the factor of the calibration, for a run, a finish and a record alike. So the same boards lead a guest and a player to the same rung.

**What a run tells** (`learn`). Each reach becomes more likely the better it explains the run. There are two ways to do that: he could do the board, or he could not.

| | He could do it | He could not |
|---|---|---|
| Hints | as many as he always takes | one more than that; a second one more in 35 of 100 cases, and so on; none at all by luck, in 3 of 100 |
| His time | his own for such a board, with a scatter of 0.42 (log2) | he took the hint at once, and lost nothing; or he looked twice as long before, with a wider scatter |
| Left | one board in five: something called him away | always |

As far as "he could do it" explains the run, the pace and the habit that go with this reach move towards what was seen. The habit begins with one hint on ten boards, and the last thirty boards count. So whoever has a hint on every board climbs like the others, a little later, until he needs more than that one. More than one is no habit: somebody who needs one more for each tier would be carried to the top by a habit that grows with the boards.

| | |
|---|---|
| Not clean | When nobody knows the hints of a record that is not clean, it had one or more. |
| Trying | In a guided run the game may say at once what is wrong, and a board can be filled by trying. Each slip beyond one for 27 cells, so from the fourth on a 9 x 9 board on, is worth a hint there. Other slips are not counted: they have cost their time, and the time counts. |
| Left | A board that is not finished on the day of the last move, and more than a tenth filled. It counts from the next day on, once three hours have passed since that move, because he may be sitting before it while midnight passes: waiting for a week costs eight points after ten runs. When he finishes it later, that counts in its place. |
| A strange time | A clock that ran on for an hour while the door bell rang changes next to nothing, because beside the bell curve lies a little ground. But it makes the pace less certain. So when his times have changed for good, by a factor of five or six, the skill believes it after five boards. |
| Mode | is not counted: he plays the next board in the same one. |
| Played before | A board that he had finished before has a quarter of the weight. |
| Record | The browser's record knows the best time, whether the board was finished clean, and mostly the fewest hints. A record is used where there is no run of that board. A guest has nothing else, and that is enough: with records alone the skill is as good as with runs. |

**Before the first run** every reach is equally likely, but for those below 2: they have four times the weight and a quarter of par pace, because many who come know single digits at most. The others begin at half of par to a little above it, the quicker the further they reach, and all of that is very uncertain. **With every day** 2 percent of each reach pass to each of its neighbours, for 60 days at most. So old runs fade, and people can learn and forget. After a day on which he has played, 1 percent more passes upwards, because playing teaches. And half a percent of what is believed of a stranger comes back, because somebody else may sit there now: a child with the device of its father.

**The rung** (`fitRung`). A rung fits when the chance is good enough and he needs no more than one and a half times his own time for it. His own time is measured by his pace, but nobody is asked to be faster than par. 0.85 of par for everybody, as in the first draft, keeps every careful player on the first rung.

- **Up by one** from a chance of 72 percent, **down by one** when it has fallen below 65: the 70 that is wanted lies between, so the rung does not swing. One step a day at most.
- **Down only after two runs that point down:** the last one, and another of the three before it. A run points down when the board was left, when it speaks more for a board that he cannot do himself than for one that he can, or when it took half as long again as expected; and only on a board that is not above his rung. The same two runs do not lead down twice.
- **Down without them** where the chance has fallen below 30 percent: nobody has to fail first on a board that he is not expected to do. So a child that does the first rung by hand every day, on the device of a strong player, is offered rung 3 after ten days, and not 15 x 15 for months.
- **Never up** on the day after a run that points down, and never to a tier more than one above the hardest that he has done himself (two, when two rungs are taken at once).
- **Two at once** only in his first seven days with a run, and only when he has done a board of tier 3 himself: speed at single digits says nothing about patterns. And past the ninth rung, up or down, for whoever is not ready for it.
- **The first rung is left with care:** from a chance of 88 percent in the first three boards. The boards of his first day can already lift a player to the second; he is offered it from the next day on.
- During a day the rung stays. A board of the archive has the rung of today. After 60 days without a run the first days begin anew.
- `why` is `start`, `same`, `up`, `two-up`, `down` or `two-down`.

A rung that he chooses by hand is no sign of weakness: a strong player who does easy boards at his usual pace for a week keeps his rung. For whoever wants the same rung every day there is a setting.

**The same on every device.** `skillOf` takes runs in any order, counts each once and goes through them in the order of time; `learn`, one run after the other, gives the same. All numbers are rounded after each run, so the last digits, in which two engines may differ, do not add up: Node and WebKit gave the same skill for 400 players of 60 runs, sign for sign. There is no clock and no time zone in it: the caller says the date. `fromFinish`, `fromRun`, `fromRecord` and `fromGame` make the evidence from what browser and server keep. A skill is some 400 bytes of JSON with a version; `readSkill` gives null for anything else, and then it is made anew. One more run costs 10 microseconds, a thousand from the beginning 11 milliseconds.

**Accuracy is proved, not claimed:** `node tools/prove-skill.ts`. Invented players of nine kinds play the real boards of the first three weeks, one a day. They know nothing of the formulas above. Each has seconds for a look and his own chance to see each technique, in the order in which people learn them and not in that of our ladder; so many looks before he is stuck, and then a habit (hint, guess or leave); he tires, slips, gets better, and has days off. The way through a board is that of the engine, with the steps that are really needed, and with the ways around for whoever does not see one. The right rung is found by letting him play every rung up to 300 times: the highest that he does himself seven times in ten, and at no less than two thirds of his pace. A hint without need and a call to dinner take nothing from that. A hint that he needed does, and so does trying where the game says what is wrong.

| Within one rung of the right one | after 10 runs | after 30 runs | changes of direction in 10 days |
|---|---|---|---|
| **This skill** | **92.3 %** | **95.2 %** | 0.8 |
| Last result, plus or minus one | 69.9 | 72.1 | 4.4 |
| Mean of the last ten | 57.9 | 77.8 | 0.8 |
| One number (first draft) | 30.1 | 28.2 | 0.1 |

That is with 2,000 players for the skill, good to half a point, and 1,000 for each other rule, in the better of two forms (with and without a look at the time). In this world nobody takes a hint that he does not need, and nobody is called away. People do both, and in the first days par is not calibrated. So the same is asked in other worlds, with 1,000 players each:

| World | What is different | after 10 | after 30 |
|---|---|---|---|
| `lapses` | on one board in ten a hint without need, and one in ten is left because something calls him away | 79.5 | 89.0 |
| `curious` | such a hint on one board in five | 80.3 | 93.1 |
| `called` | one board in five is left like that | 77.9 | 89.6 |
| `asking` | a hint as soon as he does not see a pattern, and no time lost by looking | 90.4 | 95.8 |
| `trying` | everybody plays guided, and tries a digit where he is stuck | 64.7 | 63.0 |
| `raw` | par as it stands before the first calibration, wrong by up to a factor of two between the rungs | 83.6 | 95.8 |
| `rough` | time and eye change much more from day to day, one clock in five runs on | 86.4 | 95.0 |
| six more | people with more gaps, impatient, stubborn, slow at looking for patterns, playing known boards again, and "about par" taken more strictly | 87 to 92 | 89 to 96 |

No number in `skill.ts` was chosen by the last six. `prove-skill.ts gate` ends with 1 when the usual world falls below 87 and 94, `lapses` below 75 and 87, or `raw` below 78 and 93.

Three kinds of players stand apart in the report, because what fits them is decided above and not measured: whoever takes a hint without need on every second board (73.7 and 94.8 with 1,100 players), on every board (81.0 and 91.2), or for one digit after the other, 3 to 20 on a board (27 and 26). The last ones stay on the first rungs. That is meant: nobody can tell from their boards what they could do alone.

| Wanted | Reached with 10,000 players |
|---|---|
| after 10 runs 90 percent within one rung | 91.2 |
| after 30 runs 97 percent | **95.5, missed.** Counted in steps of his own ladder, on which 8 and 10 are neighbours when 9 does not fit him, 96.5. This is the price for the lapses, see the next table |
| a steady player: fewer than one change of direction in ten days | 0.9 on average; 31 of 100 have one or more |
| an expert on his rung within 12 days | nine of ten with run 10 |
| 90 percent of the newcomers finish their first three boards | 97 |
| 90 percent of the quick but shallow ones as well | **87, missed**; 65 of 100 do all three themselves |

What the parts are worth, without one part at a time, 2,000 players in the usual world and 1,000 in the others:

| Without | usual | `lapses` | `raw` | |
|---|---|---|---|---|
| nothing | 91.5, 94.8 | 78.8, 89.0 | 84.2, 95.7 | |
| his own pace (par for everybody) | 72.4, 75.8 | 64.0, 69.5 | 64.0, 68.7 | |
| time (only done or not) | 73.7, 93.0 | 58.5, 67.0 | 72.9, 93.0 | experts need 20 runs, not 10 |
| being called away (on 3 boards of 100, not on 20) | 92.0, 96.2 | 72.4, 76.7 | 84.6, 96.1 | the price: a point in the usual world, for twelve in the other |
| the habit (a hint without need on 3 boards of 100, for everybody) | 91.6, 95.0 | 76.2, 87.4 | 83.8, 95.4 | whoever has a hint on every second board sinks to the first rung for good |
| left boards from the next day on (after a week) | 83.7, 94.1 | 76.4, 91.3 | 80.3, 94.3 | |
| two rungs at once | 86.9, 94.9 | 69.4, 89.0 | 79.1, 95.2 | experts need 13 runs |
| the board of tier 3 before that (one of tier 2 is enough) | 91.8, 95.1 | 79.0, 88.3 | 83.4, 96.2 | of the quick but shallow 74 in 100 finish their first three boards, not 84 |
| care with the first rung | 91.8, 95.0 | 79.3, 89.8 | 85.6, 95.6 | 74 newcomers in 100 finish their first three boards, not 96 |
| days that blur, and learning | 91.7, 95.2 | 78.5, 88.0 | 83.9, 95.8 | |
| the stranger, the strange time, the lost chance | 90.0, 95.0 | 77.5, 89.0 | 79.8, 94.8 | they are there for a change that these worlds do not have |
| the longest board | 91.5, 95.0 | 78.8, 88.8 | 84.2, 95.7 | nobody here plays so slowly |

**Where it misses.**

- **Slow but deep** players wait on the first rung until it is clear that they are not new: 84 percent after ten runs, and with 90 after thirty the lowest of all kinds.
- **Quick but shallow** ones: of 100, 13 do not finish one of their first three boards. A win on the first two rungs tells nothing about the patterns of the third.
- **Trying** is seen only where it goes wrong. Whoever plays guided and guesses right half of the time is offered a rung too much, quick but shallow players three.
- **The first days** are worse than the later ones, because par is not calibrated yet: 84 percent after ten runs, not 92.
- **The promised chance** is right to 6 points at every stage of the climb, but single rungs are off by more: the first is won in 99 of 100 cases and not in 86, the fourth in 65 and not in 81, the twelfth in 71 and not in 89.
- **The ninth rung** is hardly ever offered, 1 board in 500: whoever is ready for it is mostly ready for the tenth as well, and goes past it. It is there for those who choose it.
- **The people are invented.** What is assumed of them, their lapses too, comes from books and judgement, not from our players. With some hundred real runs the chance and the time that `outlook` promised before each run can be compared with what happened. That comparison then takes the place of the invented players.

**Calibration.** The skill is as good as the efforts and par times that it works with. Twice a month the numbers of real runs are compared with it: per tier and board size the median of `elapsed / par` and the slips for each cell to fill, over the last 16 days, from first runs without hints of players who are in the ranking. `tools/daily.ts measure FILE` asks the server's database for these sums, read only and without names, and `calibrate FILE` takes them. From 30 runs of a group on, the factor in `src/data/calibration.json` moves towards the median, by 5 percent for each day since the last time, at most by a quarter, and never beyond 0.5 to 2. `parTime` takes the factor; runs that are already counted keep their score. Tried on the invented players, it lifts the fit after ten runs from 84 to 92 percent. One side effect: par becomes the time of those who play a tier, not that of a practised player, in the first tier twice as much. The fit does not mind, because everybody is measured by his own pace; the tempo in the score does a little. In the built game the factors are a file of their own, `/calibration.js`, whose name stays when they move. Inside a script they would give new names to more than half of the game, and after each event everybody would load that again. The first visit after a step still runs on the factors before it, so its score at the finish can be one percent off until the server has answered.

**The campaign gains from it too:** Home and the ranking may show the level that fits; nothing is locked by it.

## The ranking of the day

Players play different rungs, so the ranking of the day compares how well each played **his** board. There is one ranking for each date, for all twelve boards together, and the row shows the rung beside the name. The page shows that of today and that of yesterday, because yesterday goes on where the clocks are behind. Of each player the first board that he finishes counts, later ones never. All time and week stay as they are; a daily board adds to neither.

`1000 x tempo x slips x mode x hints x bare x fit`, with the factors of `src/game/score.ts`. Two of them would favour some rungs for nothing, so here they are a little different: slips count as on a 9 x 9 board, because a 15 x 15 board has more than twice as many cells to go wrong in; and `bare` counts from tier 3 on, because nobody needs notes before that.

`fit` keeps a strong player from winning on an easy board. It comes from the rung that he was offered on the day on which he finished the board (`fitOf` in `worker/src/ranking-wire.ts`, for both sides):

| Board | `fit` |
|---|---|
| on his own rung, or offered to him by the game | 1 |
| one rung below; two or more below | 0.8; 0.64 |
| above it, for each tier that it asks for more | 1.12, at most 1.25 |
| any, as long as he has fewer than five runs | 1 |

For whoever is past the ninth rung it counts as one rung below: its techniques are harder than those of the larger boards, but it takes much less time.

A board of yesterday goes by the rung of yesterday or by that of today, whichever is nearer to it, and what lies between the two fits as well. So nobody pays because he finishes his board after midnight. A newcomer was shown the first rung on his first day, however good his boards were, and that is the rung which counts for it.

**Fairness is proved, not claimed:** `node tools/safe-run.mjs worker/test/prove-ranking.ts`. 1,500 of the invented players, in the world with ordinary lapses, play for 40 days, scored as the server does it. With three seeds:

| Wanted | Reached |
|---|---|
| the median score of every rung within 10 percent of the common one | 6 below to 9 above |
| rung 2, and those whom rung 9 fits: about the same | 840 to 846, and 917 to 960 |
| nobody gains by an easier board | it costs 14 percent on average; 2 to 3 of 100 gain more than 3 percent by it |
| nobody pays for the board that he is offered | none of 41,000 |
| a newcomer is not put down | with his first five boards he gets 86 to 93 percent of the usual score |

By the first draft of `fit`, the root of the effort over that of the own rung, 11 to 13 of 100 gain by an easier board. Without the two rules for slips and notes the players of the first two rungs stood at the very top two to four times as often as they are many.

**Where it is weak.** Until par is calibrated, rungs 10 to 12 are some 12 percent better off. A device without a network offers what it knows, and the server may settle the rung beside it, because he has played on another device in the meantime, or because it knows each board better. Then his board counts as one rung too easy or too hard: one to three of a hundred that are played so. And whoever loses on purpose, on boards that do not count, is offered easier ones after some days. That takes him a day for each rung, also when he makes the lost boards up, because each day goes on from the rung that he was told last; one request that tells of seventy lost boards costs a strong player a single rung. Nothing prevents it beyond that.

## The event, twice a month

A scheduled Claude task, `Sudoku: boards for half a month`, runs on the 1st and the 16th of each month at 03:30 London time. `tools/automation/daily_event.py` is its hand; it works in a clone of its own and never in the live folder.

1. `daily_event.py begin`: a fresh clone of `main`, the missing days (31 ahead, so half a month more each time), `measure` and `calibrate` with the real runs since the last time, the proof of every file, and a picture of each new day.
2. Claude looks at the pictures of the new days. A figure that is dull, looks like another one of these days, or can be read as a sign or a letter with a meaning is replaced: `daily_event.py replace DATE RUNG`. A day that has begun is never changed.
3. `daily_event.py finish --note "..."`: the proof once more, then a pull request from `daily/YYYY-MM-DD` that merges by itself when CI is green. The rest is done by the automation (docs/AUTOMATION.md). It sends only `daily/` and `src/data/calibration.json`.
4. On trouble that it cannot cure: an issue with the label `agent-fix`. It never edits code, never pushes to `main`, never deploys.

When an event is missed, half a month is still in stock. When fewer than eight days are left, the fixing agent makes the boards with the same tool, without the look at the figures. Only when that fails too until the stock is empty, the boards of earlier days come once more.

## Wiring

- **One source.** `daily/` in the repository. The build writes what the browser reads (`/daily/YYYY-MM-DD.json`, `/daily/index.json`) and what the server judges with (`/judge/YYYY-MM-DD.json`). The service worker keeps the days that the player has opened, today and the next two, so that the board of the day can be played without a network. They have a store of their own, because a new day is no new release. What was kept before its day began is asked for again after that.
- **Which rung** (`src/game/daily.ts`). In this order: the board of this day that is under way, of several the one touched last; the first one that was finished; what the player has chosen for this day in this visit; the fixed rung of the settings; on his very first day what he has chosen last for any day; the one that fits. Whoever sets a rung in the settings has chosen anew, and what he chose for single days before is forgotten. What fits is counted from boards that were over before the player's own day began, so on his very first day everybody is offered the first rung. **The first offer of a day stays.** The boards alone would move it, because one that he had left speaks against him only until he goes on with it. So it is written down: by the server for all his devices, and in the browser for a guest, and for a player as long as the server has not spoken on that day. The next day goes on from there by one step. As long as he only looks at the game, the offer stays. After a morning without a network the first request leaves out the boards that he has gone on with today, and the next one brings them: so the server settles the day by what was known when he saw the offer. An answer to a run counts for the skill only when the server had spoken on that day before the run went out. When a board counts as left is the same on both sides, with the three hours below.
- **Fit.** Both sides use `src/game/skill.ts` and only that. A guest's skill comes from the records on the device and from the boards that he has left. Signed in, the server works it out from runs, records and left boards, each board once, and tells it with the sync and in the answer to each run. The browser keeps the last one and adds the records of boards that are not in it yet, because there was no network. It tells the server its time zone and never its time, so a wrong clock changes nothing there.
- **The written rung.** The first sync of each day of the player settles his rung for that day (`worker/src/skill.ts`). It stands in his row of the table `players`, with the one of his last day before that, and in every skill that he is told on that day, as `day`, `rung` and `was`. A request that is full does not settle it, because more is to come. Neither does the answer to a run: runs that have waited come in before their records. A board whose last move is less than three hours ago does not count as left yet, because he may be sitting before it while midnight passes. The next day goes on from the written rung by one step. Only when his boards say more than two rungs more, because he has brought them from another device, he is offered at once what they say.
- **Ranking of the day.** As above, with the rung beside the name. The server fixes `fit` by the rung that it has written down for the day on which the board was finished. A day is open for runs from its beginning in the first time zone to its end in the last, with an hour more on either side. A board of the archive that is finished later counts for the days played, for the skill and for the player's record, never for a ranking. The server takes such a run and says `late`. The finished board says so at once. When a run was finished in time and has waited too long for a network, a short notice says it.
- **Settings.** One line: `Daily board`. It opens the choice between `Fits me` (default) and a fixed rung 1 to 12.
