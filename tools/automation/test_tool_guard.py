"""The guard of the go-live tool, with made-up tools in a temporary release folder. No task, no network, no real release."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
import tool_guard  # noqa: E402

base = tool_guard.base
TOOL = '''
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import helper
home = Path(sys.argv[sys.argv.index("--home") + 1])
kind = "check" if "--dry-run" in sys.argv else "run"
calls = home / "calls.txt"
before = calls.read_text().split("\\n") if calls.exists() else []
with calls.open("a") as stream:
    stream.write("%(name)s " + kind + "\\n")
if (home / "offline").exists():
    raise SystemExit(1)
%(body)s
if kind == "run":
    state = json.loads((home / "state.json").read_text())
    state["checkedUTC"] = time.strftime("%%Y-%%m-%%dT%%H:%%M:%%SZ", time.gmtime())
    (home / "state.json").write_text(json.dumps(state))
'''
TESTS = '''
import unittest
from pathlib import Path
with (Path.cwd().parents[1] / "calls.txt").open("a") as stream:
    stream.write("%(name)s tests\\n")
class Case(unittest.TestCase):
    def test(self):
        self.assertTrue(%(passes)s)
'''
CRASHES = "raise RuntimeError('made-up private text')"
CRASHES_FOR_REAL = "if kind == 'run':\n    raise RuntimeError('made-up private text')"
DOES_NOTHING = "raise SystemExit(0)"


class ToolGuardTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.addCleanup(base.use, base.ROOT, base.HOME, base.WORK)
        self.home = Path(folder.name).resolve() / "sudoku-release"
        (self.home / "live").mkdir(parents=True)
        self.write(self.home / "tools", "one")
        self.write(self.home / "releases" / ("1" * 40) / tool_guard.TOOLS, "one", tests=True)
        self.json("config.json", {"live": str(self.home / "live"), "toolCommit": "1" * 40, "installer": tool_guard.installer_id(self.home / "none")})
        self.json("state.json", {"mode": "on"})
        self.alerts = []
        for name, value in (("alert", lambda key, text: self.alerts.append(text)), ("user_variables", lambda: {})):
            patcher = patch.object(base, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = patch.object(tool_guard, "contains", lambda history, older, newer: older <= newer)
        patcher.start()
        self.addCleanup(patcher.stop)

    def json(self, name, value=None):
        if value is None:
            return base.read_json(self.home / name)
        (self.home / name).write_text(json.dumps(value), encoding="utf-8")

    def write(self, folder, name, body="", tests=False, passes=True):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "go_live.py").write_text(TOOL % {"name": name, "body": body}, encoding="utf-8")
        (folder / "helper.py").write_text("NAME = %r\n" % name, encoding="utf-8")
        if tests:
            (folder / "test_go_live.py").write_text(TESTS % {"name": name, "passes": passes}, encoding="utf-8")

    def live(self, number, name, body="", passes=True):
        """A commit with this tool went live."""
        commit = str(number) * 40
        self.write(self.home / "releases" / commit / tool_guard.TOOLS, name, body, True, passes)
        self.json("state.json", {**self.json("state.json"), "live": {"commit": commit}})
        return commit

    def turn(self, steps=("propose", "run", "tell_installer")):
        calls = self.home / "calls.txt"
        calls.unlink(missing_ok=True)
        guard = tool_guard.Guard(self.home)
        for step in steps:
            getattr(guard, step)()
            guard.save()
        return calls.read_text().split("\n")[:-1] if calls.exists() else []

    def test_a_new_version_passes_its_tests_and_a_dry_run_then_one_run_and_then_it_is_used(self):
        self.assertEqual(self.turn(), ["one run"])
        self.live(2, "two")
        self.assertEqual([self.turn(), self.turn()], [["two tests", "two check", "two run"], ["two run"]])
        self.assertEqual((self.json("tool.json")["result"], self.alerts), ("The go-live tool from 2222222 is in use", []))
        self.live(3, "three")
        self.turn()
        self.live(4, "four")
        self.assertEqual(self.turn(), ["four tests", "four check", "four run"])
        self.assertEqual(len(list((self.home / "versions").iterdir())), 2)

    def refused(self):
        """The commits of the tools that the fixing agent hears of. The tool in use files the issue, and then tells the owner."""
        return [waiting["commit"][0] for waiting in self.json("state.json").get("issues") or []]

    def test_a_version_that_fails_its_tests_here_is_never_started(self):
        self.live(2, "two", passes=False)
        self.assertEqual(self.turn(), ["two tests", "one tests", "two tests", "one run"])
        self.assertEqual(self.turn(), ["one run"])
        self.assertEqual((self.refused(), self.json("tool.json").get("current")), (["2"], None))
        self.live(3, "three")
        self.assertEqual(self.turn(), ["three tests", "three check", "three run"])

    def test_tests_that_fail_once_do_not_blame_a_version(self):
        self.live(2, "two", passes="(Path.cwd().parents[1] / 'calls.txt').read_text().count('two tests') > 1")
        self.assertEqual(self.turn(), ["two tests", "one tests", "two tests", "two check", "two run"])
        self.assertEqual((self.refused(), self.json("tool.json")["trial"]), ([], False))

    def test_when_the_one_in_use_fails_its_tests_too_the_pauses_grow_and_the_owner_hears_of_it(self):
        self.write(self.home / "releases" / ("1" * 40) / tool_guard.TOOLS, "one", tests=True, passes=False)
        self.live(2, "two", passes=False)
        pauses = []
        for _ in range(4):
            tool = self.json("tool.json")
            self.json("tool.json", {**tool, "putOff": {**(tool.get("putOff") or {}), "until": 0}})
            self.assertEqual(self.turn(), ["two tests", "one tests", "one run"])
            self.assertEqual(self.turn(), ["one run"])
            pauses.append(round((self.json("tool.json")["putOff"]["until"] - time.time()) / 60))
        self.assertEqual((pauses, self.refused(), len(self.alerts)), ([10, 20, 40, 80], [], 1))
        self.assertIn("the one in use fails in the same way: tests test_go_live.Case.", self.alerts[0])
        self.live(3, "three")
        self.assertEqual(self.turn(), ["three tests", "three check", "three run"], "a newer one does not wait")

    def test_the_real_tests_of_the_tool_are_found(self):
        found = tool_guard.tests_of(HERE)
        self.assertLessEqual({"test_go_live.GoingLive", "test_go_live.Databases", "test_tool_guard.ToolGuardTests"}, set(found))
        self.assertLessEqual({"test_auto_sync", "test_issues", "test_owner_only"}, {name.split(".")[0] for name in found})
        self.assertNotIn("test_go_live.GoLiveCase", found)
        self.assertIn(found[0], ("test_issues.LifeTests", "test_issues.PullTests", "test_auto_sync.SyncTests", "test_go_live.Trouble"), "a small class at the end keeps nobody waiting")

    def test_a_version_that_does_not_start_is_never_used(self):
        self.live(2, "two", CRASHES)
        self.assertEqual(self.turn(), ["two tests", "two check", "one check", "two check", "one run"])
        self.assertEqual(self.turn(), ["one run"])
        issue, = self.json("state.json")["issues"]
        self.assertEqual((issue["title"], issue["notice"][1:], self.alerts), (
            "The new go-live tool does not work", ["the new go-live tool does not work", "The one before it stays in use."], []))
        self.assertIn("2" * 40, issue["body"])
        self.assertNotRegex(issue["body"], "made-up|%s" % re.escape(self.home.parent.name))
        self.assertEqual(base.private_data(issue["body"]), [])

    def test_a_version_that_fails_in_its_real_run_is_replaced_in_the_same_turn(self):
        self.live(2, "two", CRASHES_FOR_REAL)
        self.assertEqual(self.turn(), ["two tests", "two check", "two run", "one run", "two run"])
        self.assertEqual(self.turn(), ["one run"])
        self.assertEqual((self.json("tool.json")["trial"], self.refused()), (False, ["2"]))

    def test_it_goes_back_to_the_last_good_version_and_not_only_to_the_installed_one(self):
        self.live(2, "two")
        self.turn()
        self.live(3, "three", CRASHES_FOR_REAL)
        self.assertEqual(self.turn(), ["three tests", "three check", "three run", "two run", "three run"])
        self.assertEqual(self.turn(), ["two run"])

    def test_a_version_that_ends_without_working_is_refused(self):
        self.live(2, "two", DOES_NOTHING)
        turns = [self.turn() for _ in range(5)]
        self.assertEqual(turns, [["two tests", "two check", "two run"], ["two run"], ["two run"], ["one run"], ["one run"]])

    def test_a_trial_that_never_ends_is_refused_without_another_start(self):
        self.live(2, "two")
        self.turn(["propose"])
        self.json("tool.json", {**self.json("tool.json"), "starts": tool_guard.TRIAL_STARTS})
        self.assertEqual(self.turn(), ["one run"])
        self.assertEqual(self.refused(), ["2"])
        self.turn(["propose"])
        with base.hold_lock(self.home / "go-live.lock"):
            tool_guard.Guard(self.home).refuse("x", "3" * 40)
        self.assertEqual((self.refused(), len(self.alerts)), (["2"], 1))
        self.assertIn("so the fixing agent does not know about it", self.alerts[0])

    def test_a_pc_without_a_network_does_not_blame_a_version(self):
        self.live(2, "two")
        (self.home / "offline").touch()
        self.assertEqual(self.turn(), ["two tests", "two check", "one check", "one run"])
        self.assertEqual(self.turn(), ["one run"])
        (self.home / "offline").unlink()
        self.json("tool.json", {**self.json("tool.json"), "putOff": None})
        self.turn(["propose"])
        (self.home / "offline").touch()
        for _ in range(tool_guard.TRIAL_STARTS + 2):
            self.assertEqual(self.turn(), ["two run", "one run"])
        (self.home / "offline").unlink()
        self.assertEqual(self.turn(), ["two run"])
        self.assertEqual((self.json("tool.json")["trial"], self.refused()), (False, []))

    def test_one_odd_failure_does_not_blame_a_version(self):
        self.live(2, "two", "if kind == 'run' and not any(line == 'two run' for line in before):\n    raise SystemExit(1)")
        self.assertEqual(self.turn(), ["two tests", "two check", "two run", "one run", "two run"])
        self.assertEqual((self.json("tool.json")["trial"], self.refused()), (True, []))

    def test_a_version_that_breaks_later_is_replaced_after_repeated_errors(self):
        self.live(2, "two", "if (home / 'later').exists():\n    raise SystemExit(1)")
        self.turn()
        (self.home / "later").touch()
        turns = [self.turn() for _ in range(tool_guard.ERRORS_BEFORE_SWITCH)]
        self.assertEqual(turns[:-1], [["two run"]] * (tool_guard.ERRORS_BEFORE_SWITCH - 1))
        self.assertEqual((turns[-1], self.turn()), (["two run", "one run", "two run"], ["one run"]))

    def test_only_a_newer_live_version_is_tried_and_only_while_going_live_is_on(self):
        self.live(2, "two")
        good = self.json("state.json")
        for state in ({"mode": "off"}, {"mode": "dry-run"}, {"trial": {"commit": "3" * 40}}, {"live": None}):
            with self.subTest(state):
                self.json("state.json", {**good, **state})
                self.assertEqual(self.turn(), ["one run"])
        self.json("state.json", {"mode": "on"})
        self.live(0, "zero")
        self.assertEqual(self.turn(), ["one run"])

    def test_a_change_beside_the_tool_starts_no_trial(self):
        self.live(2, "one")
        self.assertEqual(self.turn(), ["one run"])

    def test_a_changed_installer_raises_one_notice(self):
        commit = self.live(2, "two")
        self.turn()
        self.assertEqual(self.alerts, [])
        script = self.home / "releases" / commit / tool_guard.INSTALLER_FILES[0]
        script.parent.mkdir(parents=True)
        script.write_text("changed")
        for _ in range(2):
            self.turn()
        self.assertEqual(len(self.alerts), 1)
        self.assertIn("install-automation.ps1", self.alerts[0])

    def test_the_installed_guard_starts_by_itself_and_survives_a_broken_step(self):
        for name in tool_guard.GUARD_FILES:
            (self.home / "guard").mkdir(exist_ok=True)
            shutil.copyfile(HERE / name, self.home / "guard" / name)
        self.json("state.json", {"mode": "on", "live": {"commit": "2" * 40}})
        self.write(self.home / "releases" / ("2" * 40) / tool_guard.TOOLS, "two (")
        (self.home / "releases" / ("2" * 40) / tool_guard.TOOLS / "go_live.py").write_text("no python (", encoding="utf-8")
        done = subprocess.run([sys.executable, "-I", "-B", str(self.home / "guard/tool_guard.py")], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        self.assertEqual((done.returncode, done.stdout), (0, b""))
        self.assertEqual((self.home / "calls.txt").read_text(), "one run\n")
        self.assertIn("ERROR in propose: SyntaxError", (self.home / "automation.log").read_text(encoding="utf-8"))

    def test_the_guard_in_the_live_folder_does_nothing(self):
        done = subprocess.run([sys.executable, "-I", "-B", str(HERE / "tool_guard.py")], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        self.assertEqual(done.returncode, 1)
        self.assertIn(b"not the installed copy", done.stdout)

    def test_the_real_tool_runs_from_a_version_folder(self):
        names = tool_guard.parts(HERE)
        self.assertLessEqual({"go_live.py", "auto_sync.py", "issues.py", "owner_only.py", "tool_guard.py"}, set(names))
        folder = self.home / "versions/x/tools"
        folder.mkdir(parents=True)
        for name in names:
            shutil.copyfile(HERE / name, folder / name)
        self.json("tool.json", {"result": "The go-live tool from 2222222 is in use"})
        done = subprocess.run(
            [sys.executable, "-I", "-B", str(folder / "go_live.py"), "--live", str(self.home / "live"), "--home", str(self.home), "--status"],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120,
        )
        self.assertEqual(done.returncode, 0, done.stdout)
        self.assertIn(b"Tool: The go-live tool from 2222222 is in use", done.stdout)
        self.assertNotIn(b"Traceback", done.stdout)

    def test_the_tests_can_run_in_a_folder_as_going_live_makes_it(self):
        root = self.home / "checkout"
        tools = root / tool_guard.TOOLS
        tools.mkdir(parents=True)
        for name in (*tool_guard.parts(HERE), "run_tests.py"):
            shutil.copyfile(HERE / name, tools / name)
        (tools / "test_place.py").write_text(
            "import unittest\nfrom pathlib import Path\nclass Case(unittest.TestCase):\n    def test(self):\n        root = Path(__file__).resolve().parents[2]\n"
            "        self.assertTrue((root.parents[1] / 'config.json').is_file())\n        self.assertEqual((root / 'start.cmd').read_bytes(), b'one\\r\\n')\n", encoding="utf-8")
        (root / ".gitattributes").write_bytes(b"* text=auto eol=lf\n*.cmd text eol=crlf\n")
        (root / "start.cmd").write_bytes(b"one\n")
        env = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
        for words in (["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "start"]):
            base.run([base.GIT, *words], cwd=root, extra_env=env)
        for words, code in (([], 1), (["--in-release"], 0)):
            done = subprocess.run([sys.executable, "-I", "-B", str(tools / "run_tests.py"), *words], cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
            self.assertEqual(done.returncode, code, (words, done.stdout.decode("utf-8", "replace")[-900:]))

    def test_a_lock_keeps_a_second_guard_out(self):
        for name in tool_guard.GUARD_FILES:
            (self.home / "guard").mkdir(exist_ok=True)
            shutil.copyfile(HERE / name, self.home / "guard" / name)
        with base.hold_lock(self.home / "tool-guard.lock"):
            subprocess.run([sys.executable, "-I", "-B", str(self.home / "guard/tool_guard.py")], timeout=120, check=True)
        self.assertFalse((self.home / "calls.txt").exists())


class InstallerTests(unittest.TestCase):
    """The scripts for Windows, read and not started."""

    def test_they_hold_plain_signs_only(self):
        # Windows PowerShell reads a file without a mark at its start as the old code page of the PC.
        for path in (ROOT / "ops/windows").glob("*.ps1"):
            self.assertTrue(path.read_bytes().isascii(), path.name)

    def test_whatif_guards_everything_that_changes_something(self):
        changes = re.compile(r"\b(?:Register|Unregister|Set|Start|Disable|Enable)-ScheduledTask\b|SetEnvironmentVariable|SetSecurityDescriptor|--prepare|'--mode'")
        for name, helpers in (("install-automation.ps1", {"Grant-Control", "Register-Task"}), ("start-with-windows.ps1", {"Grant-Control", "Test-Login", "Set-Start"})):
            text = (ROOT / "ops/windows" / name).read_text(encoding="utf-8")
            blocks = {match[1]: match[0] for match in re.finditer(r"^function ([\w-]+).*?^}", text, re.M | re.S)}
            self.assertIn('if ($WhatIf) { Write-Output "Would: $Text" } else { & $Action', blocks["Step"])
            self.assertEqual({helper for helper, body in blocks.items() if changes.search(body)}, helpers, name)
            rest = text
            for body in blocks.values():
                rest = rest.replace(body, "")
            undo = re.search(r"^catch \{\n    if \(\$WhatIf\) \{ throw \}\n.*?^}", rest, re.M | re.S)
            rest = rest.replace(undo[0], "") if undo else rest
            inside = 0
            for line in rest.splitlines():
                code = line.split("#")[0]
                if changes.search(code) or any(re.search(r"\{[^}\"]*\b%s\b|^\s*%s\b" % (helper, helper), code) for helper in helpers):
                    self.assertTrue(inside or "Step " in code, "%s: %s" % (name, line))
                if re.search(r"\bStep\b.*\{\s*$", code):
                    inside = len(code) - len(code.lstrip()) + 1
                elif inside and code.startswith(" " * (inside - 1) + "}"):
                    inside = 0

    @unittest.skipUnless(sys.platform == "win32", "needs Windows PowerShell")
    def test_each_way_back_deletes_the_copy_of_the_login(self):
        """Played with copies in which every command of the scheduler and of the registry has another name, so that the real ones cannot
        be reached: this test also runs on the workstation."""
        made_up = r"""
