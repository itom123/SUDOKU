#!/usr/bin/env python3
"""Take tested commits of main live on Cloudflare, check them on the real address, and go back when they do not work."""
from __future__ import annotations

import argparse
import contextlib
import copy
import functools
import hashlib
import http.client
import io
import json
import os
import re
import shutil
import sqlite3
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable, Iterable, Iterator, NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import issues
import owner_only
import tool_guard

MODES = ("off", "dry-run", "on")
MAIN = "refs/remotes/origin/" + base.MAIN_BRANCH
CONFIG = "wrangler.jsonc"
MIGRATIONS = owner_only.MIGRATIONS
APPROVAL_WORKFLOW = ".github/workflows/owner-approval.yml"
# The site is the same with or without a change in these files, so such a change goes on record and nothing is deployed.
NOT_ON_THE_SITE = (
    ".github/*", ".claude/*", ".gitignore", ".gitattributes", "docs/*", "ops/*", "tests/*", "e2e/*", "worker/test/*", "tools/automation/*",
    "*.md", "playwright.config.*", "vitest.config.*",
)
LOOK_BACK = 20
KEEP_RELEASES = 3
KEEP_BACKUPS = 10
KEEP_HISTORY = 10

INSTALL_SECONDS = 10 * 60
BUILD_SECONDS = 15 * 60
CLOUD_SECONDS = 10 * 60
LOGIN_PAUSE = 15
CHECK_SECONDS = 90
FIRST_CHECK_SECONDS = 15 * 60
GOOD_ROUNDS = 3
BAD_ROUNDS = 3
ROUND_PAUSE = 3
ASK_SECONDS = 10

FAILED_LIMIT = 3
DISTURBED_SECONDS = 600
LONGEST_WAIT = 3600
TROUBLE_RUNS = 15
DATABASE_WAIT_SECONDS = 3600
UNPROVEN_SECONDS = 3600
ISSUE_RETRY_SECONDS = 24 * 3600
ISSUE_FILES = 40
LOOK_IN_SECONDS = 24 * 3600
REMIND_SECONDS = 24 * 3600
FAILS = "Going live fails: "
LOST = (
    "nobody knows what is live, because state.json and its copy cannot be read. Run in the live folder: python tools\\automation\\go_live.py "
    "--first-start --yes. It takes over what is live. Then the same with --mode on")
REWRITTEN = "the database has this migration already, and it was changed"

State = dict[str, Any]


class Failure(Exception):
    """The fault of a version. `public` and `advice` may stand in an issue: they never hold the output of a program."""

    def __init__(self, public: str, part: str, detail: str = "", advice: str = "") -> None:
        super().__init__("%s: %s" % (public, detail) if detail else public)
        self.public, self.part, self.detail, self.advice = public, part, detail, advice


class Disturbance(Exception):
    """This PC, the network or Cloudflare is the cause, and no version. The same version is tried again later."""


class SignedOut(Disturbance):
    """Cloudflare does not accept the login of this PC."""


class NoWorker(Disturbance):
    """There is no Worker with this name yet."""


class StillOut(Exception):
    """The site runs a version that does not work, and there is none before it."""


def short(commit: str) -> str:
    return commit[:7] or "nothing"


def program(name: str) -> str:
    found = shutil.which(name)
    if not found:
        raise Disturbance("%s was not found" % name)
    return found


def clean(text: str) -> str:
    """What a program wrote, without anything private. wrangler prints the account, its address, and links that open the whole
    database for an hour."""
    for name, value in base.secret_env_values():
        text = text.replace(value.decode("utf-8"), "<%s>" % name)
    for _, pattern in base.SECRET_PATTERNS:
        text = pattern.sub(b"<secret>", text.encode("utf-8", "replace")).decode("utf-8", "replace")
    text = re.sub(r"\x1b\[[\d;]*m", "", text)
    text = re.sub(r"https?://\S+", "<link>", text)
    text = base.EMAIL.sub("<address>", text)
    return re.sub(r"\b[0-9a-f]{32}\b", "<id>", text)


def quiet(text: str) -> str:
    """The end of it, in one line for the log."""
    return " ".join(clean(text).split())[-600:]


def keep_output(name: str, text: str) -> None:
    """The whole of it, for whoever looks for the cause at this PC. The next failure takes its place."""
    with contextlib.suppress(OSError):
        (base.HOME / "last-output.log").write_text("%s %s\n\n%s\n" % (base.utc_now(), name, clean(text)), encoding="utf-8")


def read_jsonc(text: str) -> Any:
    def outside_texts(pattern: str, given: str, instead: str) -> str:
        return re.sub(r'"(?:\\.|[^"\\])*"|' + pattern, lambda found: found[0] if found[0][0] == '"' else instead, given, flags=re.S)

    return json.loads(outside_texts(r",(?=\s*[}\]])", outside_texts(r"//[^\n]*|/\*.*?\*/", text, " "), ""))


def place_of(config: str) -> dict[str, Any]:
    """Where the site runs, which data it uses, and who gets the passwords. wrangler takes over any Worker, address or database that
    stands here, without a question when nobody sits in front of it."""
    try:
        value = read_jsonc(config)
        return {
            "worker": value.get("name"),
            "addresses": [route["pattern"] if isinstance(route, dict) else route for route in value.get("routes") or []],
            "databases": [[entry.get("binding"), entry.get("database_name"), entry.get("database_id")] for entry in value.get("d1_databases") or []],
            "settings": value.get("vars") or {},
        }
    except (ValueError, AttributeError, KeyError, TypeError):
        return {}


def blob_id(data: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False).hexdigest()


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def today() -> date:
    return datetime.now(timezone.utc).date()


def patiently(action: Callable[..., Any], *args: Any) -> Any:
    """On Windows a virus scanner looks into each new file, and nobody can move or delete it in that moment."""
    for _ in range(40):
        with contextlib.suppress(PermissionError):
            return action(*args)
        time.sleep(0.25)
    return action(*args)


def clear(folder: Path) -> None:
    if folder.exists():
        patiently(shutil.rmtree, folder)
    folder.mkdir(parents=True)


def link_folder(link: Path, target: Path) -> None:
    if sys.platform == "win32":
        import _winapi
        _winapi.CreateJunction(str(target), str(link))
    else:
        link.symlink_to(target, target_is_directory=True)


# ----- What a build must hold


class PageReader(HTMLParser):
    """The first script of a page, and everything that it names on this site."""

    def __init__(self, text: str) -> None:
        super().__init__()
        self.script, self.named = "", set()
        self.feed(text)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        given = dict(attrs)
        if tag == "script" and given.get("type") == "module" and not self.script:
            self.script = given.get("src") or ""
        for value in (given.get("src"), given.get("href")):
            if value and value.startswith("/") and not value.startswith("//"):
                self.named.add(re.split(r"[?#]", value)[0])


TEXT_SUFFIXES = {".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml", ".webmanifest", ".map", ""}
BOARD = re.compile(r"[1-9A-F.]{81,}")
SOLUTION = re.compile(r"[1-9A-F]{81,}")
# With the solutions of the days. The Worker alone reads these files.
CLOSED = "judge/"


def read_boards(path: Path, pick: Callable[[Any], Any]) -> Any:
    try:
        return pick(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, LookupError, TypeError) as exc:
        raise Failure("the tool cannot read the boards in %s" % path.name, "the boards") from exc


