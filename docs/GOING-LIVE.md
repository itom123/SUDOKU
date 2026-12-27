# Going live

`tools/automation/go_live.py` takes the newest tested version of `main` to https://sudoku.a-v-a-n-t-g-a-r-d-e.com, checks it there, and brings the version before back when it does not work. A scheduled task on the workstation starts it every 2 minutes. Nobody deploys by hand.

```powershell
python tools\automation\go_live.py --status
python tools\automation\go_live.py --dry-run
```

`--dry-run` shows what the next run would do. With `--build` it builds as well, in a temporary folder. Neither changes anything.

## What a run does

1. **Choose.** The newest commit of `main` with a green `ci` that is newer than the live one, and has nothing in it that [waits for an approval](#what-waits-for-an-approval). A commit that changes nothing on the site, only documents, tests or tools, goes on record, and nothing is deployed.
2. **Ask Cloudflare** which version is live. This shows at once whether the login works.
3. **Build** that commit in a folder of its own: packages from the lock file, then `npm run build`, on the first eight processors and with low priority. The build gets no passwords or keys. `/release.json` names the commit and the time.
4. **Look at the build.** It must have its first page, its first script, a service worker that belongs to them, all fonts and all files that it names, the campaign, and the boards of today and tomorrow. A day without a file counts as in the game: it is played with the boards of an earlier one ([DAILY.md](DAILY.md)). It must not have source maps, private data, or the solution of a board anywhere but in `judge/`, which the server alone reads. Then wrangler rehearses the deploy without sending anything.
5. **Bring the database up to date,** if it lacks a migration. The database itself says so. It is copied first, and a copy counts only when it can be read back with all tables. A migration that fails ends the run, and nothing is deployed.
6. **Deploy** with `wrangler deploy`. The version carries the commit as its message.
7. **Check the real address** for up to 90 seconds, until three rounds in a row are good. Three rounds in a row with a clear fault, such as a server that answers 500, end the check at once: only the new version can have given such an answer. An old file is no clear fault, because the servers of Cloudflare do not all change at the same moment.

   | Asked | Good answer |
   |---|---|
   | `/release.json` | names this commit; it is never cached, and the service worker does not touch it |
   | `/` | 200, starts the script of this build, and has every header that `public/_headers` sets |
   | the first script, the campaign, the boards of the day | the same bytes as in the build |
   | `/judge/<today>.json`, the solutions of these boards | 404: nobody may have them |
   | `/api/me` | `{"player": null}` |
   | the same address with `http` | leads to `https` |

8. **Finish.** The issues and pull requests that came with the version get a note. The last three releases stay on the disk.

Players are not disturbed, so a run waits for nobody.

A run that is cut off after the deploy, for example by a restart of the PC, is finished by the next one: it checks the version that is live and goes back if it does not work.

## When a version does not work

**The version before comes back** with `wrangler rollback`, and the address is checked again. This also happens after a migration: migrations only add, so the old code runs with the new tables.

**The fixing agent gets an issue, and the owner gets one notice** that says who works on it. The issue names the two commits, what failed in the words of the tool, and the files that changed. The error text stays on the workstation, in `last-output.log`, because this repository is public. If an issue about the same part is open already, the new failure is added to it as a comment.

**The failed version is not tried again by itself.** Players would only see it once more. The next version goes live by itself when it

- changes one of the files in which the failed version differed from the live one, or
- brings a commit that names the issue (`#12`) and changes another file. The commits of the fixing agent always name it.

Every other version waits: it would fail in the same way. If the version was not at fault, `--mode on` tries it again. After a day without a cure there is one more notice.

**After three versions in a row that did not work** the issue waits for the owner, so that the agent does not go on without an end. A cure by somebody else goes live at once all the same.

**Trouble of this PC, of the network or of Cloudflare is no fault of a version.** Examples are a full disk, a server that does not answer, or a new version that the servers of Cloudflare do not hand out within 90 seconds. The version before stays or comes back, and the same version is tried again after 10 minutes. The wait doubles each time, up to an hour. The third time in a row raises a notice.

**A hard reset of the PC** can spoil what was written right before it. The tool makes these things again by itself: its copy of `main`, when git cannot read it any more, and the packages, when a build ends with an error or wrangler does not start. Only a build with packages that were just fetched blames a version. Of `state.json` and `config.json` there is a copy beside each. When both are gone, the tool says so at once and changes nothing, until `--first-start --yes` has taken over what is live.

**If going back does not succeed,** the owner gets a notice at once, and every run tries again.

**The login at Cloudflare** is the one of `npx wrangler login` in the user's profile, or a user variable `CLOUDFLARE_API_TOKEN` if there is one. When it ends, a notice says so, nothing new goes live, and no version is blamed. When it ends while a version is out that does not work, the notice says that too, because only the login can bring the version before back. The tool asks once a day, so that this shows before the login is needed.

### When the database refuses a migration

CI runs a migration on empty tables. The real ones hold rows, and there it can fail: a unique index, for example, when two rows are the same. Then nothing of it is in the database, the version before stays live, and **every newer version has to apply this migration first.** A new migration does not help, because it comes after the refused one.

So correct the refused file itself in a pull request, or delete it. This is the one case in which a migration of `main` may change. CI lets it through, and it needs the usual approval. The issue of the tool names the file, and with it the fixing agent may correct it.

**A migration that the database has already must stay as it is.** The database takes each one once, so a change would never arrive there. The tool knows which ones it has, also when the version that brought one did not stay. It holds such a version and gives the fixing agent an issue with the old text of the file, to put it back.

## What waits for an approval

A change of these files needs the approval that [owner-approval](AUTOMATION.md#owner-approval) asks for. Agents give it with `issues.py approve`. The tool looks it up on GitHub for every commit behind the change:

- `worker/migrations/`, and code of the server that makes tables
- `public/_headers`, `worker/src/library.ts`, `worker/src/session.ts`
- `package.json`, `package-lock.json`, `vite.config.ts`, and the other files that a build runs on the workstation
- `wrangler.jsonc`

It does not matter whether the pull request was squashed or merged with all its commits, or whether the sync has joined it with an edit of the live folder. A merge counts as a change of its own only when it holds something that is in neither of its two sides.

A green check `owner-approval` is not enough: it is also green when nothing was held. GitHub must have on record that the owner's account approved that very commit.

These have no such record, or need more than that. They wait until somebody at the PC has looked at them:

- a change that came from the live folder and not from a pull request;
- a `wrangler.jsonc` that names another Worker, address, database or library. Without this rule a wrong name could take over another Worker of the same account, or send the passwords of players elsewhere;
- a migration that takes something away, or [one that was changed after the database had it](#when-the-database-refuses-a-migration).

```powershell
python tools\automation\go_live.py --approve
```

Until then there is one notice, and an older version without the change can still go live.

## Where things are

In `sudoku-release`, the folder beside the live folder. It is private: `backups/` holds the data of the players.

| Path | Contents |
|---|---|
| `releases/<commit>/` | The files of a commit, with its build in `dist/` |
| `modules/` | Packages, one folder for each lock file |
| `repo.git/` | An own copy of `main`, so that going live does not depend on the live folder |
| `backups/` | The last ten copies of the database, each from right before a migration |
| `state.json`, `config.json` | Mode, live version, last result; Worker, address, database and account. Each with a copy, `state.copy.json` and `config.copy.json` |
| `automation.log`, `last-output.log` | What all tools did; everything that the last failed program wrote |
| `tools/`, `versions/`, `guard/`, `tool.json` | The tool from the installation, newer versions of it, the guard, and which one is in use |

The tool never brings old data back. By hand there are two ways: the whole database goes to an earlier minute with `npx wrangler d1 time-travel restore` ([worker/README.md](../worker/README.md) says what the players notice), or a copy is read into a new, empty database with `npx wrangler d1 execute <name> --remote --file <copy>`.

## How the tool updates itself

The scheduled task starts `guard/tool_guard.py`, and the guard starts the tool. When a version with a newer tool is live, the guard:

1. runs the tests of the new tool on this PC, then starts it for a dry run;
2. starts it for one real run. If that is good, the new tool stays in use;
3. goes back to the old tool if one of these steps fails, and tries the new one again only when the old one has worked. If the new one fails twice while the old one works, it is refused: the old one stays, the fixing agent gets an issue, and the owner gets a notice.

If the old tool fails as well, the cause is the PC, for example no network, or a test that cannot pass there. Then nothing is refused. The guard tries again after 10 minutes, and each pause is twice as long as the one before, up to a day, because nothing goes live during the tests. The third time raises a notice with the names of the tests. A newer tool does not wait.

A tool that was good and then has five errors in a row is compared with the one before in the same way.

CI runs these tests in a folder of the same kind, so that a test which only fails there is found before the merge: `python tools/automation/run_tests.py --in-release` does it here.

The guard, the installer and the scheduled tasks do not update themselves. When one of them changes, a notice asks to run the installer again.

A newer tool is used only when its version is live. If the tool itself is wrong and blames a good version, its correction cannot get there. Then run the installer: it takes the tool of the newest tested commit, live or not. After that `--mode on` tries the version again.

## First start

Once, before the tasks are installed. The first command only looks, and names everything that is in the way. The second one builds, brings the database up to date, deploys, and checks for up to 15 minutes, because a new address needs its certificate.

```powershell
python tools\automation\go_live.py --first-start
python tools\automation\go_live.py --first-start --yes
```

It wants a real `database_id` in `wrangler.jsonc`, a login at Cloudflare with the right account, the zone of the address at Cloudflare, nothing else at this address, and a GitHub account that [hides its e-mail address](AUTOMATION.md#settings). wrangler would take an address away from another service without a question, so this is looked at first.

Then install the tasks. This needs no administrator, and can be repeated at any time:

```powershell
powershell -ExecutionPolicy Bypass -File ops\windows\install-automation.ps1 -WhatIf
powershell -ExecutionPolicy Bypass -File ops\windows\install-automation.ps1
```

`-WhatIf` prints what would happen and changes nothing. `-Remove` takes the tasks away, and the copy of the GitHub login that start-with-windows.ps1 has made. Going live begins with dry runs. Look at one with `--status`, then switch it on:

```powershell
python tools\automation\go_live.py --mode on
```

[start-with-windows.ps1](AUTOMATION.md#start-with-windows) lets the tasks run without a signed-in user. It first proves both logins in a task of that kind, and undoes everything if one does not work.

## By hand

| Command | What it does |
|---|---|
| `--mode off`, `dry-run`, `on` | From the next run on. `on` also gives a failed version a new try at once |
| `--rollback` | One version back, now. It stays until a newer version is tested, or until `--approve` |
| `--approve` | Lets everything through that is held |

## Results

| Result | Meaning |
|---|---|
| `Current` | The newest tested version is live |
| `Took … live` | Went live and passed its check |
| `Took … over` | Tested, and nothing on the site is different |
| `HELD`, `HELD BACK` | Waits for an approval or for a migration to be put back; was taken back by hand |
| `WAITING` | Trouble that is not the fault of the version; the next try is planned |
| `FAILED` | Did not work; the version before is live, and the next one that can be better goes live by itself |
| `BROKEN` | Did not work, and going back has not succeeded yet |
| `REVIEW` | The history of `main` was rewritten, somebody else has deployed, or `state.json` is lost |
| `OFFLINE`, `ERROR`, `PAUSED` | The run itself could not do its work. The next one tries again |

Three times `REVIEW`, or 15 times `ERROR`, `BROKEN` or `PAUSED` in a row raise a notice.

## Limits

- The check asks for files and one answer of the server. It does not open the page in a browser, and it does not sign in. CI does both, with a library of its own.
- Players can get a version that does not work for some ten seconds, and for up to 90 when the fault is not clear at once.
- While the database is copied, right before a migration, it answers nobody for some seconds. The game goes on without it and sends its results later.
- Nothing here watches the site after a version was accepted.
- The workstation must be on. Otherwise nothing new goes live, and the site goes on as it is.
