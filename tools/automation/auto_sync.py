#!/usr/bin/env python3
"""Keep the live folder, the branch "live" and main together, and refuse what may not become public.

The other tools of this folder take their names, places and helpers from here. All places follow from ROOT, HOME and WORK
at the moment of use: whoever runs from a copy, or in a test, calls use() once and is done.
"""
from __future__ import annotations

import argparse
import contextlib
import fnmatch
import hashlib
import ipaddress
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator

REPO_SLUG = "itom123/SUDOKU"
ORIGIN_URL = "https://github.com/%s.git" % REPO_SLUG
GITHUB_LOGIN = "itom123"
GITHUB_ID = 13485518
LIVE_BRANCH = "live"
MAIN_BRANCH = "main"
CHECK_NAME = "ci"
APPROVAL_NAME = "owner-approval"
TOKEN_NAME = "SUDOKU_GH_TOKEN"
PAUSE_FILE = ".automation-pause"
HOME_VARIABLE, WORK_VARIABLE = "SUDOKU_AUTOMATION_HOME", "SUDOKU_AUTOMATION_WORK"

QUIET_SECONDS = 60
MAX_CHANGED_FILES = 300
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_TOTAL_BYTES = 32 * 1024 * 1024
LOG_ROTATE_BYTES = 512 * 1024
PROMOTE_DEPTH = 20
ALERT_AFTER = 3
OFFLINE_ALERT_AFTER = 30
SILENT_RUNS = 45
CI_OVERDUE_SECONDS = 3600
PAUSE_ALERT_SECONDS = 12 * 3600
PAUSE_REPEAT_SECONDS = 24 * 3600
WAY_OUT = 'The way out: docs/AUTOMATION.md, "When the live folder is stuck"'


class Pause(Exception):
    """This run cannot go on. The next one tries again."""


class Review(Pause):
    """It does not cure itself: somebody has to look."""


class OnHold(Pause):
    """Somebody holds the sync on purpose."""


class Offline(RuntimeError):
    """GitHub does not answer."""


class SignedOut(RuntimeError):
    """GitHub does not accept the login of this PC."""


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def write_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_name("%s.%d.new" % (path.name, os.getpid()))
    with staged.open("w", encoding="utf-8", newline="\n") as stream:
        stream.write(json.dumps(value, indent=2, ensure_ascii=False) + "\n")
        stream.flush()
        os.fsync(stream.fileno())  # Otherwise a hard reset of the PC can leave the new name with nothing in it.
    for attempt in range(20):
        try:
            os.replace(staged, path)
            return
        except PermissionError:
            # On Windows a reader or a virus scanner can hold the old file for a moment.
            if attempt == 19:
                raise
            time.sleep(0.05)


def copy_of(path: Path) -> Path:
    return path.with_name(path.stem + ".copy" + path.suffix)


def write_twice(path: Path, value: dict[str, Any]) -> None:
    """For a state that must not get lost. One file is written after the other, so whatever cuts this off leaves one of them whole."""
    write_json(path, value)
    write_json(copy_of(path), value)


def read_twice(path: Path) -> dict[str, Any]:
    return read_json(path) or read_json(copy_of(path))


# ----- Places


def places(here: Path) -> tuple[Path, Path]:
    """The live folder and the release folder. A copy of this file in the release folder finds both in config.json, and one in a
    worktree finds the live folder that the worktree came from."""
    for folder in here.parents:
        live = read_twice(folder / "config.json").get("live")
        if live:
            return Path(live), folder
    root = here.parents[min(2, len(here.parents) - 1)]
    with contextlib.suppress(OSError):
        found = re.match(r"gitdir: (.+)[\\/]\.git[\\/]worktrees[\\/]", (root / ".git").read_text(encoding="utf-8"))
        root = Path(found[1]) if found else root
    return root, root.parent / "sudoku-release"


ROOT, HOME = places(Path(__file__).resolve())
HOME = Path(os.environ.get(HOME_VARIABLE) or HOME)
WORK = Path(os.environ.get(WORK_VARIABLE) or ROOT.parent / "sudoku-agent-work")


def use(live: Path | str | None = None, home: Path | str | None = None, work: Path | str | None = None) -> None:
    global ROOT, HOME, WORK
    if live:
        ROOT = Path(live).resolve()
        HOME, WORK = ROOT.parent / "sudoku-release", ROOT.parent / "sudoku-agent-work"
    HOME = Path(home).resolve() if home else HOME
    WORK = Path(work).resolve() if work else WORK


def state_path() -> Path:
    return HOME / "sync" / "state.json"


def lock_path() -> Path:
    return HOME / "sync" / "sync.lock"


def log_path() -> Path:
    return HOME / "automation.log"


def notices_path() -> Path:
    return HOME / "notices"


# ----- Programs


def find_exe(name: str, *candidates: str) -> str:
    found = shutil.which(name)
    if found:
        return str(Path(found))
    for candidate in candidates:
        variable, _, rest = candidate.partition("/")
        path = Path(os.environ.get(variable) or "/") / rest
        if path.is_file():
            return str(path)
    return name


GIT = find_exe("git", "PROGRAMFILES/Git/cmd/git.exe", "LOCALAPPDATA/Programs/Git/cmd/git.exe")
GH = find_exe("gh", "PROGRAMFILES/GitHub CLI/gh.exe", "LOCALAPPDATA/Programs/GitHub CLI/gh.exe")