def texts_in(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for item in value.values() if isinstance(value, dict) else value:
            yield from texts_in(item)


def campaign_boards(release: Path) -> list[str]:
    return read_boards(release / "src/data/boards/campaign.json", lambda file: [stage["givens"] for level in file["levels"] for stage in level["stages"]])


def source_of(day: date, stock: Iterable[date]) -> date:
    """The day whose boards are played on this one, as sourceOf in src/data/days.ts has it. A day without a file takes those of an
    earlier one: the days up to the last file before it are gone through again from the first one on."""
    first = min(stock)
    while day not in stock:
        last = max(other for other in stock if other < day)
        day = first + (day - first) % (last - first + timedelta(days=1))
    return day


def boards_of_day(release: Path, day: date) -> list[str]:
    stock = {date.fromisoformat(path.stem): path for path in (release / "daily").glob("*/*.json") if re.fullmatch(r"\d{4}-\d\d-\d\d", path.stem)}
    if not stock or day < min(stock):
        return []
    return read_boards(stock[source_of(day, stock)], lambda file: [board["givens"] for board in file["boards"]])


def solutions(release: Path) -> set[str]:
    return read_boards(release / "worker/src/boards.json", lambda file: {text for text in texts_in(file) if SOLUTION.fullmatch(text)})


class Build:
    """The files in the folder dist of a release."""

    def __init__(self, release: Path) -> None:
        self.release, self.folder = release, release / "dist"
        self.names = {path.relative_to(self.folder).as_posix() for path in self.folder.rglob("*") if path.is_file()}
        self.texts = {
            name: (self.folder / name).read_text(encoding="utf-8", errors="replace")
            for name in sorted(self.names) if Path(name).suffix in TEXT_SUFFIXES
        }
        self.page = PageReader(self.texts.get("index.html", ""))

    @property
    def commit(self) -> str:
        return str(base.read_json(self.folder / "release.json").get("commit") or "")

    @property
    def closed(self) -> str:
        """A file that nobody may get: that of today, or else any of its kind."""
        return min((name for name in self.names if name.startswith(CLOSED)), key=lambda name: name != "%s%s.json" % (CLOSED, today()), default="")

    def holding(self, boards: list[str]) -> str:
        """The file with all of these boards, for the browser."""
        shown = (name for name in self.texts if name != "sw.js" and not name.startswith(CLOSED))
        return next((name for name in shown if boards and all(board in self.texts[name] for board in boards)), "")

    def named(self) -> set[str]:
        found = {name.lstrip("/") or "index.html" for name in self.page.named}
        for name, text in self.texts.items():
            if name.endswith(".css"):
                found |= {address.split("?")[0].lstrip("/") for address in re.findall(r"url\([\"']?(/[^)\"'#]+)", text)}
            if name.endswith((".js", ".html")):
                found |= set(re.findall(r"[\"'`(](?:\./|/)?(assets/[\w.-]+\.\w+)[\"'`)]", text))
                found |= {"assets/" + other for other in re.findall(r"[\"'`]\./([\w.-]+\.(?:js|css))[\"'`]", text) if name.startswith("assets/")}
        return found

    def faults(self) -> list[str]:
        """Why this build may not go live. The words may stand in an issue."""
        if "index.html" not in self.names:
            return ["there is no index.html"]
        found = []
        if self.page.script.lstrip("/") not in self.names:
            found.append("index.html starts no script")
        elif self.page.script not in self.texts.get("sw.js", ""):
            found.append("sw.js does not belong to this page")
        found += ["%s is named and does not exist" % name for name in sorted(self.named() - self.names)[:3]]
        fonts = {path.name for path in (self.release / "public/fonts").glob("*.woff2")}
        found += ["the font %s is missing" % name for name in sorted(fonts) if "fonts/" + name not in self.names][:3]
        if not fonts:
            found.append("there are no fonts")
        if not self.holding(campaign_boards(self.release)):
            found.append("the campaign is missing")
        for name, day in (("today", today()), ("tomorrow", today() + timedelta(days=1))):
            if not self.holding(boards_of_day(self.release, day)):
                found.append("the daily board of %s is missing" % name)
        found += ["%s is a source map" % name for name in sorted(self.names) if name.endswith(".map")][:3]
        found += ["%s points to a source map" % name for name, text in self.texts.items() if "sourceMappingURL=" in text][:3]
        long = {name: SOLUTION.findall(text) for name, text in self.texts.items()}
        secret = solutions(self.release).union(*(texts for name, texts in long.items() if name.startswith(CLOSED)))
        found += [
            "%s holds the solution of a board" % name for name, texts in long.items()
            if not name.startswith(CLOSED) and any(board in text for text in texts for board in secret)][:3]
        for name, text in self.texts.items():
            # A dot in a board is an empty cell, and four numbers in a row look like an address.
            found += ["%s holds: %s" % (name, what) for what in base.private_data(BOARD.sub(" ", text))][:3]
        return found


# ----- Cloudflare


class Deployment(NamedTuple):
    version: str
    commit: str


UNREACHABLE = re.compile(r"could not be reached|fetch failed|fetch request failed|unable to resolve|timed out|\beconn|etimedout|enotfound|eai_again|socket hang up", re.I)
SIGNED_OUT = re.compile(
    r"CLOUDFLARE_API_TOKEN environment variable|not logged in|not authenticated|authentication error|invalid access token"
    r"|did not login|automatically retrieve account ids|\[code: (?:10000|9106|9109)\]", re.I)
NO_WORKER = re.compile(r"\[code: (?:10007|10090)\]")
# 10021: the Worker does not start. 10027: it is too large. All other refusals can come from Cloudflare itself.
REFUSED = re.compile(r"\[code: (?:10021|10027)\]")
# Of the statement itself, and not of a database that is busy, full or away.
SQL_ERROR = re.compile(r"\bSQLITE_(?:ERROR|CONSTRAINT|MISMATCH|RANGE|AUTH)")
PC_TROUBLE = re.compile(r"ENOSPC|EPERM|EBUSY|EMFILE|ENOMEM|heap out of memory|permission error occurred")
VERSION_ID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"


class Cloud:
    """Cloudflare, through the wrangler of a release."""

    def __init__(self, home: Path, config: dict[str, Any], packages: Path | None = None, renew: Callable[[Path], bool] = lambda release: False) -> None:
        self.home, self.config, self.packages, self.renew = home, config, packages, renew

    @property
    def database(self) -> str:
        return self.config["place"]["databases"][0][1]

    def command(self, release: Path) -> list[str]:
        return [program("node"), str((self.packages or release / "node_modules") / "wrangler/bin/wrangler.js")]

    def environment(self, report: Path) -> dict[str, str]:
        login = {name: value for name, value in {**base.user_variables(), **os.environ}.items() if name.upper().startswith("CLOUDFLARE_")}
        account = {"CLOUDFLARE_ACCOUNT_ID": self.config["account"]} if self.config.get("account") else {}
        return {
            **base.PLAIN_ENV, **login, **account, "CI": "1", "NO_COLOR": "1", "WRANGLER_HIDE_BANNER": "true",
            "WRANGLER_SEND_METRICS": "false", "WRANGLER_SEND_ERROR_REPORTS": "false",
            # Its log on the disk would keep the link to the whole database that an export prints.
            "WRANGLER_WRITE_LOGS": "false", "WRANGLER_OUTPUT_FILE_PATH": str(report),
        }

    def call(self, release: Path, *args: str) -> tuple[str, list[dict[str, Any]]]:
        """What wrangler printed, and the records of its report."""
        try:
            return self._call(release, *args)
        except SignedOut:
            # Another wrangler on this PC may have renewed the login at the same moment. Then this one had the old one.
            time.sleep(LOGIN_PAUSE)
            return self._call(release, *args)

    def _call(self, release: Path, *args: str) -> tuple[str, list[dict[str, Any]]]:
        name = " ".join(word for word in args[:3] if re.fullmatch(r"d1|[a-z][a-z-]*", word))
        with tempfile.TemporaryDirectory(prefix="wrangler-", ignore_cleanup_errors=True) as folder:
            report = Path(folder) / "report.ndjson"
            code, out, err = tool_guard.run_program(
                [*self.command(release), *args, "--config", str(release / CONFIG)], release, self.environment(report), CLOUD_SECONDS)
            records = [json.loads(line) for line in report.read_text(encoding="utf-8").splitlines()] if report.is_file() else []
        if code == 0:
            return out, records
        said = "\n".join([out, err, *(str(record.get("message") or "") for record in records)])
        said += "".join(" [code: %s]" % record["code"] for record in records if record.get("type") == "command-failed" and record.get("code"))
        detail = "wrangler %s %s: %s" % (name, "took too long" if code is None else "failed", quiet(err or out))
        keep_output("wrangler " + name, said)
        if code is None or UNREACHABLE.search(said) or PC_TROUBLE.search(said):
            raise Disturbance(detail)
        if SIGNED_OUT.search(said):
            raise SignedOut(detail)
        if NO_WORKER.search(said):
            raise NoWorker(detail)
        if args[0] == "deploy" and ("--dry-run" in args or REFUSED.search(said)):
            raise Failure("wrangler refused the Worker", "the upload", detail)
        if args[:3] == ("d1", "migrations", "apply") and SQL_ERROR.search(said):
            raise Failure(SQL_ERROR.search(said)[0], "the database", detail)
        if "[code: " not in said and self.renew(release):
            return self._call(release, *args)  # It did not get as far as Cloudflare. Its own files may be broken.
        raise Disturbance(detail)

    def ask(self, release: Path, *args: str) -> Any:
        out, _ = self.call(release, *args, "--json")
        try:
            return json.loads(out[min(at for at in (out.find("["), out.find("{")) if at >= 0):])
        except ValueError as exc:
            raise Disturbance("the answer of wrangler %s is not JSON" % " ".join(args)) from exc

    def deployments(self, release: Path) -> list[Deployment]:
        """The newest one last. Every deployment of this tool carries its commit as its message."""
        try:
            rows = self.ask(release, "deployments", "list")
        except NoWorker:
            return []
        found = []
        for row in sorted(rows, key=lambda row: row["created_on"]):
            largest = max(row["versions"], key=lambda version: version["percentage"])
            message = str((row.get("annotations") or {}).get("workers/message") or "")
            found.append(Deployment(largest["version_id"], message if re.fullmatch(r"[0-9a-f]{40}", message) else ""))
        return found

    def active(self, release: Path) -> Deployment:
        return (self.deployments(release) or [Deployment("", "")])[-1]

    def rehearse(self, release: Path) -> None:
        """Everything of a deploy that happens on this PC: the settings, the bundle and the list of files."""
        with tempfile.TemporaryDirectory(prefix="wrangler-", ignore_cleanup_errors=True) as folder:
            self.call(release, "deploy", "--dry-run", "--outdir", folder)

    def deploy(self, release: Path, commit: str) -> str:
        out, records = self.call(release, "deploy", "--message", commit, "--tag", commit[:12])
        version = next((record.get("version_id") for record in records if record.get("type") == "deploy"), None)
        found = re.search(r"Current Version ID:\s*(%s)" % VERSION_ID, out)
        return str(version or (found[1] if found else ""))

    def back_to(self, release: Path, before: Deployment) -> None:
        self.call(release, "rollback", before.version, "--message", before.commit or "back to the version before", "--yes")

    def pending(self, release: Path) -> list[str]:
        """The migrations that the database does not have yet."""
        out, _ = self.call(release, "d1", "migrations", "list", self.database, "--remote")
        names = sorted(path.name for path in (release / MIGRATIONS).glob("*.sql"))
        found = [name for name in names if re.search(r"(?<![\w.-])%s(?![\w.-])" % re.escape(name), out)]
        if bool(found) == ("No migrations to apply" in out):
            raise Disturbance("the list of migrations could not be read")
        return found

    def migrate(self, release: Path) -> tuple[list[str], str, str]:
        """The migrations that the database did not take, with the kind of its error and its words. They run one after the other, and each
        one as a whole or not at all."""
        kind = words = ""
        try:
            self.call(release, "d1", "migrations", "apply", self.database, "--remote")
        except Failure as exc:
            kind, words = exc.public, exc.detail
        return self.pending(release), kind, words

    def back_up(self, release: Path, commit: str, applied: list[str]) -> Path:
        folder = self.home / "backups"
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / ("%s-%s.sql" % (time.strftime("%Y%m%dT%H%M%SZ", time.gmtime()), short(commit)))
        staged = target.with_suffix(".part")
        try:
            self.call(release, "d1", "export", self.database, "--remote", "--skip-confirmation", "--output", str(staged))
            check_backup(staged, [release / MIGRATIONS / name for name in applied])
            with staged.open("rb+") as stream:
                os.fsync(stream.fileno())
            patiently(os.replace, staged, target)
        finally:
            staged.unlink(missing_ok=True)
        for old in sorted(folder.glob("*.sql"))[:-KEEP_BACKUPS]:
            old.unlink(missing_ok=True)
        return target


def tables_after(scripts: list[str]) -> tuple[set[str], list[str]]:
    """The tables that these statements make, and the migrations that the database has written down."""
    with contextlib.closing(sqlite3.connect(":memory:")) as conn:
        for script in scripts:
            conn.executescript(script)
        tables = {name for name, in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")}
        return tables, [name for name, in conn.execute("SELECT name FROM d1_migrations")] if "d1_migrations" in tables else []


def check_backup(path: Path, applied: list[Path]) -> None:
    """A copy counts when it can be read back, and holds every table and the list of migrations."""
    if not path.is_file() or not path.stat().st_size:
        raise Disturbance("the copy of the database is empty")
    try:
        wanted, _ = tables_after([file.read_text(encoding="utf-8") for file in applied])
        there, noted = tables_after([path.read_text(encoding="utf-8")])
    except (sqlite3.Error, OSError, ValueError) as exc:
        raise Disturbance("the copy of the database cannot be read back (%s)" % type(exc).__name__) from exc
    missing = sorted(wanted - there) + sorted({file.name for file in applied} - set(noted))
    if missing:
        raise Disturbance("the copy of the database lacks %s" % ", ".join(missing[:5]))


# ----- The real address


class Reply(NamedTuple):
    status: int
    headers: Any
    body: bytes

    def json(self) -> Any:
        try:
            return json.loads(self.body)
        except ValueError:
            return None

    @property
    def commit(self) -> str:
        """The commit that /release.json names."""
        value = self.json() if self.status == 200 else None
        return str(value.get("commit") or "") if isinstance(value, dict) else ""


class Fault(NamedTuple):
    part: str
    public: str
    of_the_version: bool = True
    # No other version can have given this answer. A wrong file or header may still come from the version before, as long as the servers
    # of Cloudflare have not all changed.
    certain: bool = False


@dataclass
class Wanted:
    """How the site must answer with a release. Without its files here, only what every release has in common."""
    commit: str
    script: str = ""
    headers: dict[str, str] = field(default_factory=dict)
    files: dict[str, tuple[str, str]] = field(default_factory=dict)
    closed: str = ""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_: Any) -> None:
        return None


# Cloudflare refuses the usual name of Python's client.
WHO_ASKS = {"User-Agent": "Mozilla/5.0 (compatible; release-check)", "Accept": "*/*", "Cache-Control": "no-cache"}


@functools.cache
def browser() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)


