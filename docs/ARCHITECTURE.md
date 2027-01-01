# AG_> Sudoku: architecture and contracts

This file decides how the parts fit. A builder changes only the files it owns. If a contract here is wrong, say so in your result; do not work around it.

## The product

A Sudoku campaign of **12 levels with 12 stages each** (144 boards), from medium to grandmaster, plus a daily board, lessons, a history, and accounts with cloud saves. It goes online at `https://sudoku.a-v-a-n-t-g-a-r-d-e.com`.

| Levels | Board | Boxes (rows x columns) | Signs |
|---|---|---|---|
| 1 to 9 | 9 x 9 | 3 x 3 | 1 to 9 |
| 10 | 10 x 10 | 2 x 5 | 1 to 9, A |
| 11 | 12 x 12 | 3 x 4 | 1 to 9, A to C |
| 12 | 15 x 15 | 3 x 5 | 1 to 9, A to F |

Every board has one solution, symmetrical givens, and can be solved by named logic without guessing. The grader proves both for every board that ships.

## Stack

- Client: Vue 3, TypeScript, Vite. No UI library, no router library, no state library. Three languages: English `en`, Simplified Chinese `zh`, Korean `ko`.
- Server: one Cloudflare Worker (`worker/`) that serves the built client as static assets and answers `/api/*`. One D1 database for players, sessions, records and games. Nothing else.
- Imports between TypeScript files carry the `.ts` ending, so Node runs engine and tools directly. Only erasable TypeScript syntax (no enums, no parameter properties).
- `npm run typecheck`, `npm test`, `npm run build` must pass.
- Heavy scripts run through `node tools/safe-run.mjs <script>` (this PC has a faulty CPU core). No script runs longer than about a minute in the foreground.

## Files

```
src/engine/        pure logic, no DOM            shape, codec, rng, solver, dig (done, do not change without need)
src/engine/logic/  human solving                 types, state, ladder, one file per family, grade, hint
src/game/          pure game rules, no Vue       game.ts, input.ts, records.ts, save.ts, campaign.ts, daily.ts, skill.ts
src/net/           client side of the server     api.ts, sync.ts
src/i18n/          words in three languages
src/ui/            Vue components and pages      app/pages.ts: which addresses are pages, for browser and server (no Vue, no DOM)
src/styles/        tokens and styles
src/data/          generated boards, level texts, lessons, history
worker/            the server, its migrations and tests
tools/             generators and checks
tests/             unit tests (vitest)      e2e/  browser tests (Playwright)
```

## Accounts and product access

All products use one shared identity provider. Sudoku is an ordinary client of its public account endpoints; it does not create, copy or own the account database. Its `players` table is only a product projection keyed by the provider's stable identity id, and holds Sudoku progress, records and settings.

The provider authenticates the person and owns the shared account lifecycle. Each product owns its own entitlements: an active shared account has the open Sudoku entitlement, while locked products or features can require a separate application or waitlist approval. A future product must check its own entitlement with the identity provider; it must not infer access from a Sudoku player row or duplicate account data here.

1. The browser shows the identity provider's Turnstile check (site key `0x4AAAAAAG6-qNz8Qh34-9zc`; its widget accepts our subdomain) and sends `{ identifier, password, turnstileToken }` to our Worker.
2. The Worker calls the provider's CSRF endpoint, then its login endpoint with the CSRF cookie, the header `X-CSRF-Token` and `{ identifier, password, turnstile_token }`.
   Answers: `200 { ok, user: { id, username, email, displayName, ... } }` with a session cookie; `401 { error: { code: "invalid_credentials" } }`; `400` when Turnstile was refused; `5xx` or no answer when the identity service is offline.
3. On success the Worker calls the provider's logout endpoint with the received cookies, so no provider session stays open. If that fails it is ignored.
4. The Worker keeps the stable identity id, username and display name only. **It never stores or logs the password, the e-mail address, provider roles or provider cookies.**
5. The Worker opens its own session (random 32 bytes, only the SHA-256 is stored), cookie `__Host-ag_sudoku`, HttpOnly, Secure, SameSite=Lax, 30 days sliding, 180 days at most.

The sign-in sheet calls the Worker for `register` or `recover`. The Worker applies both sign-in limits, then forwards the request with a fresh CSRF cookie to the matching `/api/v2/auth/account/start` or `/finish` endpoint. Only the provider checks the eight-digit code (ten minutes, five attempts) and writes the account. Registration requires a user name. Neither call grants access to a locked product. Recovery ends provider sessions, not existing independent Sudoku sessions.

