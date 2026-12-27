# The boards

`boards/campaign.json` holds the 144 boards of the campaign. `tools/generate.ts` writes it from the plan in `docs/LEVEL-PLAN.md`, and `tools/verify-boards.ts` proves it. Do not edit it by hand. In the game only `boards.ts` reads it.

The boards of the days are not here: they lie in `daily/` at the top of the project, one file for each day, and `days.ts` reads them. `src/game/daily.ts` says which of the twelve boards of a day a player gets.

`calibration.json` says how much longer than the formula the players really need for a board of a size and a tier. `tools/daily.ts` moves its factors, and `parTime` in `src/game/score.ts` takes them. The build makes a file of its own of it, `/calibration.js` (`vite.config.ts`), so that a step of the calibration changes no other script.

## A board

| Field | What it says |
|---|---|
| `id` | Level and stage, `7-3`. A board of a day has its `rung` instead, and its id is made of both: `d-2026-12-27-5` |
| `givens` | The board row by row: 1 to 9, then A to F, and a dot for an empty cell |
| `rating`, `tier` | Of the hardest rung that the board needs, from `src/engine/logic/ladder.ts` |
| `effort` | The work of a person in easy singles of a 9 x 9 board, from `grade()` |
| `symmetry` | The figure of the givens: `turn` (half a turn), `left-right`, `up-down` or `quarter` (a quarter turn) |
| `techniques` | How often each rung is needed when the easiest step is always taken, from easy to hard |

The file begins with `version` and `made`, the day of the choice.

**There are no solutions here, and none may be added: these files go to the browser.** The game works the solution out when it opens a board. The server has its own copy with solutions. For the campaign that is `worker/src/boards.json`; `node tools/make-server-boards.ts` makes it and has to run after every change of the file here. For the days the build writes `/judge/YYYY-MM-DD.json` beside the game, and the Worker gives it to nobody.

## The old boards of the days

`boards/daily.json` goes, together with `dailyBoard` in `boards.ts`, as soon as no page asks for it any more. `days` holds seven lists, Monday to Sunday, with 53 boards each. Weeks count from Monday 21 December 2026. With `n` days since then, the board is `days[n % 7][Math.floor(n / 7) % 53]`. The lists begin again on 27 December 2027. The strength belongs to the weekday, from singles on Monday to chains on Sunday, and every week each board asks for more work than the one of the day before.

## Making them again

```
node tools/generate.ts collect 9          random 9 x 9 boards for levels 1 to 9 and the days, for 45 seconds; also 10, 12 and 15
node tools/generate.ts collect 12-5       boards for one stage that chance seldom meets
node tools/generate.ts pools              what waits for each place
node tools/generate.ts select             chooses, and writes the files
node tools/verify-boards.ts               proves them; ends with 1 on any fault
node tools/make-server-boards.ts          makes the copy of the server
```

The boards wait in `scratch/generate/<level>.jsonl`. Short runs add up, and a run for one stage goes on where the last one ended, so repeat them until every stage has a choice. The same pools always give the same boards.

The plan stands as data at the top of `tools/generate.ts`. A change belongs in `docs/LEVEL-PLAN.md` too: the check reads its numbers there, and a test compares the two.

Results belong to the id of a board, and a game in progress is dropped when the givens of its board have changed. So once players have the game, exchange a board only when it is broken, and raise `VERSION` in `tools/generate.ts`.