def visit(address: str) -> Reply:
    try:
        with browser().open(urllib.request.Request(address, headers=WHO_ASKS), timeout=ASK_SECONDS) as reply:
            return Reply(reply.status, reply.headers, reply.read())
    except urllib.error.HTTPError as exc:
        with exc, contextlib.suppress(OSError, http.client.HTTPException):
            return Reply(exc.code, exc.headers, exc.read())
        return Reply(0, {}, b"")
    except (OSError, http.client.HTTPException):
        return Reply(0, {}, b"")


def from_cloudflare(reply: Reply) -> bool:
    """An answer that no version has given: none at all, a check for robots, a limit, or an error between Cloudflare and us."""
    return reply.status in (0, 429, 530) or 520 <= reply.status <= 527 or reply.headers.get("cf-mitigated") is not None


def page_headers(rules: str) -> dict[str, str]:
    """What public/_headers sets for the first page."""
    found: dict[str, str] = {}
    applies = False
    for line in rules.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line[0].isspace():
            applies = re.fullmatch(re.escape(line.strip()).replace(r"\*", ".*"), "/") is not None
        elif applies and ":" in line:
            name, _, value = line.strip().partition(":")
            found[name] = value.strip()
    return found


def stands(name: str, wanted: str, given: str | None) -> bool:
    if given is None:
        return False
    if " ".join(given.split()) == " ".join(wanted.split()):
        return True
    if name.lower() != "strict-transport-security":
        return False
    # The zone may ask for more than this site does, for all of its hosts.
    ages = [re.search(r"max-age=(\d+)", text) for text in (given, wanted)]
    return bool(ages[0] and ages[1]) and int(ages[0][1]) >= int(ages[1][1])


def wanted_of(release: Path, commit: str) -> Wanted:
    if not commit or base.read_json(release / "dist/release.json").get("commit") != commit:
        return Wanted(commit)
    build = Build(release)
    names = {build.page.script.lstrip("/"): "the first script"}
    with contextlib.suppress(Failure):  # An older version may keep its boards elsewhere.
        names.setdefault(build.holding(campaign_boards(release)), "the campaign")
        names.setdefault(build.holding(boards_of_day(release, today())), "the daily board")
    files = {"/" + name: (what, sha256((build.folder / name).read_bytes())) for name, what in names.items() if name}
    return Wanted(commit, build.page.script, page_headers(build.texts.get("_headers", "")), files, build.closed and "/" + build.closed)


@dataclass(frozen=True)
class Address:
    secure: str
    plain: str

    def look(self, wanted: Wanted) -> Fault | None:
        """One round. The first thing that is wrong, or None."""
        named = visit("%s/release.json?at=%d" % (self.secure, time.time_ns()))
        if from_cloudflare(named):
            return Fault("the address", "the site does not answer", False)
        if wanted.commit and named.commit != wanted.commit:
            return Fault("the address", "the site still answers with another version", False)

        def fetched(path: str) -> Reply:
            reply = visit(self.secure + path)
            if from_cloudflare(reply):
                raise ConnectionError
            return reply

        try:
            return self.look_at_the_version(wanted, fetched)
        except ConnectionError:
            return Fault("the address", "the site answers only now and then", False)

    def look_at_the_version(self, wanted: Wanted, fetched: Callable[[str], Reply]) -> Fault | None:
        page = fetched("/")
        if page.status != 200:
            return Fault("the first page", "the first page answers with %d" % page.status, certain=True)
        script = PageReader(page.body.decode("utf-8", "replace")).script
        if not script or wanted.script and script != wanted.script:
            return Fault("the first page", "the first page does not start the script of this version")
        for name, value in wanted.headers.items():
            if not stands(name, value, page.headers.get(name)):
                return Fault("the headers", "the first page lacks the header %s as public/_headers has it" % name)
        for path, (what, digest) in (wanted.files or {script: ("the first script", "")}).items():
            reply = fetched(path)
            if reply.status != 200 or digest and sha256(reply.body) != digest:
                return Fault(what, "%s does not load as it was built" % what)
            if path.endswith(".js") and "javascript" not in str(reply.headers.get("Content-Type")).lower():
                return Fault(what, "%s is not served as a script" % what, certain=True)
        player = fetched("/api/me")
        if player.status != 200 or player.json() != {"player": None}:
            return Fault("the server", "/api/me does not answer that nobody is signed in", certain=True)
        if wanted.closed and (status := fetched(wanted.closed).status) != 404:
            return Fault("the solutions", "%s answers with %d and not with 404, so everybody may read the solutions of the daily boards" % (wanted.closed, status), certain=True)
        plain = visit(self.plain + "/")
        if from_cloudflare(plain):
            return Fault("the address", "the site does not answer over plain http", False)
        if plain.status not in (301, 308) or not str(plain.headers.get("Location")).startswith(self.secure + "/"):
            return Fault("the way to https", "http does not lead to https", certain=True)
        return None

    def steady(self, wanted: Wanted, seconds: float, on_trial: bool = False) -> Fault | None:
        """Several good rounds in a row: the servers of Cloudflare do not all change at the same moment. A row that has begun may end. For
        a version on trial several certain faults in a row are enough, and the players need not wait for the end of the time."""
        deadline, good, bad = time.monotonic() + seconds, 0, 0
        while True:
            fault = self.look(wanted)
            good = 0 if fault else good + 1
            bad = bad + 1 if fault and fault.certain else 0
            if good == GOOD_ROUNDS:
                return None
            if fault and (time.monotonic() >= deadline or on_trial and bad == BAD_ROUNDS):
                return fault
            time.sleep(ROUND_PAUSE)


def address_of(host: str) -> Address:
    return Address("https://" + host, "http://" + host)


def dns(kind: str, name: str, server: str = "") -> str:
    try:
        _, out, err = tool_guard.run_program(["nslookup", "-type=" + kind, name + ".", *([server] if server else [])], None, base.PLAIN_ENV, 30)
    except OSError:
        return ""
    return out + err


def zone_server(host: str) -> str:
    """A name server of the zone. Only this one is asked for a new address: elsewhere the answer "does not exist" is remembered, and
    the address would seem to be missing for half an hour."""
    labels = host.split(".")
    for cut in range(1, len(labels) - 1):
        found = re.search(r"nameserver\s*=\s*(\S+)", dns("NS", ".".join(labels[cut:])))
        if found:
            return found[1].rstrip(".")
    return ""


def is_known(host: str, server: str) -> bool | None:
    """Whether the zone has this address. None without an answer."""
    answer = dns("A", host, server) if server else ""
    if re.search(r"Name:\s*%s" % re.escape(host), answer, re.I):
        return True
    return False if re.search(r"non-existent|nxdomain|can't find", answer, re.I) else None


def wait_for_address(host: str) -> float:
    """A first deploy makes the address. Nobody may ask for it in the usual way before it is there. The seconds that are left."""
    server, end = zone_server(host), time.monotonic() + FIRST_CHECK_SECONDS
    while is_known(host, server) is False and time.monotonic() < end:
        time.sleep(ROUND_PAUSE)
    return max(CHECK_SECONDS, end - time.monotonic())


# ----- The release folder


@dataclass(frozen=True)
class Hold:
    key: str
    path: str
    reason: str
    manual: bool = False
    had: str = ""  # The migration as the database has it, by its id in git.


def hold_of(path: str, before: str | None, after: str | None, reason: str, manual: bool = False) -> Hold:
    return Hold(
        sha256(("%s %s %s" % (path, before, after)).encode())[:12], path, reason, manual or reason == REWRITTEN, str(before) if reason == REWRITTEN else "")


def github(path: str) -> Any:
    return json.loads(base.gh("api", "repos/%s/%s" % (base.REPO_SLUG, path)))


def owner_reviewed(head: str) -> bool:
    """GitHub has it on record that the owner's account approved this commit. A green check is not enough: it is also green when
    nothing was held."""
    checks = github("commits/%s/check-runs?check_name=hold&per_page=50" % head)["check_runs"]
    if not any(check["app"]["slug"] == "github-actions" and check["conclusion"] == "success" for check in checks):
        return False
    runs = github("actions/runs?head_sha=%s&event=pull_request&per_page=50" % head)["workflow_runs"]
    return any(
        review["state"] == "approved" and review["user"]["login"] == base.GITHUB_LOGIN
        and any(place["name"] == base.APPROVAL_NAME for place in review["environments"])
        for run in runs if run["path"] == APPROVAL_WORKFLOW
        for review in github("actions/runs/%d/approvals" % run["id"])
    )


