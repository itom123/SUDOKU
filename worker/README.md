# The server

One Cloudflare Worker that answers `/api/*` and gives out the game. The contract is in `docs/ARCHITECTURE.md`, the exact types and limits are in `src/wire.ts`, which the client uses too.

Cloudflare serves the files of `dist/` by itself, with the headers of `public/_headers`. The Worker is asked for `/api/*`, for the first page, and for every address that is no file: a page of the game gets `index.html`; an address with a dot in its last part is a file that is gone, and gets 404 without a body; any other address gets `index.html` with 404, and the game says there that it is no page. Which addresses are pages stands in `src/ui/app/pages.ts` of the game, for the router and the Worker alike. Two settings of Cloudflare must stay away, because a browser would keep their answer to a missing script for a year: `single-page-application` gives `index.html` with the headers of a script, and a rule such as `!/assets/*` in `run_worker_first` gives a 404 with those headers.

**`/judge/` is the one secret among the files:** the solutions of the boards of the days, one file for each day (see [the ranking](#the-ranking)). The rule `/judge/*` in `run_worker_first` makes Cloudflare ask the Worker, and the Worker answers 404 to everybody. Without this rule Cloudflare would hand the files out.

**Plain http shows no page and takes no password.** The zone does not send visitors on to https, and the identity service's zone is separate, so the Worker does it: 301 for every page, and 403 for `/api/*` before anything of the body is read. After the first visit `Strict-Transport-Security` keeps the browser on https, for this host name alone.

| File | What it does |
|---|---|
| `src/app.ts` | routes, pages, refusals, sign-in limits |
| `src/wire.ts` | types, limits and checks of what is sent |
| `src/http.ts` | reading bodies and cookies, answers, the guard against other sites |
| `src/library.ts` | asks the shared identity service whether name and password are right |
| `src/session.ts` | our own sessions and their cookie |
| `src/sync.ts` | merging and conflicts: one transaction for each request |
| `src/boards.ts` | the boards with their solutions: the campaign from `src/boards.json`, the days from `/judge/` |
| `src/skill.ts` | what the server knows of a player, as evidence for `src/game/skill.ts` of the game |
| `migrations/` | the tables |
| `test/dev.ts` | the whole game on this computer |

## On this computer

```
npm run build
node worker/test/dev.ts                 # http://localhost:8788, all data in memory
node worker/test/dev.ts --port 5180 --file scratch/game.sqlite
npx vitest run worker tests/net         # all tests of this part
npx tsc --noEmit -p worker              # the types
node tools/safe-run.mjs worker/test/prove-ranking.ts    # is the ranking of a day fair? Some 40 seconds
```

The local server runs the real server code over SQLite, with a library of its own: `ada / analytical-engine-1843` and `grace / nanoseconds-of-wire`, Turnstile token `ok`. It sends the headers of `public/_headers`, so a page that breaks the security policy breaks here too. With `npm run dev`, let Vite hand the calls on: `server: { proxy: { '/api': 'http://localhost:8788' } }`.

## Going online

The automation does it: every green commit of `main` goes live by itself, with its migrations and a check on the real address. See [docs/GOING-LIVE.md](../docs/GOING-LIVE.md). Nobody deploys by hand.

Change a table with a new file in `migrations/`, never by editing one that was applied. A migration only adds, because the old code runs on with the new tables until the new code is live.

## The sign-in

The accounts belong to the shared identity service, an unrelated project. The Worker forwards registration and recovery requests to the shared service with a fresh CSRF cookie. Only the provider sends and verifies codes. The normal sign-in is separate: fetch its CSRF cookie, send the name, password and Turnstile token, close the session that it opened for us. Sudoku keeps the stable identity id, username and display name as a product projection. The password, e-mail address, provider roles and cookies are in memory for the length of the request; they are never stored or logged. Sudoku does not copy the account database. An active shared account has open access to Sudoku; locked products or features make their own entitlement or application decision.

The call goes straight to the identity service's origin, because that endpoint is not public through its front door. The compatibility flag `global_fetch_strictly_public` would send it through Cloudflare's front door instead, so it must stay off. We say the address of the visitor in `X-Real-IP`; the identity service turns it into `CF-Connecting-IP` for its check. A sign-in without it would not be checked in the same way, so this must stay.

A wrong password and an unknown name get the same answer on the same beat of 1.5 seconds. Ten tries a minute are allowed for each network and thirty for each name, counted for each Cloudflare location. Thirty, so that one stranger with wrong passwords cannot use up the tries of a player.

The cookie is ours alone, because browsers let no other host set a `__Host-` name. A sister site has two ways around that, so `cookieOf` compares the name sign for sign, and counts none when there are two.

## The log

Only lines that the Worker writes itself. No names, no addresses, no bodies.

| Line | Meaning |
|---|---|
| `{"event":"sign_in","result":"ok"}` | also `invalid_credentials`, `check_failed`, `slow_down` |
| `{"event":"sign_in","result":"library_offline","step":"csrf","status":0}` | no answer within 10 seconds, or no connection |
| the same with another `status` | an answer that is none of the agreed ones: 403 is a CSRF refusal, 3xx a redirect, 200 an answer without a player |
| `{"event":"failed","path":"/api/sync","error":"D1_ERROR: ..."}` | trouble with the database; `no such table` means that a migration is missing |

Many `invalid_credentials` or `slow_down` in a short time: somebody is trying passwords.

## How saving works

Every row carries the cursor value of the request that last changed it. One request is one D1 batch, and a batch is one transaction: it reads, compares, writes and moves the cursor by one. D1 runs transactions one after the other, so two devices that send at the same time each get a cursor value of their own, and whoever has seen cursor N has seen every change up to N.

A board is stored when it grew from the stored copy (`base` equals its `rev`) or when none is stored. Otherwise the stored copy comes back. If only its clock has gone on since this browser saw it, the board here has grown from it all the same and is sent once more; if both have moves of their own, the player chooses. Records are merged and can never get worse. Of the settings the newer ones win.

Whoever takes turns with two devices is never asked, as long as he needs more than two or three seconds from one to the other (`tests/net/turns.spec.ts`). A move is sent after two seconds, and at once when the page is left. A browser asks for news when its page is seen again, when its window gets the focus, and when mouse, finger or keyboard come back after five seconds: the window may have been in sight all the time.

One account can hold the 144 boards and the twelve of each day from the first one to a month from now, with 16 kB each at most. Boards of other days are left out without a word, because nobody can have played them, and so are those of the first hours, whose ids had no rung ([DAILY.md](../docs/DAILY.md#ids)). Honest play comes to some kilobytes for each board under way. Somebody who wants to do harm could fill 75 MB in the first year. A database holds 500 MB on the free plan and 10 GB on the paid one.

Every request may name the player it is meant for. If somebody else has signed in meanwhile in another tab, the answer is `signed_out` and nothing is mixed up.

Signing out empties the browser, after a question if something has not reached the account. When a session has ended by itself and somebody else signs in, the first player is not there to be asked. What his account has not got then waits in the browser, out of sight, and is merged when he signs in there again.

Erasing deletes the player with everything. Whoever comes back is a new player with a new id, so an old device brings nothing back.

If the database has to go back to an earlier time (`npx wrangler d1 time-travel restore`), the browsers notice it at their next visit, compare everything and bring back what they hold; where two copies of a board differ, the player is asked. Only accounts that were made after that time are lost: whoever signs in again is a new player, and his browser drops what it holds of the old one. Those players should save their progress as a file in the settings before they sign in.

## The ranking

| File | What it does |
|---|---|
| `src/ranking.ts` | runs and the ranking: judging a run, the sums, the three rankings |
| `src/ranking-wire.ts` | types, limits and checks for runs and the ranking, shared with the client |
| `src/boards.json` | givens, solution, effort and tier of the 144 boards of the campaign, made by `node tools/make-server-boards.ts`; never for the browser |
| `/judge/YYYY-MM-DD.json` | the same for the twelve boards of a day. The build writes it, the Worker reads it through its binding `ASSETS` and keeps the last twenty days in memory |

**The ranking of a day.** All twelve boards of a day count in one ranking, and of each player the first one that he finishes. A day is open from its beginning in the first time zone to its end in the last, with an hour more on either side (`isOpen` in `src/data/days.ts`). A run that comes later is kept and counts for the skill, and the answer says `late`. `fit` in its score is `fitOf` in `src/ranking-wire.ts`; `test/prove-ranking.ts` shows with invented players why it has these values.

**The skill.** `GET /api/me`, the first sync of a day and every run tell how strong the server thinks the player is. It works that out anew each time from his last 200 runs, records and saved boards, and does not store it. The browser says how many minutes its clocks are ahead of UTC, so that a day is the player's own.

**The rung of a day** is stored, in `players` (the columns `offer_...`). Each time his boards may say another one: a board that he had left yesterday speaks against him only until he goes on with it. So the first sync of a day writes down which rung he is offered, and until the next day everything goes by that, on all his devices: the offer, and `fit` in the score. The next day goes one step on from it. So a request with made-up records moves nobody at once.

**What a request costs.** Rows of the database, at most. The free plan gives 5 million rows read and 100,000 written a day. N is the number of players in the ranking of that day, of the week or of all time. `test/costs.spec.ts` counts the rows with the database of Cloudflare on this computer, for a new player and for one who has played two boards a day for three years: both cost the same, but for the skill.

| Request | Rows read | tells the skill | Rows written |
|---|---|---|---|
| a move | 25 | | 3 |
| is there anything new? | 15 | | 0 |
| a finished board | 30 | | 5 |
| the first sync of a day, that of another device, `/api/me` | 25, 20, 10 | yes | 1, 0, 0 |
| the first run on a day, another one | 25 + 2 N, 30 + 3 N | yes | 8, 5 |
| a run of the campaign | 40 + 3 N | yes | 10 |
| a run of a day that is over | 15 | yes | 4 |
| a look at a ranking | 400 + 2 N | | 0 |

To tell the skill, the last runs, records and saved boards are read as well: 600 rows at most. The free plan also allows 10 ms of processor time for a request. The most expensive one, a run on a 15 x 15 board by somebody with a long history, took 5 ms on the PC on which this was written, and 7 to 10 when the Worker had just started.

**Taking a player out.** The server sees that a run is right, not that a person played it. Whoever cheats can be found in `runs` (a clock of an hour on boards that arrived within seconds) and taken out for good. Two statements, with the player's name in the ranking or display name in place of NAME; the player cannot undo it in the settings, and a 1 in place of the -1 brings the player back at the next run:

```sql
INSERT INTO faces (player_id, shown, name) SELECT id, -1, NULL FROM players WHERE display_name = 'NAME' ON CONFLICT (player_id) DO UPDATE SET shown = -1;
DELETE FROM standings WHERE player_id IN (SELECT player_id FROM faces WHERE shown = -1);
```
