"""Tests of the sync, and the made-up world that the tests of the fixing agent use too: a bare repository as origin, the live folder,
a second clone, and a small GitHub in memory. Nothing here touches the network, the real folders, the registry or the scheduler."""
import atexit
import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base

HERE = Path(__file__).resolve().parent
LIVE, MAIN = base.LIVE_BRANCH, base.MAIN_BRANCH
PNG = b"\x89PNG\r\n\x1a\n\0\0"
# Put together here, because the check of the repository reads this file too.
TOKEN = "gh" + "p_" + "a1" * 18
MAIL = "someone" + "@" + "somewhere.org"
ADDRESS = ".".join(("100", "67", "1", "2"))
GIT_ENV = {
    **{name: value for name, value in base.BASE_ENV.items() if name != "GIT_LITERAL_PATHSPECS"},
    "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
}


def run_git(cwd, *args, stdin=None, code=0, **env):
    done = subprocess.run(["git", *args], cwd=cwd, env={**GIT_ENV, **env}, input=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if done.returncode != code:
        raise AssertionError("git %s: %s" % (" ".join(args), done.stderr.decode("utf-8", "replace")))
    return done.stdout.decode("utf-8", "replace").strip()


class GitHub:
    """Called like the program gh, it answers like it. CI runs when a test says so: a commit fails when a file holds the word "broken"."""

    def __init__(self, origin, clock):
        self.origin, self.clock = origin, clock
        self.login, self.trouble = base.GITHUB_LOGIN, None
        self.issues, self.pulls, self.runs = {}, {}, {}
        self.labels = {"bug", "documentation", "duplicate", "enhancement", "invalid", "question", "wontfix"}
        self.checks, self.flaky, self.approvals = {}, set(), []
        self.calls, self.address = [], "1+name" + "@users.noreply.github.com"
        self.last, self.bad_word = 0, "broken"

    # ----- What people do on GitHub

    def number(self):
        self.last += 1
        return self.last

    def stamp(self):
        return datetime.fromtimestamp(self.clock(), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def open_issue(self, title="Search fails", body="It fails on empty input, every time.", author=base.GITHUB_LOGIN, labels=()):
        number = self.number()
        self.issues[number] = {
            "number": number, "title": title, "body": body, "author": {"login": author}, "labels": set(labels), "createdAt": self.stamp(),
            "state": "OPEN", "stateReason": "", "comments": [],
        }
        return number

    def open_pull(self, branch, title="A change", body="", author=base.GITHUB_LOGIN, **changes):
        number = self.number()
        self.pulls[number] = {
            "number": number, "title": title, "body": body, "headRefName": branch, "baseRefName": MAIN, "author": {"login": author},
            "labels": set(), "comments": [], "isCrossRepository": False, "isDraft": False, "state": "OPEN", "autoMergeRequest": None,
            "merged_at": None, "merge_commit_sha": None, "headRefOid": changes.get("headRefOid") or self.git("rev-parse", branch), **changes,
        }
        return number

    def open_from_a_fork(self, branch, title="A change", body=""):
        """A stranger names the branch of his fork as he likes. Its commits are not among the branches here."""
        return self.open_pull(branch, title, body, "stranger", isCrossRepository=True, headRefOid=self.git("rev-parse", MAIN))

    def comment(self, number, text, author=base.GITHUB_LOGIN):
        (self.issues.get(number) or self.pulls[number])["comments"].append({"author": {"login": author}, "body": text})

    def reopen(self, number):
        self.issues[number].update(state="OPEN", stateReason="REOPENED")

    def said(self, number):
        return [comment["body"] for comment in (self.issues.get(number) or self.pulls[number])["comments"]]

    # ----- What GitHub does by itself

    def git(self, *args, **more):
        return run_git(self.origin, *args, **more)

    def branches(self):
        return self.git("for-each-ref", "--format=%(refname:short)", "refs/heads").split()

    def head(self, pull):
        return self.git("rev-parse", pull["headRefName"]) if pull["state"] == "OPEN" and not pull["isCrossRepository"] else pull["headRefOid"]

    def open_ones(self):
        return [pull for pull in self.pulls.values() if pull["state"] == "OPEN"]

    def mergeable(self, pull):
        done = subprocess.run(["git", "merge-tree", "--write-tree", MAIN, self.head(pull)], cwd=self.origin, env=GIT_ENV, stdout=subprocess.PIPE)
        return "MERGEABLE" if done.returncode == 0 else "CONFLICTING"

    def changed(self, sha):
        return self.git("diff", "--name-only", "%s...%s" % (MAIN, sha)).split()

    def finish_ci(self):
        """Every waiting run ends, and GitHub merges what is set to merge and may be merged."""
        heads = {self.head(pull) for pull in self.open_ones()}
        for sha in heads | {self.git("rev-parse", name) for name in (MAIN, LIVE) if name in self.branches()}:
            if self.checks.get((sha, "ci"), "pending") == "pending":
                bad = subprocess.run(["git", "grep", "-q", self.bad_word, sha], cwd=self.origin, env=GIT_ENV).returncode == 0
                self.checks[sha, "ci"] = "failure" if bad or sha in self.flaky else "success"
                self.flaky.discard(sha)
                self.runs[len(self.runs) + 1] = {"sha": sha, "path": ".github/workflows/ci.yml", "state": self.checks[sha, "ci"]}
            if (sha, "owner-approval") not in self.checks:
                held = sha in heads and any(path.startswith(("tools/automation/", "worker/migrations/", "package")) for path in self.changed(sha))
                self.checks[sha, "owner-approval"] = "waiting" if held else "success"
                if held:
                    self.runs[len(self.runs) + 1] = {"sha": sha, "path": ".github/workflows/owner-approval.yml", "state": "waiting"}
        self.merge_what_may()

    def merge_what_may(self):
        for pull in self.open_ones():
            sha = self.head(pull)
            green = all(self.checks.get((sha, name)) == "success" for name in ("ci", "owner-approval"))
            if pull["autoMergeRequest"] and green and self.mergeable(pull) == "MERGEABLE":
                self.merge(pull)

    def merge(self, pull):
        sha, main = self.head(pull), self.git("rev-parse", MAIN)
        tree = self.git("merge-tree", "--write-tree", main, sha)
        parents = ["-p", main] + (["-p", sha] if pull["autoMergeRequest"] == "--merge" else [])
        commit = self.git(
            "commit-tree", tree, *parents, "-m", "%s (#%d)" % (pull["title"], pull["number"]),
            GIT_COMMITTER_NAME="GitHub", GIT_COMMITTER_EMAIL="noreply" + "@github.com")
        self.git("update-ref", "refs/heads/" + MAIN, commit)
        pull.update(state="MERGED", merged_at=self.stamp(), merge_commit_sha=commit, headRefOid=sha)
        self.git("update-ref", "-d", "refs/heads/" + pull["headRefName"])
        for number in self.closes(pull):
            self.issues[number].update(state="CLOSED", stateReason="COMPLETED")

    def closes(self, pull):
        return [int(n) for n in re.findall(r"(?i)\bfixes #(\d+)", pull["body"]) if int(n) in self.issues]

    # ----- The program gh

    def __call__(self, *args, stdin=None, timeout=60):
        self.calls.append(args)
        if self.trouble:
            raise self.trouble
        words = list(args)
        if words[0] == "api":
            return self.api(words[1:], stdin)
        kind, act = words[:2]
        about = words[2] if len(words) > 2 and not words[2].startswith("-") else None
        number = int(about) if about and about.isdigit() else about
        options: dict[str, list] = {}
        rest = words[3 if about else 2:]
        while rest:
            name = rest.pop(0)
            options.setdefault(name, []).append(rest.pop(0) if rest and not rest[0].startswith("--") and name not in ("--auto", "--failed", "--delete-branch") else True)
        assert options["-R"] == [base.REPO_SLUG], args
        body = stdin if options.get("--body-file") == ["-"] else None
        fields = options.get("--json", [""])[0].split(",")
        return getattr(self, "%s_%s" % (kind, act))(number, options, body, fields) or ""

    def called(self, *start):
        return [call for call in self.calls if call[:len(start)] == start]

    def show(self, row, fields):
        ready = dict(row)
        if "headRefName" in row:
            sha = self.head(row)
            ready.update(headRefOid=sha, mergeable=self.mergeable(row) if row["state"] == "OPEN" else "UNKNOWN")
            ready["closingIssuesReferences"] = [
                {"number": n, "url": "https://github.com/%s/issues/%d" % (base.REPO_SLUG, n)} for n in self.closes(row)]
        ready["labels"] = [{"name": name} for name in sorted(row["labels"])]
        ready["mergedAt"] = row.get("merged_at")
        return {field: ready[field] for field in fields}

    def label_list(self, _, options, body, fields):
        return json.dumps([{"name": name} for name in sorted(self.labels)])

    def label_create(self, name, options, body, fields):
        assert options["--color"] and options["--description"]
        self.labels.add(name)

    def listed(self, rows, options, fields):
        """The newest ones first, and no more than were asked for."""
        chosen = [row for row in rows.values() if options["--state"] == ["all"] or row["state"] == "OPEN"]
        for name, field in (("--author", lambda row: row["author"]["login"]), ("--head", lambda row: row["headRefName"])):
            chosen = [row for row in chosen if name not in options or field(row) == options[name][0]]
        return json.dumps([self.show(row, fields) for row in chosen[::-1][:int(options.get("--limit", [30])[0])]])

    def issue_list(self, _, options, body, fields):
        return self.listed(self.issues, options, fields)

    def issue_view(self, number, options, body, fields):
        return json.dumps(self.show(self.issues[number], fields))

    def issue_create(self, _, options, body, fields):
        self.known(options["--label"])
        number = self.open_issue(options["--title"][0], body, labels=options["--label"])
        return "https://github.com/%s/issues/%d" % (base.REPO_SLUG, number)

    def known(self, names):
        for name in names:
            if name not in self.labels:
                raise RuntimeError("gh issue failed (exit 1): '%s' not found" % name)

    def issue_edit(self, number, options, body, fields, rows=None):
        row = (rows or self.issues)[number]
        self.known(options.get("--add-label", []) + options.get("--remove-label", []))
        row["labels"] = (row["labels"] | set(options.get("--add-label", []))) - set(options.get("--remove-label", []))

    def issue_comment(self, number, options, body, fields):
        self.comment(number, body)

    def issue_close(self, number, options, body, fields):
        self.comment(number, options["--comment"][0])
        self.issues[number].update(state="CLOSED", stateReason="COMPLETED")

    def pr_list(self, _, options, body, fields):
        return self.listed(self.pulls, options, fields)

    def pr_view(self, number, options, body, fields):
        return json.dumps(self.show(self.pulls[number], fields))

    def pr_create(self, _, options, body, fields):
        number = self.open_pull(options["--head"][0], options["--title"][0], body)
        return "https://github.com/%s/pull/%d" % (base.REPO_SLUG, number)

    def pr_edit(self, number, options, body, fields):
        self.issue_edit(number, options, body, fields, self.pulls)

    pr_comment = issue_comment

    def pr_merge(self, number, options, body, fields):
        pull = self.pulls[number]
        assert options["--match-head-commit"] == [self.head(pull)]
        pull["autoMergeRequest"] = "--merge" if "--merge" in options else "--squash"
        self.merge_what_may()

    def pr_close(self, number, options, body, fields):
        pull = self.pulls[number]
        self.comment(number, options["--comment"][0])
        pull.update(state="CLOSED", headRefOid=self.head(pull))
        self.git("update-ref", "-d", "refs/heads/" + pull["headRefName"])

    def run_list(self, _, options, body, fields):
        name = "/" + options["--workflow"][0]
        rows = [(number, run) for number, run in self.runs.items() if run["sha"] == options["--commit"][0] and run["path"].endswith(name)]
        done = {"pending": ("in_progress", "")}
        return json.dumps([
            dict(zip(("databaseId", "status", "conclusion"), (number, *done.get(run["state"], ("completed", run["state"]))))) for number, run in reversed(rows)])

    def run_rerun(self, number, options, body, fields):
        run = self.runs[number]
        if run["path"].endswith("/ci.yml"):
            run["state"] = self.checks[run["sha"], "ci"] = "pending"
        else:
            run["state"] = self.checks[run["sha"], "owner-approval"] = "success"

    def run_view(self, number, options, body, fields):
        return "\n".join((
            "unit (0)\tRun npm test\t2026-12-27T05:00:00.1Z  FAIL  tests/game/app.spec.ts > it works",
            "unit (0)\tRun npm test\t2026-12-27T05:00:00.2Z AssertionError: expected 'broken' to be 'whole'", "ci\tRun test\t2026-12-27T05:00:01.1Z noise"))

    def api(self, words, stdin):
        jq = words[words.index("--jq") + 1] if "--jq" in words else ""
        if words[:2] == ["-X", "POST"]:
            run = self.runs[int(re.search(r"/runs/(\d+)/pending_deployments", words[2])[1])]
            self.approvals.append(json.loads(stdin))
            run["state"] = "success"
            self.checks[run["sha"], "owner-approval"] = "success"
            return "[]"
        path = words[0]
        if path == "user":
            return self.login
        if path == "graphql":
            assert "viewerDefaultCommitEmail viewerPossibleCommitEmails" in words[words.index("-f") + 1] and "endswith(" in jq
            return json.dumps(self.address.endswith("@users.noreply.github.com"))
        path = path.removeprefix("repos/%s/" % base.REPO_SLUG)
        found = re.fullmatch(r"git/trees/(\w+)\?recursive=1", path)
        if found:
            return run_git(self.origin, "ls-tree", "-r", "--name-only", found[1])
        found = re.fullmatch(r"commits/(\w+)/check-runs\?check_name=([\w-]+)&per_page=50", path)
        if found:
            state = self.checks.get(found.groups())
            waits = state in ("pending", "waiting")
            row = {"app": {"slug": "github-actions"}, "status": "in_progress" if waits else "completed", "conclusion": None if waits else state}
            return json.dumps({"check_runs": [row] if state else []})
        found = re.fullmatch(r"actions/runs\?head_sha=(\w+)&status=waiting", path)
        if found:
            rows = [{"id": n, "path": run["path"]} for n, run in self.runs.items() if run["sha"] == found[1] and run["state"] == "waiting"]
            return json.dumps({"workflow_runs": rows})
        if re.fullmatch(r"actions/runs/\d+/pending_deployments", path):
            return json.dumps([{"environment": {"id": 3, "name": "owner-approval"}, "current_user_can_approve": True}])
        found = re.fullmatch(r"commits/(\w+)/pulls", path)
        if found:
            return json.dumps([
                {"number": p["number"], "merged_at": p["merged_at"], "merge_commit_sha": p["merge_commit_sha"], "base": {"ref": p["baseRefName"]}}
                for p in self.pulls.values() if p["merge_commit_sha"] and self.contains(p["merge_commit_sha"], found[1])])
        found = re.fullmatch(r"compare/(\w+)\.\.\.(\w+)", path) or re.fullmatch(r"commits\?sha=()(\w+)&per_page=100", path)
        if found and "committer.name" in jq:
            span = [found[2]] + (["^" + found[1]] if found[1] else [])
            return json.dumps([dict(zip(("sha", "by"), row.split(" ", 1))) for row in self.git("log", "--format=%H %cn", *span).splitlines()])
        found = re.fullmatch(r"commits/([\w/.-]+)", path)
        if found and jq == ".sha":
            if found[1] not in self.branches():
                raise RuntimeError("gh api failed (exit 1): gh: No commit found for SHA: %s (HTTP 422)" % found[1])
            return self.git("rev-parse", found[1])
        raise AssertionError("the made-up GitHub does not know: %s" % (words,))

    def contains(self, older, newer):
        return subprocess.run(["git", "merge-base", "--is-ancestor", older, newer], cwd=self.origin, env=GIT_ENV).returncode == 0


FILES = {
    ".gitattributes": "* text=auto eol=lf\n", ".gitignore": "scratch/\nnode_modules/\n",
    "src/app.ts": "one\ntwo\nthree\nfour\nfive\nsix\n", "src/old.ts": "old\n", "tests/app.spec.ts": "it('works', () => {})\n",
    "worker/migrations/0001_start.sql": "CREATE TABLE players (id INTEGER);\n",
}
_template: list[Path] = []


def template():
    """The start of every test: main and live on the same commit in origin.git, live/ and other/. Made once, then copied."""
    if not _template:
        place = tempfile.TemporaryDirectory(prefix="sudoku-template-", ignore_cleanup_errors=True)
        atexit.register(place.cleanup)  # Unlike rmtree it also removes what git has marked as read only.
        folder = Path(place.name)
        run_git(folder, "init", "-q", "--bare", "-b", MAIN, "origin.git")
        run_git(folder, "clone", "-q", (folder / "origin.git").as_posix(), "live")
        run_git(folder / "live", "switch", "-q", "-c", MAIN)
        for name, text in FILES.items():
            path = folder / "live" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(text.encode())
        run_git(folder / "live", "add", "-A")
        run_git(folder / "live", "commit", "-q", "-m", "The start")
        run_git(folder / "live", "switch", "-q", "-c", LIVE)
        run_git(folder / "live", "push", "-q", "origin", MAIN, LIVE)
        run_git(folder, "clone", "-q", (folder / "origin.git").as_posix(), "other")
        for name in ("live", "other"):
            run_git(folder / name, "remote", "set-url", "origin", (folder / "origin.git").as_posix())
        _template.append(folder)
    return _template[0]


class World(unittest.TestCase):
    """No tests of its own."""

    def setUp(self):
        start = template()
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="sudoku-test-", ignore_cleanup_errors=True))).resolve() / "w"
        shutil.copytree(start, self.root)
        self.origin, self.live, self.other = (self.root / name for name in ("origin.git", "live", "other"))
        for folder in (self.live, self.other):
            config = folder / ".git" / "config"
            config.write_text(config.read_text(encoding="utf-8").replace(start.as_posix(), self.root.as_posix()), encoding="utf-8")
        self.now = time.time()
        self.github = GitHub(self.origin, lambda: self.now)
        self.sleeps = []
        for name, value in {
            "ROOT": self.live, "HOME": self.root / "home", "WORK": self.root / "work", "ORIGIN_URL": self.origin.as_posix(),
            "BASE_ENV": {**base.BASE_ENV, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"},
            "gh": self.github, "user_variables": lambda: {},
        }.items():
            self.enterContext(patch.object(base, name, value))
        self.enterContext(patch.dict(os.environ, {base.TOKEN_NAME: "made-up-login"}))
        self.enterContext(patch.object(base.time, "sleep", side_effect=self.sleeps.append))
        self.enterContext(patch.object(base.time, "time", side_effect=lambda: self.now))

    def g(self, cwd, *args):
        return run_git(cwd, *args)

    def write(self, name, text, folder=None):
        path = (folder or self.live) / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text if isinstance(text, bytes) else text.encode())

    def read(self, name):
        return (self.live / name).read_bytes().decode()

    def at(self, branch, name):
        return run_git(self.origin, "show", "%s:%s" % (branch, name))

    def tip(self, branch):
        return run_git(self.origin, "rev-parse", "refs/heads/" + branch)

    def push(self, branch, files, start=MAIN, message="Work"):
        """A commit from somewhere else."""
        self.g(self.other, "fetch", "-q", "origin")
        self.g(self.other, "checkout", "-q", "--force", "-B", "work", "origin/" + start if start in self.github.branches() else start)
        for name, text in files.items():
            if text is None:
                (self.other / name).unlink()
            else:
                self.write(name, text, self.other)
        self.g(self.other, "add", "-A")
        self.g(self.other, "commit", "-q", "-m", message)
        self.g(self.other, "push", "-q", "origin", "HEAD:refs/heads/" + branch)
        return self.g(self.other, "rev-parse", "HEAD")

    def judge(self, sha, state="success"):
        self.github.checks.update({(sha, "ci"): state, (sha, "owner-approval"): "success"})
        return sha

    def notices(self):
        rows = [json.loads(path.read_text(encoding="utf-8")) for path in base.notices_path().glob("*.json")]
        return sorted(row["text"] for row in rows)

    def log(self):
        return base.log_path().read_text(encoding="utf-8") if base.log_path().exists() else ""


