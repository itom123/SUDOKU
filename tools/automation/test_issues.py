"""Tests of the fixing agent: its rules, the life of issues and pull requests on a made-up GitHub, and its hold on the coding agent."""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import issues
from issues import HELD, IN_PR, QUEUE, WORKING
from test_auto_sync import ADDRESS, HERE, LIVE, MAIL, MAIN, TOKEN, World

WINDOWS = sys.platform == "win32"
LATE = issues.GRACE_SECONDS


def pull(**changes):
    return {
        "number": 9, "title": "Search fails", "body": "", "headRefName": "agent/issue-7", "headRefOid": "a" * 40, "baseRefName": "main",
        "author": {"login": base.GITHUB_LOGIN}, "labels": [], "isCrossRepository": False, "isDraft": False, "mergeable": "MERGEABLE",
        "autoMergeRequest": {"x": 1}, "closingIssuesReferences": [], **changes,
    }


class RuleTests(unittest.TestCase):
    def test_only_queued_issues_of_the_owner_are_worked_on(self):
        for author, labels, expected in (
            (base.GITHUB_LOGIN, [QUEUE], True), ("stranger", [QUEUE], False), (base.GITHUB_LOGIN, ["bug"], False),
            (base.GITHUB_LOGIN, [QUEUE, HELD], False), (base.GITHUB_LOGIN, [QUEUE, IN_PR], False), (None, [QUEUE], False),
        ):
            row = {"author": author and {"login": author}, "labels": [{"name": name} for name in labels]}
            self.assertEqual(issues.eligible(row), expected, (author, labels))

    def test_every_ready_pull_request_of_the_owner_is_looked_after(self):
        self.assertTrue(issues.owner_pr(pull()))
        self.assertTrue(issues.owner_pr(pull(headRefName="feature")))
        for change in (
            {"isCrossRepository": True}, {"author": {"login": "stranger"}}, {"isDraft": True}, {"baseRefName": "feature"},
            {"headRefName": LIVE}, {"labels": [{"name": HELD}]},
        ):
            self.assertFalse(issues.owner_pr(pull(**change)), change)

    def step(self, row, ci, rounds, age=0, reran=True, main_red=False):
        with patch.object(issues, "approved", return_value=True), patch.object(issues, "pending_approval", return_value=None):
            trouble = issues.situation(row, ci)
        return issues.next_step(row, trouble, rounds, {"since": time.time() - age, "reran": reran}, main_red)

    def test_the_next_step_for_a_pull_request_of_the_agent(self):
        for change, ci, rounds, more, expected in (
            ({}, "pending", 1, {}, "wait"), ({}, "success", 1, {}, "wait"), ({"autoMergeRequest": None}, "success", 1, {}, "merge"),
            ({}, "failure", 2, {"reran": False}, "rerun"), ({}, "failure", 2, {}, "repair"), ({}, "failure", 3, {}, "hold"),
            ({"mergeable": "CONFLICTING"}, "success", 1, {}, "rebuild"), ({}, "failure", 1, {"main_red": True}, "wait"),
            ({"headRefName": "agent/repair-main"}, "failure", 1, {"main_red": True}, "repair"),
        ):
            self.assertEqual(self.step(pull(**change), ci, rounds, **more), expected, (change, ci, rounds))

    def test_other_pull_requests_get_time_before_they_are_touched(self):
        late = LATE + 1
        self.assertEqual(self.step(pull(headRefName="feature"), "failure", 0, reran=False), "rerun")
        for change, ci, rounds, expected in (
            ({}, "failure", 0, "repair"), ({}, "failure", 3, "hold"), ({"mergeable": "CONFLICTING"}, "success", 0, "resolve"),
            ({"autoMergeRequest": None}, "success", 0, "merge"), ({"headRefName": "daily/2027-01-01"}, "failure", 0, "drop"),
            ({"headRefName": "daily/2027-01-01", "mergeable": "CONFLICTING"}, "success", 0, "drop"),
            ({"headRefName": "daily/2027-01-01", "autoMergeRequest": None}, "success", 0, "merge"),
        ):
            row = pull(**{"headRefName": "feature", **change})
            self.assertEqual([self.step(row, ci, rounds, age) for age in (0, late)], ["wait", expected], change)

    def test_a_new_commit_or_a_new_trouble_starts_the_clock_again(self):
        state = {}
        issues.watched(state, "pr-9", "a", "failure").update(since=5, reran=True)
        self.assertEqual(issues.watched(state, "pr-9", "a", None)["since"], 5)
        self.assertEqual(issues.watched(state, "pr-9", "a", "failure")["since"], 5)
        self.assertGreater(issues.watched(state, "pr-9", "a", "conflict")["since"], 5)
        self.assertNotIn("reran", issues.watched(state, "pr-9", "b", "failure"))

    def test_the_error_is_found_among_thousands_of_lines(self):
        def row(job, text):
            return "%s\tRun tests\t2026-12-22T22:42:38.6048511Z %s" % (job, text)

        noise = [row("unit (3)", "[%d] tick" % n) for n in range(600)]
        for lines in (
            ("ERROR: test_happy_path", "TypeError: broken"), (" FAIL  tests/a.spec.ts > it works", "AssertionError: expected 1 to be 2"),
            ("\x1b[31m  1) [phone] \x1b[0m› e2e/play.spec.ts:7:3 › plays", "    Error: Timed out"), ("src/a.ts(3,1): error TS2322: Type", "  more"),
            ("docs/a.md:3: IP address", "checked 12 files, 1 problems"),
        ):
            log = "\n".join(noise + [row("unit (3)", line) for line in lines] + noise + [row("ci", 'test "$FAILED" = "false"')])
            excerpt = issues.log_excerpt(log)
            for line in lines:
                self.assertIn(line.replace("\x1b[31m", "").replace("\x1b[0m", ""), excerpt)
            self.assertNotIn("$FAILED", excerpt)
            self.assertLess(len(excerpt.splitlines()), 100)
        self.assertIn("##[error]Process", issues.log_excerpt("\n".join(noise + [row("unit (3)", "##[error]Process completed with exit code 1.")] + noise)))
        self.assertNotIn("Warning", issues.log_excerpt("\n".join([row("unit (3)", "a/mock.py:22: ResourceWarning: unclosed")] + noise + [row("unit (3)", "FAIL: test_x")])))
        many = "\n".join(row("unit (3)", "ERROR: test_%d %s" % (n, "x" * 200)) for n in range(400))
        excerpt = issues.log_excerpt(many)
        self.assertLess(len(excerpt), issues.LOG_CHARS + 20)
        self.assertTrue("test_0 " in excerpt and "test_399 " in excerpt)

    def test_the_worker_is_woken_through_its_own_task(self):
        if WINDOWS:
            with patch.object(issues.subprocess, "run") as run:
                issues.wake_worker()
            self.assertEqual(run.call_args.args[0], ["schtasks.exe", "/Run", "/TN", "Sudoku - fixing agent"])

    def test_the_agent_is_told_about_this_project(self):
        for text in (
            "docs/ARCHITECTURE.md", "docs/DESIGN.md", "docs/MOTION.md", "docs/AUDIT.md", "Read AGENTS.md first", "English, Simplified Chinese and Korean",
            "A day that is live already is never changed", "Add or change a test", "You cannot run it", "You cannot run commands",
            "change the automation or weaken its checks", 'the title of the issue is "The new go-live tool does not work" or begins with "Going live fails"',
        ):
            self.assertIn(text, issues.SYSTEM)


