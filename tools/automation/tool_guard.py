#!/usr/bin/env python3
"""Start the go-live tool, and let a newer version of it prove itself before it takes over.

The scheduled task starts the copy of this file in the release folder. It has its own copies of what it needs, so a faulty tool
cannot stop it.
"""
from __future__ import annotations

import ast
import hashlib
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base

TOOLS = "tools/automation"
INSTALLER_FILES = ("ops/windows/install-automation.ps1", "ops/windows/start-with-windows.ps1", TOOLS + "/tool_guard.py")
GUARD_FILES = ("tool_guard.py", "auto_sync.py")
# Core 5 of the workstation is faulty under load. Like tools/safe-run.mjs, the tools use the first eight processors only.
SAFE_PROCESSORS = range(8)
# An administrator's shell makes folders that belong to the group of the administrators, and git trusts no folder of another owner.
OURS = ("-c", "safe.directory=*")
RUN_SECONDS = 50 * 60
CHECK_SECONDS = 5 * 60
TEST_SECONDS = 20 * 60
TEST_PROCESSES = 4
TRIAL_STARTS = 3
ERRORS_BEFORE_SWITCH = 5
RETRY_SECONDS = 600
LONGEST_RETRY = 24 * 3600
ROUNDS_BEFORE_NOTICE = 3
ISSUE_RETRY_SECONDS = 24 * 3600

Version = dict[str, str]


# ----- Programs


def end_tree(process: subprocess.Popen) -> None:
    """End a program together with everything it has started. npm and wrangler do their work in programs of their own."""
    if sys.platform == "win32":
        try:
            subprocess.run(
                ["taskkill.exe", "/PID", str(process.pid), "/T", "/F"], timeout=30, creationflags=base.NO_WINDOW,
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
        except (OSError, subprocess.SubprocessError):
            pass
    try:
        process.kill()
        process.wait(10)
    except (OSError, subprocess.SubprocessError):
        pass


def run_program(args: list[str], cwd: Path | None, env: dict[str, str] | None, seconds: float) -> tuple[int | None, str, str]:
    """The exit code (None after a timeout), and what it wrote. Files and no pipes: a program that is left over would hold a pipe open."""
    flags = base.NO_WINDOW | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        process = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=err, creationflags=flags)
        try:
            code: int | None = process.wait(seconds)
        except subprocess.TimeoutExpired:
            code = None
        finally:
            if process.returncode is None:
                end_tree(process)
        texts = []
        for stream in (out, err):
            stream.seek(0)
            texts.append(stream.read().decode("utf-8", "replace"))
    return code, texts[0], texts[1]


def spare_the_faulty_core() -> None:
    """For this program and all that it starts."""
    if sys.platform != "win32":
        return
    import ctypes
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetCurrentProcess.restype = wintypes.HANDLE
    kernel.GetProcessAffinityMask.argtypes = [wintypes.HANDLE, ctypes.POINTER(ctypes.c_size_t), ctypes.POINTER(ctypes.c_size_t)]
    kernel.SetProcessAffinityMask.argtypes = [wintypes.HANDLE, ctypes.c_size_t]
    process = kernel.GetCurrentProcess()
    allowed, system = ctypes.c_size_t(), ctypes.c_size_t()
    kernel.GetProcessAffinityMask(process, ctypes.byref(allowed), ctypes.byref(system))
    chosen = allowed.value & sum(1 << number for number in SAFE_PROCESSORS)
    if chosen:
        kernel.SetProcessAffinityMask(process, chosen)


def python() -> str:
    """Tests write to a console. pythonw, which the scheduled task uses, has none."""
    console = Path(sys.executable).with_name("python.exe")
    return str(console) if sys.platform == "win32" and console.is_file() else sys.executable


# ----- Versions of the tool