After sign-in the game needs the identity service no more: play and saves go on when it is off. Account creation and password recovery belong to the shared account service, not to Sudoku. Sudoku does not show the provider's host name or a waitlist for its open game.

**Without an account** nobody plays. The sign-in opens at once, one time in each tab, and can be closed to look round. An iPhone may bring the cookie along and nothing else ([PHONE.md](PHONE.md)): there the server is asked first who that is, for a second at most. Over a board it opens again, also when a session has ended, and whoever closes it there goes home (`src/ui/account/gate.ts`). This is a rule of the interface: the boards are public files. A player is free to play as soon as they have an active shared account. Browsers may still hold progress of a guest from before: at the first sign-in it is merged into the account and the guest store is emptied. Signing out removes the account's data from the browser.

## Server contract

All bodies are JSON. Every write needs the header `Origin` equal to our own origin and `Content-Type: application/json`. Errors: `{ error: { code } }` with a fitting status; the client owns the words.

| Route | Body | Answer |
|---|---|---|
| `GET /api/me?zone=` | | `200 { player: { id, username, displayName }, skill }` or `200 { player: null }` |
| `POST /api/login` | `{ identifier, password, turnstileToken }` | `200 { player: { id, username, displayName } }`; `401 invalid_credentials`; `400 check_failed`; `429 slow_down`; `503 library_offline` when the shared identity service cannot answer |
| `POST /api/account/start` | `{ email, purpose, turnstileToken }` | `202 { ok: true }` whether or not an account exists. The provider sends a code if eligible. |
| `POST /api/account/finish` | `{ email, purpose, code, password, username? }` | `200 { ok: true }` without a session. The player then signs in. |
| `POST /api/logout` | `{}` | `200 { ok: true }` |
| `POST /api/sync` | `SyncRequest` | `200 SyncAnswer`; `401 signed_out` |
| `POST /api/erase` | `{ confirm: true }` | deletes the player with all records, games and sessions; `200 { ok: true }` |

```ts
/** One finished board. Merging is commutative and repeatable, so two devices never lose a result. */
interface Record { stage: string; first: number /* ms epoch of the first finish: min */; best: number /* ms: min */; clean: boolean /* once without hint or mistake: or */; plays: number /* max */; hints?: number /* the fewest, missing when nobody knows: min */ }
/** One board in progress. `state` is the packed game of src/game/save.ts, null when it was finished or cleared. */
interface SavedGame { stage: string; state: string | null; elapsed: number; at: number /* ms epoch of the last move */; rev: number /* given by the server */ }
interface SyncRequest { since: number /* server cursor, 0 the first time */; records: Record[]; games: (Omit<SavedGame,'rev'> & { base: number /* rev this copy grew from, 0 if new */ })[]; settings?: { value: object; at: number }; zone?: number /* minutes ahead of UTC */; skill?: true /* say it in the answer */ }
interface SyncAnswer { cursor: number; records: Record[]; games: SavedGame[]; conflicts: SavedGame[] /* the server copy; the sent copy was not stored */; settings?: { value: object; at: number }; skill?: Skill | null /* src/game/skill.ts; missing: nothing new */ }
```

