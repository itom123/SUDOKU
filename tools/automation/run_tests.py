#!/usr/bin/env python3
"""Run the tests of this folder in several processes at once. Names such as test_issues choose some of them."""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def tests_in(suite: unittest.TestSuite) -> list[str]:
    return [name for item in suite for name in (tests_in(item) if isinstance(item, unittest.TestSuite) else [item.id()])]


def find(names: list[str]) -> list[str]:
    loader = unittest.TestLoader()
    found = tests_in(loader.discover(str(HERE), "test_*.py", str(HERE)))
    if loader.errors:
        raise SystemExit("\n".join(loader.errors))
    unknown = [name for name in names if not (HERE / (name + ".py")).is_file()]
    if unknown:
        raise SystemExit("there is no " + ", ".join(unknown))
    return sorted(test for test in found if not names or test.split(".")[0] in names)


def files() -> set[tuple[str, int]]:
    """Every file of the project, with the time of its last change."""
    names = {path: path.relative_to(ROOT) for path in ROOT.rglob("*") if path.is_file()}
    return {(name.as_posix(), path.stat().st_mtime_ns) for path, name in names.items() if not {".git", "__pycache__", "node_modules"} & set(name.parts)}


def run_part(tests: list[str]) -> tuple[int, float, str]:
    started = time.monotonic()
    done = subprocess.run(
        [sys.executable, "-I", "-B", __file__, "--part"], cwd=ROOT, input="\n".join(tests).encode(), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
    )
    return done.returncode, time.monotonic() - started, done.stdout.decode("utf-8", "replace")


def in_release() -> int:
    """The same tests in a release folder, with the variables that the guard gives them. It runs them in this way before it takes a new
    version of the tool, so whatever fails only there would stop every new version."""
    import go_live
    base = go_live.base
    with tempfile.TemporaryDirectory(prefix="tests-", ignore_cleanup_errors=True) as folder:
        site = go_live.Site(ROOT, Path(folder).resolve() / "sudoku-release")
        base.write_json(site.home / "config.json", {"live": str(ROOT)})
        release = site.export(site.git("rev-parse", "HEAD"))
        command = [sys.executable, "-I", "-B", str(release / Path(__file__).resolve().relative_to(ROOT)), *(word for word in sys.argv[1:] if word != "--in-release")]
        return subprocess.run(command, cwd=release, env={**base.PLAIN_ENV, "GITHUB_ACTIONS": os.environ.get("GITHUB_ACTIONS", "")}).returncode


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--processes", type=int, default=4)
    parser.add_argument("--shard", default="1/1", help="2/3 runs the second third of the tests")
    parser.add_argument("--in-release", action="store_true", help="test the commit that is checked out in a release folder, as the guard of the go-live tool does")
    parser.add_argument("--part", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    sys.path.insert(0, str(HERE))
    if args.in_release:
        return in_release()
    if args.part:
        suite = unittest.defaultTestLoader.loadTestsFromNames(sys.stdin.read().split())
        return 0 if unittest.TextTestRunner(durations=5).run(suite).wasSuccessful() else 1
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    number, count = map(int, args.shard.split("/"))
    # Every shard and every process takes each n-th test, so that the slow files are shared out.
    tests = find(args.names)[number - 1::count]
    parts = [part for index in range(args.processes) if (part := tests[index::args.processes])]
    alone = bool(os.environ.get("GITHUB_ACTIONS"))
    before, failed = files() if alone else set(), not tests
    with ThreadPoolExecutor(len(parts) or 1) as pool:
        for part, (code, seconds, output) in zip(parts, pool.map(run_part, parts)):
            failed = failed or code != 0
            print("%s\n%d tests in %.0f s: %s\n" % (output.rstrip(), len(part), seconds, "FAILED" if code else "passed"))
    left = sorted(name for name, _ in files() - before) if alone else []
    if left:
        print("ERROR: the tests left files in the repository: " + ", ".join(left[:20]))
    print("%d tests: %s" % (len(tests), "FAILED" if failed or left else "passed"))
    return 1 if failed or left else 0


if __name__ == "__main__":
    raise SystemExit(main())