class Site:
    def __init__(self, live: Path | None = None, home: Path | None = None) -> None:
        base.use(live, home)
        self.live, self.home = base.ROOT, base.HOME
        self.config = base.read_twice(self.home / "config.json")
        self.repo = self.home / "repo.git"
        self.cloud = Cloud(self.home, self.config, renew=self.renew)
        self.fresh: set[Path] = set()
        self._trees: dict[str, dict[str, str]] = {}

    @property
    def address(self) -> Address:
        return address_of(self.config["place"]["addresses"][0])

    def read_state(self) -> State:
        return base.read_twice(self.home / "state.json")

    def save(self, state: State) -> None:
        base.write_twice(self.home / "state.json", state)

    # ----- Git: an own copy of main, so that nothing here depends on the live folder

    @property
    def history(self) -> Path:
        return self.repo if (self.repo / "HEAD").is_file() else self.live

    def git(self, *args: str, timeout: int = 120) -> str:
        return base.run(base.git_command(*tool_guard.OURS, *args), cwd=self.history, timeout=timeout).stdout.decode("utf-8", "replace").rstrip("\n")

    def fetch(self, doubt: bool = False) -> None:
        """With a doubt, because the last run ended in an error, git first reads the whole copy. A hard reset of the PC can spoil it, and
        then it is made anew."""
        if doubt and self.repo.exists():
            try:
                base.run([base.GIT, *tool_guard.OURS, "fsck", "--no-dangling"], cwd=self.repo, timeout=600)
            except RuntimeError as exc:
                base.log("Going live: the copy of main is damaged and is made anew: %s" % exc)
                issues.remove_tree(self.repo)
        if not (self.repo / "HEAD").is_file():
            self.repo.mkdir(parents=True, exist_ok=True)
            base.run([base.GIT, "init", "-q", "--bare", "."], cwd=self.repo)
        self.git("fetch", "-q", "--no-tags", "--no-write-fetch-head", base.ORIGIN_URL, "+refs/heads/%s:%s" % (base.MAIN_BRANCH, MAIN), timeout=600)

    def contains(self, older: str, newer: str) -> bool:
        try:
            return tool_guard.contains(self.history, older, newer)
        except RuntimeError:
            return False  # A commit that is not here at all.

    def tree(self, commit: str) -> dict[str, str]:
        if commit not in self._trees:
            entries = self.git("ls-tree", "-r", "-z", commit).split("\0")
            self._trees[commit] = {entry.split("\t", 1)[1]: entry.split()[2] for entry in entries if "\t" in entry}
        return self._trees[commit]

    def text(self, blob: str | None) -> str:
        return self.git("cat-file", "blob", blob) if blob else ""

    def content(self, commit: str, path: str) -> str:
        return self.text(self.tree(commit).get(path))

    def parents(self, commit: str) -> list[str]:
        return self.git("rev-list", "--parents", "--max-count=1", commit).split()[1:]

    def key(self, commit: str) -> str:
        """The same for all commits that make the same site."""
        files = sorted(item for item in self.tree(commit).items() if not base.matches(item[0], NOT_ON_THE_SITE))
        return sha256(json.dumps(files).encode())[:16]

    def changed(self, old: str, new: str) -> list[str]:
        """The files that make the site another one."""
        before, after = self.tree(old), self.tree(new)
        return sorted(path for path in before.keys() | after.keys() if before.get(path) != after.get(path) and not base.matches(path, NOT_ON_THE_SITE))

    def newer_green(self, current: str, known: list[str]) -> Iterator[str]:
        span = [MAIN, *(["^" + current] if current else [])]
        for commit in self.git("rev-list", "--first-parent", "--max-count=%d" % LOOK_BACK, *span).split():
            if current and not self.contains(current, commit):
                continue
            if commit in known or base.ci_state(commit) == "success":
                yield commit

    # ----- What needs an approval

    def holds(self, old: str, new: str) -> list[Hold]:
        before, after = self.tree(old), self.tree(new)
        found = []

        def hold(path: str, reason: str, manual: bool = False) -> None:
            found.append(hold_of(path, before.get(path), after.get(path), reason, manual))

        for path in self.changed(old, new):
            if path == CONFIG and place_of(self.content(new, path)) != self.config.get("place"):
                hold(path, "it names another Worker, address, database or library than the ones in use", True)
            elif path.startswith(MIGRATIONS) and path in before and self.rewritten(path, before[path], after.get(path)):
                hold(path, REWRITTEN)
            elif path.startswith(MIGRATIONS) and owner_only.refused_sql(self.content(new, path)):
                hold(path, "a migration that takes something away, so there is no way back", True)
            elif path.startswith(MIGRATIONS):
                hold(path, "a change of the database")
            elif owner_only.owner_paths([path]):
                hold(path, "on the list of the owner")
            elif owner_only.reads_database(path) and owner_only.changes_schema(path, *(self.content(side, path).encode() for side in (old, new))):
                hold(path, "code that creates or changes tables")
        return found

    def rewritten(self, path: str, had: str, has: str | None) -> bool:
        """Whether a migration says something else than it did when the database got it."""
        return had != has and owner_only.changes_schema(path, self.text(had).encode(), self.text(has).encode())

    def adds_nothing(self, commit: str) -> bool:
        """A merge as git makes it by itself out of its two sides."""
        sides = self.parents(commit)
        if len(sides) != 2:
            return False
        made = base.run(base.git_command(*tool_guard.OURS, "merge-tree", "--write-tree", *sides), cwd=self.history, ok=(0, 1)).stdout.split()
        return made[:1] == [self.git("rev-parse", commit + "^{tree}").encode()]

    def needs_approval(self, commit: str, path: str) -> bool:
        """Whether the change was made in this commit. A merge that takes the file from one of its sides, or adds nothing to them, has not
        made it: then the commits of the two sides count."""
        blob, before = self.tree(commit).get(path), [self.tree(parent).get(path) for parent in self.parents(commit)]
        if blob in before or self.adds_nothing(commit):
            return False
        return bool(owner_only.owner_paths([path])) or all(
            owner_only.changes_schema(path, self.text(old).encode(), self.text(blob).encode()) for old in before)

    def owner_approved(self, commit: str) -> bool:
        """An approval belongs to the last commit of a pull request, with all that went before it. When the pull request is squashed, they
        are one new commit on main. A merge into which somebody has put more has no approval."""
        for pull in github("commits/%s/pulls" % commit):
            head, squashed = pull["head"]["sha"], pull["merge_commit_sha"] == commit and len(self.parents(commit)) == 1
            if pull["merged_at"] and pull["base"]["ref"] == base.MAIN_BRANCH and (squashed or self.contains(commit, head)):
                return owner_reviewed(head)
        return False

    def approved_on_github(self, hold: Hold, old: str, new: str) -> bool:
        if hold.manual:
            return False
        span = "%s..%s" % (old, new) if old else new
        commits = self.git("rev-list", "--full-history", span, "--", hold.path).split()
        changing = [commit for commit in commits if self.needs_approval(commit, hold.path)]
        return bool(changing) and all(self.owner_approved(commit) for commit in changing)

    # ----- Releases

    def release(self, commit: str) -> Path:
        return self.home / "releases" / commit

    def export(self, commit: str) -> Path:
        """The files of a commit in a folder of their own. The last file that is written says that it is complete."""
        target = self.release(commit)
        if base.read_json(target / ".release.json").get("commit") == commit and not self.altered(target, commit):
            return target
        clear(target)
        archive = base.run(base.git_command(*tool_guard.OURS, "archive", "--format=tar", commit), cwd=self.history, timeout=300).stdout
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            tar.extractall(target, filter="data")
        wrong = self.altered(target, commit)
        if wrong:
            raise Disturbance("the copy of %s does not match git: %s" % (short(commit), ", ".join(wrong[:5])))
        base.write_json(target / ".release.json", {"commit": commit})
        return target

    def altered(self, folder: Path, commit: str) -> list[str]:
        """Files of the site that are not as git has them. The build writes one of them anew."""
        wrong = []
        for path, blob in self.tree(commit).items():
            if base.matches(path, NOT_ON_THE_SITE) or path == "worker/src/boards.json" and (folder / "dist").is_dir():
                continue
            try:
                data = (folder / path).read_bytes()
            except OSError:
                wrong.append(path)
                continue
            # .gitattributes gives the scripts of Windows other line ends than git keeps.
            if blob not in (blob_id(data), blob_id(data.replace(b"\r\n", b"\n"))):
                wrong.append(path)
        return wrong

    def packages(self, release: Path) -> str:
        return sha256(b"".join((release / name).read_bytes() for name in ("package.json", "package-lock.json", ".npmrc") if (release / name).is_file()))[:16]

    def install(self, release: Path, anew: bool = False) -> bool:
        """The packages of the lock file. Releases with the same lock file share one folder. True when they were fetched just now: once in
        a run that is possible for a folder that is there, because a hard reset of the PC can leave holes in it."""
        folder = self.home / "modules" / self.packages(release)
        missing = not (folder / ".installed").is_file() or anew and folder not in self.fresh
        if missing:
            clear(folder)
            for name in ("package.json", "package-lock.json", ".npmrc"):
                if (release / name).is_file():
                    shutil.copyfile(release / name, folder / name)
            code, out, err = tool_guard.run_program([*npm(), "ci", "--no-audit", "--no-fund"], folder, base.PLAIN_ENV, INSTALL_SECONDS)
            if code != 0:
                raise Disturbance("the packages could not be installed: %s" % quiet(out + err))
            (folder / ".installed").write_text(base.utc_now(), encoding="utf-8")
            self.fresh.add(folder)
        link = release / "node_modules"
        if not os.path.lexists(link):
            link_folder(link, folder / "node_modules")
        return missing

    def renew(self, release: Path) -> bool:
        try:
            return self.install(release, anew=True)
        except (Disturbance, OSError) as exc:
            base.log("Going live: no new packages: %s" % exc)
            return False

    def build(self, commit: str) -> Path:
        release = self.release(commit)
        before = Build(release)
        if before.commit != commit or before.faults():
            try:
                self.make(release, commit)
            except Failure:
                if not self.renew(release):
                    raise
                self.make(release, commit)  # Only with packages that are whole is it the fault of the version.
        return release

    def make(self, release: Path, commit: str) -> None:
        if (release / "dist").exists():
            patiently(shutil.rmtree, release / "dist")
        code, out, err = tool_guard.run_program([*npm(), "run", "build"], release, base.PLAIN_ENV, BUILD_SECONDS)
        said = quiet(out + "\n" + err)
        if code != 0:
            keep_output("npm run build", out + "\n" + err)
        if code is None or code and PC_TROUBLE.search(out + err):
            raise Disturbance("the build of %s did not finish: %s" % (short(commit), said))
        if code:
            raise Failure("the build ends with an error", "the build", said)
        with (release / "dist/_headers").open("a", encoding="utf-8", newline="\n") as stream:
            stream.write("\n# Which version this is. Nobody may keep an old answer.\n/release.json\n  Cache-Control: no-store\n")
        base.write_json(release / "dist/release.json", {"commit": commit, "builtUTC": base.utc_now()})
        faults = Build(release).faults()
        if faults:
            raise Failure("the build is not whole: " + "; ".join(faults[:5]), "the build")

    def prune(self, state: State) -> None:
        folder = self.home / "releases"
        tool = base.read_json(self.home / "tool.json")
        kept = {str((state.get("live") or {}).get(name) or "") for name in ("commit", "served")} | {str(self.config.get("toolCommit") or "")}
        kept |= {str(entry.get("served") or "") for entry in (state.get("history") or [])[-2:]}
        kept |= {str((tool.get(name) or {}).get("commit") or "") for name in ("current", "previous")}
        old = [path for path in folder.iterdir() if re.fullmatch(r"[0-9a-f]{40}", path.name) and path.name not in kept]
        for path in sorted(old, key=lambda path: path.stat().st_mtime, reverse=True)[KEEP_RELEASES:]:
            shutil.rmtree(path, ignore_errors=True)
        used = {self.packages(path) for path in folder.iterdir() if re.fullmatch(r"[0-9a-f]{40}", path.name)}
        for path in (self.home / "modules").glob("*"):
            if path.name not in used:
                shutil.rmtree(path, ignore_errors=True)