# Programs get these variables and no others. Whoever needs one more, such as a login for wrangler, adds it for that program alone.
KEPT_VARIABLES = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "OS", "TEMP", "TMP", "TMPDIR", "COMPUTERNAME",
    "USERPROFILE", "USERNAME", "USERDOMAIN", "HOMEDRIVE", "HOMEPATH", "HOME", "USER", "LOGNAME", "SHELL", "APPDATA", "LOCALAPPDATA",
    "PROGRAMDATA", "ALLUSERSPROFILE", "PUBLIC", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432",
    "COMMONPROGRAMFILES", "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432",
    "NUMBER_OF_PROCESSORS", "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "PROCESSOR_LEVEL", "PROCESSOR_REVISION",
    "LANG", "LANGUAGE", "LC_ALL", "TZ", "TERM", "CI", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME",
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS",
}
PLAIN_ENV = {name: value for name, value in os.environ.items() if name.upper() in KEPT_VARIABLES}
# The commits are public. GitHub's own address for the account names it and shows no real one.
COMMIT_NAME, COMMIT_EMAIL = GITHUB_LOGIN, "@".join(("%d+%s" % (GITHUB_ID, GITHUB_LOGIN), "users.noreply.github.com"))
BASE_ENV = {
    **PLAIN_ENV,
    "GIT_TERMINAL_PROMPT": "0", "GIT_LITERAL_PATHSPECS": "1",
    "GIT_AUTHOR_NAME": COMMIT_NAME, "GIT_AUTHOR_EMAIL": COMMIT_EMAIL,
    "GIT_COMMITTER_NAME": COMMIT_NAME, "GIT_COMMITTER_EMAIL": COMMIT_EMAIL,
    "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1", "GH_HOST": "github.com",
    "PYTHONIOENCODING": "utf-8",
}
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)

NO_NETWORK = re.compile(
    r"error connecting to|could not resolve (?:host|proxy)|failed to connect|couldn't connect|connection (?:was |has been )?(?:reset|refused|closed|aborted|timed out)"
    r"|connectex|no such host|network is unreachable|i/o timeout|tls handshake|unexpected eof|hung up unexpectedly|early eof"
    r"|returned error: 5\d\d|http 5\d\d|rate limit|http 429", re.I)
NO_LOGIN = re.compile(
    r"http 401|returned error: 401|bad credentials|authentication failed|could not read (?:username|password)|gh auth login|requires authentication", re.I)


def user_variables() -> dict[str, str]:
    """The variables of the user as Windows keeps them. A task that runs without a signed-in user may not have them."""
    found: dict[str, str] = {}
    if sys.platform == "win32":
        import winreg
        with contextlib.suppress(OSError), winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
            for index in range(winreg.QueryInfoKey(key)[1]):
                name, value, _ = winreg.EnumValue(key, index)
                found[name] = str(value)
    return found


def login_env() -> dict[str, str]:
    token = os.environ.get(TOKEN_NAME) or user_variables().get(TOKEN_NAME)
    return {"GH_TOKEN": token} if token else {}


def telling(said: str) -> str:
    """The lines that say most: git ends with "failed to push some refs" or "adding files failed", and the reason stands above it."""
    lines = [line.strip()[:300] for line in said.splitlines() if line.strip()]
    for sign in ("GH0", "rejected", "Permission denied", "fatal:", "error:"):
        for line in lines:
            if sign in line:
                return line
    return " | ".join(dict.fromkeys(lines[:1] + lines[-1:])) or "no message"


def name_of(args: list[str]) -> str:
    """The program and its command, for messages: never the values, which can be long or private."""
    words = iter(args[1:])
    for word in words:
        if word == "-c":
            next(words, None)
        elif not word.startswith("-"):
            return "%s %s" % (Path(args[0]).stem, word if re.fullmatch(r"[a-z-]+", word) else "run")
    return Path(args[0]).stem


def run(
    args: list[str], extra_env: dict[str, str] | None = None, timeout: int = 120, ok: tuple[int, ...] = (0,),
    cwd: Path | None = None, stdin: str | None = None,
) -> subprocess.CompletedProcess:
    folder = Path(cwd or ROOT)
    # When a hard reset has spoiled the repository in this folder, git would look for another one in the folders above and work there.
    env = {**BASE_ENV, "GIT_CEILING_DIRECTORIES": str(folder.parent), **login_env(), **(extra_env or {})}
    given: dict[str, Any] = {"stdin": subprocess.DEVNULL} if stdin is None else {"input": stdin.encode("utf-8")}
    try:
        proc = subprocess.run(
            args, cwd=str(folder), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
            creationflags=NO_WINDOW, **given,
        )
    except subprocess.TimeoutExpired as exc:
        name = name_of(args)
        kind = Offline if args[0] == GH or name.endswith((" fetch", " push", " ls-remote", " clone")) else RuntimeError
        raise kind("%s did not finish within %d seconds" % (name, timeout)) from exc
    except FileNotFoundError as exc:
        raise RuntimeError("%s was not found" % Path(args[0]).name) from exc
    if proc.returncode not in ok:
        said = proc.stderr.decode("utf-8", "replace").strip() or proc.stdout.decode("utf-8", "replace").strip()
        kind = SignedOut if NO_LOGIN.search(said) else Offline if NO_NETWORK.search(said) else RuntimeError
        raise kind("%s failed (exit %d): %s" % (name_of(args), proc.returncode, telling(said)))
    return proc


