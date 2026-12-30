# AG_> Sudoku

[![The game's ring of 144 boards](public/share.png)](https://sudoku.a-v-a-n-t-g-a-r-d-e.com)

**Play it at [sudoku.a-v-a-n-t-g-a-r-d-e.com](https://sudoku.a-v-a-n-t-g-a-r-d-e.com).** You need an account to play.

- **A campaign** of twelve levels with twelve boards each, from medium to grandmaster, and from 9 x 9 to 15 x 15.
- **Boards for every day**, in twelve strengths. The game offers the one that fits the player.
- **Lessons** for 36 techniques, a ranking, and a history of the puzzle from the Lo Shu to today.
- In English, Chinese and Korean, on phones and on large screens, with or without a network.

Every board has one solution and can be solved by named logic, without guessing. The tools in this repository prove both for every board.

## Work on it

You need Node 24 or newer. The game itself is Vue 3 and TypeScript; the server is one Cloudflare Worker with one database.

| Command | What it does |
|---|---|
| `npm install` | Fetches the packages |
| `npm run dev` | The game on http://localhost:5177, without a server: every page, but nobody can sign in, so no board can be played |
| `npm run typecheck`, `npm test` | Types, and the tests of the logic, the rules, the server and the parts |
| `npm run build` | Writes the game to `dist/` |
| `node worker/test/dev.ts` | The built game with the real server code, made-up accounts and an empty database |
| `npx playwright test` | Tests the built game in Chromium and WebKit, with a server of its own |
| `npm run check:repo` | Looks for what may not be in a public repository. Needs Python 3.13 or newer |

`npx playwright test --project phone play` runs one file on one screen. `test-results/` keeps a picture and a trace of every test that failed.

| Path | What it is |
|---|---|
| `src/engine/`, `src/game/` | The logic of the puzzle and the rules of the game, without any interface |
| `src/ui/`, `src/i18n/`, `src/styles/` | The interface, its words in three languages, its look |
| `src/data/`, `daily/` | The boards of the campaign and of the days, the lessons and the texts |
| `src/sw/` | What makes the game work without a network |
| `worker/` | The server, its tables and its tests |
| `tools/` | Tools that make and prove boards, fonts and icons, and measure the design |
| `tools/automation/`, `ops/windows/`, `.github/` | The way of a change from an issue to the live game |
| `tests/`, `e2e/` | Unit tests and browser tests |

Read next: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (the parts and the contracts between them), [docs/DESIGN.md](docs/DESIGN.md) (how the game looks and behaves, and why), [worker/README.md](worker/README.md) (the server). Agents begin with [AGENTS.md](AGENTS.md).

## Change something

Nobody deploys by hand. A change needs an issue or a pull request, and the rest happens by itself:

```
issue ─▶ fixing agent ─▶ pull request ─▶ CI ─▶ merge into main ─▶ live
          your branch ─▶ pull request ─┘
```

**File an issue** for a clear, contained problem. An agent picks it up within minutes and opens the pull request. Only issues of the owner are picked up.

```
python tools/automation/issues.py new --title "One specific line" --body "What happens, where, and how to tell that it is fixed"
```

**Or do it yourself:**

1. Make a worktree, so that the live folder stays as it is:

   ```
   git fetch origin
   git worktree add ../sudoku-agent-work/my-change -b my-change origin/main
   ```

2. `npm install` there, change the code, and add a test that fails without the change. Run the tests that the change touches.
3. `npm run check:repo`, then commit with the noreply address of your GitHub account.
4. Publish, and let it merge by itself:

   ```
   git push -u origin my-change
   gh pr create --base main --fill
   gh pr merge --auto --squash
   ```

5. Remove the worktree with `git worktree remove` when the pull request has merged.

Open the pull request with `--draft` if it is not ready. Every other pull request of the owner is merged once its checks pass, also when auto-merge was forgotten.

CI takes about ten minutes: private data and secrets, types, unit tests, every board, the build, the gates of the design, and the browser tests in Chromium and WebKit. If it fails, or if the branch conflicts with `main`, correct it on your branch. After 15 minutes without a new commit an agent does it.

Some changes wait for an approval: the tables, the server's settings, the sign-in, the packages, and the automation itself. [docs/AUTOMATION.md](docs/AUTOMATION.md) tells which and why, and [docs/GOING-LIVE.md](docs/GOING-LIVE.md) tells how a tested version reaches the players, and how the one before comes back when something is wrong.

A new version disturbs nobody who is in the middle of a board. The browser fetches the new files in the background and uses them at the next start.

## What the tools write

These files are made, not written by hand. Run the tool again when its source has changed, and commit the result with the change. CI notices fonts and boards that were forgotten.

| Tool | Writes | From |
|---|---|---|
| `npm run fonts` | `public/fonts/ag-*.woff2` and `jetbrains-mono-digits.woff2`, `src/styles/fonts.css`, the last line of `public/theme.js` | Every text in `src/`. Run it after any change of a Chinese or Korean text |
| `npm run boards` | `worker/src/boards.json` | The board files. Every build runs it |
| `node tools/make-icons.mjs` | The icons, `public/share.png`, the pictures in `public/splash/` with which an iPhone starts the game, and their list in `index.html` | The icon in `tools/icon.ts`, the mark in `src/ui/brand/agMark.ts` and the page in `tools/share/` |
| `node tools/generate.ts` | `src/data/boards/` | The plan in `docs/LEVEL-PLAN.md` |
| `node tools/daily.ts ensure` | `daily/`, twelve boards for each day | The date and the days before it, by the rules in `docs/DAILY.md` |

The other tools say at their top how they are used.

## Accounts

Players sign in with the shared account used by the AG products. Sudoku uses the public sign-in, registration and recovery endpoints, keeps no password or e-mail address, and does not copy the account database. An active shared account can play Sudoku for free; locked products and features keep their own application or waitlist rules. Without an account one can look round, but not play.

## Notices

The game contains fonts and code of others: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) names them with their licences. The game itself has no open-source licence.

SUDOKU and 数独 are registered trademarks of Nikoli Co., Ltd. in Japan. This game is not affiliated with Nikoli.
