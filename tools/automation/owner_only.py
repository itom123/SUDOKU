#!/usr/bin/env python3
"""List the changes in a commit range that need an approval, and refuse table changes that take something away."""
from __future__ import annotations

import argparse
import fnmatch
import os
import re
import subprocess
from pathlib import Path

OWNER_ONLY = (
    ".github/*", ".claude/*", ".gitignore", ".gitattributes", "AGENTS.md", "CLAUDE.md",
    "tools/automation/*", "ops/*", "*.ps1", "*.cmd", "*.bat",
    "wrangler.jsonc", "public/_headers", "worker/migrations/*", "worker/src/library.ts", "worker/src/session.ts",
    "*package.json", "*package-lock.json", "*.npmrc", "*vite.config.*", "*vitest.config.*", "*playwright.config.*",
    # Every build runs these on the workstation.
    "tools/make-server-boards.ts", "tools/make-fonts.mjs", "src/sw/plugin.ts",
)
MIGRATIONS = "worker/migrations/"
MIGRATION_NAME = re.compile(r"(\d{4})_[a-z0-9_-]+\.sql")
SCHEMA = re.compile(
    r"\bcreate\s+(?:unique\s+|virtual\s+|temp(?:orary)?\s+)?(?:table|index|trigger|view)\b|\balter\s+table\b"
    r"|\bdrop\s+(?:table|index|trigger|view|column)\b",
    re.I,
)
# Comments and texts in SQL, in the order in which they begin: a "--" inside a text is no comment.
NO_CODE = re.compile(r"--[^\n]*|/\*.*?(?:\*/|\Z)|'(?:[^']|'')*'", re.S)
TAKES_AWAY = (
    (re.compile(r"\bdrop\b", re.I), "it drops something"),
    (re.compile(r"\brename\b", re.I), "it renames something"),
    (re.compile(r"\bdelete\s+from\b", re.I), "it deletes rows"),
    (re.compile(r"\breplace\s+into\b|\bor\s+replace\b", re.I), "it replaces rows"),
    (re.compile(r"\braise\s*\(", re.I), "its trigger stops the code of the version before from writing"),
)
NEW_COLUMN = re.compile(r"\balter\s+table\b[^;]*\badd\b[^;]*", re.I)
NAME = r"[\"`\[]?(\w+)[\"`\]]?"
ADDED_TABLE = re.compile(r"\bcreate\s+table\s+(?!if\b)" + NAME, re.I)
ADDED_COLUMN = re.compile(r"\balter\s+table\s+%s\s+add\s+(?:column\s+)?%s" % (NAME, NAME), re.I)
SETS = re.compile(r"\s+%s\s+set\s([^;]*)" % NAME, re.I)


def git(*args: str, cwd: Path | None = None) -> bytes:
    return subprocess.run(["git", *args], cwd=cwd, check=True, stdout=subprocess.PIPE).stdout


def owner_paths(paths: list[str]) -> list[str]:
    return [p for p in paths if any(fnmatch.fnmatchcase(p, pattern) for pattern in OWNER_ONLY)]


def reads_database(path: str) -> bool:
    return path.endswith(".sql") or path.startswith("worker/src/") and path.endswith((".ts", ".js", ".mjs"))


def changes_schema(path: str, before: bytes, after: bytes) -> bool:
    if path.endswith(".sql"):
        return before.split() != after.split()
    if not reads_database(path):
        return False
    return before != after and any(SCHEMA.search(side.decode("utf-8", "replace")) for side in (before, after))


def overwritten(code: str) -> list[int]:
    """Where rows change that may have been there before. A new table may be filled, and a column that the same file adds."""
    tables = {name.lower() for name in ADDED_TABLE.findall(code)}
    columns = {(table.lower(), column.lower()) for table, column in ADDED_COLUMN.findall(code)}
    found = []
    for word in re.finditer(r"\bupdate\b", code, re.I):
        rest = code[word.end():]
        if re.search(r"\bon\s+$", code[:word.start()], re.I) or re.match(r"\s+(?:of\s[^;]*?\s)?on\s", rest, re.I):
            continue  # "ON UPDATE" belongs to a key, and "UPDATE ON" to a trigger.
        table, what = statement.groups() if (statement := SETS.match(rest)) else ("", "")
        while what != (what := re.sub(r"\([^()]*\)", "", what)):
            pass
        names = [re.match(r"\s*%s\s*=" % NAME, part) for part in re.split(r",|\bwhere\b.*", what, flags=re.I | re.S) if part]
        if table.lower() not in tables and not (names and all(name and (table.lower(), name[1].lower()) in columns for name in names)):
            found.append(word.start())
    return found


