# The automation

A change needs an issue or a pull request. Everything after that happens by itself.

```
an issue ─▶ fixing agent ─▶ pull request ───┐
you or an agent ─▶ branch ──▶ pull request ─┼─▶ ci + owner-approval ─▶ merge ─▶ main ─▶ go live ─▶ sudoku.a-v-a-n-t-g-a-r-d-e.com
boards of a day ─▶ branch ──▶ pull request ─┘                                    ▲         │
live folder ─▶ branch live ─▶ ci ────────────────────────────────────────────────┘         └─▶ trouble: back to the version before, and an issue
```

The tools are in [`tools/automation/`](../tools/automation), the scheduled tasks in [`ops/windows/`](../ops/windows), the checks in [`.github/workflows/`](../.github/workflows). They run on one Windows PC, called the workstation here, and on GitHub.

| Tool | What it does | How often |
|---|---|---|
| `auto_sync.py` | Keeps the live folder, the branch `live` and `main` together | every 2 minutes |
| `issues.py` | Files issues, repairs pull requests, fixes issues | every 5 minutes, and at once after `issues.py new` |
| `go_live.py`, through `tool_guard.py` | Takes tested versions of `main` live, and goes back when they do not work | every 2 minutes |
| `notices.py` | Shows notices to the owner | every 2 minutes, while he is signed in |
| `check_repo.py` | Looks for what may not be public | in CI, in the sync, and `npm run check:repo` |
| `owner_only.py` | Decides which changes need an approval | for each pull request |

`main` only moves to commits whose checks `ci` and `owner-approval` have passed. A ruleset on GitHub enforces that, for everybody, and refuses force pushes and the deletion of `main`.

## The live folder

The live folder is the checkout on the branch `live`. The sync publishes what is saved in it, so **agents do not work there**: [AGENTS.md](../AGENTS.md) has the rules.

Each run of `auto_sync.py`:

1. **Looks around.** It goes on only with the expected origin, branch and GitHub account, and without a git operation in progress.
2. **Commits.** It scans the edits, waits 60 seconds, scans again, and commits only if both scans match. A new file that may not be public, because of its contents or its name, is left out, everything else goes on, and the owner gets one notice. A forbidden change in a file that git knows already stops the commit, and so do too many or too large changes at once, or a file that another program holds open.
3. **Takes in `main`** when CI has passed there. Edits that are not committed are never overwritten: the merge waits. On a conflict the files stay as they are, and the owner gets a notice. [Below](#when-the-live-folder-is-stuck) is the way out.
4. **Pushes** the branch `live`. Commits on GitHub that it does not know are kept in a branch `autosync-backup/…` first.
5. **Moves `main`** forward to the newest commit of `live` with a green `ci`.

The same problem in three runs in a row raises one notice. `python tools/automation/auto_sync.py --status` shows the last result:

| Result | Meaning |
|---|---|
| `Current` | The live folder, GitHub and `main` are the same |
| `WAITING: …` | Normal: somebody edits, or CI runs |
| `REVIEW: …` | A refused file, a file that is open elsewhere, a conflict or a red CI. The fixing agent repairs a red CI; the rest needs a person |
| `ON HOLD: …` | The file `.automation-pause` lies in the live folder. Delete it to go on |

### When the live folder is stuck

Nothing is lost: the edits are saved in the commits of `live`.

**`main … conflicts with live edits`.** Join both in a worktree. The live folder takes the result by itself, like every other change of `main`:

```
git fetch origin
git worktree add ../sudoku-agent-work/join-live -b join-live origin/live
cd ../sudoku-agent-work/join-live
git merge origin/main
```

Resolve the files that git names, then:

```
git add -A
git commit --no-edit
git push -u origin join-live
gh pr create --base main --title "Join main and the live folder" --body "Both had changed the same lines."
gh pr merge --auto --merge
```

It has to be `--merge` and not `--squash`, because the live folder has these commits already.

**CI stays red because of an older commit of `live`,** for example one with something private in it. A new commit does not help, because CI reads every commit. Then the branch has to be made anew, in the live folder itself. The owner does this, or an agent whom he asks for exactly that:

1. Put a file `.automation-pause` into the live folder, so that the sync rests.
2. `git branch private-copy`. This branch keeps the old commits on this PC. The sync never publishes it.
3. `git fetch origin`, `git merge origin/main`, then `git reset --soft origin/main`. The files stay as they are, and the commits are gone.
4. Correct, rename or delete what CI refused.
5. `git push origin --delete live`. Otherwise the sync would keep the old commits in a branch `autosync-backup/…`, in public. Delete such a branch too, if there is one that holds them.
6. Delete `.automation-pause`. The next run saves everything in one new commit and makes the branch again.

What was on GitHub, even for a minute, counts as known: change a password or a key that was there.

## CI

[`ci.yml`](../.github/workflows/ci.yml) runs for every pull request, and for every push to `main` and `live`. It has no secrets and may only read. The job `ci` passes only if every other job has succeeded; a job that was skipped or cancelled counts as a failure.

| Job | What it checks |
|---|---|
| `scan` | `check_repo.py`: secrets, private data and forbidden files, in the whole tree and in every version of every file of the branch, with the messages of its commits. Migrations that only add. Daily boards that are live and stay as they are |
| `automation` | The tests of the tools, on Windows, in a folder like the one from which [going live](GOING-LIVE.md#how-the-tool-updates-itself) tests them on the workstation |
| `unit` | `vitest`: logic, rules, server and parts |
| `boards` | Every board of the campaign and of the days: one solution, by logic, as strong as the plan says |
| `build` | Types of game and server, fonts, build, the bundle of the Worker. What the tools write must be in the commit |
| `browser` | The built game with the real server code, in Chromium and WebKit, on a phone and on a large screen |
| `design` | The gates of [AUDIT.md](AUDIT.md), in three languages |

A new commit of a pull request ends the run of the one before. Runs of `main` and `live` always go to their end.

**The packages of the actions** are named by commit, not by version, because a version can be moved to other code.

### What may not be public

`python tools/automation/check_repo.py` reads what git would add and names each problem with its file and line. `--range origin/main HEAD` reads the commits of a branch. It refuses:

- secrets: keys of GitHub, Cloudflare, Turnstile and others, passwords in code, and the values of the secrets that the workstation knows;
- e-mail addresses, IP addresses, paths of a computer, and hosts that are not public. Addresses that are made for examples may stand: `example.org`, `127.0.0.1`, `192.0.2.0/24` and the like;
- names of people, computers and other projects, from the list `private-words.txt`. The list itself is private, so it lies in the release folder of the workstation. Elsewhere, and in CI, this rule is left out;
- all of this also in the names of files and folders;
- folders and files that stay on a computer: `scratch/`, `node_modules/`, `dist/`, settings, databases, logs, archives, whatever `.gitignore` names, files over 2 MB, binary files that are no picture or font, and pictures with notes inside;
- commits with a real e-mail address. Use the noreply address of the GitHub account.

If it is wrong, correct the rule in a pull request. Do not go around it.

## Owner approval

[`owner-approval.yml`](../.github/workflows/owner-approval.yml) adds the second check that `main` asks for. For a pull request it runs `owner_only.py`, which looks for sensitive files and for changes of the tables:

| Files | Why |
|---|---|
| `worker/migrations/`, and code of the server that makes tables | The database cannot go back |
| `wrangler.jsonc`, `public/_headers` | Address, database and security of the site |
| `worker/src/library.ts`, `worker/src/session.ts` | Sign-in and sessions |
| `package.json`, `package-lock.json`, the settings of Vite, Vitest and Playwright, `tools/make-server-boards.ts`, `tools/make-fonts.mjs`, `src/sw/plugin.ts` | Code that every build runs on the workstation |
| `.github/`, `.claude/`, `tools/automation/`, `ops/`, `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.gitattributes`, scripts for Windows | The automation itself |

If it finds nothing, the check passes in seconds. Otherwise it writes a comment and waits for an approval.

- **Agents approve, not the owner.** `python tools/automation/issues.py approve <number>` approves with the GitHub login of the workstation. It refuses drafts, forks, other accounts, other base branches and pull requests with the label `needs-owner`, and it refuses all of them as long as GitHub would [show the owner's e-mail address](#settings) in the merge. The fixing agent approves a pull request that still waits after CI has passed. A new commit needs a new approval.
- **To stop a merge,** convert the pull request to a draft.
- **A migration that takes something away is refused,** and no approval changes that. Nothing may be dropped, renamed or deleted. `UPDATE` may only fill a new table or a column that the same file adds. A trigger may not stop a write, and a new column with `NOT NULL` needs a default.
- **A migration that is on `main` changes only when the database does not have it yet,** because it has refused it. Such a change needs an approval, and [going live](GOING-LIVE.md#when-the-database-refuses-a-migration) knows whether it is true. In all other cases add a new migration.
- **The rules come from `main`,** so a pull request cannot shorten the list for itself. The workflow file does come from the pull request. Look closely at one that changes `owner-approval.yml`.
- **The live folder is not held.** The check always passes on the branch `live`. [Going live](GOING-LIVE.md) asks for the approval all the same.
- **Limit:** the check does not stop a bad change. It writes down which changes are sensitive, and going live needs that record. Agents use the owner's login, so GitHub shows each approval as his.

## Issues that fix themselves

**File one** with `python tools/automation/issues.py new --title "…"` and the body on standard input, or open an "Agent task" on GitHub. The tool refuses private data, because the repository is public.

The fixing agent works only for the owner. Issues, comments and pull requests of other accounts are left alone, and the owner hears of a new issue once.

| Label | Meaning |
|---|---|
| `agent-fix` | Queued |
| `agent-working` | An agent works on it |
| `agent-pr` | Its pull request is open |
| `needs-owner` | Stopped; the comment and the notice say why |

- An issue of the owner without any of these labels is queued after two minutes, unless its title is a question or it has a label such as `question` or `wontfix`.
- The agent works in a clone of its own. It can read and edit there, but it cannot run commands or read other files. Its code runs first on GitHub's machines.
- Its change is checked before it is published: private data in files and names, forbidden files, tests that were deleted or switched off, files that only a tool may write, migrations of `main` that the issue does not name, and more than 40 files or 2,000 lines.
- If the only reason is a line that switches a test off, also with a condition in a new test, the agent gets its change back once and writes the test in another way. Then the whole check runs again. Any other reason stops the issue at once.
- **It never changes the rules that it works under:** `.github/`, `.claude/`, `ops/`, `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.gitattributes`, `owner_only.py` and `check_repo.py`. An issue can hold the words of a stranger, and a workflow runs on GitHub before anybody has looked at it. Such a change needs a pull request of somebody else.
- An issue gets up to 3 rounds, with repairs, and up to 5 USD a round. Where a change goes back to the agent, that round can cost twice as much.
- When the fix is live, the issue and the pull request get a note.

**Try a stopped issue again:** write in a comment what to do, and take the label `needs-owner` away.

## Pull requests that repair themselves

Each run of the fixing agent takes one step, in this order:

1. **A red `main` or `live`.** It repeats the failed jobs once. If CI fails again and nobody commits for 15 minutes, it corrects the cause in a pull request of its own. While `main` is red, everything else waits, because it would fail for the same reason.
2. **Open pull requests** of the owner's account into `main`, whoever has opened them:

   | State | What happens |
   |---|---|
   | CI failed | Repeats the failed jobs once, then commits a repair to the same branch |
   | Conflict with `main` | Merges `main` into the branch and resolves the conflict |
   | CI passed, but it waits for an approval, or is not set to merge | Approves it and lets it merge |
   | Boards of a day that CI refuses | Closes it and files an issue. Nobody repairs a board by hand |

3. **Queued issues.**

- A branch of another agent is left alone until 15 minutes have passed without a new commit. The fixing agent only adds commits. If the author pushes meanwhile, the repair is dropped.
- **Drafts are left alone.** Use one for work that is not ready.
- After 3 rounds a pull request gets the label `needs-owner` and the owner gets a notice. Take the label away for another 3 rounds.
- Every repair goes through the same two checks.

## Going live

[GOING-LIVE.md](GOING-LIVE.md) describes the rest: how a tested version of `main` is built, how the database is saved and changed, how the new version is checked on the real address, and how the one before comes back.

**What a player notices of a new version: nothing.** The browser fetches the new files in the background and uses them at the next start.

## Boards for every day

A scheduled agent makes the boards of half a month on the 1st and the 16th, and opens a pull request from a branch `daily/…`, which goes the same way as every other change. When an event was missed and fewer than eight days are left, the fixing agent makes them. [DAILY.md](DAILY.md) has the rules. **A day that is live never changes,** and CI refuses a branch that tries.

## Notices

A notice is a Windows notification from `Sudoku`. It stays on the screen until it is closed. One about an issue or a pull request has a button that opens it. The tools save each notice first, so one from a time without a signed-in user is shown after the next sign-in.

The owner gets a notice only when he can do something, or when a version did not work.

## Start with Windows

The tasks run while the owner is signed in. Once `ops\windows\start-with-windows.ps1` has run in a PowerShell of an administrator, the sync, the fixing agent and going live start with Windows and need nobody who is signed in. The script first proves the logins at GitHub and Cloudflare in a task of that kind, and undoes everything if one does not work.

Windows opens its store for passwords only for a signed-in user. So the script copies the GitHub login of `gh` to the user variable `SUDOKU_GH_TOKEN`. Only `git` and `gh` get it from these tools; the coding agent, the builds and the tests do not. The variable is not encrypted: a program that runs as the owner can read it. After `gh auth login` with a new login, run the script again. With `-Remove` the tasks need a sign-in again, and the variable is deleted, also when the tasks are gone already. `install-automation.ps1 -Remove` deletes it as well. The notices always need one, because they need a screen.

## Pause

| Pause | How | Go on |
|---|---|---|
| The sync of the live folder | Put a file `.automation-pause` into it, with the reason as its text | Delete the file. After 12 hours a notice reminds of it |
| Going live | `python tools\automation\go_live.py --mode off` | `--mode on` |
| The fixing agent | `Disable-ScheduledTask 'Sudoku - fixing agent'` in PowerShell | `Enable-ScheduledTask` |
| One pull request | Convert it to a draft | Mark it as ready |

## Settings

They belong to the automation, and the first start sets them. On GitHub:

- the ruleset `main: green CI only`: no deletion, no force push, and the checks `ci` and `owner-approval` of GitHub Actions;
- the environment `owner-approval`, with the owner as its reviewer;
- auto-merge, and the deletion of merged branches;
- squashing and merge commits are allowed, rebasing is not: it gives the commits new numbers, and going live would not find their approval;
- workflows that may only read by default, and protection against pushed secrets;
- in the owner's account, under Settings, Emails: **Keep my email addresses private** and **Block command line pushes that expose my email**. GitHub writes the merge commits, and without the first setting each of them shows his address, in public and for good. The first start, `issues.py approve` and the fixing agent ask GitHub, and do nothing as long as that is so.

In the live folder:

- `git config user.name` and `git config user.email` with the account and its noreply address. Every worktree takes them over. CI refuses a commit with a real address.
- `private-words.txt` in the release folder beside it: names of people, computers and other projects, one on each line.