class SyncTests(World):
    def setUp(self):
        super().setUp()
        self.judge(self.tip(MAIN))

    def head(self):
        return self.g(self.live, "rev-parse", "HEAD")

    def runs(self, count=1):
        """The tool as the task starts it. Its last word."""
        for _ in range(count):
            with contextlib.redirect_stdout(io.StringIO()) as said:
                base.main([])
        return said.getvalue().strip()

    # ----- From the live folder to main

    def test_edits_reach_the_live_branch_and_main_only_after_green_ci(self):
        start = self.tip(MAIN)
        self.write("src/app.ts", "changed\n")
        (self.live / "src/old.ts").unlink()
        self.assertIn("Committed", self.runs())
        self.assertEqual((self.tip(LIVE), self.tip(MAIN)), (self.head(), start))
        self.judge(self.head(), "failure")
        self.assertIn("REVIEW: CI failed on live commit", self.runs())
        self.assertEqual(self.tip(MAIN), start)
        self.judge(self.head())
        self.assertIn("Promoted", self.runs())
        self.assertEqual(self.tip(MAIN), self.head())
        self.assertEqual(self.runs(), "Current")
        self.assertEqual(self.sleeps, [base.QUIET_SECONDS])

    def test_a_green_commit_goes_to_main_while_a_newer_one_waits(self):
        self.write("src/app.ts", "first\n")
        self.runs()
        first = self.judge(self.head())
        self.write("src/app.ts", "second\n")
        self.runs()
        self.assertNotEqual(self.head(), first)
        self.assertEqual(self.tip(MAIN), first)

    def test_main_needs_the_second_check_too(self):
        self.write("src/app.ts", "changed\n")
        self.runs()
        self.judge(self.head())
        self.github.checks[self.head(), "owner-approval"] = "pending"
        self.assertIn("waits for the check owner-approval", self.runs())
        self.assertNotEqual(self.tip(MAIN), self.head())

    def test_no_result_of_ci_is_reported_after_an_hour(self):
        self.write("src/app.ts", "changed\n")
        self.assertNotIn("REVIEW", self.runs())
        self.now += base.CI_OVERDUE_SECONDS + 60
        self.assertIn("REVIEW: no CI result", self.runs())

    def test_the_commits_show_no_real_address(self):
        self.write("src/app.ts", "changed\n")
        self.runs()
        for who in ("%an <%ae>", "%cn <%ce>"):
            self.assertRegex(self.g(self.origin, "log", "-1", "--format=" + who, LIVE), r"^itom123 <\d+\+itom123@users\.noreply\.github\.com>$")

    # ----- From main into the live folder

    def test_a_merged_pull_request_arrives_in_the_live_folder(self):
        sha = self.judge(self.push(MAIN, {"src/fix.ts": "fixed\n"}))
        self.assertIn("Merged main", self.runs())
        self.assertEqual((self.head(), self.tip(LIVE), self.read("src/fix.ts")), (sha, sha, "fixed\n"))

    def test_main_must_be_green_before_the_live_folder_takes_it(self):
        before = self.head()
        sha = self.push(MAIN, {"src/fix.ts": "fixed\n"})
        self.assertIn("WAITING: main", self.runs())
        self.now += base.CI_OVERDUE_SECONDS + 60
        self.assertIn("REVIEW: main", self.runs())
        self.judge(sha, "failure")
        self.assertIn("CI failed on main", self.runs())
        self.assertEqual(self.head(), before)

    def test_a_merged_pull_request_and_newer_live_edits_come_together(self):
        sha = self.judge(self.push(MAIN, {"src/app.ts": "ONE\ntwo\nthree\nfour\nfive\nsix\n"}))
        self.write("src/app.ts", "one\ntwo\nthree\nfour\nfive\nSIX\n")
        self.assertNotIn("REVIEW", self.runs())
        self.assertEqual(self.read("src/app.ts"), "ONE\ntwo\nthree\nfour\nfive\nSIX\n")
        self.assertTrue(base.is_ancestor(sha, self.head()))
        self.assertEqual(self.g(self.live, "status", "--porcelain"), "")
        self.judge(self.head())
        self.runs()
        self.assertEqual(self.tip(MAIN), self.head())

    def test_a_conflict_keeps_the_live_file_and_both_histories(self):
        sha = self.judge(self.push(MAIN, {"src/app.ts": "theirs\n"}))
        self.write("src/app.ts", "mine\n")
        self.assertIn("conflicts with live edits in src/app.ts. " + base.WAY_OUT, self.runs())
        self.assertEqual(self.read("src/app.ts"), "mine\n")
        self.assertEqual((self.tip(MAIN), self.tip(LIVE)), (sha, self.head()))

    def test_the_way_out_that_the_notices_name_is_there(self):
        document, section = re.fullmatch(r'The way out: ([\w/.-]+), "(.+)"', base.WAY_OUT).groups()
        self.assertTrue("\n### %s\n" % section in (HERE.parents[1] / document).read_text(encoding="utf-8"), section)

    def test_an_edit_that_is_not_saved_yet_is_never_overwritten(self):
        before = self.head()
        self.judge(self.push(MAIN, {"src/app.ts": "theirs\n"}))
        self.write("src/app.ts", "half finished\n")
        with patch.object(base, "checkpoint", side_effect=base.Pause("editing")):
            self.assertIn("waits for uncommitted live edits", self.runs())
        self.assertEqual((self.read("src/app.ts"), self.head()), ("half finished\n", before))

    def test_a_deleted_live_branch_comes_back(self):
        self.g(self.origin, "update-ref", "-d", "refs/heads/" + LIVE)
        self.write("src/app.ts", "changed\n")
        self.assertIn("Committed", self.runs())
        self.assertEqual(self.tip(LIVE), self.head())

    def test_unknown_commits_on_the_live_branch_are_kept(self):
        stray = self.push(LIVE, {"src/stray.ts": "stray\n"}, LIVE)
        self.write("src/app.ts", "changed\n")
        self.assertIn("preserved at refs/heads/autosync-backup/", self.runs())
        self.assertEqual(self.tip(LIVE), self.head())
        self.assertIn(stray, self.g(self.origin, "for-each-ref", "--format=%(objectname)", "refs/heads/autosync-backup"))

    def test_the_local_main_follows_unless_somebody_works_on_it(self):
        old = self.g(self.live, "rev-parse", MAIN)
        new = self.judge(self.push(MAIN, {"src/fix.ts": "fixed\n"}))
        self.g(self.live, "worktree", "add", "-q", str(self.root / "somebody"), MAIN)
        self.runs()
        self.assertEqual(self.g(self.live, "rev-parse", MAIN), old)
        self.g(self.live, "worktree", "remove", str(self.root / "somebody"))
        self.runs()
        self.assertEqual(self.g(self.live, "rev-parse", MAIN), new)

    # ----- What is not committed

    def test_a_file_that_changes_in_the_quiet_minute_is_not_committed(self):
        before = self.head()
        self.write("src/app.ts", "draft 1\n")
        with patch.object(base.time, "sleep", side_effect=lambda _: self.write("src/app.ts", "draft 2\n")):
            self.assertIn("still being edited", self.runs())
        self.assertEqual(self.head(), before)

    def test_refused_new_files_are_left_out_and_the_rest_goes_on(self):
        sha = self.judge(self.push(MAIN, {"src/fix.ts": "fixed\n"}))
        self.write("src/app.ts", "changed\n")
        self.write("src/config.ts", "const a = 1\nconst token = '%s'\n" % TOKEN)
        self.write("prod.env", "A=1\n")
        self.write("copy.sql", "INSERT INTO players VALUES (1);\n")
        self.write("board", b"SQLite format 3\0")
        self.write("docs/notes.md", "The server is %s.\n" % ADDRESS)
        subprocess.run(["git", "init", "-q", str(self.live / "inner")], env=GIT_ENV, check=True)
        self.write("inner/a.ts", "x\n")
        self.g(self.live / "inner", "add", "-A")
        self.g(self.live / "inner", "commit", "-q", "-m", "inner")
        said = self.runs()
        for text in (
            "src/config.ts (github-token, line 2)", "prod.env (settings with secrets)", "copy.sql (SQL outside worker/migrations/",
            "board (binary content that is not an image or font)", "docs/notes.md (IP address, line 1)", "inner (another git repository)",
        ):
            self.assertIn("left out, move or delete it: " + text, said)
        self.assertIn("Committed", said)
        self.assertTrue(base.is_ancestor(sha, self.head()))
        self.assertEqual(self.at(LIVE, "src/app.ts"), "changed")
        self.assertEqual(sorted(self.g(self.origin, "ls-tree", "-r", "--name-only", LIVE).split()), sorted([*FILES, "src/fix.ts"]))
        self.assertTrue((self.live / "board").exists())
        before = self.head()
        self.runs(2)
        self.assertEqual(self.head(), before)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("docs/notes.md (IP address, line 1)", self.notices()[0])

    def test_private_data_in_a_name_is_left_out_like_that_in_a_file(self):
        base.write_json(base.HOME / "made", {})
        (base.HOME / base.WORD_LISTS[0]).write_text("Mira Featherstone\nproject-nightfall\n", encoding="utf-8")
        self.write("docs/good.md", "good\n")
        names = {
            "docs/letter to %s.md" % MAIL: "e-mail address", "docs/backup of %s.md" % ADDRESS: "IP address",
            "docs/mira-featherstone.md": "private name", "docs/project-nightfall/plan.md": "private name",
        }
        for name in names:
            self.write(name, "nothing to see here\n")
        said = self.runs()
        for name, reason in names.items():
            self.assertIn("left out, move or delete it: %s (%s in its name)" % (name, reason), said)
        self.assertEqual(self.g(self.origin, "ls-tree", "-r", "--name-only", LIVE, "docs/").split("\n"), ["docs/good.md"])

    @unittest.skipUnless(sys.platform == "win32", "elsewhere nobody can keep a file from being read")
    def test_a_file_that_another_program_holds_open_is_named_and_stops_only_the_saving(self):
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.CreateFileW.restype = ctypes.c_void_p
        sha = self.judge(self.push(MAIN, {"src/fix.ts": "fixed\n"}))
        self.write("docs/open.md", "open elsewhere\n")
        read_and_write, not_shared, there = 0xC0000000, 0, 3
        handle = kernel.CreateFileW(str(self.live / "docs/open.md"), read_and_write, not_shared, None, there, 0, None)
        try:
            said = self.runs(3)
        finally:
            kernel.CloseHandle(ctypes.c_void_p(handle))
        self.assertRegex(said, r'REVIEW: the edits cannot be saved: git add failed \(exit \d+\): error: open\("docs/open\.md"\): Permission denied')
        self.assertEqual((self.head(), self.tip(LIVE), len(self.notices())), (sha, sha, 1))
        self.assertIn('open("docs/open.md")', self.notices()[0])
        self.assertIn("Committed", self.runs())

    def test_a_secret_in_a_tracked_file_stops_the_commit(self):
        before = self.head()
        self.write("src/app.ts", "const token = '%s'\n" % TOKEN)
        self.write("src/new.ts", "x\n")
        self.assertIn("REVIEW: refused change to a tracked file: src/app.ts (github-token, line 1)", self.runs())
        self.assertEqual((self.head(), self.tip(LIVE)), (before, before))

    def test_a_day_that_is_live_does_not_change_and_a_migration_takes_no_number_twice(self):
        today = datetime.now(timezone.utc).date()
        past, ahead = ("daily/%s/%s.json" % (day.year, day) for day in (today - timedelta(days=3), today + timedelta(days=5)))
        self.write(past, "{}\n")
        self.write(ahead, "{}\n")
        self.runs()
        self.judge(self.head())
        self.assertIn("Promoted", self.runs())
        self.write(ahead, '{"better": 1}\n')
        self.assertIn("Committed", self.runs())
        before = self.head()
        self.write(past, '{"changed": 1}\n')
        self.write("worker/migrations/0001_more.sql", "CREATE TABLE more (id INTEGER);\n")
        said = self.runs()
        self.assertIn(past + " (a daily board that is live never changes)", said)
        self.assertIn("0001_more.sql (a new migration is called 0002_what_it_adds.sql or higher)", said)
        self.assertEqual(self.head(), before)

    def test_too_much_at_once_needs_a_person(self):
        before = self.head()
        self.write("src/a.ts", "a\n")
        self.write("src/b.ts", "b\n")
        with patch.object(base, "MAX_CHANGED_FILES", 1):
            self.assertIn("REVIEW: 2 changed files at once", self.runs())
        with patch.object(base, "MAX_TOTAL_BYTES", 3):
            self.assertIn("REVIEW: 0 MiB of changes at once", self.runs())
        with patch.object(base, "MAX_FILE_BYTES", 1):
            self.assertIn("larger than", self.runs())
        self.assertEqual(self.head(), before)

    def test_pictures_are_committed_and_forbidden_files_may_be_deleted(self):
        self.write("public/cover.png", PNG)
        self.write("old.sqlite", "x")
        self.g(self.live, "add", "-f", "old.sqlite")
        self.g(self.live, "commit", "-q", "-m", "a mistake of old")
        (self.live / "old.sqlite").unlink()
        self.assertNotIn("REVIEW", self.runs())
        self.assertIn("public/cover.png", self.g(self.live, "ls-files"))
        self.assertNotIn("old.sqlite", self.g(self.live, "ls-files"))

    # ----- When the live folder must rest

    def test_the_pause_file_holds_everything(self):
        before = self.head()
        self.write(base.PAUSE_FILE, "The board page is half rebuilt\n")
        self.write("src/app.ts", "half finished\n")
        self.judge(self.push(MAIN, {"src/fix.ts": "fixed\n"}))
        self.assertEqual(self.runs(5), "ON HOLD: .automation-pause holds the sync: The board page is half rebuilt")
        self.assertEqual((self.head(), self.tip(LIVE), (self.live / "src/fix.ts").exists()), (before, before, False))
        self.assertEqual(self.notices(), [])
        (self.live / base.PAUSE_FILE).unlink()
        self.assertIn("Committed", self.runs())
        self.assertEqual(self.at(LIVE, "src/app.ts"), "half finished")

    def test_a_pause_that_begins_in_the_quiet_minute_counts(self):
        before = self.head()
        self.write("src/app.ts", "half finished\n")
        with patch.object(base.time, "sleep", side_effect=lambda _: self.write(base.PAUSE_FILE, "wait")):
            self.assertIn("ON HOLD", self.runs())
        self.assertEqual((self.head(), self.tip(LIVE)), (before, before))

    def test_the_pause_file_is_never_committed(self):
        self.assertTrue(base.forbidden_reason(base.PAUSE_FILE))
        self.write("docs/" + base.PAUSE_FILE, "in the wrong folder")
        self.assertIn("docs/.automation-pause (stays on the PC)", self.runs())
        self.assertNotIn(base.PAUSE_FILE, self.g(self.live, "ls-files"))

    def test_a_forgotten_pause_is_told_after_twelve_hours_and_then_once_a_day(self):
        self.write(base.PAUSE_FILE, "big work")
        told = []
        for hours in (0, 11, 12.1, 13, 20, 36.2, 37):
            with patch.object(base, "alert") as alert, patch.object(base.time, "time", return_value=self.now + hours * 3600):
                self.runs()
            told.append(alert.call_count)
        self.assertEqual(told, [0, 0, 1, 0, 0, 1, 0])
        self.assertIn("For 36 hours. .automation-pause holds the sync: big work.", self.told_at(36.9))

    def told_at(self, hours):
        state = base.read_json(base.state_path())
        state.pop("pauseTold")
        with patch.object(base.time, "time", return_value=self.now + hours * 3600):
            base.note_pause(state, base.pause_reason(self.live / base.PAUSE_FILE))
        return self.notices()[0]

    def test_the_sync_stops_and_says_so_when_the_folder_is_not_ready(self):
        self.write("src/app.ts", "changed\n")
        before = self.head()
        for begin, end, words in (
            (("switch", "-q", "-c", "feature"), ("switch", "-q", LIVE), "PAUSED: the live folder is not on the branch live (on feature)"),
            (("checkout", "-q", "--detach"), ("switch", "-q", LIVE), "(on no branch)"),
        ):
            self.g(self.live, *begin)
            self.assertIn(words, self.runs())
            self.g(self.live, *end)
        for name in ("MERGE_HEAD", "rebase-merge", "index.lock"):
            (self.live / ".git" / name).write_text("")
            self.assertIn(name, self.runs())
            (self.live / ".git" / name).unlink()
        self.g(self.live, "remote", "set-url", "origin", "https://example.org/other.git")
        self.assertEqual(self.runs(), "PAUSED: unexpected origin URL")
        self.assertEqual((self.head(), self.tip(LIVE)), (before, before))

    # ----- What the owner hears

    def test_three_bad_runs_raise_one_notice(self):
        (self.live / ".git" / "MERGE_HEAD").write_text("")
        self.runs(2)
        self.assertEqual(self.notices(), [])
        self.runs(4)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("a git operation is in progress in the live folder (MERGE_HEAD)", self.notices()[0])

    def test_each_problem_is_told_once_even_while_another_stays(self):
        counts, due = {}, []
        for problems in (["old"], ["old"], ["old"], ["old", "new"], ["old", "new"], ["old", "new"], ["old"]):
            counts, now = base.count_problems(counts, problems)
            due.append(now)
        self.assertEqual(due, [[], [], ["old"], [], [], ["new"], []])
        self.assertEqual(base.count_problems(None, []), ({}, []))

    def test_a_lost_network_is_told_after_an_hour_and_a_lost_login_after_three_runs(self):
        self.enterContext(patch.object(base, "OFFLINE_ALERT_AFTER", 5))
        self.github.trouble = base.Offline("gh api failed (exit 1): error connecting to api.github.com")
        self.assertIn("OFFLINE", self.runs(4))
        self.assertEqual(self.notices(), [])
        self.runs(3)
        self.assertEqual(self.notices(), ["Sudoku: the sync needs attention\nOFFLINE: GitHub does not answer"])
        self.github.trouble = base.SignedOut("gh api failed (exit 1): gh: Bad credentials (HTTP 401)")
        self.runs(5)
        self.assertEqual(len(self.notices()), 2)
        self.assertIn("Run: gh auth login", "".join(self.notices()))
        self.github.trouble, self.github.login = None, "someone-else"
        self.assertEqual(self.runs(), "PAUSED: GitHub account mismatch (someone-else)")

    def test_a_tool_that_falls_silent_is_told_once(self):
        self.enterContext(patch.object(base, "SILENT_RUNS", 3))
        self.github.login = "someone-else"
        runs = base.WORK / "agent" / "runs.json"
        base.write_json(runs, {"checkedUTC": "2026-12-27T00:00:00Z"})
        self.runs(3)
        self.assertFalse(any("has stopped" in text for text in self.notices()))
        self.runs(5)
        self.assertEqual([text.splitlines()[1] for text in self.notices() if "has stopped" in text], [
            "The fixing agent has not run for 3 runs of the sync. Look at its task in the Task Scheduler."])
        base.write_json(runs, {"checkedUTC": "2026-12-27T09:00:00Z"})
        self.runs()
        self.assertEqual(base.read_json(base.state_path())["watched"]["The fixing agent"]["runs"], 0)

    def test_state_log_and_notices_lie_in_the_release_folder(self):
        self.write("src/app.ts", "changed\n")
        self.runs(2)
        self.assertEqual({path.name for path in base.HOME.iterdir()}, {"sync", "automation.log"})
        self.assertEqual({path.name for path in (base.HOME / "sync").iterdir()}, {"state.json", "sync.lock"})
        self.assertEqual(base.read_json(base.state_path())["head"], self.head())
        self.assertEqual(len(self.log().splitlines()), 2)
        with patch.object(base, "LOG_ROTATE_BYTES", 10):
            base.log("a new file")
        self.assertEqual((len(self.log().splitlines()), (base.HOME / "automation.log.1").exists()), (1, True))

    def test_a_run_that_was_cut_off_goes_on(self):
        start = self.head()
        self.write("src/app.ts", "changed\n")
        (base.HOME / "sync" / "index-left").mkdir(parents=True)
        real = base.git

        def cut_off(*args, **more):
            if args[0] == "update-ref":
                raise KeyboardInterrupt
            return real(*args, **more)

        with patch.object(base, "git", cut_off), self.assertRaises(KeyboardInterrupt):
            self.runs()
        self.assertEqual((self.head(), self.tip(LIVE)), (start, start))
        self.assertIn("Committed", self.runs())
        self.assertEqual((self.g(self.live, "rev-parse", "HEAD^"), self.at(LIVE, "src/app.ts")), (start, "changed"))
        self.assertEqual(list((base.HOME / "sync").glob("index-*")), [])

    def test_a_second_run_does_nothing_while_the_first_one_works(self):
        self.write("src/app.ts", "changed\n")
        with base.hold_lock(base.lock_path()):
            self.assertEqual(self.runs(), "sync already running")
        self.assertIn("Committed", self.runs())