- A sent game is stored when `base` equals the stored `rev` (or none is stored). Otherwise the stored copy comes back in `conflicts`, and the player chooses "This device" or "Other device". Equal `state` is no conflict.
- Stage ids: `"<level>-<stage>"` (`1-1` to `12-12`) and `"d-YYYY-MM-DD-R"` for the boards of a day, with the rung R from 1 to 12 (docs/DAILY.md). The server accepts only these forms, and leaves out those of the first hours, which had no rung. It takes at most 64 games and 200 records in one request, `state` at most 16 kB, body at most 256 kB.
- `cursor` counts up per player with every change; `since` returns only what changed after it.
- `skill` holds the rung that the player is offered today, in `day`, `rung` and `was`. The first answer on each of his days settles it, and it stays for that day ([DAILY.md](DAILY.md#wiring)).

**The plan of levels, tiers, givens and effort is `docs/LEVEL-PLAN.md`. It is binding and replaces any other numbers a task may name.**

## Logic contract (`src/engine/logic/`)

```ts
interface Mark { cell: number; digit: number }
interface Link { from: { cells: number[]; digit: number }; to: { cells: number[]; digit: number }; strong: boolean }
interface Step {
  technique: TechniqueId
  /** What follows: digits to write and candidates to remove. At least one is not empty. */
  place: Mark[]; drop: Mark[]
  /** What to look at. */
  cells: number[]; digits: number[]; units: number[]      // the pattern itself
  fins?: number[]                                          // extra cells of the pattern (fins, roof, second ALS)
  links?: Link[]                                           // chains in order
}
interface LogicState { shape: Shape; grid: Uint8Array; cand: Uint16Array }
```

- `ladder.ts`: the ordered list of techniques `{ id, rating, tier, uniqueness }`; rating follows Sudoku Explainer. The grader always takes the easiest step that exists, in that order.
- `grade(shape, givens)`: `{ solved, steps, rating /* hardest */, counts, effort, bottlenecks }`; deterministic.
- `nextStep(state)`: the easiest step from any position, for hints. `state.cand` starts from the rules, not from the player's notes. When the player's own digits hold a mistake, the hint reports the mistake first (`src/engine/logic/hint.ts`).
- Techniques that rely on uniqueness are allowed (every board has one solution) and marked.
- **Soundness is the first law:** no step may ever remove the digit of the solution or place another one. Tests check every step against the solution on thousands of boards of every shape.
- Everything works for every shape. No 9, 3 or 27 written as a number.

## Game contract (`src/game/`)

- `game.ts`: an immutable state and pure functions. State: stage id, shape, givens, digits, corner notes, centre notes, colours (one mask per cell each), elapsed ms, hints used, mistakes, `auto` notes on or off, undo and redo lists. Undo has no limit and survives a reload.
- `save.ts`: packs a game into a short string (base64url, version sign first) and back; refuses damaged text without throwing.
- `records.ts`: finished boards, opening rules, statistics, days played, streaks, the merge rules above.
- `campaign.ts`: levels, stages, which are open, the ids of all boards.
- `skill.ts`: how strong a player is, for browser and server. `daily.ts`: which of the twelve boards of a day he gets, the archive, the boards by their ids. The pages read both through the session: `rungFor(date)`, `session.fit`, `session.archive`.
- Time counts only while the board is visible and not paused.

## A page and an icon

The same build runs in a browser and with an icon of its own on the home screen ([PHONE.md](PHONE.md)). The service worker (`src/sw/`) keeps every file of a release on the device.

- **A new release never takes a page away from a player.** In a browser it comes with the next start. A game with an icon may not be started anew for days, so there it comes with the next change of page: between two boards, never on one, and not in full screen.
- A game with an icon goes on where it was left within a day. `public/theme.js` does that before the first picture.
- Beside the progress the browser keeps `ag-sudoku:left` (the page that was left, only with an icon; signing out removes it), `ag-sudoku:full` (this phone shall show the whole screen) and `ag-sudoku:offered` (it has been offered). They are never sent.

## Writing

Interface text is short, concrete and polite. British English. No em dashes. No emoji. No label where the layout already says it.

## Runs, score and ranking

One ranking for all players. It shows who leads and how they play. The score follows from the mode of playing, the time of a run and how few wrong digits were written.

- `src/game/score.ts` (the formula) and `src/game/run.ts` (the record of a run) decide the score. **Browser and server use the same two files.** The number of the server counts.
- **Modes.** `strict` x 1.25: the game says nothing (policy `off`, no hint, no check, no filled-in notes). `classic` x 1: broken rules are shown. `guided` x 0.6: hints, check, filled-in notes, wrong digits marked at once if the player wants. The mode is chosen before the first digit and remembered. During a run it can only step down; an act that needs more help asks once with its consequence: `A hint makes this run guided (x 0.6).`
- **The record.** The game page keeps a `Run` beside the `Game`: after every act `run = follow(run, before, after, by)`, also for undo and redo; a hint goes through `withHint`. Both are saved together with `joinRun(packGame, run)` and read with `splitRun`. So a run goes on from another device. `state` in the sync contract may now hold a tilde; the limit stays 16 kB (drop undo steps first, then the run, never the position).
- **At the end** the browser computes the score for the finished screen at once and hands the run to an outbox in the store (at most 50 runs, kept until the server has answered). Scores of a guest from before accounts were needed stay on the device; those runs are not sent and do not count later.

| Route | Body | Answer |
|---|---|---|
| `POST /api/run` | `{ stage, elapsed, run: string /* packRun */, zone? }` | `200 RunAnswer`; `422 { error: { code: 'not_counted', why: Fault } }`; `409 already_sent` answers like 200 |
| `GET /api/ranking?span=all\|week\|day&day=YYYY-MM-DD` | | `200 Ranking`; `401 signed_out` |
| `GET /api/player?id=...` | | `200 PlayerCard`; `404` |
| `POST /api/ranking/me` | `{ shown: boolean, name: string \| null }` | leave or join the ranking; a name of 1 to 24 signs instead of the display name |

```ts
interface RunAnswer { score: Score; rank: { before: number | null; after: number; of: number } | null; best: boolean; late?: true /* its day was over: kept, but in no ranking */; skill?: Skill | null /* with this run in it */ }
interface RankRow { id: string /* opaque, not the library's */; name: string; me: boolean; rank: number; score: number; boards: number; clean: number
  slips: number /* mis-attempts per board, one decimal */; tempo: number /* mean of par / time */; modes: [number, number, number] /* runs that count, by mode */
  tape: string /* 144 signs, one for each board: 0 none; else base36 of 1 to 27 = mode * 9 + strength 1..9 (share of the best possible score of the board) */
  now: { stage: string; share: number } | null /* a board touched in the last 3 minutes and how full it is */; last: number
  rung?: number; trace?: [seconds: number, slip: 0 | 1][] /* only for a day: which of its boards, and the course of the run. 120 moments at most: the slips come first and may take half, and the last digit is always there */ }
interface Ranking { span: string; of: number; rows: RankRow[] /* the first 100, and my own row if it is lower */; until: number | null }
interface PlayerCard extends RankRow { best: { stage: string; score: Score; elapsed: number; slips: number; mode: Mode; at: number }[] /* the 12 best */ }
```

- **What counts.** All time: for each player the best score of each of the 144 boards, added up. Week: the same for runs finished since Monday 00:00 UTC. Day: of all twelve boards of that day the first one that the player has finished. There every board is worth 1,000, and `fit` keeps a strong player from winning on an easy one ([DAILY.md](DAILY.md#the-ranking-of-the-day)). A run on a board that the player had finished before counts x 0.7 (`again`). Equal scores: fewer slips, then less time, then earlier.
- **The server trusts nothing.** It holds the solutions and efforts itself, those of the campaign in `worker/src/boards.json` and those of the days in `/judge/YYYY-MM-DD.json`. Tools make both from the board files, and the browser never gets them: for `/judge/` the Worker answers 404. It replays the log, counts slips, checks order and speed, and takes its own clock for week and day. A run id counts once. It never says which digit was wrong. Bodies and limits are checked before any work; no solver runs on the server.
- **Privacy.** Only signed-in players see the ranking. Only the chosen name, the results above and the board being played are shown; never the user name, the e-mail or the library's number. The sign-in sheet says so in one line before the first sign-in, and settings have the switch `Show me in the ranking` (on at first) and the name. Where the account has no display name, `name` in the player's row is empty, and the game asks him for one: after the sign-in and once at each visit. It never fills in the user name, and never says that others see it. Leaving takes the player out of every answer at once; erasing the account deletes the runs.
- Storage: tables `runs` (every counted run with its parts) and `standings` (one row per player: the sums and the tape, brought up to date in the same batch as the run), so that the ranking of all time reads one row per player. Answers may be cached for 15 seconds.

## Notes

Corner notes are a feature the player can turn off. Setting `notes` (default on). Off: no note pen, no note keys, no fill-in, notes already written are hidden but kept, a digit pressed with several cells chosen does nothing instead of making notes, and the place of the tool `Notes` holds `Redo`, so that no control moves. A run without any note counts x 1.1 (`bare`).

**Additions after the ranking was built and attacked.** `rank.before` is null for a player who was not ranked. `now.share` can be null. `why` also knows `closed` (a board of a day that has not begun anywhere; one whose day is over is taken, with `late`) and `taken` (run id of somebody else). A run that is sent again gets its first answer. Both POST bodies may carry `player`. `Ranking` has `mine: { shown, name }`. `tempo` counts par only for cells that hints have not filled. `standings` has one row for each player and ranking; `faces` holds shown and name; `shown = -1` is the owner's removal.
**Start again does not start a new run.** The board is emptied, but the clock, the slips, the hints and the mode of the run go on; the question before it says so. Else one could play with help, start again and copy the answer as a clean strict run.
