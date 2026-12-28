#!/usr/bin/env python3
"""The hands of the half-monthly event: it makes the boards of the coming days in a clone of its own and sends them as a pull request.

begin     a fresh clone of main, the missing days, the calibration, the proof of every file, and a picture of each new day
replace   another board for one rung of a coming day, for the case that its figure is no good
finish    proves everything once more and opens the pull request, which merges by itself when CI is green
cover     begin and finish in one, without a look at the pictures, but only when the stock runs low because an event was missed.
          The fixing agent asks for it (issues.py)

What happens in between, looking at the pictures, is the part of whoever runs the event (docs/DAILY.md, "The event, twice a month").
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import issues

# The event comes on the 1st and the 16th, at most 16 days apart. Each time it adds half a month, and half a month is left when it comes.
AHEAD = 31
# Lower than what is left on the day of an event, so that the look at the figures comes first.
LOW = 8
ENSURE_SECONDS = 60 * 60
ONE_CALL_SECONDS = 180
MORE_TO_DO = 2
DAY = re.compile(r"daily/\d{4}/(\d{4}-\d\d-\d\d)\.json")
FACTORS = "src/data/calibration.json"
MEASURED = "scratch/daily/measured.json"


def folder() -> Path:
    return base.WORK / "daily"


def node(*args: str, ok: tuple[int, ...] = (0,), timeout: int = ONE_CALL_SECONDS) -> subprocess.CompletedProcess:
    return base.run([base.find_exe("node", "PROGRAMFILES/nodejs/node.exe"), "tools/safe-run.mjs", *args], cwd=issues.clone(), ok=ok, timeout=timeout)


def said(proc: subprocess.CompletedProcess) -> str:
    return proc.stdout.decode("utf-8", "replace").strip()


def until_done(*args: str) -> None:
    """The maker works for less than a minute, ends with 2 while there is more to do, and goes on where it was."""
    end = time.monotonic() + ENSURE_SECONDS
    while node("tools/daily.ts", *args, ok=(0, MORE_TO_DO)).returncode == MORE_TO_DO:
        if time.monotonic() > end:
            raise RuntimeError("%s was not done after %d minutes" % (" ".join(args), ENSURE_SECONDS // 60))


def changed() -> list[str]:
    issues.git("add", "-A")
    return [name for name in issues.git("diff", "--cached", "--name-only", "--no-renames", "-z", "origin/main").split("\0") if name]


def days_in(names: list[str]) -> list[str]:
    return sorted(found[1] for name in names if (found := DAY.fullmatch(name)))


def waiting() -> int | None:
    """A pull request of an earlier event that has not merged yet. A second one beside it would make the same days again."""
    return next((pull["number"] for pull in issues.open_pulls() if issues.is_daily(pull)), None)


def calibrate() -> str:
    """The factors of the par times, from what players really needed. The boards do not depend on it, so trouble here stops nothing."""
    try:
        base.run([base.find_exe("npm.cmd" if sys.platform == "win32" else "npm"), "ci", "--ignore-scripts", "--no-audit", "--no-fund"], cwd=issues.clone(), timeout=600)
        (issues.clone() / MEASURED).parent.mkdir(parents=True, exist_ok=True)  # Git does not have it, and the clone is new every time.
        measured = said(node("tools/daily.ts", "measure", MEASURED))
        return measured + "\n" + said(node("tools/daily.ts", "calibrate", MEASURED))
    except (RuntimeError, OSError) as exc:
        issues.git("checkout", "-q", "origin/main", "--", FACTORS)
        return "Not calibrated: %s" % str(exc)[:300]


def begin() -> str:
    number = waiting()
    if number:
        return "Pull request #%d of an earlier event is still open. Nothing to do: the stock bridges the time, and the fixing agent looks after it." % number
    issues.prepare(issues.DAILY_BRANCH + datetime.now(timezone.utc).strftime("%Y-%m-%d"), "origin/main")
    lines = ["Before: " + said(node("tools/daily.ts", "status"))]
    until_done("ensure", "--ahead", str(AHEAD))
    lines += ["After:  " + said(node("tools/daily.ts", "status")), "", "Calibration", calibrate(), "", "Proof", said(node("tools/daily.ts", "check"))]
    for day in days_in(changed()):
        lines += ["", "New day " + day, look(day)]
    return "\n".join(lines)


def look(day: str) -> str:
    text = said(node("tools/daily.ts", "show", day))
    return "%s\nPicture: %s" % ("\n".join(text.splitlines()[:-1]), (issues.clone() / text.splitlines()[-1]).as_posix())


def replace(day: str, rung: int) -> str:
    until_done("replace", day, str(rung))
    return look(day)


def finish(note: str = "") -> str:
    branch = issues.git("rev-parse", "--abbrev-ref", "HEAD")
    if not branch.startswith(issues.DAILY_BRANCH):
        raise SystemExit("Nothing has begun: run begin first.")
    names = changed()
    if not names:
        return "Nothing has changed, so there is no pull request."
    others = [name for name in names if not name.startswith("daily/") and name != FACTORS]
    if others:
        raise SystemExit("Not sent. The event changes only daily/ and %s, but here is also: %s" % (FACTORS, ", ".join(others[:5])))
    if note and base.text_reasons(note):
        raise SystemExit("Not sent. The note holds something private; leave it out.")
    proof = said(node("tools/daily.ts", "check"))
    days = days_in(names)
    title = "Boards of %s" % (days[0] if len(days) == 1 else "%s to %s" % (days[0], days[-1])) if days else "Par times from real runs"
    issues.publish(branch, title)
    number = issues.open_pull(branch, title, "\n\n".join(filter(None, [proof.splitlines()[-1], "The factors of the par times have moved." if FACTORS in names else "", note])))
    if not issues.address_is_hidden():
        return "Pull request #%d is open, but nothing merges. %s" % (number, issues.HIDE_ADDRESS)
    issues.set_to_merge(number, branch, issues.git("rev-parse", "HEAD"))
    return "Pull request #%d is open and merges when CI is green: https://github.com/%s/pull/%d" % (number, issues.REPO, number)


def days_ahead() -> int:
    """How many days after today main has boards for."""
    names = issues.gh("api", "repos/%s/git/trees/%s?recursive=1" % (issues.REPO, base.MAIN_BRANCH), "--jq", ".tree[].path").splitlines()
    last = days_in(names)[-1:]
    return (date.fromisoformat(last[0]) - datetime.now(timezone.utc).date()).days if last else -1


def cover() -> str:
    ahead = days_ahead()
    if ahead >= LOW:
        return "Nothing to cover: boards for %d days ahead" % ahead
    said = begin()
    if waiting():
        return said
    return finish("The event had not run when it was due, so nobody has looked at these figures.")


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    base.add_places(parser)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("begin")
    commands.add_parser("cover")
    other = commands.add_parser("replace")
    other.add_argument("day")
    other.add_argument("rung", type=int, choices=range(1, 13))
    commands.add_parser("finish").add_argument("--note", default="", help="one or two sentences for the pull request")
    args = parser.parse_args(argv)
    base.use(args.live, args.home, args.work)
    issues.folder = folder  # Its helpers for a clone, a push and a pull request serve here too, in a clone beside that of the agent.
    lock = base.hold_lock(folder() / "event.lock")
    if lock is None:
        print("Another run is active.")
        return 1
    with lock:
        try:
            line = {
                "begin": begin, "cover": cover, "replace": lambda: replace(args.day, args.rung), "finish": lambda: finish(args.note),
            }[args.command]()
        except (RuntimeError, OSError) as exc:
            base.log("Daily event: ERROR: %s" % str(exc)[:300])
            print("ERROR: %s" % exc)
            return 1
    base.log("Daily event: " + line.splitlines()[-1][:300])
    print(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