def refused_sql(text: str) -> list[tuple[int, str]]:
    """What a migration may not do, with the line. The code of the version before runs with the new tables for a moment."""
    code = NO_CODE.sub(lambda part: re.sub(r"[^\n]", " ", part.group()), text)
    found = [(part.start(), reason) for pattern, reason in TAKES_AWAY for part in pattern.finditer(code)]
    found += [(at, "it changes rows that are there; only a column that the same file adds may be filled") for at in overwritten(code)]
    for part in NEW_COLUMN.finditer(code):
        if re.search(r"\bnot\s+null\b", part.group(), re.I) and not re.search(r"\bdefault\b", part.group(), re.I):
            found.append((part.start(), "a new column with NOT NULL needs a DEFAULT"))
    return sorted({(code.count("\n", 0, at) + 1, reason) for at, reason in found})


def changed_files(start: str, head: str, cwd: Path | None = None) -> dict[str, str]:
    status = git("diff", "--name-status", "-z", "--no-renames", start, head, cwd=cwd).decode("utf-8", "replace").split("\0")
    return dict(zip(status[1::2], status[0::2]))


def merge_base(base: str, head: str, cwd: Path | None = None) -> str:
    return git("merge-base", base, head, cwd=cwd).decode().strip()


def reasons(base: str, head: str, cwd: Path | None = None) -> list[str]:
    start = merge_base(base, head, cwd)
    changes = changed_files(start, head, cwd)
    found = ["%s (owner-only)" % path for path in owner_paths(list(changes))]
    for path, kind in changes.items():
        if not reads_database(path):
            continue
        before = b"" if kind == "A" else git("show", "%s:%s" % (start, path), cwd=cwd)
        after = b"" if kind == "D" else git("show", "%s:%s" % (head, path), cwd=cwd)
        if changes_schema(path, before, after):
            found.append("%s (database schema)" % path)
    return found


def refusals(base: str, head: str, cwd: Path | None = None) -> list[tuple[str, int, str]]:
    """Changes of the tables that no approval allows, as path, line and reason. Changing a migration of main is not among them: the
    database may have refused it, and then no newer version can go live before it is corrected. Whether the database has it already is
    known to go_live.py alone, which holds such a change."""
    changes = {path: kind for path, kind in changed_files(merge_base(base, head, cwd), head, cwd).items() if path.startswith(MIGRATIONS)}
    there = git("ls-tree", "-z", "--name-only", base, MIGRATIONS, cwd=cwd).decode("utf-8", "replace").split("\0")
    highest = max((int(name[1]) for path in there if (name := MIGRATION_NAME.fullmatch(path[len(MIGRATIONS):]))), default=0)
    found = []
    for path, kind in changes.items():
        name = MIGRATION_NAME.fullmatch(path[len(MIGRATIONS):])
        if kind == "A" and (not name or int(name[1]) <= highest):
            found.append((path, 1, "a new migration is called %04d_what_it_adds.sql or higher" % (highest + 1)))
        elif kind != "D":
            text = git("show", "%s:%s" % (head, path), cwd=cwd).decode("utf-8", "replace")
            found += [(path, line, reason + "; migrations only add") for line, reason in refused_sql(text)]
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base")
    parser.add_argument("head")
    parser.add_argument("--report", type=Path, help="write the list as Markdown to this file")
    args = parser.parse_args(argv)
    found = reasons(args.base, args.head)
    lines = ["`%s`" % re.sub(r"[^\w./() -]", "?", reason) for reason in found]
    print("\n".join(lines) or "nothing needs an approval")
    if args.report:
        args.report.write_text("".join("- %s\n" % line for line in lines[:50]), encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            output.write("hold=%s\n" % ("true" if found else "false"))
    refused = refusals(args.base, args.head)
    for path, line, reason in refused:
        print("REFUSED %s:%d: %s" % (path, line, reason))
    return 1 if refused else 0


if __name__ == "__main__":
    raise SystemExit(main())