param([string]$Script, [string]$Tasks)
$ErrorActionPreference = 'Stop'
$global:Jobs = @{}; $global:Login = 'made-up'
foreach ($name in $Tasks -split ',' -ne '') { $global:Jobs[$name] = [pscustomobject]@{ TaskName = $name; Principal = [pscustomobject]@{ LogonType = 'Interactive' } } }
function global:Get-MadeUpTask { param($TaskName, $TaskPath, $ErrorAction) if ($global:Jobs[$TaskName]) { $global:Jobs[$TaskName] } }
function global:Unregister-MadeUpTask { param($TaskName, $TaskPath, $Confirm) $global:Jobs.Remove($TaskName) }
function global:New-MadeUpTaskPrincipal { param($UserId, $LogonType, $RunLevel) 'nobody' }
function global:Get-MadeUpVariable($given) { $global:Login }
function global:Set-MadeUpVariable($given) { $global:Login = $given[1] }
& $Script -Remove | Out-Null
"tasks: $($global:Jobs.Count), login: $([bool]$global:Login)"
"""
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            place = Path(folder) / "Sudoku/ops/windows"
            place.mkdir(parents=True)
            (place / "made-up.ps1").write_text(made_up, encoding="ascii")
            for name, tasks in (("install-automation.ps1", "Sudoku - live folder sync,Sudoku - go live"), ("start-with-windows.ps1", "")):
                text = (ROOT / "ops/windows" / name).read_text(encoding="utf-8")
                for real, instead in (
                    (r"-ScheduledTask", "-MadeUpTask"), (r"\[Environment\]::(Get|Set)EnvironmentVariable\(", r"\1-MadeUpVariable("),
                    (r"New-Object -ComObject Schedule\.Service", "throw"), (r"(?ms)^function Find-Python .*?^}", r"function Find-Python { './python.exe' }"),
                ):
                    text = re.sub(real, instead, text)
                self.assertNotRegex(text, r"(?i)ScheduledTask|\[Environment\]|ComObject|schtasks|setx|HKCU")
                (place / name).write_text(text, encoding="ascii")
                done = subprocess.run(
                    ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(place / "made-up.ps1"), str(place / name), tasks],
                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
                self.assertEqual((done.returncode, done.stdout.decode().strip()), (0, "tasks: 0, login: False"), (name, done.stderr.decode("utf-8", "replace")[-600:]))

    def test_they_know_the_names_that_the_tools_use(self):
        import issues
        install = (ROOT / "ops/windows/install-automation.ps1").read_text(encoding="utf-8")
        start = (ROOT / "ops/windows/start-with-windows.ps1").read_text(encoding="utf-8")
        names = re.findall(r"@\{ Name = '([^']+)'", install)
        self.assertEqual(names, ["Sudoku - live folder sync", "Sudoku - fixing agent", "Sudoku - go live", "Sudoku - notices"])
        self.assertIn(issues.TASK, names)
        for name in names[:3]:
            self.assertIn("'%s'" % name, start)
        self.assertNotIn("Sudoku - notices", start)
        self.assertIn(base.ORIGIN_URL, install)
        for text in (install, start):
            self.assertIn("$tokenName = '%s'\n" % base.TOKEN_NAME, text)
        self.assertEqual(set(tool_guard.INSTALLER_FILES[:2]), {"ops/windows/" + path.name for path in (ROOT / "ops/windows").glob("*.ps1")})


if __name__ == "__main__":
    unittest.main()