def git_command(*args: str) -> list[str]:
    credential = 'credential.helper=!"%s" auth git-credential' % Path(GH).as_posix()
    return [
        GIT, "-c", "core.hooksPath=" + os.devnull, "-c", "credential.helper=", "-c", credential,
        "-c", "push.followTags=false", "-c", "commit.gpgSign=false", *args,
    ]


def git(*args: str, extra_env: dict[str, str] | None = None, timeout: int = 120) -> str:
    return run(git_command(*args), extra_env=extra_env, timeout=timeout).stdout.decode("utf-8", "replace").rstrip("\n")


def gh(*args: str, stdin: str | None = None, timeout: int = 60) -> str:
    return run([GH, *args], timeout=timeout, cwd=Path(tempfile.gettempdir()), stdin=stdin).stdout.decode("utf-8", "replace").strip()


# ----- Log, notices and locks


def log(message: str) -> None:
    path = log_path()
    with contextlib.suppress(OSError):
        path.parent.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            if path.stat().st_size > LOG_ROTATE_BYTES:
                os.replace(path, path.with_name(path.name + ".1"))
        with path.open("a", encoding="utf-8") as stream:
            stream.write("%s %s\n" % (utc_now(), message))


def alert(key: str, text: str) -> None:
    """Save a notice for the owner. A newer one with the same key takes the place of one that was not shown yet."""
    path = notices_path() / (hashlib.sha256(key.encode("utf-8")).hexdigest()[:16] + ".json")
    try:
        write_json(path, {"text": text, "createdUTC": utc_now()})
    except OSError as exc:
        log("ERROR: a notice was not saved: %s" % exc)


class Lock:
    """Held until close(). Windows frees it too when the process ends in any other way."""

    def __init__(self, stream: Any) -> None:
        self.stream = stream

    def close(self) -> None:
        with contextlib.suppress(OSError, ValueError):
            if sys.platform == "win32":
                import msvcrt
                self.stream.seek(0)
                msvcrt.locking(self.stream.fileno(), msvcrt.LK_UNLCK, 1)
        self.stream.close()

    def __enter__(self) -> "Lock":
        return self

    def __exit__(self, *_: Any) -> None:
        self.close()


def hold_lock(path: Path) -> Lock | None:
    path.parent.mkdir(parents=True, exist_ok=True)
    stream = path.open("a+b")
    try:
        if sys.platform == "win32":
            import msvcrt
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        stream.close()
        return None
    return Lock(stream)


# ----- What may not become public