def npm() -> list[str]:
    return [program("npm")]


# ----- The plan


@dataclass
class Plan:
    origin: str
    target: str
    newest: str
    same_site: bool = False
    held: list[Hold] = field(default_factory=list)
    waiting: str = ""

    @property
    def empty(self) -> bool:
        return self.origin == self.target


def cleared(site: Site, state: State, hold: Hold, old: str, new: str) -> bool:
    if hold.key in (state.get("approved") or []):
        return True
    unproven = state.setdefault("unproven", {})
    if hold.manual or time.time() < unproven.get(hold.key, 0):
        return False
    if site.approved_on_github(hold, old, new):
        state["approved"] = [*(state.get("approved") or []), hold.key][-200:]
        unproven.pop(hold.key, None)
        return True
    unproven[hold.key] = time.time() + UNPROVEN_SECONDS
    return False


def cures(site: Site, state: State, commit: str) -> bool:
    """Whether a version after the failed one may be better: it changes a file in which that one differed from the live version, or one of
    its commits changes another file and names the issue. Any other version would only fail in the same way, before the eyes of the
    players."""
    failed, there = state["failed"], site.tree(commit)
    if any(there.get(path) != blob for path, blob in failed["files"].items()):
        return True
    numbers = "|".join(map(str, state.get("reported") or []))
    named = site.git("rev-list", "-E", "--grep=#(%s)([^0-9]|$)" % numbers, "%s..%s" % (failed["commit"], commit)).split() if numbers else []
    return any(site.changed(site.parents(one)[0], one) for one in named)


def not_now(site: Site, state: State, commit: str) -> tuple[str, bool]:
    """Why this version is not tried now, and whether the older ones stay out too: nothing older follows a version that failed."""
    back, failed = state.get("back") or {}, state.get("failed") or {}
    if back and (commit == back["commit"] or site.key(commit) == back["key"]):
        return "%s was taken back by hand; it waits for a newer version" % short(back["commit"]), commit == back["commit"]
    if failed and not cures(site, state, commit):
        files = sorted(failed["files"])
        return "The next version that changes %s goes live by itself" % (", ".join(files[:3]) + " or %d others" % (len(files) - 3) * (len(files) > 3)), commit == failed["commit"]
    return "", False


def make_plan(site: Site, state: State) -> Plan:
    live = state["live"]
    if not site.contains(live["commit"], MAIN):
        raise base.Review("main no longer contains the live version %s" % short(live["commit"]))
    known = list(state.get("green") or [])
    plan, green = Plan(live["commit"], live["commit"], live["commit"]), []
    for commit in site.newer_green(live["commit"], known):
        green.append(commit)
        reason, last = not_now(site, state, commit)
        if reason:
            plan.waiting = plan.waiting or reason
            if last:
                break
            continue
        waiting = [hold for hold in site.holds(live["commit"], commit) if not cleared(site, state, hold, live["commit"], commit)]
        if not waiting:
            plan.target, plan.same_site = commit, site.key(commit) == live["key"]
            break
        plan.held = plan.held or waiting
    plan.newest = green[0] if green else live["commit"]
    state["green"] = list(dict.fromkeys(green + known))[:LOOK_BACK]
    return plan


def describe(site: Site, plan: Plan) -> list[str]:
    lines = []
    if plan.empty:
        lines.append("Nothing to take live, %s is current" % short(plan.origin))
    else:
        lines.append("Version: %s -> %s" % (short(plan.origin), short(plan.target)))
        files = site.changed(plan.origin, plan.target)
        shown = ", ".join(files[:6]) + (" and %d more" % (len(files) - 6) if len(files) > 6 else "")
        lines.append("  the site: build and deploy (%s)" % shown if files else "  the site: stays as it is")
        lines += ["  the database: back up, then apply %s" % path.removeprefix(MIGRATIONS) for path in files if path.startswith(MIGRATIONS)]
    lines += ["  held: %s (%s)" % (hold.path, hold.reason) for hold in plan.held]
    return lines + (["  not now: " + plan.waiting] if plan.waiting else [])


# ----- Notices and issues


def tell(state: State, key: str, title: str, text: str) -> None:
    told = state.setdefault("told", [])
    if key not in told:
        base.alert("sudoku-live-" + key, "Sudoku: %s\n%s" % (title, text))
        state["told"] = (told + [key])[-50:]


def tell_held(site: Site, state: State, commit: str, holds: list[Hold]) -> None:
    """--approve lets everything through that is held, so each file is named in a notice once."""
    state["held"] = [hold.key for hold in holds]
    new = [hold for hold in holds if "held-" + hold.key not in (state.get("told") or [])]
    for hold in new:
        if hold.had:
            state.setdefault("issues", []).append(issue_to_put_back(site, commit, hold))
    asked = [hold for hold in new if not hold.had]
    if asked:
        files = "\n".join("%s: %s" % (hold.path, hold.reason) for hold in holds[:5])
        why = "" if any(hold.manual for hold in holds) else "GitHub has no approval of it on record, for example because it came from the live folder.\n"
        tell(state, "held-" + asked[0].key, "%s waits for you" % short(commit),
             "%s\n%sLook at it, then run in the live folder: python tools\\automation\\go_live.py --approve" % (files, why))
    state["told"] = list(dict.fromkeys([*(state.get("told") or []), *("held-" + hold.key for hold in new)]))[-50:]


def issue_to_put_back(site: Site, commit: str, hold: Hold) -> dict[str, Any]:
    """The database takes each migration once, so a change of one that it has would go live as a version without its tables."""
    lines = [
        "`%s` is not in `%s` as the database got it. The database takes each migration once, so the change would never arrive there. Until the file "
        "is back, nothing newer goes live." % (hold.path, commit),
        "", "Make the file again as the database has it:", "", "```sql", site.text(hold.had).strip("\n"), "```", "",
        "Then bring what the change wanted in a new migration, which may only add something.",
    ]
    return {
        "title": FAILS + "a changed migration", "body": "\n".join(lines), "commit": commit, "until": time.time() + ISSUE_RETRY_SECONDS, "queue": True,
        "notice": ["changed-" + hold.key, "nothing newer goes live for now", "%s: %s, %s." % (short(commit), hold.path, hold.reason)],
    }


def issue_about(site: Site, origin: str, target: str, failure: Failure) -> dict[str, Any]:
    listed = site.changed(origin, target)
    lines = [
        "The go-live tool could not take `%s` live, although CI passed on it. Players have the last good version, `%s`." % (target, origin),
        "", "What failed, in the words of the tool: %s." % failure.public,
    ]
    lines += ["", failure.advice] if failure.advice else []
    if listed:
        lines += ["", "Files of the site that changed between the two versions:", "", *("- `%s`" % path for path in listed[:ISSUE_FILES])]
        lines += ["- and %d more" % (len(listed) - ISSUE_FILES)] if len(listed) > ISSUE_FILES else []
    lines += [
        "", "The error text stays on the workstation, because this repository is public.",
        "", "`tools/automation/go_live.py` builds a commit, applies its migrations, deploys it and then asks the real address: the first page with its "
        "headers and its first script, `/release.json`, `/api/me`, the campaign, the boards of the day and whether their solutions are out of reach, "
        "and the way from http to https. Find what stops this version there while CI passes. Correct the cause and add a test. If the code is not the "
        "cause, change nothing and say so.",
    ]
    return {"title": FAILS + failure.part, "body": "\n".join(lines), "commit": target, "until": time.time() + ISSUE_RETRY_SECONDS}


def say_it_there(number: int, waiting: dict[str, Any]) -> bool:
    """An issue about the same part is open already, so it hears of this version too. True when it waits for the owner: then nobody works
    on it."""
    row = issues.read_issue(number)
    if not any(waiting["commit"] in text for text in [row["body"], *(comment["body"] for comment in row["comments"])]):
        issues.gh("issue", "comment", str(number), "-R", base.REPO_SLUG, "--body-file", "-", stdin="The go-live tool: it happened again.\n\n" + waiting["body"])
    return issues.HELD in issues.names(row)


def file_issue(state: State, waiting: dict[str, Any]) -> tuple[str, bool]:
    """The line for the log, and whether this is done. First the issue and then the notice, which says who works on it. Without a network
    the issue waits in the state."""
    key, title, text = waiting["notice"]
    try:
        line = issues.new_issue(waiting["title"], waiting["body"], "bug", waiting["queue"])
        number = int(line.rsplit("/", 1)[1])
        waits = say_it_there(number, waiting) if line.startswith("Already open") else not waiting["queue"]
    except (Exception, SystemExit) as exc:
        line = "No issue '%s': %s" % (waiting["title"], str(exc)[:300])
        if isinstance(exc, SystemExit) or time.time() >= waiting["until"]:
            tell(state, key + "-alone", title, "%s\nNo issue could be filed, so the fixing agent does not know about it.\n%s" % (text, line))
            return line, True
        tell(state, key, title, text + "\nThe fixing agent gets an issue as soon as GitHub answers.")
        return line + " (tries again)", False
    if waiting["title"].startswith(FAILS):
        state["reported"] = sorted({*(state.get("reported") or []), number})
    if waits:
        tell(state, key + "-waits", title, "%s\nNobody works on it: issue #%d waits for you. Write there what to do, and take the label %s away.\nhttps://github.com/%s/issues/%d" % (
            text, number, issues.HELD, base.REPO_SLUG, number))
    else:
        tell(state, key, title, "%s\nThe fixing agent has issue #%d about it. You do not need to do anything." % (text, number))
    return line, True


def forget_issues(state: State) -> None:
    """What was not filed yet about a version that failed is out of date."""
    state["issues"] = [waiting for waiting in state.get("issues") or [] if not waiting["title"].startswith(FAILS)]


