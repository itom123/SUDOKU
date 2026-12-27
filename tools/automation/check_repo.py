#!/usr/bin/env python3
"""Look for what may not be in this public repository: private data, secrets, files that stay on the PC, changes that take tables away."""
from __future__ import annotations

import argparse
import functools
import os
import re
import socket
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Iterator, Sequence

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import owner_only

Problem = tuple[str, int, str]
File = tuple[str, bytes | None]
Names = Sequence[re.Pattern[str]]

MAX_FILE_BYTES = 2 * 1024 * 1024
# These come on top of the rules in auto_sync.py, which every tool uses.
MORE_RULES = (
    ("cloudflare-token", re.compile(r"(?<![A-Za-z0-9])cf[a-z]{1,4}_[A-Za-z0-9_-]{40,}")),
    ("cloudflare-key", re.compile(r"""(?i)\bx-auth-key["']?\s*[:=,]\s*["']?[a-f0-9]{30,}""")),
    ("host that is not public", re.compile(
        r"(?i)\b(?!(?:sudoku|library)\.a-v-a-n-t)[\w-]+\.a-v-a-n-t-g-a-r-d-e\.com\b|\b[\w-]+\.(?:[\w-]+\.)?ts\.net\b")),
)
# Two things of this project look private and are not. In a board a dot is an empty cell, so its digits look like an address. And
# in a regular expression for a time a "d" stands before a colon and a backslash, like a drive of Windows.
HARMLESS = re.compile(r"[1-9A-F.]{81,}|(?<=\\[dDsSwW]):(?=\\{1,2}[dDsSwW])")
# Test accounts are invented and may have passwords.
TESTS = re.compile(r"(?:tests|e2e|worker/test)/|(?:.*/)?test_[^/]*\.py$")
PASSWORD = re.compile(r"""(?i)(?:password|passwd|secret|token|api_?key)["']?\s*[:=]\s*(["'])(?=[^"'\s]*\d)(?=[^"'\s]*[a-z])[^"'\s]{20,}\1""")
NO_NAMES = {"admin", "administrator", "root", "runner", "runneradmin", "user", "localhost"}
NOREPLY = re.compile(r"(?i)[\w.+\[\]-]+@users\.noreply\.github\.com|noreply@\w+\.com")
DAY = re.compile(r"daily/\d{4}/(\d{4}-\d\d-\d\d)\.json")


# ----- One file


def text_reasons(text: str, path: str = "", names: Names = ()) -> list[str]:
    text = HARMLESS.sub(" ", text)
    found = base.private_data(text) + [name for name, rule in MORE_RULES if rule.search(text)]
    if PASSWORD.search(text) and not TESTS.match(path):
        found.append("password or key")
    if any(name.search(text) for name in names):
        found.append("private name")
    return list(dict.fromkeys(found))


def text_problems(text: str, path: str = "", names: Names = ()) -> list[tuple[int, str]]:
    """The reasons with their lines. What was found is not shown: the answer may be public too."""
    whole = text_reasons(text, path, names)
    if not whole:
        return []
    lines = [(number, reason) for number, line in enumerate(text.split("\n"), 1) for reason in text_reasons(line, path, names)]
    return lines + [(1, reason + ", over two lines") for reason in whole if reason not in dict(map(reversed, lines))]


def name_problems(paths: Sequence[str], names: Names = ()) -> list[Problem]:
    """The names of files and folders are as public as what is in them. One look at all of them, because each look reads the secrets of
    this PC anew."""
    listed = "\n".join(" ".join(path.split("\n")) for path in paths)
    return [(paths[line - 1], 1, reason + " in its name") for line, reason in text_problems(listed, names=names)]


def has_notes(blob: bytes) -> bool:
    """Whether a picture carries text or the data of a camera."""
    if blob.startswith(b"\xff\xd8\xff"):
        return b"Exif\0\0" in blob[:1 << 16]
    at = 8 if blob.startswith(b"\x89PNG\r\n\x1a\n") else len(blob)
    while at + 8 <= len(blob):
        if blob[at + 4:at + 8] in (b"tEXt", b"zTXt", b"iTXt", b"eXIf"):
            return True
        at += 12 + int.from_bytes(blob[at:at + 4], "big")
    return False