FORBIDDEN_DIRS = {
    ".git", "node_modules", "dist", "scratch", ".wrangler", ".vite", "test-results", "playwright-report", "blob-report", "coverage",
    "__pycache__", ".venv", ".idea", ".vscode",
}
FORBIDDEN_NAMES = {PAUSE_FILE, ".netrc", ".git-credentials", ".credentials.json", "id_rsa", "id_ed25519", "id_ecdsa"}
FORBIDDEN_PATHS = (
    ".claude/settings.local.json", ".claude/worktrees/*", "docs/research/09-ag-identity.md", "docs/design/field*", "tools/_*",
)
FORBIDDEN_SUFFIXES = (
    ".log", ".db", ".db-shm", ".db-wal", ".db-journal", ".sqlite", ".sqlite-shm", ".sqlite-wal", ".sqlite3", ".sqlite3-shm", ".sqlite3-wal",
    ".pem", ".key", ".pfx", ".p12", ".jks", ".har", ".dmp",
)
CLOSED_SUFFIXES = (
    ".zip", ".7z", ".rar", ".tar", ".tgz", ".gz", ".bz2", ".xz", ".zst", ".exe", ".dll", ".msi", ".pdf", ".doc", ".docx", ".xls", ".xlsx",
)
MIGRATIONS = "worker/migrations/"
# Files that a tool writes. Nobody edits them by hand, and nobody can join two versions of them by hand either.
GENERATED = (
    "package-lock.json", "daily/*.json", "src/data/boards/*", "src/data/calibration.json", "worker/src/boards.json",
    "src/styles/fonts.css", "public/fonts/*", "public/*.png",
)
MEDIA_SIGNATURES = (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF8", b"\x00\x00\x01\x00", b"wOFF", b"wOF2")


def matches(rel: str, patterns: tuple[str, ...]) -> bool:
    return any(fnmatch.fnmatchcase(rel, pattern) for pattern in patterns)


def forbidden_reason(rel: str) -> str | None:
    path = rel.replace("\\", "/").lower()
    parts = path.split("/")
    name = parts[-1]
    if any(part in FORBIDDEN_DIRS for part in parts[:-1]):
        return "in a folder that stays on the PC"
    if matches(path, FORBIDDEN_PATHS):
        return "stays on the PC"
    if name in FORBIDDEN_NAMES:
        return "stays on the PC"
    if name.startswith((".env", ".dev.vars")) and not name.endswith(".example") or name.endswith(".env"):
        return "settings with secrets"
    if name.endswith(FORBIDDEN_SUFFIXES) or ".db-" in name:
        return "database, log or key file"
    if name.endswith(".sql") and not path.startswith(MIGRATIONS):
        return "SQL outside %s, such as a copy of the database" % MIGRATIONS
    if name.endswith(CLOSED_SUFFIXES):
        return "a kind of file that cannot be checked"
    return None


def content_reason(blob: bytes) -> str | None:
    if blob[:1024].lstrip().startswith((b"%PDF-", b"{\\rtf")):
        return "a document that cannot be checked"
    if b"\0" not in blob or blob.startswith(MEDIA_SIGNATURES) or blob[:4] == b"RIFF" and blob[8:12] == b"WEBP":
        return None
    return "binary content that is not an image or font"


SECRET_PATTERNS = [
    ("private-key", re.compile(rb"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----")),
    ("github-token", re.compile(rb"gh[pousr]_[A-Za-z0-9]{20,}")),
    ("github-pat", re.compile(rb"github_pat_[A-Za-z0-9_]{20,}")),
    ("sk-token", re.compile(rb"\bsk-[A-Za-z0-9_-]{20,}")),
    ("aws-access-key", re.compile(rb"\bAKIA[0-9A-Z]{16}")),
    ("slack-token", re.compile(rb"\bxox[baprs]-[A-Za-z0-9-]{10,}")),
    ("npm-token", re.compile(rb"\bnpm_[A-Za-z0-9]{30,}")),
    ("google-key", re.compile(rb"\bAIza[0-9A-Za-z_-]{35}")),
    ("telegram-token", re.compile(rb"\b\d{8,10}:AA[A-Za-z0-9_-]{33}")),
    ("signed-token", re.compile(rb"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.")),
    ("bearer-token", re.compile(rb"(?i)authorization\s*:\s*bearer\s+[A-Za-z0-9._~+/-]{16,}")),
    ("cloudflare-token", re.compile(rb"(?i)\bcloudflare_[a-z_]*(?:token|key)[\"']?\s*[=:]\s*[\"']?[A-Za-z0-9_-]{30,}")),
    # The public key of a Turnstile check has 24 signs, its secret has 35.
    ("turnstile-secret", re.compile(rb"\b0x4[A-Za-z0-9_-]{30,}")),
]
WORD_LISTS = ("private-words.txt", "private-names.txt")
SECRET_FILES = (".env", ".env.local", ".env.production", ".dev.vars", "worker/.env", "worker/.dev.vars")
SECRET_VARIABLE = re.compile(r"(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|HASH|CREDENTIALS?)$", re.I)

# re.ASCII, because Chinese and Korean signs count as letters otherwise, and a word stands beside them without a space.
EMAIL = re.compile(r"(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,24}\b", re.ASCII)
NOBODYS_EMAIL = re.compile(
    r"(?i)^(?:git|no-?reply)@|@users\.noreply\.github\.com$|[@.](?:example\.(?:com|org|net)|example|invalid|test|localhost)$"
    r"|@\d+x\.(?:png|jpe?g|webp|gif|svg)$")
IPV4 = re.compile(r"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?!\w|\.\d)", re.ASCII)
IPV6 = re.compile(r"(?<![\w:])[0-9A-Fa-f:]{6,39}(?![\w:])", re.ASCII)
NOBODYS_NETWORKS = [ipaddress.ip_network(n) for n in ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32")]
COMPUTER_PATH = re.compile(
    r"(?<![A-Za-z0-9])[A-Za-z]:(?:\\{1,2}|/)(?!Program Files|Windows\b|a[\\/])[\w.~-]"
    r"|(?<![\w.])/(?:[A-Za-z]/)?Users/[\w.-]|(?<![\w.])/home/(?!runner\b)[\w.-]", re.ASCII)


def secret_env_values() -> list[tuple[str, bytes]]:
    """Secrets that this PC knows, with their names: from the settings files here and from the variables of the user."""
    known: dict[str, str] = {**os.environ, **user_variables()}
    for rel in SECRET_FILES:
        with contextlib.suppress(OSError):
            for line in (ROOT / rel).read_text(encoding="utf-8", errors="replace").splitlines():
                name, found, value = line.strip().partition("=")
                if found and not name.startswith("#"):
                    known[name.strip()] = value.strip().strip("\"'")
    return [
        (name, value.encode("utf-8")) for name, value in known.items()
        if SECRET_VARIABLE.search(name) and not value.startswith(("<", "$"))
        # A short value without a digit is a word, such as "disabled", and stands in many files.
        and (len(value) >= 20 or len(value) >= 8 and re.search(r"\d", value) and re.search(r"[A-Za-z]", value))
    ]


def private_names() -> list[re.Pattern[str]]:
    """Names that must not be published: people, hosts, other projects. The list itself is private, so it lies in the release folder:
    one name on each line. The words of a name may be joined in any way, because a file seldom has spaces in its name."""
    lines: list[str] = []
    for file in WORD_LISTS:
        with contextlib.suppress(OSError):
            lines += (HOME / file).read_text(encoding="utf-8-sig").splitlines()
    names = [[word for word in re.split(r"[\s_.-]+", line) if word] for line in lines if not line.lstrip().startswith("#")]
    # A short name would also be found inside longer words and inside check sums.
    return [
        re.compile((r"%s" if len("".join(words)) > 5 else r"(?<![A-Za-z0-9])%s(?![A-Za-z0-9])") % r"[\s_.-]*".join(map(re.escape, words)), re.I)
        for words in names if words
    ]


def is_address(text: str) -> bool:
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return False
    if address.version == 4 and all(int(part) < 10 for part in text.split(".")):
        return False  # More likely a version, or two numbers of a drawing.
    return not (address.is_loopback or address.is_unspecified or any(address in network for network in NOBODYS_NETWORKS))


def private_data(text: str) -> list[str]:
    """What in this text must not be published. The words of the answer may be published themselves."""
    raw = text.encode("utf-8", "replace")
    found = [rule for rule, pattern in SECRET_PATTERNS if pattern.search(raw)]
    if any(value in raw for _, value in secret_env_values()):
        found.append("the value of a secret")
    if any(not NOBODYS_EMAIL.search(match) for match in EMAIL.findall(text)):
        found.append("e-mail address")
    if any(is_address(match) for match in IPV4.findall(text) + [m for m in IPV6.findall(text) if m.count(":") > 2]):
        found.append("IP address")
    if COMPUTER_PATH.search(text):
        found.append("path of a computer")
    if any(name.search(text) for name in private_names()):
        found.append("private name")
    return found


def added_lines(diff: str) -> Iterator[tuple[int, str]]:
    """The new lines of a diff without context, with their numbers."""
    number, inside = 0, False
    for line in diff.split("\n"):
        hunk = re.match(r"@@ -\S+ \+(\d+)", line)
        if hunk:
            number, inside = int(hunk[1]), True
        elif line.startswith("diff --git "):
            inside = False
        elif inside and line.startswith("+"):
            yield number, line[1:]
            number += 1


def secret_rule(diff: str) -> str | None:
    for _, line in added_lines(diff):
        for rule, pattern in SECRET_PATTERNS:
            if pattern.search(line.encode("utf-8", "replace")):
                return rule
    return None


def the_check() -> Any:
    """check_repo.py, with the rules that CI enforces. It imports this file, so it can only come in at the moment of use."""
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    import check_repo
    return check_repo


def text_reasons(text: str) -> list[str]:
    """What speaks against publishing this text, such as an issue or a comment. The answer itself may be published."""
    check = the_check()
    return check.text_reasons(text, "", check.local_names())


def file_reason(rel: str, blob: bytes) -> str | None:
    """Why this file may not become public, by the same rules as in CI: what is committed here must not fail there."""
    check = the_check()
    named = check.name_problems([rel], check.local_names())
    if named:
        return named[0][2]
    reason = forbidden_reason(rel) or content_reason(blob)
    if reason:
        return reason
    found = check.file_problems(rel, blob, check.local_names())
    return "%s, line %d" % (found[0][1], found[0][0]) if found else None


# ----- The live folder


def is_ancestor(older: str, newer: str) -> bool:
    return run([GIT, "merge-base", "--is-ancestor", older, newer], ok=(0, 1)).returncode == 0


def head_commit() -> str:
    return git("rev-parse", "HEAD").strip()


def check_origin() -> None:
    if not (ROOT / ".git").is_dir():
        raise Pause("not a git checkout")
    addresses = [line for line in git("remote", "-v").splitlines() if line.startswith("origin\t")]
    if addresses != ["origin\t%s (%s)" % (ORIGIN_URL, way) for way in ("fetch", "push")]:
        raise Pause("unexpected origin URL")
    login = gh("api", "user", "--jq", ".login")
    if login != GITHUB_LOGIN:
        raise Pause("GitHub account mismatch (%s)" % (login or "unknown"))


def check_folder() -> None:
    pause = ROOT / PAUSE_FILE
    if pause.exists():
        raise OnHold(pause_reason(pause))
    branch = run([GIT, "symbolic-ref", "--quiet", "--short", "HEAD"], ok=(0, 1)).stdout.decode("utf-8", "replace").strip()
    if branch != LIVE_BRANCH:
        raise Pause("the live folder is not on the branch %s (on %s)" % (LIVE_BRANCH, branch or "no branch"))
    for marker in ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-apply", "rebase-merge", "sequencer", "BISECT_START", "AUTO_MERGE"):
        if (ROOT / ".git" / marker).exists():
            raise Pause("a git operation is in progress in the live folder (%s)" % marker)
    if (ROOT / ".git" / "index.lock").exists():
        raise Pause("a git command runs in the live folder, or was cut off (.git/index.lock)")


def pause_reason(path: Path) -> str:
    try:
        words = " ".join(path.read_text(encoding="utf-8", errors="replace").split())[:200]
    except OSError:
        words = ""
    return "%s holds the sync%s" % (PAUSE_FILE, ": " + words if words else "")


def staged_reason(rel: str, extra_env: dict[str, str]) -> str | None:
    if any(ch in rel for ch in ("\r", "\n")):
        return "suspicious path name"
    reason = forbidden_reason(rel)
    if reason:
        return reason
    asked = run([GIT, "cat-file", "-s", ":" + rel], extra_env=extra_env, ok=(0, 128))
    if asked.returncode:
        return "another git repository"
    if int(asked.stdout) > MAX_FILE_BYTES:
        return "larger than %d MiB" % (MAX_FILE_BYTES // 1024 ** 2)
    return file_reason(rel, run([GIT, "cat-file", "blob", ":" + rel], extra_env=extra_env).stdout)


def staged_names(extra_env: dict[str, str], *flags: str) -> list[str]:
    raw = run([GIT, "diff", "--cached", "--name-only", "-z", "--no-renames", *flags], extra_env=extra_env).stdout
    return [n for n in raw.decode("utf-8", "replace").split("\0") if n]


def scan_index(extra_env: dict[str, str]) -> list[str]:
    present = staged_names(extra_env, "--diff-filter=d")
    refused = {rel: reason for rel in present if (reason := staged_reason(rel, extra_env))}
    added = set(staged_names(extra_env, "--diff-filter=A"))
    tracked = ["%s (%s)" % item for item in refused.items() if item[0] not in added]
    if tracked:
        raise Review("refused change to a tracked file: " + "; ".join(tracked[:6]))
    if refused:
        git("update-index", "--force-remove", "--", *refused, extra_env=extra_env)
    total = sum(int(run([GIT, "cat-file", "-s", ":" + rel], extra_env=extra_env).stdout) for rel in present if rel not in refused)
    if total > MAX_TOTAL_BYTES:
        raise Review("%d MiB of changes at once, the limit is %d" % (total // 1024 ** 2, MAX_TOTAL_BYTES // 1024 ** 2))
    return ["%s (%s)" % item for item in refused.items()]


def scan_worktree() -> tuple[str, list[str], list[str]] | None:
    """The tree that a commit would have now, the changed files, and the new files that are left out."""
    entries = [e for e in git("status", "--porcelain=v1", "-z", "-uall", "--no-renames").split("\0") if e]
    if not entries:
        return None
    if len(entries) > MAX_CHANGED_FILES:
        raise Review("%d changed files at once, the limit is %d" % (len(entries), MAX_CHANGED_FILES))
    lock_path().parent.mkdir(parents=True, exist_ok=True)
    folder = tempfile.mkdtemp(prefix="index-", dir=lock_path().parent)
    try:
        index = Path(folder) / "index"
        shutil.copy2(ROOT / ".git" / "index", index)
        extra_env = {"GIT_INDEX_FILE": str(index)}
        try:
            git("add", "-A", extra_env=extra_env)
        except RuntimeError as exc:  # Another program holds a file open. What does not need the edits goes on.
            raise Review("the edits cannot be saved: %s" % exc) from exc
        refused = scan_index(extra_env)
        return git("write-tree", extra_env=extra_env).strip(), staged_names(extra_env), refused
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def checkpoint(refused: list[str]) -> str | None:
    first = scan_worktree()
    if first is None:
        return None
    refused += first[2]
    if not first[1]:
        return None
    head = head_commit()
    time.sleep(QUIET_SECONDS)
    second = scan_worktree()
    if second is None or second[0] != first[0] or head_commit() != head:
        raise Pause("files are still being edited (%d changed)" % len((second or first)[1]))
    message = "Save the live folder, %s" % datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    commit = git("commit-tree", second[0], "-p", head, "-m", message).strip()
    problems = history_problems(commit, second[1])
    if problems:
        raise Review("refused: " + "; ".join(problems[:6]))
    check_folder()  # Somebody may have put the pause file down in the last minute.
    git("read-tree", second[0])
    git("update-ref", "-m", message, "HEAD", commit, head)
    return commit


def history_problems(commit: str, changed: list[str]) -> list[str]:
    """Changes that CI refuses because of what main holds already: a day that is live, a migration with a number that is taken."""
    if not any(name.startswith(("daily/", MIGRATIONS)) for name in changed):
        return []
    main = run([GIT, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + MAIN_BRANCH], ok=(0, 1)).stdout.decode().strip()
    if not main:
        return []
    check = the_check()
    found = check.changed_days(ROOT, main, commit, datetime.now(timezone.utc).date()) + check.owner_only.refusals(main, commit, ROOT)
    return ["%s (%s)" % (path, reason) for path, _, reason in found]


# ----- GitHub


def ci_state(sha: str, name: str = CHECK_NAME) -> str:
    raw = gh("api", "repos/%s/commits/%s/check-runs?check_name=%s&per_page=50" % (REPO_SLUG, sha, name))
    runs = [r for r in json.loads(raw)["check_runs"] if r["app"]["slug"] == "github-actions"]
    if any(r["conclusion"] == "success" for r in runs):
        return "success"
    if not runs or any(r["status"] != "completed" for r in runs):
        return "pending"
    return "failure"


def ci_overdue(sha: str) -> bool:
    return time.time() - int(git("show", "-s", "--format=%ct", sha)) > CI_OVERDUE_SECONDS


def remote_tip(branch: str) -> str:
    return git("rev-parse", "--verify", "refs/remotes/origin/%s" % branch).strip()


def fetch(first_push: bool = False) -> None:
    # FETCH_HEAD stays as it is: an agent in the live folder may be between the two halves of a "git pull".
    wanted = ["+refs/heads/%s:refs/remotes/origin/%s" % (b, b) for b in (MAIN_BRANCH, LIVE_BRANCH)]
    try:
        git("fetch", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head", "--atomic", "origin", *wanted)
    except RuntimeError as exc:
        if not first_push or "couldn't find remote ref refs/heads/%s" % LIVE_BRANCH not in str(exc):
            raise
        # GitHub deletes the branch of a merged pull request, also this one.
        git("push", "origin", "HEAD:refs/heads/%s" % LIVE_BRANCH)
        git("fetch", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head", "--atomic", "origin", *wanted)


def integrate_main() -> str | None:
    head = head_commit()
    main = remote_tip(MAIN_BRANCH)
    if is_ancestor(main, head):
        return None
    status = ci_state(main)
    if status == "failure":
        raise Review("CI failed on main %s; not merged into live" % main[:7])
    if status != "success":
        raise (Review if ci_overdue(main) else Pause)("main %s has no CI result yet; not merged into live" % main[:7])
    check_folder()
    target = main
    if not is_ancestor(head, main):
        merged = run(git_command("merge-tree", "--write-tree", "--name-only", "--no-messages", head, main), ok=(0, 1))
        lines = merged.stdout.decode("utf-8", "replace").splitlines()
        if merged.returncode:
            raise Review("main %s conflicts with live edits in %s. %s" % (main[:7], ", ".join(lines[1:6]), WAY_OUT))
        target = git("commit-tree", lines[0], "-p", head, "-p", main, "-m", "Take main %s into the live folder" % main[:7]).strip()
    try:
        git("merge", "--ff-only", "-q", target)
    except RuntimeError as exc:
        if head_commit() != head:
            raise
        raise Pause("main %s waits for uncommitted live edits: %s" % (main[:7], exc))
    if head_commit() != target:
        raise RuntimeError("the live folder is not at the commit that was merged")
    return main


def remote_equals(branch: str, sha: str) -> bool:
    return git("ls-remote", "origin", "refs/heads/%s" % branch).split()[:1] == [sha]


def push_live() -> tuple[bool, str | None]:
    head = head_commit()
    remote = remote_tip(LIVE_BRANCH)
    if remote == head:
        return False, None
    backup = None
    if not is_ancestor(remote, head):
        backup = "refs/heads/autosync-backup/%s-%s" % (LIVE_BRANCH, datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ"))
        git("push", "--no-follow-tags", "origin", "%s:%s" % (remote, backup))
    git("push", "--no-follow-tags", "--force-with-lease=refs/heads/%s:%s" % (LIVE_BRANCH, remote),
        "origin", "%s:refs/heads/%s" % (head, LIVE_BRANCH))
    if not remote_equals(LIVE_BRANCH, head):
        raise RuntimeError("GitHub does not have the pushed commit on %s" % LIVE_BRANCH)
    return True, backup


def promote() -> str | None:
    head = head_commit()
    main = remote_tip(MAIN_BRANCH)
    if main == head or not is_ancestor(main, head):
        return None
    commits = git("rev-list", "--first-parent", "--max-count=%d" % PROMOTE_DEPTH, "%s..%s" % (main, head)).split()
    for sha in commits:
        if not is_ancestor(main, sha):
            continue
        status = ci_state(sha)
        if status == "success" and ci_state(sha, APPROVAL_NAME) != "success":
            raise Pause("%s is green and waits for the check %s" % (sha[:7], APPROVAL_NAME))
        if status == "success":
            git("push", "--no-follow-tags", "origin", "%s:refs/heads/%s" % (sha, MAIN_BRANCH))
            if not remote_equals(MAIN_BRANCH, sha):
                raise RuntimeError("GitHub does not have the pushed commit on %s" % MAIN_BRANCH)
            return sha
        if status == "failure" and sha == head:
            raise Review("CI failed on live commit %s; main stays at %s. The fixing agent looks at it. %s" % (sha[:7], main[:7], WAY_OUT))
    if commits and ci_overdue(commits[-1]):
        raise Review("no CI result for live commits since %s in over %d minutes" % (commits[-1][:7], CI_OVERDUE_SECONDS // 60))
    return None


def align_local_main() -> None:
    """The live folder's own branch "main" follows, unless a worktree stands on it: its files would not follow."""
    main, name = remote_tip(MAIN_BRANCH), "refs/heads/%s" % MAIN_BRANCH
    old = run([GIT, "rev-parse", "--verify", "--quiet", name], ok=(0, 1)).stdout.decode().strip()
    if old in ("", main) or "branch " + name in git("worktree", "list", "--porcelain").splitlines():
        return
    if is_ancestor(old, main):
        git("update-ref", name, main, old)


# ----- One run


def count_problems(before: Any, problems: list[str]) -> tuple[dict[str, int], list[str]]:
    """How many runs in a row each problem has stood, and the problems that are due for a notice in this run."""
    old = before if isinstance(before, dict) else {}
    counts = {problem: int(old.get(problem) or 0) + 1 for problem in problems}
    return counts, [
        problem for problem, count in counts.items()
        if count == (OFFLINE_ALERT_AFTER if problem.startswith("OFFLINE") else ALERT_AFTER)
    ]


def watched_tools() -> list[tuple[str, Path]]:
    return [("The fixing agent", WORK / "agent" / "runs.json"), ("Going live", HOME / "state.json")]


def silent_tools(state: dict[str, Any], tools: list[tuple[str, Path]], limit: int) -> list[str]:
    """Tools that write nothing more although this one goes on running. A tool that breaks at its start can tell nobody."""
    before, now, silent = state.get("watched") or {}, {}, []
    for name, path in tools:
        stamp = read_json(path).get("checkedUTC")
        if not stamp:
            continue
        last = before.get(name) or {}
        now[name] = {"stamp": stamp, "runs": int(last.get("runs") or 0) + 1 if last.get("stamp") == stamp else 0}
        if now[name]["runs"] == limit:
            silent.append(name)
    state["watched"] = now
    return silent


def sync() -> tuple[str, list[str]]:
    check_origin()
    check_folder()
    done: list[str] = []
    waiting: list[str] = []
    problems: list[str] = []

    def step(action: Callable[[], Any]) -> Any:
        try:
            return action()
        except OnHold:
            raise
        except Review as exc:
            problems.append(str(exc))
        except Pause as exc:
            waiting.append(str(exc))
        return None

    refused: list[str] = []
    committed = step(lambda: checkpoint(refused))
    problems += ["left out, move or delete it: " + item for item in refused]
    if committed:
        done.append("Committed %s" % committed[:7])
    fetch(first_push=True)
    merged = step(integrate_main)
    if merged:
        done.append("Merged main %s into live" % merged[:7])
    pushed, backup = push_live()
    if pushed:
        done.append("Pushed live %s" % head_commit()[:7])
    if backup:
        done.append("Remote-only commits preserved at %s" % backup)
    promoted = step(promote)
    if promoted:
        done.append("Promoted %s to main" % promoted[:7])
        fetch()
    align_local_main()
    if remote_tip(MAIN_BRANCH) != head_commit() and not problems and not waiting:
        waiting.append("live is ahead of main until CI passes")
    parts = done + ["WAITING: " + w for w in waiting] + ["REVIEW: " + p for p in problems]
    return "; ".join(parts) or "Current", problems


def note_pause(state: dict[str, Any], reason: str) -> None:
    """One notice when somebody seems to have forgotten the pause, and one more for each day that follows."""
    now = time.time()
    with contextlib.suppress(OSError):
        state["pausedSince"] = min(float(state.get("pausedSince") or now), (ROOT / PAUSE_FILE).stat().st_mtime, now)
    age = now - float(state.get("pausedSince") or now)
    if age >= PAUSE_ALERT_SECONDS and now - float(state.get("pauseTold") or 0) >= PAUSE_REPEAT_SECONDS:
        state["pauseTold"] = now
        alert("sudoku-pause", "Sudoku: the sync of the live folder is on hold\nFor %d hours. %s. Nothing from the live folder is saved on GitHub. "
              "Delete the file to go on." % (age // 3600, reason[0].upper() + reason[1:]))


def one_run(state: dict[str, Any]) -> tuple[str, list[str], int]:
    try:
        result, problems = sync()
    except OnHold as exc:
        note_pause(state, str(exc))
        return "ON HOLD: %s" % exc, [], 0
    except Pause as exc:
        return "PAUSED: %s" % exc, [str(exc)], 0
    except Offline as exc:
        return "OFFLINE: %s" % exc, ["OFFLINE: GitHub does not answer"], 1
    except SignedOut as exc:
        advice = "GitHub does not accept the login of this PC. Run: gh auth login. Then run ops\\windows\\start-with-windows.ps1 again"
        return "ERROR: %s" % exc, [advice], 1
    except Exception as exc:
        result = "ERROR: %s: %s" % (type(exc).__name__, str(exc)[:300])
        return result, [result], 1
    state.pop("pausedSince", None)
    state.pop("pauseTold", None)
    return result, problems, 0


def check_login() -> int:
    try:
        missing = [name for name in ("node", "npm") if not shutil.which(name)]
        if missing:
            raise RuntimeError("not found: " + ", ".join(missing))
        if not login_env():
            raise RuntimeError(TOKEN_NAME + " is not set")
        if gh("api", "user", "--jq", ".login") != GITHUB_LOGIN:
            raise RuntimeError("wrong GitHub account")
        git("push", "--dry-run", "origin", "HEAD:refs/heads/login-check")
        result = "Login check: passed"
    except Exception as exc:
        result = "Login check: FAILED: %s" % str(exc)[:300]
    log(result)
    print(result)
    return int("FAILED" in result)


def add_places(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--live", type=Path, help="the live folder, if it is not the one of this file")
    parser.add_argument("--home", type=Path, help="the release folder with state, log and notices")
    parser.add_argument("--work", type=Path, help="the folder with the clones of the agents")


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Save and publish the live folder, and take main into it, once CI is green")
    parser.add_argument("--status", action="store_true", help="print the last state and exit")
    parser.add_argument("--check-login", action="store_true", help="installer: test the GitHub login that works without a signed-in user")
    parser.add_argument("--check-range", nargs=2, metavar=("BASE", "HEAD"), help="look for forbidden files, secrets and private data in a commit range")
    add_places(parser)
    args = parser.parse_args(argv)
    use(args.live, args.home, args.work)
    if args.status:
        print(json.dumps(read_json(state_path()), indent=2, ensure_ascii=False))
        return 0
    if args.check_login:
        return check_login()
    if args.check_range:
        return the_check().main(["--root", str(ROOT), "--range", *args.check_range])
    lock = hold_lock(lock_path())
    if lock is None:
        print("sync already running")
        return 0
    with lock:
        for left in lock_path().parent.glob("index-*"):
            shutil.rmtree(left, ignore_errors=True)  # From a run that was cut off.
        before = read_json(state_path())
        state = {name: before[name] for name in ("pausedSince", "pauseTold", "watched") if name in before}
        result, problems, code = one_run(state)
        counts, due = count_problems(before.get("problemCounts"), problems)
        state.update(
            checkedUTC=utc_now(), result=result, problems=problems, problemRuns=max(counts.values(), default=0), problemCounts=counts,
        )
        with contextlib.suppress(Exception):
            state.update(head=head_commit(), main=remote_tip(MAIN_BRANCH))
        silent = silent_tools(state, watched_tools(), SILENT_RUNS)
        write_json(state_path(), state)
    if result != before.get("result"):
        log("Sync: " + result)
    print(result)
    if due:
        digest = hashlib.sha256(due[0].encode("utf-8")).hexdigest()[:10]
        alert("sudoku-sync-%s-%s" % (utc_now()[:10], digest), "Sudoku: the sync needs attention\n" + "\n".join(due))
    for name in silent:
        alert("sudoku-silent-" + name, "Sudoku: a tool has stopped\n%s has not run for %d runs of the sync. Look at its task in the Task Scheduler." % (name, SILENT_RUNS))
    return code


if __name__ == "__main__":
    sys.modules["auto_sync"] = sys.modules["__main__"]  # check_repo.py imports this file by its name, and has to meet the same places.
    raise SystemExit(main())