def parts(folder: Path) -> list[str]:
    """The files that the go-live tool in this folder consists of."""
    found: set[str] = set()
    waiting = ["go_live"]
    while waiting:
        name = waiting.pop()
        path = folder / (name + ".py")
        if name in found or not path.is_file():
            continue
        found.add(name)
        for node in ast.walk(ast.parse(path.read_bytes())):
            if isinstance(node, ast.Import):
                waiting += [alias.name.split(".")[0] for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
                waiting.append(node.module.split(".")[0])
    return sorted(name + ".py" for name in found)


def tests_of(folder: Path) -> list[str]:
    """The classes with the tests of these files. The largest ones come first, so that none of them keeps all others waiting at the end:
    nothing goes live during the tests."""
    found = {}
    for name in parts(folder):
        path = folder / ("test_" + name)
        for node in ast.parse(path.read_bytes()).body if path.is_file() else []:
            if isinstance(node, ast.ClassDef):
                found["%s.%s" % (path.stem, node.name)] = sum(isinstance(item, ast.FunctionDef) and item.name.startswith("test") for item in node.body)
    return sorted(filter(found.get, found), key=found.get, reverse=True)


def digest(folder: Path, names: list[str] | tuple[str, ...]) -> str:
    value = hashlib.sha256()
    for name in names:
        path = folder / name
        value.update(name.encode() + b"\0" + hashlib.sha256(path.read_bytes() if path.is_file() else b"").digest())
    return value.hexdigest()[:16]


def installer_id(folder: Path) -> str:
    return digest(folder, INSTALLER_FILES)


def contains(history: Path, older: str, newer: str) -> bool:
    return base.run([base.GIT, *OURS, "merge-base", "--is-ancestor", older, newer], cwd=history, ok=(0, 1)).returncode == 0


class Guard:
    def __init__(self, home: Path) -> None:
        self.home = home
        self.config = base.read_twice(home / "config.json")
        self.tool = base.read_json(home / "tool.json")
        self.failed: set[str] = set()
        base.use(self.config["live"], home)

    @property
    def installed(self) -> Version:
        return {"id": "", "commit": str(self.config.get("toolCommit") or "")}

    @property
    def current(self) -> Version:
        return self.tool.get("current") or self.installed

    def folder(self, version: Version) -> Path:
        return self.home / "versions" / version["id"] / "tools" if version["id"] else self.home / "tools"

    def fallback(self) -> Version | None:
        previous = self.tool.get("previous")
        if previous and (self.folder(previous) / "go_live.py").is_file():
            return previous
        return self.installed if self.current["id"] else None

    def state(self) -> dict[str, Any]:
        return base.read_twice(self.home / "state.json")

    def live_commit(self) -> str:
        return str((self.state().get("live") or {}).get("commit") or "")

    def save(self) -> None:
        # The installer may have put another version there meanwhile.
        if base.read_twice(self.home / "config.json").get("toolCommit") == self.config.get("toolCommit"):
            base.write_json(self.home / "tool.json", self.tool)

    def say(self, text: str) -> None:
        if text != self.tool.get("result"):
            self.tool["result"] = text
            base.log("Tool guard: " + text)

    # ----- One start

    def start(self, version: Version, *arguments: str) -> bool | None:
        """True: it did its work. False: it failed. None: it ended without a run, for example because another one was active."""
        since = base.utc_now()
        command = [sys.executable, "-I", "-B", str(self.folder(version) / "go_live.py"), "--live", str(self.config["live"]), "--home", str(self.home)]
        try:
            code, _, _ = run_program([*command, *arguments], None, None, CHECK_SECONDS if arguments else RUN_SECONDS)
        except OSError:
            return False
        if code != 0:
            return False
        return True if arguments or str(self.state().get("checkedUTC") or "") >= since else None

    def passes_its_tests(self, version: Version) -> bool:
        release = self.home / "releases" / version["commit"]
        start = "import sys, unittest; sys.path.insert(0, sys.argv[1]); unittest.main(module=None, argv=['tests', sys.argv[2]])"

        def passes(name: str) -> bool:
            code, _, said = run_program([python(), "-I", "-B", "-c", start, str(release / TOOLS), name], release, base.PLAIN_ENV, TEST_SECONDS)
            if code != 0:
                self.failed.add(name)
                base.log("Tool guard: %s of %s failed here: %s" % (name, version["commit"][:7], said.strip()[-600:]))
            return code == 0

        with ThreadPoolExecutor(TEST_PROCESSES) as pool:
            return all(list(pool.map(passes, tests_of(release / TOOLS))))

    def runs_dry(self, version: Version) -> bool:
        return bool(self.start(version, "--dry-run"))

    def at_fault(self, version: Version, other: Version, check: Callable[[Version], bool | None]) -> bool:
        """The older version passes and the newer one fails again: then it is not the PC."""
        return bool(check(other)) and not check(version)

    # ----- The steps of a turn

    def propose(self) -> None:
        state, commit, current = self.state(), self.live_commit(), self.current
        if self.tool.get("trial") or state.get("mode") != "on" or state.get("trial") or not commit:
            return
        source = self.home / "releases" / commit / TOOLS
        names = parts(source)
        version = {"id": digest(source, names), "commit": commit}
        in_use = self.folder(current)
        if not names or version["id"] == digest(in_use, parts(in_use)) or version["id"] in (self.tool.get("refused") or []):
            return
        put_off = self.tool.get("putOff") or {}
        if version["id"] == put_off.get("id") and time.time() < put_off["until"]:
            return
        if commit == current["commit"] or not contains(self.home / "repo.git", current["commit"], commit):
            return
        target = self.folder(version)
        shutil.rmtree(target, ignore_errors=True)
        target.mkdir(parents=True)
        for name in names:
            shutil.copyfile(source / name, target / name)
        for check in (self.passes_its_tests, self.runs_dry):
            if check(version):
                continue
            if not check(current):
                self.put_off(version, 1 + int(put_off["rounds"] if version["id"] == put_off.get("id") else 0))
                return
            if not check(version):
                self.refuse(version["id"], commit)
                return
        self.tool.update(current=version, previous=current, trial=True, starts=0, errors=0, putOff=None)

    def put_off(self, version: Version, rounds: int) -> None:
        """The one in use fails as well, so the new one is not to blame. Nothing goes live during the tests, so the pauses grow."""
        self.tool["putOff"] = {"id": version["id"], "rounds": rounds, "until": time.time() + min(RETRY_SECONDS * 2 ** (rounds - 1), LONGEST_RETRY)}
        what = "tests " + ", ".join(sorted(self.failed)) if self.failed else "a dry run"
        self.say("The go-live tool from %s could not prove itself, and neither could the one in use: %s" % (version["commit"][:7], what))
        if rounds == ROUNDS_BEFORE_NOTICE:
            base.alert(
                "sudoku-tool-unproven",
                "Sudoku: the go-live tool cannot be renewed\nA newer one failed %d times on this PC, and the one in use fails in the same way: %s. So this PC "
                "or a test is the cause. The one in use goes on. The reasons are in automation.log in the release folder." % (rounds, what))

    def run(self) -> None:
        version, trial = self.current, bool(self.tool.get("trial"))
        if trial:
            # Counted before the start: a version that takes the PC down with it must not get endless tries.
            self.tool["starts"] = int(self.tool.get("starts") or 0) + 1
            self.save()
            if self.tool["starts"] > TRIAL_STARTS:
                self.go_back(version)
                self.start(self.current)
                return
        good = self.start(version)
        if good:
            self.tool["errors"] = 0
            if trial:
                self.accept(version)
            return
        if good is None:
            return
        self.tool["errors"] = int(self.tool.get("errors") or 0) + 1
        if self.tool["errors"] < (1 if trial else ERRORS_BEFORE_SWITCH):
            return
        self.tool.update(errors=0, starts=0)
        other = self.fallback()
        if other and self.at_fault(version, other, self.start):
            self.go_back(version)

    def accept(self, version: Version) -> None:
        self.tool["trial"] = False
        self.say("The go-live tool from %s is in use" % version["commit"][:7])
        kept = {version["id"], str((self.tool.get("previous") or {}).get("id") or "")}
        for path in (self.home / "versions").iterdir():
            if path.name not in kept:
                shutil.rmtree(path, ignore_errors=True)

    def go_back(self, version: Version) -> None:
        self.tool.update(current=self.fallback(), previous=None, trial=False, starts=0, errors=0)
        self.refuse(version["id"], version["commit"])

    def refuse(self, refused_id: str, commit: str) -> None:
        self.tool["refused"] = [*(self.tool.get("refused") or []), refused_id][-50:]
        self.say("The go-live tool from %s does not work here. The one before it stays in use" % commit[:7])
        notice = ["tool-" + refused_id, "the new go-live tool does not work", "The one before it stays in use."]
        lock = base.hold_lock(self.home / "go-live.lock")
        if lock is None:
            base.alert("sudoku-" + notice[0], "Sudoku: %s\n%s Another run was active, so the fixing agent does not know about it." % (notice[1], notice[2]))
            return
        with lock:
            state = self.state()
            state.setdefault("issues", []).append({
                "title": "The new go-live tool does not work", "commit": commit, "queue": True,
                "body": "\n".join((
                    "The workstation refused the go-live tool from `%s`, although CI passed on it. The one before it stays in use." % commit,
                    "", "`%s/tool_guard.py` runs the tests of a new version, starts it for a dry run, then for one real run. "
                    "The older version worked at the same time, so the PC is not the cause." % TOOLS,
                    "", "The error text stays on the workstation, because this repository is public.",
                    "", "Find what stops this version on a Windows workstation while CI passes. Correct the cause and add a test. "
                    "If the code is not the cause, change nothing and say so.",
                )),
                "until": time.time() + ISSUE_RETRY_SECONDS, "notice": notice,
            })
            base.write_twice(self.home / "state.json", state)

    def tell_installer(self) -> None:
        """What Windows starts cannot replace itself: the tasks and this file."""
        commit = self.live_commit()
        release = self.home / "releases" / commit
        if not commit or not (release / TOOLS).is_dir():
            return
        new = installer_id(release)
        if new in (self.config.get("installer"), self.tool.get("installerTold")) or not contains(self.home / "repo.git", self.installed["commit"], commit):
            return
        base.alert(
            "sudoku-installer",
            "Sudoku: the installer changed\nRun ops\\windows\\install-automation.ps1 once. Until then everything goes on as before.")
        self.tool["installerTold"] = new


def main() -> int:
    home = Path(__file__).resolve().parent.parent
    if not base.read_twice(home / "config.json").get("live"):
        print("This is not the installed copy. Run ops\\windows\\install-automation.ps1 first.")
        return 1
    lock = base.hold_lock(home / "tool-guard.lock")
    if lock is None:
        return 0
    with lock:
        spare_the_faulty_core()
        guard = Guard(home)
        for step in (guard.propose, guard.run, guard.tell_installer):
            try:
                step()
            except Exception as exc:
                guard.say("ERROR in %s: %s: %s" % (step.__name__, type(exc).__name__, str(exc)[:300]))
            guard.save()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