class PublicTests(unittest.TestCase):
    """What may become public."""

    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(base, "HOME", self.home))
        self.enterContext(patch.object(base, "ROOT", self.home))
        self.enterContext(patch.object(base, "user_variables", return_value={"MADE_UP_API_KEY": "Zm9vYmFy1", "OTHER_TOKEN": "disabled"}))
        self.enterContext(patch.dict(os.environ, {"THIS_IS_A_SECRET": "only letters but very long", "PLAIN_NAME": "Zm9vYmFy2"}))

    def test_private_data_is_found_beside_chinese_and_at_the_end_of_a_sentence(self):
        for text, reason in (
            ("write to %s." % MAIL, "e-mail address"), ("邮箱%s谢谢" % MAIL, "e-mail address"),
            ("The host is %s." % ADDRESS, "IP address"), ("服务器%s挂了" % ADDRESS, "IP address"), ("http://%s:8080/" % ADDRESS, "IP address"),
            ("fd7a:115c:" + "a1e0::1 is down", "IP address"),
            ("in C:" + "\\Users\\ada\\notes", "path of a computer"), ("in D:" + "/projects/x", "path of a computer"), ("in /home/" + "ada/x", "path of a computer"),
            ("key " + TOKEN, "github-token"), ("Zm9vYmFy" + "1 is the key", "the value of a secret"), ("only letters " + "but very long", "the value of a secret"),
        ):
            with self.subTest(text=text[:16], reason=reason):
                self.assertEqual(base.private_data(text), [reason])

    def test_what_only_looks_private_is_left_alone(self):
        for text in (
            "ada@example.org, noreply@github.com, git@github.com:a/b.git, icon@2x.png, vue@3.5.48", "127.0.0.1:8788, 0.0.0.0, 203.0.113.7, 2001:db8::1",
            "version 1.2.3 or 1.2.3.4, 12:30:45, a::before, 1.5.3.2 of a drawing", "https://sudoku.a-v-a-n-t-g-a-r-d-e.com/daily", "it is disabled",
            "C:\\Program Files\\Git, D:\\a\\SUDOKU\\SUDOKU, /home/runner/work", "Zm9vYmFy" + "2 is no secret",
        ):
            with self.subTest(text=text[:16]):
                self.assertEqual(base.private_data(text), [])

    def test_names_from_the_private_list_are_found(self):
        self.assertEqual(base.private_data("Swallowtail and box7"), [])
        (self.home / "private-words.txt").write_text("# hosts\nbox7\n\nSwallowtail  Garden\n", encoding="utf-8")
        for text, found in (
            ("log in to box7", 1), ("the swallowtail\ngarden", 1), ("xbox7 and box78", 0), ("swallowtail", 0),
            ("docs/swallowtail-garden.md", 1), ("docs/SwallowtailGarden/a.md", 1), ("swallowtail_garden", 1), ("swallowtail and garden", 0),
        ):
            self.assertEqual(len(base.private_data(text)), found, text)

    def test_new_lines_are_numbered_and_nothing_hides_in_them(self):
        diff = "\n".join((
            "diff --git a/x b/x", "--- a/x", "+++ b/x", "@@ -1,0 +4,2 @@ context", "+first", "+++" + TOKEN, "@@ -9 +11 @@", "-" + TOKEN, "+last\u2028Binary files " + "differ",
        ))
        self.assertEqual([number for number, _ in base.added_lines(diff)], [4, 5, 11])
        self.assertEqual(base.secret_rule(diff), "github-token")
        self.assertIsNone(base.secret_rule(diff.replace("+++" + TOKEN, "+fine")))

    def test_names_and_contents_that_stay_on_the_pc(self):
        for name in (
            "scratch/a.md", "node_modules/a/b.js", "dist/index.html", ".wrangler/state/a", ".env", ".env.local", ".dev.vars", "a.log", "a.sqlite3", "a.db-wal", "key.pem",
            "docs/research/09-ag-identity.md", "docs/design/field-home.png", "docs/design/field/app.js", ".claude/settings.local.json", ".claude/worktrees/a/b.ts",
            "tools/_probe.mjs", "export.sql", "worker/export.sql", "a.zip", "notes.pdf", "Scratch\\B.md",
        ):
            self.assertTrue(base.forbidden_reason(name), name)
        for name in (
            "src/env.d.ts", "public/_headers", ".env.example", "worker/migrations/0002_ranking.sql", "docs/design/ring-home.png", "daily/2027/2027-01-01.json",
            "src/ui/distance.ts", ".claude/launch.json", "tools/safe-run.mjs",
        ):
            self.assertIsNone(base.forbidden_reason(name), name)
        for data in (b"%PDF-1.7\n", b"{\\rtf1 x}", b"SQLite format 3\0", b"PK\3\4\0"):
            self.assertTrue(base.content_reason(data), data)
        for data in (b"", b"text\n", PNG, b"\xff\xd8\xff\0", b"RIFF\0\0\0\0WEBPVP8 ", b"wOF2\0"):
            self.assertIsNone(base.content_reason(data), data)