def file_problems(path: str, blob: bytes, names: Names = ()) -> list[tuple[int, str]]:
    reason = "strange name" if re.search(r"[\0-\x1f]", path) else base.forbidden_reason(path) or base.content_reason(blob)
    if not reason and len(blob) > MAX_FILE_BYTES:
        reason = "larger than %d MB" % (MAX_FILE_BYTES >> 20)
    if reason:
        return [(1, reason)]
    if b"\0" in blob:
        found = ["the value of a secret"] if any(value in blob for _, value in base.secret_env_values()) else []
        return [(1, reason) for reason in found + (["notes inside the picture"] if has_notes(blob) else [])]
    text = blob.decode("utf-8", "replace")
    taken = owner_only.refused_sql(text) if path.startswith(owner_only.MIGRATIONS) else []
    return [(line, why + "; migrations only add") for line, why in taken] + text_problems(text, path, names)


# ----- Where the files come from


def git(root: Path, *args: str) -> str:
    return owner_only.git(*args, cwd=root).decode("utf-8", "replace")


def added_files(root: Path) -> Iterator[File]:
    """What git would hold after "git add -A". None instead of the contents: a link, or a repository inside this one."""
    for name in sorted(set(git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")) - {""}):
        path = root / name
        if path.is_symlink() or path.is_dir():
            yield name, None
        elif path.is_file():
            with path.open("rb") as stream:
                yield name, stream.read(MAX_FILE_BYTES + 1)  # One byte too many is enough to refuse it.


def blobs(root: Path, entries: Iterable[tuple[str, str, str]]) -> Iterator[File]:
    """The contents of files in git, given as path, mode and id."""
    entries = list(entries)
    ids = "\n".join(sha for _, mode, sha in entries if mode.startswith("100"))
    data = subprocess.run(["git", "cat-file", "--batch"], cwd=root, input=ids.encode(), stdout=subprocess.PIPE, check=True).stdout
    at = 0
    for path, mode, _ in entries:
        if not mode.startswith("100"):
            yield path, None
            continue
        start = data.index(b"\n", at) + 1
        end = start + int(data[at:start].split()[2])
        yield path, data[start:end]
        at = end + 1


def tree_files(root: Path, commit: str) -> Iterator[File]:
    rows = (row.split("\t", 1) for row in git(root, "ls-tree", "-r", "-z", commit).split("\0") if row)
    return blobs(root, ((path, meta.split()[0], meta.split()[2]) for meta, path in rows))


def commits_of(root: Path, start: str, head: str) -> list[str]:
    return git(root, "rev-list", "%s..%s" % (start, head)).split()


def range_files(root: Path, start: str, head: str) -> Iterator[File]:
    """Every version of every file in these commits: what a later commit takes away stays readable on GitHub."""
    entries: dict[tuple[str, str, str], None] = {}
    for commit in commits_of(root, start, head):
        rows = git(root, "diff-tree", "-r", "-m", "--root", "--no-commit-id", "--no-renames", "--diff-filter=d", "-z", commit).split("\0")
        entries.update({(path, meta.split()[1], meta.split()[3]): None for meta, path in zip(rows[0::2], rows[1::2])})
    return blobs(root, entries)


# ----- Rules for more than one file


def left_out(root: Path, names: Iterable[str]) -> list[str]:
    """Files that .gitignore names. "git add -f" takes them all the same."""
    asked = subprocess.run(
        ["git", "-c", "core.excludesFile=", "check-ignore", "--no-index", "-z", "--stdin"], cwd=root, input="\0".join(names).encode(), stdout=subprocess.PIPE,
    )
    if asked.returncode > 1:
        raise RuntimeError("git check-ignore failed")
    return [name for name in asked.stdout.decode("utf-8", "replace").split("\0") if name]


def twins(paths: list[str]) -> list[Problem]:
    """Two names that are one on Windows, where the live folder and the releases lie. Linux keeps them apart, so CI would pass."""
    seen: dict[str, str] = {}
    return [(path, 1, "the same name as %s on Windows" % first) for path in paths if (first := seen.setdefault(path.lower(), path)) != path]


def commit_problems(root: Path, start: str, head: str, names: Names) -> list[Problem]:
    found = []
    for commit in commits_of(root, start, head):
        author, committer, message = git(root, "show", "-s", "--format=%ae%x00%ce%x00%B", commit).split("\0", 2)
        name = "commit " + commit[:7]
        # GitHub writes its own merges with the address that the account shows. No commit can change that.
        if committer != "noreply@github.com" and not (NOREPLY.fullmatch(author) and NOREPLY.fullmatch(committer)):
            found.append((name, 1, "e-mail address of its author; use the noreply address of the GitHub account"))
        found += [(name, line, reason) for line, reason in text_problems(message, names=names)]
    return found


def changed_days(root: Path, start: str, head: str, today: date | None = None) -> list[Problem]:
    # A day begins at midnight in the first time zone. That is at 10:00 UTC on the day before.
    today = today or (datetime.now(timezone.utc) - timedelta(hours=10)).date()
    changes = owner_only.changed_files(owner_only.merge_base(start, head, root), head, root)
    return [
        (path, 1, "a daily board that is live never changes") for path, kind in changes.items()
        if kind != "A" and (day := DAY.fullmatch(path)) and date.fromisoformat(day[1]) <= today + timedelta(days=1)
    ]


# ----- What only this PC knows


@functools.cache
def local_names() -> list[re.Pattern[str]]:
    """The user and the name of this PC. A runner of GitHub has nothing to hide."""
    if os.environ.get("GITHUB_ACTIONS"):
        return []
    names = {os.environ.get(key) or "" for key in ("USERNAME", "USER", "COMPUTERNAME")} | {socket.gethostname()}
    return [re.compile(r"(?<![A-Za-z0-9])%s(?![A-Za-z0-9])" % re.escape(name), re.I) for name in names if len(name) > 3 and name.lower() not in NO_NAMES]


def live_folder(root: Path) -> Path:
    """The list of private words and the settings with secrets lie in the live folder and beside it, and a worktree is elsewhere."""
    return Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir").strip()).parent


def own_checkout() -> Path:
    """The checkout that this file lies in: a worktree is checked itself, and not the live folder that it came from. The copy in the
    release folder lies in none, so it reads the live folder."""
    here = Path(__file__).resolve().parents[2]
    return here if (here / ".git").exists() else base.ROOT


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__ + " Without an option it reads the files that git would add.")
    which = parser.add_mutually_exclusive_group()
    which.add_argument("--tree", metavar="COMMIT", help="read the files of one commit")
    which.add_argument("--range", nargs=2, metavar=("BASE", "HEAD"), help="read every version of a file in these commits, their messages, and what they change")
    parser.add_argument("--root", type=Path, default=own_checkout(), help="another checkout than the one that this file lies in")
    args = parser.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    root, names = args.root.resolve(), local_names()
    base.use(live_folder(root), os.environ.get(base.HOME_VARIABLE))
    if not base.private_names():
        print("remark: there is no %s in %s, so nobody looks for private words" % (base.WORD_LISTS[0], base.HOME.name))
    paths, problems = [], []
    for path, blob in range_files(root, *args.range) if args.range else tree_files(root, args.tree) if args.tree else added_files(root):
        paths.append(path)
        problems += [(path, line, reason) for line, reason in ([(1, "a link, or another repository")] if blob is None else file_problems(path, blob, names))]
    problems += [(path, 1, "left out by .gitignore") for path in left_out(root, paths)]
    problems += name_problems(paths, names)
    if not args.range:
        problems += twins(paths)
    else:
        problems += commit_problems(root, *args.range, names) + changed_days(root, *args.range)
        problems += owner_only.refusals(*args.range, root)
    problems = sorted(set(problems))
    for path, line, reason in problems:
        print("%s:%d: %s" % (path, line, reason))
    print("checked %d files, %d problems" % (len(paths), len(problems)))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