def close_issue(state: State, number: int) -> bool:
    """A version is live again. When a pull request has cured it, the issue is closed already, and gh leaves it as it is."""
    said = "`%s` is live. What failed here works now.\n\n%s" % (state["live"]["commit"], issues.MARK)
    try:
        issues.gh("issue", "close", str(number), "-R", base.REPO_SLUG, "--comment", said)
    except RuntimeError as exc:
        base.log("Going live: issue %d stays open for now: %s" % (number, quiet(str(exc))))
        return False
    return True


def send_messages(site: Site, state: State) -> None:
    """After everything else, and with the state saved: GitHub can be slow."""
    for waiting in list(state.get("issues") or []):
        filed, done = file_issue(state, waiting)
        if filed != state.get("issueResult"):
            base.log("Going live: " + filed)
        state["issueResult"] = filed
        if done:
            state["issues"].remove(waiting)
        site.save(state)
    for number in list(state.get("cured") or []):
        if close_issue(state, number):
            state["cured"].remove(number)
            site.save(state)
    news = state.pop("news", [])
    if news:
        site.save(state)
        for commit, since in news:
            issues.tell_live(commit, since)


# ----- When it does not work


def try_again_later(state: State, reason: str) -> str:
    count = int((state.get("disturbed") or {}).get("count") or 0) + 1
    seconds = min(DISTURBED_SECONDS * 2 ** (count - 1), LONGEST_WAIT)
    when = "the next run goes on with the check" if state.get("trial") else "the next try is in %d minutes" % (seconds // 60)
    reason = "%s. The version is not the cause; %s" % (reason, when)
    state["disturbed"] = {"count": count, "until": time.time() + seconds, "reason": reason}
    if count == FAILED_LIMIT:
        tell(state, "disturbed-%d" % time.time(), "going live is stuck", "It went wrong %d times in a row, and the tool goes on trying.\n%s" % (count, reason))
    return "WAITING: " + reason


def signed_out(state: State, reason: str) -> str:
    state["disturbed"] = {"count": 0, "until": time.time() + DISTURBED_SECONDS, "reason": "Cloudflare does not accept the login of this PC"}
    tell(state, "login-" + base.utc_now()[:10], "sign in to Cloudflare again",
         "Run in the live folder: npx wrangler login\nUntil then nothing new goes live. The site itself goes on.")
    return "WAITING: Cloudflare does not accept the login of this PC (%s)" % reason


def still_out(state: State, exc: Disturbance) -> str:
    """The new version is out, its check did not end well, and nobody can bring the version before back at this moment."""
    trial = state["trial"]
    fault = Fault(*(trial.get("fault") or trial.get("seen") or ("", "its check was cut off", False)))
    what = "%s: %s" % (short(trial["commit"]), fault.public)
    title = "the site runs a version that does not work" if fault.of_the_version else "a new version is out, and nobody knows whether it works"
    if isinstance(exc, SignedOut):
        tell(state, "out-login-%s-%s" % (trial["version"], base.utc_now()[:10]), title,
             "%s.\nOnly your login at Cloudflare can bring the version before back. Run in the live folder: npx wrangler login" % what)
    else:
        tell(state, "out-" + trial["version"], title,
             "%s.\nGoing back to the version before did not succeed yet. The tool tries again every two minutes." % what)
    return "BROKEN: %s, and going back did not succeed: %s" % (what, exc)


def note_failure(site: Site, state: State, target: str, failure: Failure) -> str:
    origin, row = state["live"]["commit"], int((state.get("failed") or {}).get("row") or 0) + 1
    there = site.tree(target)
    state["failed"] = {
        "commit": target, "public": failure.public, "reason": str(failure), "row": row, "at": time.time(),
        "files": {path: there.get(path) for path in site.changed(origin, target)},
    }
    state.pop("disturbed", None)
    text = "%s: %s.\nPlayers have the version before." % (short(target), failure.public)
    state.setdefault("issues", []).append({
        **issue_about(site, origin, target, failure),
        # After that the agent does not go on by itself: it would only show the players more versions that do not work.
        "queue": row < FAILED_LIMIT,
        "notice": ["failed-%s-%d" % (short(target), time.time()), "a new version did not work", text + " It is number %d in a row." % row * (row >= FAILED_LIMIT)],
    })
    return "FAILED: %s. %s" % (failure, not_now(site, state, target)[0])


def tell_trouble(state: State, result: str) -> None:
    kind = result.split(":")[0]
    about = sha256(result.encode())[:10] if kind == "REVIEW" else kind.lower()
    tell(state, "trouble-%s-%s" % (base.utc_now()[:10], about), "nothing goes live until this is solved", result)


def count_trouble(state: State, result: str) -> None:
    kind = result.split(":")[0]
    limit = {"REVIEW": base.ALERT_AFTER, "ERROR": TROUBLE_RUNS, "PAUSED": TROUBLE_RUNS, "BROKEN": TROUBLE_RUNS}.get(kind)
    if limit is None:
        state.pop("troubleRuns", None)
        return
    state["troubleRuns"] = int(state.get("troubleRuns") or 0) + 1
    if state["troubleRuns"] >= limit:
        tell_trouble(state, result)


# ----- One version goes live


class Held(Exception):
    def __init__(self, holds: list[Hold]) -> None:
        super().__init__("%s waits for an approval" % ", ".join(hold.path for hold in holds))
        self.holds = holds


def migrate(site: Site, state: State, release: Path, target: str) -> list[str]:
    """What the database needs before the new version runs. The database itself says what that is, and not git."""
    names, there = site.cloud.pending(release), site.tree(target)
    # What this tool has sent and the database has kept, also when the version that brought it did not stay.
    sent = state["sent"] = {name: blob for name, blob in (state.get("sent") or {}).items() if name not in names}
    holds = [
        hold_of(MIGRATIONS + name, blob, there.get(MIGRATIONS + name), REWRITTEN) for name, blob in sent.items()
        if site.rewritten(MIGRATIONS + name, blob, there.get(MIGRATIONS + name))
    ]
    holds += [hold_of(MIGRATIONS + name, None, there.get(MIGRATIONS + name), "a change of the database") for name in names]
    waiting = [hold for hold in holds if not cleared(site, state, hold, "", target)]
    if waiting:
        state["databaseWaits"] = {"commit": target, "until": time.time() + DATABASE_WAIT_SECONDS, "reason": "%s brings changes of the database that nobody has approved" % short(target)}
        raise Held(waiting)
    if not names:
        return []
    done = []
    applied = sorted({path.name for path in (release / MIGRATIONS).glob("*.sql")} - set(names))
    if applied:
        try:
            done.append("copied the database to %s" % site.cloud.back_up(release, target, applied).name)
        except SignedOut:
            raise
        except (Disturbance, OSError) as exc:
            reason = "%s changes the database and waits, because the copy before it failed: %s" % (short(target), exc)
            state["databaseWaits"] = {"commit": target, "until": time.time() + DATABASE_WAIT_SECONDS, "reason": reason}
            tell(state, "backup-" + short(target), "a change of the database waits", reason + "\nIt is tried again every hour.")
            raise base.Pause(reason) from exc
    sent.update({name: there[MIGRATIONS + name] for name in names})
    site.save(state)  # Before they are sent: whatever cuts this off, the next run knows with which words they went.
    left, kind, words = site.cloud.migrate(release)
    for name in left:
        sent.pop(name, None)
    if left:
        raise Failure(
            "the database refused %s (%s)" % (left[0], kind) if kind else "%s was not applied" % left[0], "the database", words,
            "The database does not have `%s%s`, and every newer version has to apply it first. So correct this file itself: a new migration would come "
            "after it. In CI the tables are empty, but in the database they hold rows." % (MIGRATIONS, left[0]))
    return [*done, "applied " + ", ".join(names)]


def forget_trouble(state: State, *more: str) -> None:
    """Main and the site are the same again."""
    for name in ("failed", "disturbed", "databaseWaits", *more):
        state.pop(name, None)
    forget_issues(state)
    state["cured"] = [*(state.get("cured") or []), *state.pop("reported", [])]


def accept(site: Site, state: State) -> None:
    trial, before = state.pop("trial"), state.get("live") or {}
    entry = {"commit": trial["commit"], "served": trial["commit"], "key": trial["key"], "version": trial["version"], "sinceUTC": base.utc_now()}
    state["live"] = entry
    state["history"] = [*(state.get("history") or []), entry][-KEEP_HISTORY:]
    state["askedAt"] = time.time()
    forget_trouble(state, "back", "held")
    state.setdefault("news", []).append([entry["commit"], before.get("commit") or ""])
    place = place_of(site.content(entry["commit"], CONFIG))
    if place != site.config.get("place"):
        site.config["place"] = place
        base.write_twice(site.home / "config.json", site.config)


def go_back(site: Site, state: State) -> None:
    """The version before takes over again. The trial stays in the state until that has worked and was checked, so every run tries again,
    and a run that is cut off here does not lead to another trial of the same version."""
    trial = state["trial"]
    before, what = Deployment(**trial["before"]), trial["fault"][1]
    if not before.version:
        state.pop("trial")
        raise StillOut("%s is the first version, so there is nothing to go back to: %s" % (short(trial["commit"]), what))
    own = site.release(before.commit)
    # With the wrangler of the version that worked: the new version may bring another one.
    release = own if before.commit and (own / "node_modules").exists() else site.release(trial["commit"])
    if not trial.get("back"):
        site.cloud.back_to(release, before)
        trial["back"] = True
        site.save(state)
    fault = site.address.steady(wanted_of(own, before.commit), CHECK_SECONDS)
    state.pop("trial")
    if fault:
        tell(state, "both-" + trial["version"], "the site does not work as it should",
             "With the new version: %s. With the version before it: %s. So the version is probably not the cause." % (what, fault.public))
        raise Disturbance("also with the version before, %s" % fault.public)


def settle(site: Site, state: State) -> str:
    """Check the version that was just deployed, or that an interrupted run has left open."""
    trial = state["trial"]
    release = site.release(trial["commit"])
    if not trial.get("fault"):
        seconds = CHECK_SECONDS if trial["before"]["version"] else wait_for_address(site.config["place"]["addresses"][0])
        fault = site.address.steady(wanted_of(release, trial["commit"]), seconds, on_trial=True)
        if not fault:
            accept(site, state)
            return "Took %s live" % short(trial["commit"])
        trial["seen"] = list(fault)
        site.save(state)
        # Without an answer here the network of this PC is down. Then the trial stays open, and the next run checks again.
        if site.cloud.active(release).version != trial["version"]:
            state.pop("trial")
            raise base.Review("somebody else deployed while %s was being checked" % short(trial["commit"]))
        trial["fault"] = list(fault)
        site.save(state)
    fault = Fault(*trial["fault"])
    go_back(site, state)
    if fault.of_the_version:
        raise Failure(fault.public, fault.part)
    raise Disturbance("%s after %s was deployed, so the version before is back" % (fault.public, short(trial["commit"])))


def resume(site: Site, state: State) -> str:
    """An earlier run ended between the deploy and its verdict."""
    trial = state["trial"]
    try:
        active = site.cloud.active(site.release(trial["commit"]))
    except SignedOut:
        if not trial.get("back") and (trial.get("fault") or not trial["version"]):
            raise
        return settle(site, state)  # The address can be checked without a login, and the version may be good.
    if active.version == trial["before"]["version"]:
        if trial.get("fault"):
            trial["back"] = True
            return settle(site, state)
        state.pop("trial")
        return ""
    if active.version != trial["version"] and (trial["version"] or active.commit != trial["commit"]):
        state.pop("trial")
        raise base.Review("somebody else deployed after %s" % short(trial["commit"]))
    trial["version"] = active.version
    return settle(site, state)


def take_live(site: Site, state: State, plan: Plan) -> str:
    release = site.export(plan.target)
    if plan.same_site:
        state.setdefault("news", []).append([plan.target, plan.origin])
        state["live"]["commit"] = plan.target
        forget_trouble(state)
        site.prune(state)
        return "Took %s over; the site stays as it is" % short(plan.target)
    waits = state.get("databaseWaits") or {}
    if waits.get("commit") == plan.target and time.time() < waits["until"]:
        raise base.Pause(waits["reason"])
    site.install(release)
    # Cloudflare is asked before the build: it costs nothing and shows whether the login works.
    before = site.cloud.active(release)
    live = state.get("live") or {}
    if before.version == live.get("version"):
        before = before._replace(commit=live["served"])
    site.build(plan.target)
    site.cloud.rehearse(release)
    done = migrate(site, state, release, plan.target)
    state["trial"] = {"commit": plan.target, "key": site.key(plan.target), "before": before._asdict(), "version": "", "sinceUTC": base.utc_now()}
    site.save(state)
    version = ""
    try:
        version = site.cloud.deploy(release, plan.target)
    except (Failure, Disturbance) as exc:
        version = site.cloud.active(release).version
        if version == before.version:
            state.pop("trial")
            raise
        # wrangler has more to do after the switch, so the new version can be live all the same. Then the check has the last word.
        base.log("Going live: %s is live although the upload ended with an error: %s" % (short(plan.target), exc))
    state["trial"]["version"] = version or site.cloud.active(release).version
    site.save(state)
    result = settle(site, state)
    site.prune(state)
    return "; ".join([*done, result])


def look_in(site: Site, state: State) -> None:
    """Once a day without anything new: a login that has ended is noticed before it is needed, and so is a deploy by hand."""
    release = site.release(state["live"]["served"])
    if time.time() < float(state.get("askedAt") or 0) + LOOK_IN_SECONDS or not (release / "node_modules").exists():
        return
    active = site.cloud.active(release)
    state["askedAt"] = time.time()
    if active.version != state["live"]["version"]:
        tell(state, "other-" + active.version, "somebody else has deployed",
             "The site runs a version that this tool did not take live. The next tested version replaces it.")


def preview(site: Site, state: State, build: bool) -> list[str]:
    lines = ["DRY RUN: nothing is deployed or changed."]
    if state.get("live"):
        plan = make_plan(site, state)
        target = plan.target
        lines += describe(site, plan)
        release = site.release(state["live"]["served"])
        if (release / "node_modules").exists():
            try:
                ours = site.cloud.active(release).version == state["live"]["version"]
                lines.append("Cloudflare: the login works; %s" % ("the live version is the one of this tool" if ours else "somebody else has deployed since"))
            except Disturbance as exc:
                lines.append("Cloudflare: %s" % exc)
    else:
        target = next(site.newer_green("", []), "")
        lines.append("Nothing was taken live yet. The newest tested version of main is %s." % short(target))
    if build and target:
        try:
            with tempfile.TemporaryDirectory(prefix="go-live-", ignore_cleanup_errors=True) as folder:
                trial = Site(site.live, Path(folder))
                trial.repo, trial.config = site.repo, site.config
                release = trial.export(target)
                trial.install(release)
                trial.build(target)
                trial.cloud.rehearse(release)
                built = Build(release)
        finally:
            base.use(site.live, site.home)
        lines.append("The build of %s is whole: %d files, starting with %s" % (short(target), len(built.names), built.page.script))
        if site.config.get("place"):
            shown = visit(site.address.secure + "/").body.decode("utf-8", "replace")
            lines.append("The site starts %s script" % ("the same" if PageReader(shown).script == built.page.script else "another"))
    return lines


def scheduled_run(site: Site, state: State) -> tuple[str, list[str]]:
    mode, doubt = state.get("mode"), str(state.get("result")).startswith(("ERROR", "REVIEW"))
    if mode == "off":
        return "OFF", []
    if not mode and site.config.get("place"):
        # The first start has been, so this is no tool that waits for it. Nobody would look for the reason behind a dry run.
        tell_trouble(state, "REVIEW: " + LOST)
        return "REVIEW: " + LOST, []
    if mode != "on":
        site.fetch(doubt)
        return "DRY RUN", preview(site, copy.deepcopy(state), False)[1:]
    if not state.get("live"):
        return "PAUSED: nothing was taken live yet. Run go_live.py --first-start", []
    lines: list[str] = []
    target = ""
    try:
        if state.get("trial"):  # Before anything else, also when GitHub is away: the site may run a version that does not work.
            target = state["trial"]["commit"]
            result = resume(site, state)
            if result:
                site.prune(state)
                return result, lines
        site.fetch(doubt)
        plan = make_plan(site, state)
        target, lines = plan.target, describe(site, plan)
        if plan.held:
            tell_held(site, state, plan.newest, plan.held)
        if plan.empty and plan.held:
            return "HELD: %s waits for an approval" % short(plan.newest), lines
        if plan.empty and state.get("failed"):
            failed = state["failed"]
            if time.time() > failed["at"] + REMIND_SECONDS:
                tell(state, "waits-" + failed["commit"], "nothing new has gone live since yesterday",
                     "%s: %s. %s. If it was no fault of the version, run in the live folder: python tools\\automation\\go_live.py --mode on" % (
                         short(failed["commit"]), failed["public"], plan.waiting))
            return "FAILED: %s. %s" % (failed["reason"], plan.waiting), lines
        if plan.empty and plan.waiting:
            return "HELD BACK: " + plan.waiting, lines
        disturbed = state.get("disturbed") or {}
        if time.time() < float(disturbed.get("until") or 0):
            return "WAITING: " + disturbed["reason"], lines
        if not plan.empty:
            return take_live(site, state, plan), lines
        look_in(site, state)
        state.pop("disturbed", None)
        return "Current", lines
    except base.Review:
        raise
    except base.Pause as exc:
        return "WAITING: %s" % exc, lines
    except Held as exc:
        tell_held(site, state, target, exc.holds)
        return "HELD: %s waits for an approval" % short(target), lines
    except StillOut as exc:
        return "BROKEN: %s" % exc, lines
    except Disturbance as exc:
        login, trial = isinstance(exc, SignedOut), state.get("trial") or {}
        if (trial.get("fault") or login and trial) and not trial.get("back"):
            return still_out(state, exc), lines
        return signed_out(state, str(exc)) if login else try_again_later(state, str(exc)), lines
    except Failure as exc:
        return note_failure(site, state, target, exc), lines


# ----- The first start


NEEDED_RIGHTS = {"d1:write", "workers_routes:write", "workers_scripts:write", "zone:read"}


def title_of(page: str) -> str:
    found = re.search(r"<title>(.*?)</title>", page, re.S)
    return found[1].strip() if found else ""


def look_first(site: Site, target: str) -> tuple[list[str], list[str], dict[str, Any]]:
    """What the first deploy meets, what stands in its way, and the settings that come out of it. This only reads."""
    text = site.content(target, CONFIG)
    place = place_of(text)
    if not (place and place["worker"] and place["addresses"] and place["databases"]):
        return [], ["wrangler.jsonc names no Worker, address and database"], {}
    host, (_, name, number) = place["addresses"][0], place["databases"][0]
    settings: dict[str, Any] = {"place": place}
    found = ["Version: %s, the newest one of main that CI has passed" % short(target), "Worker: %s at %s, database %s" % (place["worker"], host, name)]
    blocks = []
    if not re.fullmatch(VERSION_ID, str(number)):
        blocks.append("wrangler.jsonc has no real database id. Make the database with: npx wrangler d1 create %s --location weur. "
                      "Then bring its id into wrangler.jsonc on main" % name)
    if not issues.address_is_hidden():
        blocks.append(issues.HIDE_ADDRESS)
    packages = site.live / "node_modules"
    if not (packages / "wrangler").is_dir():
        return found, [*blocks, "wrangler is not installed. Run in the live folder: npm ci"], settings
    deployed: list[Deployment] = []
    with tempfile.TemporaryDirectory(prefix="go-live-", ignore_cleanup_errors=True) as folder:
        (Path(folder) / CONFIG).write_text(text, encoding="utf-8")
        cloud = Cloud(site.home, dict(settings), packages)
        try:
            who = cloud.ask(Path(folder), "whoami")
            lacking = sorted(NEEDED_RIGHTS - set(who.get("tokenPermissions") or NEEDED_RIGHTS))
            if lacking:
                blocks.append("the login at Cloudflare lacks the right %s. Run again: npx wrangler login" % ", ".join(lacking))
            accounts = [account["id"] for account in who["accounts"]]
            for account in accounts:
                cloud.config["account"] = account
                if any(row["uuid"] == number and row["name"] == name for row in cloud.ask(Path(folder), "d1", "list")):
                    settings["account"] = account
            if "account" not in settings and not blocks:
                blocks.append("the login at Cloudflare works, but none of its %d accounts has the database %s with the id of wrangler.jsonc" % (len(accounts), name))
            if "account" in settings:
                cloud.config["account"] = settings["account"]
                deployed = cloud.deployments(Path(folder))
                found.append("Cloudflare: the login works, the database is there, and the Worker %s" % ("is there too" if deployed else "is new"))
        except SignedOut:
            blocks.append("this PC is not signed in at Cloudflare. Run in the live folder: npx wrangler login")
        except Disturbance as exc:
            blocks.append("Cloudflare cannot be asked: %s" % exc)
    server = zone_server(host)
    there = is_known(host, server)
    if there is None:
        blocks.append("the name servers of the zone cannot be asked for %s" % host)
    elif "cloudflare" not in server.lower():
        blocks.append("the zone of %s is not at Cloudflare" % host)
    elif not there:
        found.append("Address: %s is free" % host)
    else:
        address = address_of(host)
        page = visit(address.secure + "/")
        if not deployed or page.status == 200 and title_of(page.body.decode("utf-8", "replace")) != title_of(site.content(target, "index.html")):
            blocks.append("something else is served at %s already. A deploy would take the address away from it" % host)
        else:
            found.append("Address: %s belongs to this Worker already" % host)
            commit = visit(address.secure + "/release.json").commit
            if commit and site.contains(commit, target):
                settings["running"] = {"version": deployed[-1].version, "commit": commit}
    return found, blocks, settings


def first_start(site: Site, state: State, yes: bool) -> tuple[str, int]:
    if state.get("live"):
        return "%s is live already. New versions go live by themselves with --mode on" % short(state["live"]["served"]), 0
    if yes or (site.repo / "HEAD").is_file():
        site.fetch(doubt=True)
    target = next(site.newer_green("", []), "")
    if not target:
        raise Disturbance("no commit on main has passed CI yet")
    found, blocks, settings = look_first(site, target)
    if blocks:
        return "\n".join([*found, "In the way:", *("  %s" % block for block in blocks)]), 1
    running = settings.pop("running", None)
    names = sorted(path for path in site.tree(target) if path.startswith(MIGRATIONS))
    if not yes:
        steps = ["note that %s is live, without a deploy" % short(running["commit"])] if running else [
            "build %s in %s" % (short(target), site.home), "apply what the database lacks of: " + ", ".join(Path(name).name for name in names),
            "deploy to https://%s" % settings["place"]["addresses"][0], "check the address for up to %d minutes" % (FIRST_CHECK_SECONDS // 60)]
        return "\n".join([*found, "Nothing is in the way. With --yes the tool will:", *("  %d. %s" % step for step in enumerate(steps, 1))]), 0
    site.config.update(settings, live=str(site.live))
    base.write_twice(site.home / "config.json", site.config)
    state.setdefault("mode", "dry-run")
    if running and not site.address.steady(Wanted(running["commit"]), CHECK_SECONDS):
        state["trial"] = {"commit": running["commit"], "key": site.key(running["commit"]), "before": {"version": "", "commit": ""}, "version": running["version"]}
        accept(site, state)
        return "%s is live already, and nothing was deployed. Next: --dry-run, then --mode on" % short(running["commit"]), 0
    # Whoever starts it by hand has seen the list.
    state["approved"] = [hold_of(name, None, site.tree(target)[name], "").key for name in names]
    result = take_live(site, state, Plan("", target, target))
    return "%s. Mode: %s. Next: --mode on" % (result, state["mode"]), 0


# ----- By hand


def step_back(site: Site, state: State) -> str:
    live, history = state.get("live") or {}, state.get("history") or []
    before = next((entry for entry in reversed(history) if entry["version"] != live.get("version")), None)
    if not live or not before:
        raise Disturbance("there is no version before this one")
    release = next((folder for entry in (before, live) if ((folder := site.release(entry["served"])) / "node_modules").exists()), site.release(live["served"]))
    site.cloud.back_to(release, Deployment(before["version"], before["served"]))
    state["live"] = {**before, "sinceUTC": base.utc_now()}
    state["history"] = history[:history.index(before) + 1]
    state["back"] = {"commit": live["commit"], "key": live["key"]}
    for name in ("trial", "failed", "disturbed"):
        state.pop(name, None)
    forget_issues(state)
    site.save(state)
    fault = site.address.steady(wanted_of(site.release(before["served"]), before["served"]), CHECK_SECONDS)
    result = "Went back from %s to %s. A newer tested version goes live by itself" % (short(live["served"]), short(before["served"]))
    return "%s\nBut %s" % (result, fault.public) if fault else result


def approve(site: Site, state: State) -> str:
    held = make_plan(site, state).held if state.get("live") else []
    keys = [hold.key for hold in held] + list(state.pop("held", []))
    names = [hold.path for hold in held] or ["what the database lacks"] * bool(keys)
    back = state.pop("back", None)
    state.pop("databaseWaits", None)
    state["approved"] = [*(state.get("approved") or []), *keys][-200:]
    return "Approved: " + (", ".join(names + ([short(back["commit"])] if back else [])) or "nothing is held")


def prepare(site: Site, state: State) -> str:
    """For the installer: the tool, its guard and the settings in the release folder. Nothing of the site changes."""
    site.fetch(doubt=True)
    target = next((commit for commit in site.newer_green("", []) if tool_guard.TOOLS + "/go_live.py" in site.tree(commit)), "")
    if not target:
        raise Disturbance("no commit on main with this tool has passed CI yet")
    release = site.export(target)
    tools = release / tool_guard.TOOLS
    copies = [(tools / name, site.home / "tools" / name) for name in tool_guard.parts(tools)]
    copies += [(tools / name, site.home / "guard" / name) for name in tool_guard.GUARD_FILES]
    for source, copied in copies:
        copied.parent.mkdir(parents=True, exist_ok=True)
        staged = copied.with_name(copied.name + ".new")
        shutil.copyfile(source, staged)
        patiently(os.replace, staged, copied)
    (site.home / "tool.json").unlink(missing_ok=True)
    site.config.update(live=str(site.live), toolCommit=target, installer=tool_guard.installer_id(release))
    base.write_twice(site.home / "config.json", site.config)
    state.setdefault("mode", "dry-run")
    return "Installed the go-live tool of %s in %s. Mode: %s" % (short(target), site.home, state["mode"])


def check_login(site: Site) -> str:
    """For the installer: whether Cloudflare can be asked without a signed-in user."""
    installed = sorted((site.home / "releases").glob("*/node_modules"), key=lambda path: path.parent.stat().st_mtime)
    if not installed or not site.config.get("place"):
        return "Login check: nothing is live yet, so Cloudflare was not asked"
    site.cloud.active(installed[-1].parent)
    return "Login check: the login at Cloudflare works"


def switch(state: State, mode: str) -> str:
    state["mode"] = mode
    for name in ("failed", "disturbed", "databaseWaits", "unproven"):
        state.pop(name, None)
    forget_issues(state)
    return "Mode: " + mode


def status(site: Site, state: State) -> list[str]:
    live = state.get("live") or {}
    lines = ["Mode: %s" % (state.get("mode") or ("not known: " + LOST if site.config.get("place") else "not installed"))]
    if live:
        lines.append("Live: %s since %s, version %s" % (short(live["served"]), live["sinceUTC"], live["version"]))
        lines += ["  main is at %s; nothing on the site has changed since" % short(live["commit"])] if live["commit"] != live["served"] else []
    else:
        lines.append("Live: nothing was taken live by this tool yet")
    lines += ["Open: %s was deployed, and its check has not ended" % short(state["trial"]["commit"])] if state.get("trial") else []
    lines.append("Last run: %s %s" % (state.get("checkedUTC", "never"), state.get("result", "")))
    lines += ["Last issue: " + state["issueResult"]] if state.get("issueResult") else []
    tool = base.read_json(site.home / "tool.json")
    lines += ["Tool: " + tool["result"]] if tool.get("result") else []
    return lines + [str(line) for line in state.get("report") or []]


def take_lock(site: Site, seconds: float) -> base.Lock | None:
    deadline = time.monotonic() + seconds
    while (lock := base.hold_lock(site.home / "go-live.lock")) is None and time.monotonic() < deadline:
        time.sleep(1)
    return lock


def one_run(site: Site, state: State, args: argparse.Namespace) -> tuple[str, list[str], int]:
    """What was asked for, or the scheduled run: the result, the report and the exit code."""
    try:
        if args.mode:
            return switch(state, args.mode), [], 0
        if args.approve:
            return approve(site, state), [], 0
        if args.rollback:
            return step_back(site, state), [], 0
        if args.prepare:
            return prepare(site, state), [], 0
        if args.check_login:
            return check_login(site), [], 0
        if args.first_start:
            result, code = first_start(site, state, args.yes)
            return result, [], code
        return (*scheduled_run(site, state), 0)
    except base.Pause as exc:
        return "%s: %s" % ("REVIEW" if isinstance(exc, base.Review) else "PAUSED", exc), [], 0
    except base.Offline as exc:
        return "OFFLINE: %s" % exc, [], 1
    except (Failure, Disturbance, StillOut, Held) as exc:
        return "NOT DONE: %s" % exc, [], 1
    except Exception as exc:
        return "ERROR: %s: %s" % (type(exc).__name__, quiet(str(exc))), [], 1


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--status", action="store_true", help="show the mode, the live version and the last run")
    action.add_argument("--dry-run", action="store_true", help="show what would happen, and change nothing")
    action.add_argument("--mode", choices=MODES, help="switch the scheduled run off, to a dry run, or on; a version that failed gets a new try")
    action.add_argument("--rollback", action="store_true", help="go one version back and stay there until a newer one is tested")
    action.add_argument("--approve", action="store_true", help="let what is held go live")
    action.add_argument("--first-start", action="store_true", help="show what the first deploy meets; with --yes do it")
    action.add_argument("--prepare", action="store_true", help="installer: put the tool into the release folder")
    action.add_argument("--check-login", action="store_true", help="installer: test the login at Cloudflare")
    parser.add_argument("--build", action="store_true", help="with --dry-run: also build in a temporary folder")
    parser.add_argument("--yes", action="store_true", help="with --first-start: do it")
    parser.add_argument("--wait-minutes", type=float, default=30, help="how long to wait for a run in progress")
    base.add_places(parser)
    args = parser.parse_args(argv)
    site = Site(args.live, args.home)
    state = site.read_state()
    if args.status:
        print("\n".join(status(site, state)))
        return 0
    if args.dry_run:
        try:
            if (site.repo / "HEAD").is_file():
                site.fetch()
            print("\n".join(preview(site, state, args.build)))
            return 0
        except Exception as exc:
            print("DRY RUN failed: %s: %s" % (type(exc).__name__, quiet(str(exc))))
            return 1
    asked = bool(args.mode or args.rollback or args.approve or args.first_start or args.prepare or args.check_login)
    if args.first_start and not args.yes:
        result, _, code = one_run(site, state, args)
        print(result)
        return code
    lock = take_lock(site, args.wait_minutes * 60 if asked else 0)
    if lock is None:
        print("another run is active")
        return int(asked)
    with lock:
        tool_guard.spare_the_faulty_core()
        state = site.read_state()
        result, lines, code = one_run(site, state, args)
        if not asked:
            count_trouble(state, result)
        if [result, lines] != [state.get("result"), state.get("report")]:
            base.log("Going live: " + " | ".join([result, *lines]))
        state.update(checkedUTC=base.utc_now(), result=result, report=lines)
        site.save(state)
        send_messages(site, state)
    print("\n".join([result, *lines]))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