class ProgramTests(unittest.TestCase):
    """git, gh and their login."""

    def test_the_login_reaches_git_and_gh_and_no_secret_goes_along(self):
        code = "import os; print(os.environ.get('GH_TOKEN'), sorted(n for n in os.environ if n.startswith(('MADE_UP', 'SUDOKU_GH'))))"
        with patch.dict(os.environ, {base.TOKEN_NAME: "made-up-login"}):
            self.assertEqual(base.run([sys.executable, "-c", code]).stdout.decode().split(), ["made-up-login", "[]"])
        self.assertTrue({"GH_TOKEN", base.TOKEN_NAME}.isdisjoint(base.PLAIN_ENV))
        self.assertTrue(set(name.upper() for name in base.PLAIN_ENV) <= base.KEPT_VARIABLES)

    def test_the_login_comes_from_the_settings_of_the_user_when_the_task_has_no_variable(self):
        with patch.dict(os.environ, {base.TOKEN_NAME: ""}):
            for kept, expected in (({base.TOKEN_NAME: "made-up-login"}, {"GH_TOKEN": "made-up-login"}), ({}, {})):
                with patch.object(base, "user_variables", return_value=kept):
                    self.assertEqual(base.login_env(), expected)

    def test_the_login_check_needs_the_stored_login_the_right_account_and_push_access(self):
        good = {"login_env": {"GH_TOKEN": "x"}, "gh": base.GITHUB_LOGIN, "git": ""}
        for change, expected in (({}, 0), ({"login_env": {}}, 1), ({"gh": "someone-else"}, 1), ({"git": RuntimeError("denied")}, 1)):
            with self.subTest(change), patch.object(base.shutil, "which", return_value="x"), patch.object(base, "log") as log:
                for name, value in {**good, **change}.items():
                    self.enterContext(patch.object(base, name, side_effect=value if isinstance(value, Exception) else None, return_value=value))
                with contextlib.redirect_stdout(io.StringIO()) as said:
                    self.assertEqual(base.main(["--check-login"]), expected)
                self.assertIn("passed" if not expected else "FAILED", said.getvalue())
                log.assert_called_once_with(said.getvalue().strip())

    def failure(self, said):
        code = "import sys; sys.stderr.write(sys.argv[1]); sys.exit(1)"
        with patch.dict(os.environ, {base.TOKEN_NAME: "x"}), self.assertRaises(RuntimeError) as caught:
            base.run([sys.executable, "-c", code, said])
        return type(caught.exception).__name__, str(caught.exception).split(": ", 1)[1]

    def test_a_lost_network_and_a_lost_login_are_told_apart(self):
        for said, kind in (
            ("error connecting to api.github.com\ncheck your internet connection", "Offline"),
            ("fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com", "Offline"),
            ("fatal: unable to access 'https://github.com/a/b.git/': The requested URL returned error: 502", "Offline"),
            ("gh: Bad credentials (HTTP 401)", "SignedOut"),
            ("To get started with GitHub CLI, please run:  gh auth login", "SignedOut"),
            ("remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/a/b.git/'", "SignedOut"),
            ("gh: You have exceeded a secondary rate limit (HTTP 403)", "Offline"),
            ("Get \"https://api.github.com/user\": dial tcp 127.0.0.1:9: connectex: No connection could be made", "Offline"),
            ("gh: No commit found for SHA: live (HTTP 422)", "RuntimeError"),
            ("GraphQL: Could not resolve to a PullRequest with the number of 5. (repository.pullRequest)", "RuntimeError"),
        ):
            self.assertEqual(self.failure(said)[0], kind, said)

    def test_the_reason_of_a_refused_push_is_told(self):
        said = "remote: error: GH013: Repository rule violations found for refs/heads/main.\nTo https://github.com/a/b.git\n" \
               " ! [remote rejected] main -> main (push declined)\nerror: failed to push some refs to 'https://github.com/a/b.git'"
        self.assertEqual(self.failure(said)[1], "remote: error: GH013: Repository rule violations found for refs/heads/main.")
        said = "failed to update https://github.com/a/b/issues/1: 'agent-fix' not found\nfailed to update 1 issue"
        self.assertEqual(self.failure(said)[1], said.replace("\n", " | "))
        said = 'error: open("docs/a.md"): Permission denied\nerror: unable to index file \'docs/a.md\'\nfatal: adding files failed'
        self.assertEqual(self.failure(said)[1], 'error: open("docs/a.md"): Permission denied')

    def test_a_state_is_on_the_disk_before_it_takes_the_place_of_the_old_one(self):
        with tempfile.TemporaryDirectory() as folder:
            path, order = Path(folder) / "state.json", []
            with patch.object(base.os, "fsync", side_effect=lambda _: order.append("fsync")), patch.object(base.os, "replace", side_effect=lambda *_: order.append("replace")):
                base.write_json(path, {"a": 1})
            self.assertEqual(order, ["fsync", "replace"])

    def test_a_state_that_a_hard_reset_has_spoiled_comes_from_its_copy(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "state.json"
            self.assertEqual(base.read_twice(path), {})
            for value in ({"a": 1}, {"a": 2}):
                base.write_twice(path, value)
            for damage in (b"", b"\0" * 20, b'{"a": '):
                path.write_bytes(damage)
                self.assertEqual(base.read_twice(path), {"a": 2}, damage)
            path.unlink()
            self.assertEqual(base.read_twice(path), {"a": 2})
            base.copy_of(path).write_bytes(b"\0")
            self.assertEqual(base.read_twice(path), {})

    def test_a_copy_in_the_release_folder_finds_the_live_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder).resolve() / "sudoku-release"
            for place in ("guard", "tools", "versions/0a1b/tools", "tools/automation"):
                (home / place).mkdir(parents=True, exist_ok=True)
                self.assertNotEqual(base.places(home / place / "auto_sync.py"), (home.parent / "Sudoku", home))
            base.write_json(home / "config.json", {"live": str(home.parent / "Sudoku")})
            for place in ("guard", "tools", "versions/0a1b/tools", "tools/automation"):
                self.assertEqual(base.places(home / place / "auto_sync.py"), (home.parent / "Sudoku", home))
            tree = home.parent / "sudoku-agent-work" / "my-task"
            (tree / "tools" / "automation").mkdir(parents=True)
            (tree / ".git").write_text("gitdir: %s/.git/worktrees/my-task\n" % (home.parent / "Sudoku").as_posix())
            (home.parent / "Sudoku" / ".git").mkdir(parents=True)
            # Not HERE: these tests also run in a release folder, and in the worktree of an agent.
            for checkout in (tree, home.parent / "Sudoku"):
                self.assertEqual(base.places(checkout / "tools" / "automation" / "auto_sync.py"), (home.parent / "Sudoku", home))

    def test_it_starts_as_a_program_of_its_own(self):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder) / "home"
            base.write_json(home / "sync" / "state.json", {"result": "Current"})
            for tool, words, answer in (("auto_sync.py", ["--status"], '"result": "Current"'), ("issues.py", ["status"], "Last run: never")):
                command = [sys.executable, "-I", "-B", str(HERE / tool), "--live", folder, "--home", str(home), "--work", str(Path(folder) / "work"), *words]
                done = subprocess.run(command, cwd=folder, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                self.assertEqual(done.returncode, 0, done.stdout.decode())
                self.assertIn(answer, done.stdout.decode())
            self.assertFalse((Path(folder) / "work").exists())


if __name__ == "__main__":
    unittest.main()
