# Working in this repository

This is the source of a Sudoku game, https://sudoku.a-v-a-n-t-g-a-r-d-e.com. Changes go live by themselves. **Your job ends when the issue is filed, or when the pull request is set to merge.** [docs/AUTOMATION.md](docs/AUTOMATION.md) explains the way from there.

## The way of a change

- **Do not take a change live yourself.** No `wrangler deploy`, no `wrangler d1`, no push to `main` or `live`, no start or stop of a scheduled task, unless the owner asks for exactly that in this session.
- **Send every change as an issue or as a pull request from a separate worktree.** [README.md](README.md#change-something) has the steps.
- **The checkout on the branch `live` is the live folder.** `tools/automation/auto_sync.py` publishes what is saved there within minutes. Do not edit, build, commit, switch branches, reset or stash in it. The folder `sudoku-release` beside it belongs to the automation. Your worktree goes into `sudoku-agent-work`. When the live folder is stuck, [docs/AUTOMATION.md](docs/AUTOMATION.md#when-the-live-folder-is-stuck) has the way out.
- **Do not wait for the owner to merge.** If your pull request waits at the check `owner-approval`, run `python tools/automation/issues.py approve <number>`. Use only this command to approve: it refuses forks, drafts and other accounts.
- **To hand off a problem** instead of fixing it: `python tools/automation/issues.py new --title "…"`, with the body on standard input. An agent fixes it in a pull request.
- Never weaken the sync, CI, the rules of the branch, a test or a gate to get a change through. Find the cause.

## The repository is public

- No secrets, no personal data, no e-mail or IP addresses, no names of computers, no paths of a computer, no notes about other projects. This holds for code, documents, commits, issues and pull requests.
- Commits carry the noreply address of the GitHub account, never a real one.
- `npm run check:repo` looks for all of that. Run it before you push. CI runs it on every version of every file in your branch, because a later commit does not take anything away from the history.
- Working files go into `scratch/`. It is never published, and neither are scripts named `tools/_*`.

## What is binding

| Document | What it decides |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The parts and the contracts between them: server, saves, runs, score, ranking |
| [docs/DESIGN.md](docs/DESIGN.md) | How the game looks and behaves. Few words: no label for what the layout shows already |
| [docs/MOTION.md](docs/MOTION.md) | How things move |
| [docs/AUDIT.md](docs/AUDIT.md) | The gates that every page has to pass |
| [docs/LEVEL-PLAN.md](docs/LEVEL-PLAN.md) | The 144 boards: tiers, givens, effort |
| [docs/DAILY.md](docs/DAILY.md) | The boards of a day, and how one is chosen for a player |
| [docs/PHONE.md](docs/PHONE.md) | What the browsers of phones can do, and what a finger may do in the game |

If your change makes one of them wrong, correct it in the same pull request.

- **A page that breaks a gate of docs/AUDIT.md is not finished.** `node tools/audit.mjs` measures the gates. What may stand outside a gate is written in `tools/audit-exceptions.json`, with a reason that a designer would accept.
- **A daily board that is live never changes.** Players have it, and the server judges their runs with it. Nobody edits a board by hand: `tools/daily.ts` and `tools/generate.ts` make them, and CI proves them.
- **Solutions never reach the browser.** Nothing in `src/` may read `worker/src/boards.json`.
- **Migrations only add.** A new one in `worker/migrations/` may not drop, rename, delete or overwrite anything, because the version before runs with the new tables for a moment, and because there is no way back. CI refuses it. **Do not edit a migration that is on `main`:** the database takes each one once, so the change would never arrive. The one exception is a migration that the database has refused ([docs/GOING-LIVE.md](docs/GOING-LIVE.md#when-the-database-refuses-a-migration)).
- **Every text exists in English, Chinese and Korean.** After a change of a Chinese or Korean text run `npm run fonts`: the fonts hold only the signs that the game uses.
- **The accounts belong to another service.** The game is an ordinary client of its public sign-in. Tests use the made-up one in `worker/test/`, never the real one.

## Code

- TypeScript without enums and parameter properties, and imports end in `.ts`, so that Node runs the files as they are. The Python tools use the standard library only.
- No new package without need.
- Write plain, short British English (Simplified Technical English), also in comments. A comment gives a reason that the code cannot show.

## Tests

| Command | What it checks |
|---|---|
| `npm run typecheck`, `npx tsc --noEmit -p worker` | Types of the game and of the server |
| `npm test` | Logic, rules, server and parts |
| `npm run build`, then `npx playwright test` | The built game in Chromium and WebKit |
| `node tools/verify-boards.ts` | The boards of the campaign: one solution, by logic, as the plan says |
| `node tools/daily.ts check` | The same for the boards of the days |
| `python tools/automation/run_tests.py` | The automation |

- Every fix brings a test that fails without it. Never skip, weaken or delete a test to get CI to pass.
- The tests must pass from a clean clone. They use made-up data and leave nothing in the repository.
- Long runs go through `node tools/safe-run.mjs <script>`, which spares a processor that is faulty on the owner's PC.