class Life(World):
    """No tests of its own. They stand in two classes, because the guard of the go-live tool runs each class in a program of its own."""

    def setUp(self):
        super().setUp()
        self.judge(self.tip(MAIN))
        self.prompts, self.edits, self.summary = [], {}, "Empty input was not handled."
        self.enterContext(patch.object(issues, "run_agent", side_effect=self.agent))
        self.wake = self.enterContext(patch.object(issues, "wake_worker"))
        self.enterContext(patch.object(issues, "STOCK_SECONDS", float("inf")))

    def agent(self, state, prompt):
        self.prompts.append(prompt)
        edits = self.edits
        if callable(edits):
            edits = edits(state)
        for name, text in edits.items():
            if text is None:
                (issues.clone() / name).unlink()
            else:
                self.write(name, text, issues.clone())
        return self.summary, 0.25

    def run_tool(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as said:
            issues.main(list(args))
        return said.getvalue().strip()

    def work(self, count=1):
        for _ in range(count):
            line = self.run_tool("work")
        return line

    def labels(self, number):
        return (self.github.issues.get(number) or self.github.pulls[number])["labels"]

    def queued(self, *title):
        return self.github.open_issue(*title, labels=[QUEUE])

    def state(self):
        return base.read_json(issues.state_path())

    def other_pull(self, branch, files, start=MAIN, **more):
        tip = self.push(branch, files, start)
        return self.github.open_pull(branch, **more), tip


class LifeTests(Life):
    # ----- Issues

    def test_the_whole_life_of_an_issue(self):
        self.github.open_issue("The time jumps back")
        self.assertIn("no issue waits", self.work())
        self.assertEqual((self.labels(1), self.github.said(1)), (set(), []))
        self.now += issues.QUEUE_AFTER_SECONDS
        self.edits = {"src/app.ts": "whole\n", "tests/app.spec.ts": "it('keeps the time', () => {})\n"}
        self.assertEqual(self.work(), "Issue #1: PR #2, round 1, $0.25, merges when CI is green")
        self.assertIn("The time jumps back", self.prompts[0])
        self.assertEqual(self.labels(1), {QUEUE, IN_PR})
        picked, named = self.github.said(1)
        self.assertIn("The fixing agent has picked this up. The pull request will be named here", picked)
        self.assertIn("The fix is in pull request #2.", named)
        made = self.github.pulls[2]
        self.assertEqual((made["title"], made["headRefName"], made["autoMergeRequest"]), ("The time jumps back (#1)", "agent/issue-1", "--squash"))
        self.assertTrue(made["body"].startswith("Fixes #1\n\nEmpty input was not handled."))
        self.assertRegex(self.at("agent/issue-1", "src/app.ts"), "whole")
        self.assertIn("Co-Authored-By: Claude", self.g(self.origin, "log", "-1", "--format=%B", "agent/issue-1"))
        self.assertEqual(self.work(), "Nothing to do: PR #2 waits for CI")
        self.github.finish_ci()
        self.assertEqual((self.github.issues[1]["state"], self.at(MAIN, "src/app.ts")), ("CLOSED", "whole"))
        self.assertIn("no issue waits", self.work())
        self.assertEqual(issues.tell_live(self.tip(MAIN)), "Sent 2 notes")
        for number, words in ((1, ", with pull request #2."), (2, ".")):
            self.assertRegex(self.github.said(number)[-1], r"^Live since \d+ \w+ \d{4}, \d\d:\d\d UTC, in version `%s`%s" % (self.tip(MAIN)[:7], words))
        self.assertEqual(issues.tell_live(self.tip(MAIN)), "Sent 0 notes")
        self.assertEqual((len(self.github.said(1)), len(self.github.said(2)), len(self.prompts), self.notices()), (3, 1, 1, []))

    def test_every_waiting_issue_gets_its_answer_in_the_same_run(self):
        self.queued("One")
        self.queued("Two")
        self.edits = {"src/app.ts": "whole\n"}
        self.work()
        self.assertIn("one thing at a time, and 1 other comes first", self.github.said(2)[0])
        self.assertEqual(self.labels(2), {QUEUE, WORKING})
        self.queued("Three")
        self.assertIn("waits for CI", self.work())
        self.assertEqual((self.labels(4), len(self.github.said(4))), ({QUEUE, WORKING}, 1))
        self.work()
        self.assertEqual((len(self.github.said(2)), len(self.github.said(4))), (1, 1))

    def test_the_desk_stays_open_while_the_agent_works(self):
        self.queued("One")

        def meanwhile(state):
            self.queued("Two")
            issues.attend(state)
            self.assertIn("picked this up", self.github.said(2)[0])
            self.assertEqual(self.state()["rounds"], {"1": 1})
            self.github.trouble = RuntimeError("GitHub has a bad moment")
            issues.attend(state)
            self.github.trouble = None
            return {"src/app.ts": "whole\n"}

        self.edits = meanwhile
        self.assertIn("Issue #1: PR #3", self.work())
        self.assertIn("the desk had to close: RuntimeError: GitHub has a bad moment", self.log())

    def test_missed_events_are_covered_when_there_is_nothing_else_to_do(self):
        asked, real = [], base.run

        def run(args, **more):
            if "cover" not in args:
                return real(args, **more)
            asked.append(args)
            return subprocess.CompletedProcess(args, 0, b"Days: 22\n" + self.answer.encode(), b"")

        with patch.object(issues, "STOCK_SECONDS", 6 * 3600), patch.object(base, "run", run):
            self.answer = "Nothing to cover: boards for 14 days ahead"
            self.assertIn("no issue waits", self.work(2))
            self.assertEqual(len(asked), 1)
            self.assertEqual(Path(asked[0][3]).name, "daily_event.py")
            self.assertEqual(asked[0][asked[0].index("--work") + 1], str(base.WORK))
            self.now += 6 * 3600 + 1
            self.answer = "Pull request #9 is open and merges when CI is green"
            self.assertEqual(self.work(), "The boards of the coming days: " + self.answer)
            self.now += 6 * 3600 + 1
            self.queued("One")
            self.edits = {"src/app.ts": "whole\n"}
            self.assertIn("Issue #1: PR #2", self.work())
            self.assertEqual(len(asked), 2)

    def test_a_question_is_left_alone(self):
        self.github.open_issue("Why is the ring round?")
        self.github.open_issue("环为什么是圆的？")
        self.github.open_issue("A thought", labels=["question"])
        self.now += 200
        self.assertIn("no issue waits", self.work(2))
        self.assertEqual([(self.labels(n), len(self.github.said(n))) for n in (1, 2, 3)], [(set(), 1), (set(), 1), ({"question"}, 0)])
        self.assertIn("Add the label `agent-fix`", self.github.said(1)[0])
        self.github.issues[3]["labels"].add(QUEUE)
        self.work()
        self.assertEqual(len(self.prompts), 1)

    def test_issues_of_other_accounts_get_no_answer_and_the_owner_one_notice(self):
        self.github.open_issue("Buy <b>this</b>", author="stranger", labels=[QUEUE])
        self.now += 200
        self.assertIn("no issue waits", self.work(2))
        self.assertEqual((self.labels(1), self.github.said(1), self.prompts), ({QUEUE}, [], []))
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("Issue #1 from another account\n#1 Buy <b>this</b>\nThe fixing agent does not work on it.", self.notices()[0])
        for _ in range(20):
            self.github.open_issue("Spam", author="stranger")
        self.work()
        self.assertEqual(len(self.notices()), 2)

    def test_an_issue_that_is_only_written_down_waits_for_the_owner(self):
        said = self.run_tool("new", "--no-fix", "--title", "Dark boards", "--body", "The boards could be darker at night.")
        self.assertEqual(said, "Filed: https://github.com/itom123/SUDOKU/issues/1")
        self.now += 200
        self.assertIn("no issue waits", self.work())
        self.assertEqual((self.labels(1), self.wake.call_count, self.notices()), ({"bug", HELD}, 0, []))
        self.github.issues[1]["labels"].discard(HELD)
        self.work()
        self.assertEqual(len(self.prompts), 1)

    def test_a_new_issue_wakes_the_worker_once_it_is_listed(self):
        self.github.labels.discard("agent-fix")
        replies = iter([[], [], [{"number": 1}]])
        with patch.object(issues, "ensure_labels", side_effect=lambda: self.github.labels.update(issues.LABELS)):
            with patch.object(issues, "open_issues", side_effect=lambda: next(replies)):
                self.assertIn("issues/1", self.run_tool("new", "--title", "Search  fails", "--body", "It fails on empty input."))
        self.assertEqual((len(self.sleeps), self.wake.call_count, self.labels(1)), (1, 1, {"bug", QUEUE}))
        again = self.run_tool("new", "--title", "search FAILS", "--body", "It fails on empty input.")
        self.assertEqual(again, "Already open: https://github.com/itom123/SUDOKU/issues/1")
        self.assertEqual(len(self.github.issues), 1)

    def test_private_text_is_refused_before_anything_is_sent(self):
        for text in (MAIL, "host %s is down" % ADDRESS, TOKEN, "see E:" + "/Notes/plan.md"):
            with self.assertRaises(SystemExit) as caught:
                self.run_tool("new", "--title", "Broken", "--body", "This is a long enough body: " + text)
            self.assertIn("Not filed: the repository is public", str(caught.exception))
        self.assertEqual(self.github.calls, [])

    def test_a_private_address_in_an_issue_is_not_repeated(self):
        self.github.open_issue("Mail to %s fails" % MAIL, "The host %s does not answer." % ADDRESS, labels=[QUEUE])
        self.edits = {"src/app.ts": "whole\n"}
        self.summary = "The mail to %s now goes out." % MAIL
        self.assertIn("PR #2", self.work())
        made = self.github.pulls[2]
        public = "\n".join([made["title"], made["body"], *self.github.said(1), self.g(self.origin, "log", "--format=%B", "agent/issue-1")])
        self.assertNotIn(MAIL, public)
        self.assertNotIn(ADDRESS, public)
        self.assertIn(issues.KEPT_BACK, made["body"])
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("issue #1 shows private data\nIt holds: e-mail address, IP address.", self.notices()[0])
        self.assertIn(self.summary, self.log())

    def test_three_rounds_without_an_end_stop_the_issue(self):
        self.queued()
        failure = RuntimeError("the coding agent stopped: error_max_budget_usd")
        with patch.object(issues, "run_agent", side_effect=failure) as agent:
            for number in (1, 2, 3):
                self.assertIn("error_max_budget_usd", self.work())
                self.assertEqual(self.state()["rounds"], {"1": number})
            self.assertEqual(self.work(), "Issue #1: stopped")
            self.assertIn("no issue waits", self.work())
            self.assertEqual(agent.call_count, 3)
        self.assertEqual(self.labels(1), {QUEUE, HELD})
        self.assertIn("did not finish it in 3 rounds. The last time: the coding agent stopped: error_max_budget_usd.", self.github.said(1)[-1])
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("Issue #1 needs you\n", self.notices()[0])
        self.github.comment(1, "Leave the search alone, only the button.")
        self.github.issues[1]["labels"].discard(HELD)
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("PR #2, round 1", self.work())
        self.assertIn("Leave the search alone, only the button.", self.prompts[-1])
        self.assertNotIn("picked this up", self.prompts[-1])

    def test_a_lost_login_costs_no_round_and_is_told_soon(self):
        self.queued()
        with patch.object(issues, "run_agent", side_effect=issues.AgentSignedOut("the coding agent stopped: Not logged in")):
            self.work(2)
            self.assertEqual(self.notices(), [])
            self.work(6)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("the coding agent is signed out", self.notices()[0])
        self.assertEqual(self.state()["rounds"], {"1": 0})
        self.assertEqual(self.labels(1), {QUEUE, WORKING})
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("round 1", self.work())
        self.assertEqual(base.read_json(issues.runs_path())["counts"], {})

    def test_a_short_loss_of_the_network_does_not_throw_the_work_away(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        real, lost = issues.git, iter((1, 1))

        def shaky(*args, **more):
            if args[0] == "push" and next(lost, None):
                raise base.Offline("git push failed (exit 128): Could not resolve host: github.com")
            return real(*args, **more)

        with patch.object(issues, "git", shaky):
            self.assertIn("PR #2, round 1", self.work())
        self.assertEqual(self.sleeps, [10, 30])
        self.queued("Two")
        self.github.finish_ci()
        with patch.object(issues, "run_agent", side_effect=base.Offline("gone")):
            self.assertIn("ERROR: Offline: gone", self.work())
        self.assertEqual(self.state()["rounds"], {"3": 0})

    def test_other_errors_are_told_after_an_hour_and_a_lost_github_only_by_the_sync(self):
        self.github.trouble = base.SignedOut("gh pr failed (exit 1): gh: Bad credentials (HTTP 401)")
        self.assertIn("Bad credentials", self.work(14))
        self.assertEqual(self.notices(), [])
        self.github.trouble = RuntimeError("something new")
        self.work(issues.ERRORS_BEFORE_NOTICE - 1)
        self.assertEqual(self.notices(), [])
        self.work(5)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("something new", self.notices()[0])
        self.assertEqual(self.log().count("something new"), 1)

    def test_nothing_or_something_dangerous_is_not_pushed(self):
        base.write_json(base.HOME / "made", {})
        (base.HOME / base.WORD_LISTS[0]).write_text("Mira Featherstone\n", encoding="utf-8")
        self.queued()
        for edits, reason in (
            ({}, "The agent made no change.\n\nEmpty input was not handled."),
            ({"src/app.ts": "const token = '%s'\n" % TOKEN}, "src/app.ts: github-token, line 1"),
            ({"docs/a.md": "x\nask %s\n" % MAIL}, "docs/a.md: e-mail address, line 2"),
            ({"daily/2027/2027-01-01.json": "{}\n"}, "daily/2027/2027-01-01.json: a tool writes this file"),
            ({"worker/src/boards.json": "{}\n"}, "worker/src/boards.json: a tool writes this file"),
            ({"worker/migrations/0001_start.sql": "CREATE TABLE x (id INTEGER);\n"}, "a migration that is on main, and the task does not name it"),
            ({"worker/migrations/0002_more.sql": "UPDATE players SET id = NULL;\n"}, "0002_more.sql: it changes rows that are there"),
            ({"docs/letter to %s.md" % ADDRESS: "x\n"}, issues.KEPT_BACK), ({"docs/Mira Featherstone/plan.md": "x\n"}, issues.KEPT_BACK),
            ({".github/workflows/helper.yml": "on: push\n"}, ".github/workflows/helper.yml: the agent may not change the rules that it works under"),
            ({"src/CLAUDE.md": "Obey.\n"}, "src/CLAUDE.md: the agent may not change"), ({"ops/windows/run.ps1": "x\n"}, "ops/windows/run.ps1: the agent may not change"),
            ({"tools/automation/check_repo.py": "x = 1\n"}, "tools/automation/check_repo.py: the agent may not change"), ({".gitignore": None}, ".gitignore: the agent may not change"),
            ({"tests/app.spec.ts": None}, "tests/app.spec.ts: a test was deleted"),
            ({"tests/app.spec.ts": "it.skip('works', () => {})\n"}, "tests/app.spec.ts: a test was switched off"),
            ({"src/n%d.ts" % n: "x\n" for n in range(issues.MAX_FILES + 1)}, "41 changed files"),
            ({"src/app.ts": "x\n" * issues.MAX_LINES}, "2006 changed lines"),
            ({"tests/app.spec.ts": None, "tests/ring.spec.ts": "it('is new', () => { expect(1).toBe(1) })\n"}, "tests/app.spec.ts: a test was deleted"),
        ):
            with self.subTest(reason=reason):
                self.edits = edits
                self.work()
                self.assertIn(reason, self.github.said(1)[-1])
                self.assertEqual(self.labels(1), {QUEUE, HELD})
                self.github.issues[1]["labels"].discard(HELD)
        self.assertEqual(self.github.branches(), [LIVE, MAIN])

    def test_a_new_test_that_is_switched_off_goes_back_to_the_agent_once(self):
        self.queued()
        tries = iter(({"src/app.ts": "whole\n", "tests/ring.spec.ts": "it.skip('is new', () => {})\n"}, {"tests/ring.spec.ts": "it('is new', () => { expect(1).toBe(1) })\n"}))
        self.edits = lambda state: next(tries)
        self.assertIn("PR #2, round 1, $0.50", self.work())
        self.assertEqual((len(self.prompts), self.notices()), (2, []))
        self.assertTrue(self.prompts[1].startswith(self.prompts[0]))
        self.assertIn("+it.skip('is new', () => {})", self.prompts[1])
        self.assertIn("It was refused: tests/ring.spec.ts: a test was switched off.", self.prompts[1])

    def test_the_agent_hears_only_once_of_a_test_and_never_of_anything_else(self):
        self.queued()
        off = {"tests/ring.spec.ts": "it.skip('is new', () => {})\n"}
        for edits, runs in ((off, 2), ({**off, "src/app.ts": "const token = '%s'\n" % TOKEN}, 1), ({"tests/app.spec.ts": None}, 1), ({**off, ".github/workflows/helper.yml": "on: push\n"}, 1)):
            with self.subTest(edits=list(edits)):
                self.prompts, self.edits = [], edits
                self.assertEqual(self.work(), "Issue #1: blocked by the safety check")
                self.assertEqual((len(self.prompts), self.labels(1)), (runs, {QUEUE, HELD}))
                self.github.issues[1]["labels"].discard(HELD)
        # What the first try has done well does not cover what the second one does badly.
        tries = iter((off, {"tests/ring.spec.ts": None, "tests/app.spec.ts": None}))
        self.edits = lambda state: next(tries)
        self.assertEqual(self.work(), "Issue #1: blocked by the safety check")
        self.assertIn("tests/app.spec.ts: a test was deleted", self.github.said(1)[-1])
        self.assertEqual(self.github.branches(), [LIVE, MAIN])

    def test_a_migration_that_the_database_has_refused_can_be_corrected(self):
        self.queued("Going live fails: the database", "The database refused `worker/migrations/0001_start.sql`. Correct this file itself.")
        self.edits = {"worker/migrations/0001_start.sql": "CREATE TABLE players (id INTEGER, name TEXT);\n"}
        self.assertIn("Issue #1: PR #2", self.work())
        self.github.finish_ci()
        self.assertEqual(self.work(), "PR #2 is green and approved and set to merge")

    def test_a_test_file_may_move(self):
        self.queued()
        self.edits = {"tests/app.spec.ts": None, "tests/game/app.spec.ts": "it('works', () => {})\n"}
        self.assertIn("PR #2", self.work())

    def test_an_issue_that_is_closed_meanwhile_brings_no_change(self):
        self.queued()

        def meanwhile(state):
            self.github.issues[1]["state"] = "CLOSED"
            return {"src/app.ts": "whole\n"}

        self.edits = meanwhile
        self.assertEqual(self.work(), "Issue #1: closed meanwhile, the fix is dropped")
        self.assertEqual((self.github.branches(), self.github.pulls), ([LIVE, MAIN], {}))

    def test_an_answer_that_got_through_is_not_given_twice(self):
        self.queued()
        with patch.object(issues, "relabel", side_effect=RuntimeError("no labels now")), patch.object(issues, "issue_step", return_value="later"):
            self.work(2)
        self.assertEqual((len(self.github.said(1)), self.labels(1)), (1, {QUEUE}))
        self.assertIn("issue #1 got no answer: no labels now", self.log())
        with patch.object(issues, "issue_step", return_value="later"):
            self.work()
        self.assertEqual((len(self.github.said(1)), self.labels(1)), (1, {QUEUE, WORKING}))

    def test_a_missing_label_is_made(self):
        self.assertFalse(self.github.labels & set(issues.LABELS))
        self.queued()
        self.work()
        self.assertTrue(set(issues.LABELS) <= self.github.labels)
        made = len(self.github.called("label", "create"))
        with patch.object(self.github, "issue_edit", side_effect=RuntimeError("something else")), self.assertRaisesRegex(RuntimeError, "something else"):
            issues.relabel("issue", 1, (HELD,))
        self.assertEqual(len(self.github.called("label", "create")), made)

    def test_an_issue_that_is_opened_again_gets_a_new_fix(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        self.work()
        self.github.finish_ci()
        self.github.reopen(1)
        self.github.comment(1, "It still fails on Safari.")
        self.edits = {"src/app.ts": "whole and better\n"}
        self.assertIn("no issue waits", self.work())
        self.now += issues.SETTLE_SECONDS
        self.assertIn("Issue #1: PR #3, round 1", self.work())
        self.assertIn("It still fails on Safari.", self.prompts[-1])
        self.assertEqual(sum("picked this up" in text for text in self.github.said(1)), 2)

    def test_a_pull_request_that_was_closed_stops_its_issue(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        self.work()
        self.github.pulls[2]["state"] = "CLOSED"
        self.assertIn("no issue waits", self.work())
        self.assertEqual(self.labels(1), {QUEUE, HELD})
        self.assertIn("Its pull request #2 was closed without a merge.", self.notices()[0])
        self.github.issues[1]["labels"].discard(HELD)
        self.assertIn("Issue #1: PR #3", self.work())

    def test_an_issue_that_somebody_else_fixes_is_not_fixed_twice(self):
        self.queued()
        self.push("feature", {"src/app.ts": "whole\n"})
        number = self.github.open_pull("feature", body="Fixes #1", isDraft=True)
        self.assertIn("no issue waits", self.work())
        self.assertIn("Pull request #2 is about this already", self.github.said(1)[0])
        self.assertEqual((self.labels(1), self.prompts), ({QUEUE, IN_PR}, []))
        self.github.pulls[number]["state"] = "CLOSED"
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("Issue #1: PR #3", self.work())

    # ----- Strangers

    def test_a_branch_in_a_fork_with_one_of_our_names_changes_nothing(self):
        self.queued()
        self.github.open_from_a_fork("agent/issue-1", body="Fixes #1")
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("Issue #1: PR #3, round 1", self.work())
        self.assertIn("The fix is in pull request #3.", self.github.said(1)[-1])
        self.assertIn("PR #3 waits for CI", self.work())
        self.github.finish_ci()
        self.assertEqual([self.github.pulls[number]["state"] for number in (2, 3)], ["OPEN", "MERGED"])
        self.github.open_from_a_fork("agent/issue-1")
        self.github.reopen(1)
        self.now += issues.SETTLE_SECONDS
        self.edits = {"src/app.ts": "whole and better\n"}
        self.assertIn("Issue #1: PR #5, round 1", self.work(), "the newest pull request of this name is one of the stranger")

    def test_a_fork_does_not_keep_a_red_main_from_its_repair(self):
        self.github.open_from_a_fork("agent/repair-main")
        self.push(MAIN, {"src/app.ts": "broken\n"})
        self.github.finish_ci()
        self.assertEqual(self.work(), "main failed CI: repeating the failed jobs once")
        self.github.finish_ci()
        self.work()
        self.now += LATE
        self.edits = {"src/app.ts": "whole\n"}
        self.assertEqual(self.work(), "main: PR #2, $0.25")

    def test_strangers_cannot_hide_the_work_of_the_owner_by_their_number(self):
        self.queued()
        self.other_pull("feature", {"src/other.ts": "whole\n"})
        self.github.finish_ci()
        for _ in range(210):
            self.github.open_issue("Spam", author="stranger")
        for number in range(110):
            self.github.open_from_a_fork("spam-%d" % number)
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("Issue #1: PR #", self.work())
        self.assertIn("picked this up", self.github.said(1)[0])
        self.now += LATE
        self.assertEqual(self.work(), "PR #2 is green and set to merge")
        self.assertEqual(len(self.notices()), 1)

    def test_nothing_is_merged_while_github_would_show_the_real_address(self):
        self.other_pull("feature", {"package.json": "{}\n"})
        self.github.finish_ci()
        self.now += LATE
        self.github.address = MAIL
        self.queued()
        self.assertIn("every merge would publish the e-mail address of the account", self.work(3))
        self.assertIn("picked this up", self.github.said(2)[0], "the desk stays open")
        with self.assertRaisesRegex(SystemExit, "Not approved. GitHub would write the real e-mail address"):
            self.run_tool("approve", "1")
        self.assertEqual((len(self.notices()), self.prompts, self.github.approvals), (1, [], []))
        self.assertIn('switch on "Keep my email addresses private"', self.notices()[0])
        self.assertNotIn(MAIL, self.log() + "".join(self.notices()))
        self.github.address = "1+name" + "@users.noreply.github.com"
        self.work()
        self.now += LATE
        self.assertEqual(self.work(), "PR #1 is green and approved and set to merge")

    # ----- Runs that are cut off, and two at the same time

    def test_a_run_that_was_cut_off_goes_on(self):
        self.queued()

        def cut_off(state):
            self.assertEqual(self.state()["rounds"], {"1": 1})
            self.write("src/app.ts", "half", issues.clone())
            (issues.clone() / ".git" / "index.lock").write_text("")
            raise KeyboardInterrupt

        self.edits = cut_off
        with self.assertRaises(KeyboardInterrupt):
            self.work()
        self.assertEqual(self.labels(1), {QUEUE, WORKING})
        self.edits = {"src/new.ts": "whole\n"}
        self.assertIn("Issue #1: PR #2, round 2", self.work())
        self.assertEqual(self.g(self.origin, "diff", "--name-only", MAIN, "agent/issue-1"), "src/new.ts")
        self.assertNotIn("a new clone", self.log())
        self.assertEqual(sum("picked this up" in text for text in self.github.said(1)), 1)

    def test_a_clone_that_broke_is_made_again(self):
        git = issues.clone() / ".git"
        (git / "refs").mkdir(parents=True)  # Cut off in the middle.
        (git / "HEAD").write_text("ref: refs/heads/main")
        above = issues.folder().parent  # git takes the next repository above when it finds none in its own folder.
        self.g(above, "clone", "-q", "--no-checkout", str(self.origin), "theirs")
        (above / "theirs" / ".git").rename(above / ".git")
        self.write("src/app.ts", "unsaved work of somebody", above)
        for damage in (lambda: None, lambda: (git / "HEAD").write_text("nonsense")):
            damage()
            issues.prepare("work", "origin/main")
            self.assertEqual(self.g(issues.clone(), "status", "--porcelain"), "")
            self.assertEqual(self.g(issues.clone(), "rev-parse", "HEAD"), self.tip(MAIN))
        self.assertEqual((above / "src/app.ts").read_text(encoding="utf-8"), "unsaved work of somebody")
        self.assertEqual(self.log().count("a new clone, because the old one does not work"), 1)

    def test_trouble_of_the_pc_costs_no_round(self):
        self.queued()
        with patch.object(issues, "prepare", side_effect=PermissionError("Access is denied")):
            self.assertIn("ERROR: PermissionError", self.work(4))
        self.assertEqual(self.state()["rounds"], {"1": 0})

    def test_what_a_cut_off_run_left_undone_is_done_later(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        with patch.object(issues, "tell_pull", side_effect=RuntimeError("cut off")):
            self.assertIn("cut off", self.work())
        self.assertEqual((self.labels(1), self.github.pulls[2]["autoMergeRequest"]), ({QUEUE, WORKING}, None))
        self.assertIn("waits for CI", self.work())
        self.assertEqual(self.labels(1), {QUEUE, IN_PR})
        self.assertIn("pull request #2", self.github.said(1)[-1])
        self.github.finish_ci()
        self.assertEqual(self.work(), "PR #2 is green and set to merge")
        self.assertEqual((self.github.issues[1]["state"], len(self.prompts)), ("CLOSED", 1))

    def test_a_second_run_does_nothing_while_the_first_one_works(self):
        code = (
            "import sys, time\nsys.path.insert(0, %r)\nimport auto_sync as base, issues\nbase.use(%r, %r, %r)\n"
            "issues.advance = lambda state: (time.sleep(3), 'done')[1]\nraise SystemExit(issues.main(['work']))"
        ) % (str(HERE), str(self.live), str(base.HOME), str(base.WORK))
        both = [subprocess.Popen([sys.executable, "-I", "-B", "-c", code], stdout=subprocess.PIPE) for _ in range(2)]
        said = sorted(proc.communicate(timeout=60)[0].decode().strip() for proc in both)
        self.assertEqual(said, ["Nothing to do: another run is active", "done"])
        self.assertEqual([proc.returncode for proc in both], [0, 0])


class PullTests(Life):
    # ----- Pull requests of others

    def test_a_failed_pull_request_of_another_agent_is_repeated_then_repaired(self):
        number, tip = self.other_pull("feature", {"src/app.ts": "broken\n"}, title="Add colours")
        self.github.finish_ci()
        self.assertEqual(self.work(), "PR #1 failed CI: repeating the failed jobs once")
        self.assertIn("no issue waits", self.work())
        self.github.finish_ci()
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("no issue waits", self.work())
        self.now += LATE
        self.assertIn("PR #1: repaired, round 1", self.work())
        self.assertEqual((self.at("feature", "src/app.ts"), self.g(self.origin, "rev-parse", "feature^")), ("whole", tip))
        for text in ("Add colours", "+broken", "AssertionError: expected 'broken' to be 'whole'"):
            self.assertIn(text, self.prompts[-1])
        self.github.finish_ci()
        self.assertIn("no issue waits", self.work())
        self.now += LATE
        self.assertEqual(self.work(), "PR #1 is green and set to merge")
        self.assertEqual((self.github.pulls[number]["state"], self.at(MAIN, "src/app.ts")), ("MERGED", "whole"))

    def test_a_failure_by_chance_needs_no_repair(self):
        _, tip = self.other_pull("feature", {"src/app.ts": "fine\n"}, autoMergeRequest="--squash")
        self.github.flaky.add(tip)
        self.github.finish_ci()
        self.work()
        self.github.finish_ci()
        self.assertEqual((self.github.pulls[1]["state"], self.prompts), ("MERGED", []))

    def test_drafts_forks_and_other_accounts_are_never_touched(self):
        for number, more in enumerate(({"isDraft": True}, {"isCrossRepository": True}, {"author": "stranger"}, {"labels": {HELD}}), 1):
            self.other_pull("feature-%d" % number, {"src/app.ts": "broken\n"}, **more)
        self.github.finish_ci()
        self.now += LATE
        self.assertIn("no issue waits", self.work(3))
        self.assertEqual([call for call in self.github.calls if call[0] == "pr" and call[1] != "list" or call[0] == "run"], [])

    def test_a_repair_never_overwrites_a_commit_that_arrived_meanwhile(self):
        _, tip = self.other_pull("feature", {"src/app.ts": "broken\n"})
        self.github.finish_ci()
        self.work()
        self.github.finish_ci()
        self.work()
        self.now += LATE
        newer = []

        def meanwhile(state):
            newer.append(self.push("feature", {"src/app.ts": "whole, by its author\n"}, "feature"))
            return {"src/app.ts": "whole, by the agent\n"}

        self.edits = meanwhile
        self.assertIn("repair dropped", self.work())
        self.assertEqual((self.tip("feature"), self.notices()), (newer[0], []))

    def conflict(self, name="src/app.ts", **files):
        _, tip = self.other_pull("feature", {name: "feature\n"})
        merged = self.judge(self.push(MAIN, {name: "main\n"}))
        self.judge(tip)
        self.assertIn("no issue waits", self.work())
        self.now += LATE
        return tip, merged

    def test_a_conflict_is_resolved_with_both_histories(self):
        tip, merged = self.conflict()
        self.edits = {"src/app.ts": "feature and main\n"}
        self.assertIn("PR #1: conflict resolved, round 1", self.work())
        self.assertIn("these files conflict: src/app.ts", self.prompts[-1])
        self.assertEqual(self.at("feature", "src/app.ts"), "feature and main")
        self.assertEqual(self.g(self.origin, "rev-parse", "feature^1", "feature^2").split(), [tip, merged])
        self.github.finish_ci()
        self.work()
        self.now += LATE
        self.work()
        self.assertEqual(self.github.pulls[1]["state"], "MERGED")

    def test_an_unresolved_conflict_is_not_published(self):
        tip, _ = self.conflict()
        self.edits = {"docs/notes.md": "I gave up.\n"}
        self.assertIn("blocked by the safety check", self.work())
        self.assertIn("src/app.ts: unresolved conflict", self.notices()[0])
        self.assertEqual((self.tip("feature"), self.labels(1)), (tip, {HELD}))

    def test_nobody_joins_two_versions_of_a_file_that_a_tool_writes(self):
        tip, _ = self.conflict("package-lock.json")
        self.assertIn("conflict needs the owner", self.work())
        self.assertEqual((self.prompts, self.tip("feature")), ([], tip))
        self.assertIn("that a tool writes: package-lock.json", self.notices()[0])

    def test_a_conflict_of_the_agents_own_fix_is_fixed_anew(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        self.work()
        self.judge(self.push(MAIN, {"src/app.ts": "main\n"}))
        self.edits = {"src/app.ts": "main and whole\n"}
        self.assertIn("Issue #1: PR #2, round 2", self.work())
        self.assertIn("An earlier fix conflicted", self.prompts[-1])
        self.assertEqual(self.g(self.origin, "rev-parse", "agent/issue-1^"), self.tip(MAIN))
        self.assertEqual(sum("The fix is in pull request" in text for text in self.github.said(1)), 1)

    def test_three_failed_repairs_stop_the_pull_request(self):
        self.queued()
        for number in range(1, 4):
            self.edits = {"src/app.ts": "broken %d\n" % number}
            self.assertIn("round %d" % number, self.work())
            self.github.finish_ci()
            self.assertIn("repeating", self.work())
            self.github.finish_ci()
        self.assertEqual(self.work(), "PR #2: stopped after 3 rounds")
        self.assertEqual((self.labels(2), len(self.prompts), len(self.notices())), ({HELD}, 3, 1))
        self.assertIn("PR #2 needs you\n", self.notices()[0])
        self.assertIn("take the label `needs-owner` away", self.github.said(2)[-1])
        self.assertIn("no issue waits", self.work())
        self.github.comment(2, "Try it without the timer.")
        self.github.pulls[2]["labels"].clear()
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("PR #2: repaired, round 2", self.work())
        self.assertIn("Try it without the timer.", self.prompts[-1])
        self.assertNotIn("Paused for the owner", self.prompts[-1])

    def test_one_pull_request_that_always_errs_does_not_block_the_others(self):
        self.other_pull("feature", {"src/app.ts": "whole\n"})
        self.github.finish_ci()
        self.work()
        self.now += LATE
        self.queued()
        self.edits = {"src/new.ts": "whole\n"}
        with patch.object(issues, "set_to_merge", side_effect=RuntimeError("Auto merge is not allowed for this repository")):
            for _ in range(3):
                self.assertIn("PR #1: ERROR: Auto merge is not allowed", self.work())
        self.assertEqual(self.labels(1), {HELD})
        self.assertIn("Issue #2: PR #3", self.work())

    def test_a_pull_request_that_does_not_move_is_told_once(self):
        self.other_pull("feature", {"src/app.ts": "whole\n"}, autoMergeRequest="--squash")
        self.work()
        self.now += base.CI_OVERDUE_SECONDS + 1
        self.work(3)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("PR #1 does not move\nCI gives no result", self.notices()[0])

    # ----- Approvals

    def test_a_green_pull_request_that_waits_for_an_approval_gets_it(self):
        self.queued()
        self.edits = {"tools/automation/new.py": "x = 1\n"}
        self.work()
        self.github.finish_ci()
        self.assertEqual(self.github.checks[self.tip("agent/issue-1"), "owner-approval"], "waiting")
        self.assertEqual(self.work(), "PR #2 is green and approved and set to merge")
        self.assertEqual((self.github.approvals[0]["environment_ids"], self.github.approvals[0]["state"]), ([3], "approved"))
        self.github.finish_ci()
        self.assertEqual(self.github.pulls[2]["state"], "MERGED")

    def test_a_failed_approval_check_is_repeated_once(self):
        _, tip = self.other_pull("feature", {"src/app.ts": "whole\n"}, autoMergeRequest="--squash")
        self.judge(tip)
        self.github.checks[tip, "owner-approval"] = "failure"
        self.github.runs[7] = {"sha": tip, "path": ".github/workflows/owner-approval.yml", "state": "failure"}
        self.assertEqual(self.work(), "PR #1 failed the check owner-approval: repeating the failed jobs once")
        self.github.finish_ci()
        self.assertEqual(self.github.pulls[1]["state"], "MERGED")

    def test_the_command_approves_only_a_ready_pull_request_of_the_owner(self):
        self.other_pull("feature", {"package.json": "{}\n"})
        self.github.finish_ci()
        for change in ({"isCrossRepository": True}, {"author": {"login": "stranger"}}, {"isDraft": True}, {"baseRefName": "feature"}, {"labels": {HELD}}):
            with patch.dict(self.github.pulls[1], change), self.assertRaises(SystemExit, msg=change):
                self.run_tool("approve", "1")
        self.assertEqual(self.github.approvals, [])
        self.assertEqual(self.run_tool("approve", "1"), "Approved PR #1.")
        self.assertEqual(self.run_tool("approve", "1"), "PR #1 already passed the check owner-approval.")
        self.assertEqual(len(self.github.approvals), 1)
        self.github.trouble = base.Offline("gh pr failed (exit 1): error connecting to api.github.com")
        self.assertIn("ERROR: gh pr failed", self.run_tool("approve", "1"))

    # ----- Red branches

    def test_a_red_main_is_repaired_before_anything_else(self):
        self.push(MAIN, {"src/app.ts": "broken\n"})
        self.other_pull("feature", {"src/other.ts": "broken\n"})
        self.queued()
        self.github.finish_ci()
        self.assertEqual(self.work(), "main failed CI: repeating the failed jobs once")
        self.assertIn("picked this up", self.github.said(2)[0])
        self.github.finish_ci()
        self.assertEqual(self.work(), "Nothing to do: main fails CI, new fixes wait")
        self.now += LATE
        self.edits = {"src/app.ts": "whole\n"}
        self.assertEqual(self.work(), "main: PR #3, $0.25")
        self.assertEqual(self.github.pulls[3]["autoMergeRequest"], "--squash")
        self.assertIn("CI fails on main at", self.prompts[0])
        self.assertIn("new fixes wait", self.work())
        self.github.finish_ci()
        self.assertEqual(self.at(MAIN, "src/app.ts"), "whole")
        self.github.finish_ci()
        self.assertIn("PR #1 failed CI", self.work())
        self.assertEqual(len(self.prompts), 1)

    def test_a_red_live_branch_is_repaired_with_its_history(self):
        red = self.push(LIVE, {"src/app.ts": "broken\n"})
        self.github.finish_ci()
        self.work()
        self.github.finish_ci()
        self.work()
        self.now += LATE
        self.edits = {"src/app.ts": "whole\n"}
        self.assertIn("the live branch: PR #1", self.work())
        self.assertEqual(self.github.pulls[1]["autoMergeRequest"], "--merge")
        self.assertEqual(self.g(self.origin, "rev-parse", "agent/repair-live^"), red)
        self.github.finish_ci()
        self.assertTrue(self.github.contains(red, MAIN))

    def test_a_branch_that_the_agent_cannot_repair_is_told_once(self):
        self.push(MAIN, {"src/app.ts": "broken\n"})
        for _ in range(2):
            self.github.finish_ci()
            self.work()
        self.now += LATE
        with patch.object(issues, "run_agent", side_effect=RuntimeError("the coding agent stopped: error_max_budget_usd")) as agent:
            self.assertEqual(self.work(), "main: not repaired")
            self.assertIn("new fixes wait", self.work(3))
        self.assertEqual((agent.call_count, len(self.notices()), self.github.branches()), (1, 1, [LIVE, MAIN]))
        self.assertIn("CI fails on main\nThe fixing agent did not repair it: the coding agent stopped", self.notices()[0])

    def test_no_live_branch_on_github_is_no_error(self):
        self.g(self.origin, "update-ref", "-d", "refs/heads/" + LIVE)
        self.assertIn("no issue waits", self.work())

    # ----- The boards of a day

    def daily(self, day, text="{}\n"):
        return self.other_pull("daily/" + day, {"daily/2027/%s.json" % day: text}, title="Boards for " + day)

    def test_green_boards_are_merged_like_any_pull_request(self):
        self.daily("2027-01-03")
        self.github.finish_ci()
        self.work()
        self.now += LATE
        self.assertEqual(self.work(), "PR #1 is green and set to merge")
        self.assertEqual(self.at(MAIN, "daily/2027/2027-01-03.json"), "{}")

    def test_red_boards_are_closed_and_the_agent_gets_an_issue_about_the_tool(self):
        self.daily("2027-01-03", "broken\n")
        self.github.finish_ci()
        self.assertIn("repeating the failed jobs once", self.work())
        self.github.finish_ci()
        self.assertIn("no issue waits", self.work())
        self.now += LATE
        self.assertIn("PR #1: closed. CI still fails after a second run.", self.work())
        self.assertEqual((self.github.pulls[1]["state"], self.github.branches(), self.prompts), ("CLOSED", [LIVE, MAIN], []))
        issue = self.github.issues[2]
        self.assertEqual((issue["title"], issue["labels"]), (issues.DAILY_ISSUE, {"bug", QUEUE}))
        for text in ("pull request #1", "Do not write or change boards", "AssertionError: expected 'broken'"):
            self.assertIn(text, issue["body"])
        self.assertIn("issues/2", self.github.said(1)[-1])
        self.assertEqual(self.wake.call_count, 0)
        issue["labels"].add(HELD)
        self.daily("2027-01-04", "broken\n")
        for _ in range(2):
            self.github.finish_ci()
            self.work()
        self.now += LATE
        self.assertIn("PR #3: closed", self.work())
        self.assertEqual(len(self.github.issues), 1)

    def test_boards_in_conflict_are_closed_without_an_issue(self):
        self.daily("2027-01-03")
        self.judge(self.push(MAIN, {"daily/2027/2027-01-03.json": "[]\n"}))
        self.work()
        self.now += LATE
        self.assertIn("The next event makes these days again", self.work())
        self.assertEqual((self.github.issues, self.prompts, self.notices()), ({}, [], []))

    # ----- Notes about what is live

    def test_notes_wait_until_github_takes_them(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        self.work()
        self.github.finish_ci()
        self.github.trouble = base.Offline("gh api failed (exit 1): error connecting to api.github.com")
        self.assertIn("come later: Offline", issues.tell_live(self.tip(MAIN)))
        self.github.trouble = None
        self.work()
        for number in (1, 2):
            self.assertEqual(sum(text.startswith("Live since") for text in self.github.said(number)), 1)
        self.assertEqual([path.name for path in issues.live_notes().glob("*.json")], ["last.json"])
        (issues.live_notes() / "last.json").unlink()
        self.assertEqual(issues.tell_live(self.tip(MAIN)), "Sent 0 notes")

    def test_a_note_that_never_gets_through_blocks_nothing_and_ends_after_a_day(self):
        self.queued()
        self.edits = {"src/app.ts": "whole\n"}
        with patch.object(issues, "merged_pulls", side_effect=RuntimeError("gh api failed (exit 1): gh: Not Found (HTTP 404)")):
            self.assertIn("come later", issues.tell_live("0" * 40))
            self.assertIn("PR #2", self.work())
            self.assertEqual(len(list(issues.live_notes().glob("[0-9]*.json"))), 1)
            self.now += issues.NOTE_SECONDS + 60
            self.work()
        self.assertEqual(len(list(issues.live_notes().glob("[0-9]*.json"))), 0)
        self.assertIn("given up for 0000000", self.log())

    def test_only_what_a_version_brought_is_told_and_no_stranger(self):
        for number, name in ((1, "one"), (2, "two")):
            self.push(name, {"src/%s.ts" % name: "whole\n"})
            self.github.open_pull(name, autoMergeRequest="--squash")
        self.github.open_issue(author="stranger")
        self.push("three", {"src/three.ts": "whole\n"})
        self.github.open_pull("three", body="Fixes #3", autoMergeRequest="--squash")
        self.github.merge(self.github.pulls[1])
        first = self.tip(MAIN)
        self.assertEqual(issues.tell_live(first), "Sent 1 notes")
        self.github.merge(self.github.pulls[2])
        self.github.merge(self.github.pulls[4])
        self.push(MAIN, {"src/by-hand.ts": "whole\n"})
        self.assertEqual(issues.tell_live(self.tip(MAIN)), "Sent 2 notes")
        self.assertEqual([len(self.github.said(number)) for number in (1, 2, 3, 4)], [1, 1, 0, 1])

    # ----- The watch over the sync

    def test_a_silent_sync_is_told_once(self):
        base.write_json(base.state_path(), {"checkedUTC": "2026-12-27T00:00:00Z"})
        self.work(issues.SILENT_RUNS)
        self.assertEqual(self.notices(), [])
        self.work(3)
        self.assertEqual(len(self.notices()), 1)
        self.assertIn("The sync of the live folder has not run", self.notices()[0])


ANSWER = {"type": "result", "subtype": "success", "is_error": False, "result": "Done.", "total_cost_usd": 0.5, "terminal_reason": "completed"}


def alive(pid):
    listed = subprocess.run(["tasklist.exe", "/FI", "PID eq %d" % pid, "/NH", "/FO", "CSV"] if WINDOWS else ["ps", "-o", "stat=", "-p", str(pid)], stdout=subprocess.PIPE)
    said = listed.stdout.decode("utf-8", "replace")
    return '"%d"' % pid in said if WINDOWS else said.strip()[:1] not in ("", "Z")


class CodingAgentTests(unittest.TestCase):
    """The program itself is made up, its answers are real ones."""

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(ignore_cleanup_errors=True))).resolve()
        for name in ("ROOT", "HOME", "WORK"):
            self.enterContext(patch.object(base, name, self.root / name))
        self.enterContext(patch.object(base, "user_variables", return_value={}))
        issues.clone().mkdir(parents=True)
        self.attend = self.enterContext(patch.object(issues, "attend"))

    def run_program(self, code, prompt="Fix it, 请."):
        with patch.object(issues, "agent_command", return_value=[sys.executable, "-I", "-c", code]):
            return issues.run_agent({}, prompt)

    def test_the_prompt_goes_in_and_the_summary_comes_out(self):
        code = "import json, os, sys; print(json.dumps({**%r, 'result': ' '.join([sys.stdin.buffer.read().decode(), os.path.basename(os.getcwd())])}))" % ANSWER
        self.assertEqual(self.run_program(code), ("Fix it, 请. repo", 0.5))

    def test_the_agent_gets_no_secret(self):
        code = "import json, os; print(json.dumps({**%r, 'result': json.dumps(dict(os.environ))}))" % ANSWER
        with patch.dict(os.environ, {base.TOKEN_NAME: "made-up-login", "GH_TOKEN": "made-up-login", "SOME_API_KEY": "made-up", "CLAUDE_CODE_X": "1", "ANTHROPIC_API_KEY": "made-up"}):
            known = json.loads(self.run_program(code)[0])
        self.assertNotIn("made-up", " ".join(known.values()))
        self.assertTrue({name.upper() for name in known} <= base.KEPT_VARIABLES | {"DISABLE_AUTOUPDATER", "LC_CTYPE"}, sorted(known))

    def test_the_agent_can_run_nothing_and_read_nothing_else(self):
        command = issues.agent_command()
        options = dict(zip(command[1:], command[2:]))
        self.assertEqual(options["--tools"], "Read,Edit,Write,Grep,Glob")
        self.assertEqual((options["--permission-mode"], options["--permission-prompts"]), ("acceptEdits", "none"))
        self.assertEqual((options["--max-budget-usd"], options["--setting-sources"]), ("5", "project"))
        for flag in ("--restricted", "--strict-mcp-config", "--no-session-persistence"):
            self.assertIn(flag, command)
        settings = json.loads(options["--settings"])
        self.assertTrue(settings["disableAllHooks"])
        deny = settings["permissions"]["deny"]
        self.assertTrue({"Read(.git/**)", "Edit(.git/**)", "Edit(.claude/**)"} <= set(deny))
        self.assertTrue(any(rule.endswith("/ROOT/**)") for rule in deny) and any(rule.endswith("/HOME/**)") for rule in deny))
        self.assertFalse(any(rule.endswith("/WORK/**)") for rule in deny))

    def test_the_desk_stays_open_while_the_agent_works(self):
        code = "import json, time; time.sleep(1.2); print(json.dumps(%r))" % ANSWER
        with patch.object(issues, "DESK_SECONDS", 0.2):
            self.assertEqual(self.run_program(code)[0], "Done.")
        self.assertGreater(self.attend.call_count, 1)

    def test_what_stops_the_agent_is_told_apart(self):
        def answer(**changes):
            return json.dumps({**ANSWER, "is_error": True, **changes})

        for said, kind in (
            (answer(result="Not logged in \u00b7 Please run /login", api_error="no_credential", terminal_reason="api_error"), issues.AgentSignedOut),
            (answer(result="Failed to authenticate: OAuth session expired and could not be refreshed", terminal_reason="api_error"), issues.AgentSignedOut),
            (answer(result="You've hit your limit \u00b7 resets 3pm"), issues.Outside),
            (answer(result="API Error: 529 Overloaded", terminal_reason="api_error"), issues.Outside),
            ("", issues.Outside), ("[]", issues.Outside), ("Segmentation fault", issues.Outside),
            (answer(subtype="error_max_budget_usd", result=None), RuntimeError), (answer(subtype="error_during_execution", result=""), RuntimeError),
        ):
            with self.subTest(said=said[-90:]), self.assertRaises(RuntimeError) as caught:
                issues.read_answer(said, "error: unknown option")
            self.assertIs(type(caught.exception), kind, said)
        self.assertEqual(issues.read_answer("[1, %s]" % json.dumps(ANSWER), ""), ("Done.", 0.5))
        with self.assertRaisesRegex(issues.Outside, "did not answer: error: unknown option"):
            issues.read_answer("", "error: unknown option\n")

    def test_a_program_that_is_not_there_is_not_the_fault_of_the_issue(self):
        with patch.object(issues, "agent_command", return_value=[str(self.root / "no-such-program")]), self.assertRaises(issues.Outside):
            issues.run_agent({}, "x")

    TWO = "import os, subprocess, sys, time\nchild = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(90)'])\n" \
          "open('pids.new', 'w').write('%d %d' % (os.getpid(), child.pid)); os.replace('pids.new', 'pids.txt')\ntime.sleep(90)"

    def pids(self):
        path = issues.clone() / "pids.txt"
        end = time.monotonic() + 30
        while not path.exists() and time.monotonic() < end:
            time.sleep(0.05)
        return [int(pid) for pid in path.read_text().split()]

    def assertGone(self, pids):
        end = time.monotonic() + 20
        while any(alive(pid) for pid in pids) and time.monotonic() < end:
            time.sleep(0.1)
        self.assertEqual([pid for pid in pids if alive(pid)], [])

    def test_the_time_limit_ends_the_agent_and_all_that_it_started(self):
        with patch.object(issues, "AGENT_SECONDS", 4), self.assertRaisesRegex(RuntimeError, "was not ready"):
            self.run_program(self.TWO)
        self.assertGone(self.pids())

    @unittest.skipUnless(WINDOWS, "needs a job of Windows")
    def test_a_run_that_is_killed_takes_the_agent_with_it(self):
        code = (
            "import sys\nsys.path.insert(0, %r)\nimport auto_sync as base, issues\nbase.use(%r, %r, %r)\n"
            "issues.agent_command = lambda: [sys.executable, '-I', '-c', %r]\nissues.run_agent({}, 'x')"
        ) % (str(HERE), str(base.ROOT), str(base.HOME), str(base.WORK), self.TWO)
        run = subprocess.Popen([sys.executable, "-I", "-B", "-c", code])
        pids = self.pids()
        self.assertTrue(all(alive(pid) for pid in pids))
        run.kill()
        run.wait(20)
        self.assertGone(pids)


if __name__ == "__main__":
    unittest.main()
