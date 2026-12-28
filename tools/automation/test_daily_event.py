"""Tests of the half-monthly event: a whole one on a made-up GitHub, with a made-up maker of boards."""
import contextlib
import io
import subprocess
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import daily_event
import issues
from test_auto_sync import MAIN, World

LAST, NEW = "daily/2027/2027-01-10.json", "daily/2027/2027-01-11.json"
FACTORS = daily_event.FACTORS


class DailyEventTests(World):
    def setUp(self):
        super().setUp()
        self.judge(self.push(MAIN, {LAST: "ten\n", FACTORS: "{}\n"}))
        self.calls, self.half, self.extra, self.factors, self.trouble = [], 1, {}, None, {}
        self.enterContext(patch.object(issues, "folder", issues.folder))
        self.enterContext(patch.object(issues, "address_is_hidden", lambda: True))
        self.enterContext(patch.object(daily_event, "node", self.node))
        real = base.run
        self.enterContext(patch.object(base, "run", lambda args, **more: self.done("") if "ci" in args[1:2] else real(args, **more)))
        self.branch = "daily/" + datetime.now(timezone.utc).strftime("%Y-%m-%d")

    def done(self, text, code=0):
        return subprocess.CompletedProcess([], code, text.encode(), b"")

    def node(self, tool, command, *args, ok=(0,), timeout=0):
        self.assertEqual(tool, "tools/daily.ts")
        self.calls.append(command)
        clone = issues.clone()
        if command in self.trouble:
            raise RuntimeError(self.trouble[command])
        if command == "ensure":
            if self.half:
                self.half -= 1
                return self.done("half", daily_event.MORE_TO_DO)
            for name, text in {NEW: "eleven\n", **self.extra}.items():
                self.write(name, text, clone)
        if command == "replace":
            self.write("daily/%s/%s.json" % (args[0][:4], args[0]), "another %s\n" % args[1], clone)
        if command == "measure":
            (clone / args[0]).write_text("{}", encoding="utf-8")
        if command == "calibrate" and self.factors:
            self.write(FACTORS, self.factors, clone)
        return self.done({"status": "21 days in stock", "check": "22 days, 0 faults", "show": "1  ring\nscratch/daily/%s.png" % (args or ("",))[0]}.get(command, command))

    def tool(self, *args, code=0):
        with contextlib.redirect_stdout(io.StringIO()) as said:
            self.assertEqual(daily_event.main(list(args)), code)
        return said.getvalue().strip()

    def test_a_whole_event(self):
        said = self.tool("begin")
        self.assertEqual(self.calls.count("ensure"), 2)
        self.assertIn("New day 2027-01-11", said)
        self.assertRegex(said, r"Picture: .*/work/daily/repo/scratch/daily/2027-01-11\.png")
        self.assertIn("Picture:", self.tool("replace", "2027-01-11", "5"))
        said = self.tool("finish", "--note", "Rung 5 has a new figure.")
        made = self.github.pulls[1]
        self.assertIn("Pull request #1 is open and merges when CI is green", said)
        self.assertEqual((made["title"], made["headRefName"], made["autoMergeRequest"]), ("Boards of 2027-01-11", self.branch, "--squash"))
        self.assertIn("22 days, 0 faults\n\nRung 5 has a new figure.", made["body"])
        self.assertEqual((self.at(self.branch, NEW), self.at(self.branch, LAST)), ("another 5", "ten"))
        self.assertIn("Co-Authored-By: Claude", self.g(self.origin, "log", "-1", "--format=%B", self.branch))
        self.assertTrue(issues.is_daily(made))
        self.judge(self.tip(self.branch), "pending")
        self.assertIn("#1 of an earlier event is still open", self.tool("begin"))
        self.assertEqual(self.g(self.live, "status", "--porcelain"), "")

    def test_missed_events_are_covered_only_when_the_stock_runs_low(self):
        last = datetime(2027, 1, 10, tzinfo=timezone.utc)
        for ahead, words in ((daily_event.LOW, "Nothing to cover: boards for %d days ahead" % daily_event.LOW), (daily_event.LOW - 1, "Pull request #1 is open")):
            now = last - timedelta(days=ahead) + timedelta(hours=5)
            with patch.object(daily_event, "datetime", wraps=datetime) as clock:
                clock.now.side_effect = lambda zone: now
                self.assertIn(words, self.tool("cover"))
        self.assertIn("nobody has looked at these figures", self.github.pulls[1]["body"])
        with patch.object(daily_event, "days_ahead", lambda: 0):
            self.assertIn("#1 of an earlier event is still open", self.tool("cover"))

    def test_an_event_without_work_sends_nothing(self):
        with patch.object(self, "node", self.node):
            self.push(MAIN, {NEW: "eleven\n"})
            self.tool("begin")
        self.assertEqual(self.tool("finish"), "Nothing has changed, so there is no pull request.")
        self.assertEqual(self.github.pulls, {})

    def test_only_boards_and_factors_are_sent(self):
        self.extra = {"src/app.ts": "changed\n"}
        self.tool("begin")
        with self.assertRaisesRegex(SystemExit, "src/app.ts"):
            self.tool("finish")
        self.assertNotIn(self.branch, self.github.branches())

    def test_boards_go_out_when_the_real_runs_cannot_be_read(self):
        self.trouble, self.factors = {"measure": "no login"}, "half\n"
        self.assertIn("Not calibrated: no login", self.tool("begin"))
        self.tool("finish")
        self.assertEqual((self.at(self.branch, FACTORS), self.at(self.branch, NEW)), ("{}", "eleven"))

    def test_moved_factors_are_sent_with_the_boards(self):
        self.factors = '{"9-1": 1.05}\n'
        self.tool("begin")
        self.tool("finish")
        self.assertIn("The factors of the par times have moved.", self.github.pulls[1]["body"])
        self.assertEqual(self.at(self.branch, FACTORS), '{"9-1": 1.05}')

    def test_a_bad_proof_sends_nothing(self):
        self.tool("begin")
        self.trouble = {"check": "2027-01-11 rung 3: has not one solution"}
        self.assertIn("has not one solution", self.tool("finish", code=1))
        self.assertEqual(self.github.pulls, {})

    def test_nothing_is_sent_before_it_has_begun(self):
        self.tool("begin")
        issues.git("checkout", "-q", "-B", "main", "origin/main")
        with self.assertRaisesRegex(SystemExit, "run begin first"):
            self.tool("finish")

    def test_without_the_hidden_address_nothing_merges(self):
        self.tool("begin")
        with patch.object(issues, "address_is_hidden", lambda: False):
            self.assertIn("nothing merges", self.tool("finish"))
        self.assertIsNone(self.github.pulls[1]["autoMergeRequest"])


if __name__ == "__main__":
    unittest.main()
