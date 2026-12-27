"""The go-live tool against a made-up GitHub, npm and wrangler, and a small web server that plays the site. Nothing leaves this PC."""
import contextlib
import copy
import hashlib
import http.server
import io
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
import go_live  # noqa: E402
import owner_only  # noqa: E402
import tool_guard  # noqa: E402

base = go_live.base
HOST = "sudoku.example.test"
DATABASE = "11111111-2222-3333-4444-555555555555"
# Put together here, because the scan of the repository refuses such words also when they are made up.
MAIL, FOLDER = "@".join(("someone", "private-mail.org")), "/".join(("C:", "Users", "someone"))
PRIVATE = "%s in %s" % (MAIL, FOLDER)
SIGNED_LINK = "https://signed.example.test/whole-database?key=abc"
GIT_ENV = {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", "GIT_TEMPLATE_DIR": ""}

BOARDS = [("%d." % (n + 1)) * 40 + "5" for n in range(9)]
SOLVED = ["".join(str((n + k) % 9 + 1) for k in range(81)) for n in range(9)]
TODAY = go_live.today()
# Two boards for each day, from the day before yesterday to four days ahead.
STOCK = {TODAY + timedelta(days=n - 2): [BOARDS[n][:-1] + sign for sign in "12"] for n in range(7)}


def day_file(day):
    return "daily/%d/%s.json" % (day.year, day)


SETTINGS = {
    "name": "ag-sudoku", "main": "worker/src/index.ts", "routes": [{"pattern": HOST, "custom_domain": True}],
    "d1_databases": [{"binding": "DB", "database_name": "ag-sudoku", "database_id": DATABASE, "migrations_dir": "worker/migrations"}],
    "vars": {"LIBRARY_ORIGIN": "https://library.example.test"},
}
FILES = {
    "wrangler.jsonc": "// The Worker\n" + json.dumps(SETTINGS),
    "package.json": '{"scripts": {"build": "x"}}\n', "package-lock.json": '{"lock": 1}\n',
    "index.html": '<!doctype html><title>Sudoku</title><script type="module" src="/src/main.ts"></script><link rel="icon" href="/icon.svg">\n',
    "src/main.ts": "one\n",
    "src/data/boards/campaign.json": json.dumps({"levels": [{"stages": [{"id": "1-1", "givens": BOARDS[7]}, {"id": "1-2", "givens": BOARDS[8]}]}]}),
    **{day_file(day): json.dumps({"date": str(day), "boards": [{"givens": board} for board in boards]}) for day, boards in STOCK.items()},
    "public/_headers": "# Rules\n/*\n  X-Content-Type-Options: nosniff\n  Strict-Transport-Security: max-age=31536000\n\n/assets/*\n  Cache-Control: public\n",
    "public/icon.svg": "<svg/>\n", "public/fonts/a.woff2": "font\n",
    "worker/src/index.ts": "export default {}\n", "worker/src/library.ts": "one\n",
    "worker/src/boards.json": json.dumps({"stages": {"1-1": [BOARDS[7], SOLVED[7], 47]}}),
    "worker/migrations/0001_start.sql": "CREATE TABLE players (id TEXT PRIMARY KEY) STRICT;\n",
    "docs/a.md": "one\n",
    "tools/automation/go_live.py": "import auto_sync\nimport tool_guard\n", "tools/automation/auto_sync.py": "one = 1\n", "tools/automation/tool_guard.py": "import auto_sync\n",
}
TYPES = {".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2"}


class Handler(http.server.BaseHTTPRequestHandler):
    wbufsize = -1  # One packet for an answer. With two, Windows waits a while between them.

    def log_message(self, *_):
        pass

    def do_GET(self):
        world, path = self.server.world, self.path.split("?")[0]
        world.visitors.add(self.headers["User-Agent"])
        if self.server is world.plain:
            return self.answer(200 if world.does.get("plain") == "open" else 301, {"Location": world.address.secure + self.path}, b"")
        if not world.cloud["deployments"]:
            return self.answer(530, {}, b"error code: 1016")
        folder = world.versions / world.shown()
        named = json.loads((folder / "release.json").read_text())["commit"]
        fault = world.does.get(named) or ""
        if fault == "silent":
            return self.answer(530, {}, b"error code: 1016")
        if fault == "server" and path.startswith(("/api/", "/judge/")):
            return self.answer(500, {}, b"")
        if path == "/api/me":
            return self.answer(200, {"Content-Type": "application/json"}, b'{"player":%s}' % (b'{"id":1}' if fault == "player" else b"null"))
        file = folder / (path.lstrip("/") or "index.html")
        body = file.read_bytes() if file.is_file() and (not path.startswith("/judge/") or fault == "judge") else b""
        if path == "/release.json" and fault == "commit":
            body = b'{"commit":"%s"}' % (b"0" * 40)
        if fault == "script" and "index-" in path or fault == "daily" and path.startswith("/daily/"):
            body = b"// something else"
        headers = {"Content-Type": "text/plain" if fault == "type" else TYPES.get(file.suffix, "text/plain"), "X-Content-Type-Options": "nosniff"}
        if fault != "header":
            headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
        self.answer(200 if body else 404, headers, body)

    def answer(self, status, headers, body):
        self.send_response(status)
        for name, value in {**headers, "Content-Length": str(len(body))}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)


class Refused(Exception):
    pass


class World:
    """Everything outside of the tool: the programs npm and wrangler, Cloudflare with its database, and the servers of the site."""

    def __init__(self, root, cloud=None):
        self.root, self.live, self.home, self.versions = root, root / "live", root / "sudoku-release", root / "versions"
        self.cloud = copy.deepcopy(cloud) if cloud else {
            "deployments": [], "accounts": [{"id": "a" * 32, "name": "Someone's Account"}, {"id": "b" * 32, "name": "Another"}],
            "rights": sorted(go_live.NEEDED_RIGHTS), "databases": {"b" * 32: [{"uuid": DATABASE, "name": "ag-sudoku"}]},
        }
        self.does, self.visitors, self.late, self.calls, self.variables, self.troubles, self.export = {}, set(), 0, [], {}, [], ""
        self.site, self.plain = (http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) for _ in range(2))
        for server in (self.site, self.plain):
            server.world = self
            threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.address = go_live.Address(*("http://127.0.0.1:%d" % server.server_port for server in (self.site, self.plain)))

    def close(self):
        for server in (self.site, self.plain):
            server.shutdown()
            server.server_close()

    def shown(self):
        """The version that the servers of Cloudflare give out: for a while after a deploy it is still the one before."""
        deployments = self.cloud["deployments"]
        self.late -= self.late > 0
        return deployments[-2 if self.late and len(deployments) > 1 else -1]["versions"][0]["version_id"]

    def new_calls(self):
        found, self.calls = self.calls, []
        return found

    def trouble(self, on, text, times=1, code=None, after=False):
        self.troubles += [{"on": on, "text": text, "code": code, "after": after}] * times

    # ----- Programs

    def run_program(self, args, cwd, env, seconds):
        self.variables[args[0]] = dict(env)
        return self.npm(args[1:], Path(cwd)) if args[0] == "npm" else self.wrangler(args[1:], env)

    def npm(self, args, here):
        self.calls.append("npm " + args[0])
        if args[0] == "ci":
            if any(trouble["on"] == "npm ci" for trouble in self.troubles):
                self.troubles.clear()
                return 1, "", "npm error code ECONNRESET"
            write_files(here, {"node_modules/wrangler/bin/wrangler.js": (here / "package-lock.json").read_text()})
            return 0, "added 1 package", ""
        source, dist = (here / "src/main.ts").read_text(), here / "dist"
        if "STOP" in source or not (here / "node_modules/wrangler/bin/wrangler.js").read_text():
            return 2, "error TS1005: ';' expected, says " + PRIVATE, ""
        if "DISK" in source:
            return 1, "", "Error: ENOSPC: no space left on device, write"
        shutil.copytree(here / "public", dist)

        def put(name, text):
            path = "/assets/%s-%s.js" % (name, hashlib.sha256(text.encode()).hexdigest()[:8])
            write_files(dist, {path[1:]: text})
            return path

        other = put("other", "export default 1")
        script = put("index", "const c=%s;import('.%s');%s" % ((here / "src/data/boards/campaign.json").read_text(), other.removeprefix("/assets"), source))
        write_files(dist, {"index.html": (here / "index.html").read_text().replace("/src/main.ts", script), "sw.js": json.dumps([script, other])})
        for path in (here / "daily").glob("*/*.json"):
            givens = [board["givens"] for board in json.loads(path.read_text())["boards"]]
            write_files(dist, {"daily/" + path.name: path.read_text(), "judge/" + path.name: json.dumps([[board, SOLVED[int(board[0]) - 1], 53] for board in givens])})
        if "MAP" in source:
            write_files(dist, {"assets/index.js.map": "{}"})
        return 0, "built", ""

    def wrangler(self, args, env):
        size = 3 if args[:2] == ["d1", "migrations"] else 2 if args[0] in ("d1", "deployments") else 1
        name, given = " ".join(args[:size]) + " --dry-run" * ("--dry-run" in args), dict(zip(args, args[1:]))
        self.calls.append("wrangler " + name)
        records, out = [], io.StringIO()
        trouble = next((entry for entry in self.troubles if entry["on"] in ("", name)), None)
        try:
            if trouble:
                self.troubles.remove(trouble)
            if trouble and not trouble["after"]:
                raise Refused(trouble["text"], trouble["code"])
            with contextlib.redirect_stdout(out):
                self.answer(name, args, given, Path(given["--config"]).parent, env, records)
            if trouble:
                raise Refused(trouble["text"], trouble["code"])
        except Refused as exc:
            text, code = exc.args
            records.append({"type": "command-failed", "version": 1, "code": code, "message": text})
            return 1, out.getvalue(), "\x1b[31m✘ [ERROR]\x1b[0m " + text
        finally:
            Path(env["WRANGLER_OUTPUT_FILE_PATH"]).write_text("".join(json.dumps(record) + "\n" for record in records), encoding="utf-8")
        return 0, out.getvalue(), ""

    def answer(self, name, args, given, release, env, records):
        if name == "whoami":
            print(json.dumps({
                "loggedIn": True, "authType": "OAuth Token", "email": MAIL, "accounts": self.cloud["accounts"], "tokenPermissions": self.cloud["rights"],
            }))
        elif name == "d1 list":
            print(json.dumps(self.cloud["databases"].get(env.get("CLOUDFLARE_ACCOUNT_ID"), [])))
        elif name == "deployments list":
            if not self.cloud["deployments"]:
                said = "A request to the Cloudflare API (/accounts/%s/workers/scripts/x/deployments) failed.\n  This Worker does not exist on your account. [code: 10007]"
                raise Refused(said % ("0" * 32), 10007)
            print(json.dumps(self.cloud["deployments"][::-1]))
        elif name == "deploy":
            version = str(uuid.uuid4())
            shutil.copytree(release / "dist", self.versions / version)
            self.deployed(version, given["--message"])
            records.append({"type": "deploy", "version": 1, "version_id": version, "targets": []})
            print("Uploaded\nCurrent Version ID: " + version)
        elif name == "rollback":
            if not (self.versions / args[1]).is_dir():
                raise Refused("The version does not exist. [code: 10092]", 10092)
            self.deployed(args[1], given["--message"])
        elif name.startswith("d1 "):
            with contextlib.closing(sqlite3.connect(self.root / "remote.db")) as conn:
                self.database(name, conn, sorted((release / "worker/migrations").glob("*.sql")), given)

    def deployed(self, version, message):
        self.cloud["deployments"].append({
            "id": str(uuid.uuid4()), "source": "wrangler", "author_email": MAIL, "annotations": {"workers/message": message},
            "created_on": "2026-12-27T00:%02d:%02dZ" % divmod(len(self.cloud["deployments"]), 60), "versions": [{"version_id": version, "percentage": 100}],
        })

    def database(self, name, conn, migrations, given):
        conn.execute("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)")
        done = [row[0] for row in conn.execute("SELECT name FROM d1_migrations")]
        left = [path for path in migrations if path.name not in done]
        if name == "d1 migrations list":
            print("Migrations to be applied:" if left else "✅ No migrations to apply!")
            print("\n".join("│ %s │" % path.name for path in left))
        elif name == "d1 migrations apply":
            for path in left:
                try:
                    conn.executescript(path.read_text())
                except sqlite3.Error as exc:
                    raise Refused("%s: SQLITE_ERROR [code: 7500]" % exc, 7500) from exc
                conn.execute("INSERT INTO d1_migrations (name) VALUES (?)", (path.name,))
                conn.commit()
        elif name == "d1 export":
            text = "PRAGMA defer_foreign_keys=TRUE;\n" + "\n".join(line for line in conn.iterdump() if line not in ("BEGIN TRANSACTION;", "COMMIT;")) + "\n"
            spoiled = {"empty": "", "cut": text[:len(text) - 60], "other": "CREATE TABLE other (id INTEGER);", "old": text.replace("0001_start", "0000_begin")}
            Path(given["--output"]).write_text(spoiled.get(self.export, text))
            print("You can also download your export from the following URL manually: " + SIGNED_LINK)


def write_files(folder, files):
    for name, text in files.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode())


def git(folder, *args, stdin=None):
    return base.run([base.GIT, *args], cwd=folder, extra_env=GIT_ENV, stdin=stdin).stdout.decode().strip()


def new_commit(origin, files, parents=(), branch="main", message="change"):
    """One git process for a commit on GitHub. None takes a file away."""
    lines = ["commit refs/heads/" + branch, "mark :1", "committer t <t@example.test> 0 +0000", "data %d" % len(message.encode()), message]
    lines += ["%s %s" % ("merge" if number else "from", parent) for number, parent in enumerate(parents)]
    for name, text in files.items():
        lines += ["D " + name] if text is None else ["M 100644 inline " + name, "data %d" % len(text.encode()), text]
    git(origin, "fast-import", "--quiet", "--force", "--export-marks=marks.txt", stdin="\n".join(lines) + "\n")
    return (origin / "marks.txt").read_text().split()[-1]


REMEMBERED = {}


def remembering(name):
    """A commit never changes, so what git says about one is asked once for all tests."""
    ask = getattr(go_live.Site, name)

    def asked(site, *args):
        if any(arg.startswith("refs/") for arg in args):
            return ask(site, *args)
        if (name, *args) not in REMEMBERED:
            REMEMBERED[(name, *args)] = ask(site, *args)
        return REMEMBERED[(name, *args)]

    return asked


START = {}


def setUpModule():
    """The repository with its first commit, and a Cloudflare that has nothing yet."""
    folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
    unittest.addModuleCleanup(folder.cleanup)
    new = Path(folder.name).resolve() / "new"
    new.mkdir()
    git(new, "init", "-q", "--bare", "-b", "main", "origin.git")
    START.update(new=(new, None), first=new_commit(new / "origin.git", FILES))
    git(new, "clone", "-q", "--no-checkout", "origin.git", "live")
    write_files(new / "live", {"node_modules/wrangler/package.json": "{}"})


class GoLiveCase(unittest.TestCase):
    """Every test begins with the first commit live, or before the first start."""

    started = True
    host_record = ""

    def setUp(self):
        self.addCleanup(patch.stopall)
        self.addCleanup(base.use, base.ROOT, base.HOME, base.WORK)
        if self.started and "started" not in START:
            self.enter("new")
            self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)
            self.assertEqual(self.call("--mode", "on"), 0)
            kept = START["new"][0].with_name("started")
            shutil.copytree(self.world.root, kept)
            START["started"] = kept, self.world.cloud
            patch.stopall()
        self.enter("started" if self.started else "new")

    def enter(self, name):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        root, (template, cloud) = Path(folder.name).resolve() / "world", START[name]
        shutil.copytree(template, root)
        self.world = World(root, cloud)
        self.addCleanup(self.world.close)
        self.live, self.home, self.first = self.world.live, self.world.home, START["first"]
        self.newest = self.first
        self.ci, self.alerts, self.issues, self.github, self.closed, self.told, self.said = {self.first: "success"}, [], [], {}, [], [], []
        for target, name, value in (
            (base, "BASE_ENV", {**base.BASE_ENV, **GIT_ENV}), (base, "ORIGIN_URL", str(root / "origin.git")),
            (go_live, "CHECK_SECONDS", 0.2), (go_live, "FIRST_CHECK_SECONDS", 0.2), (go_live, "ROUND_PAUSE", 0.01), (go_live, "LOGIN_PAUSE", 0), (go_live, "ASK_SECONDS", 3),
            (go_live, "program", lambda name: name if name == "npm" else "wrangler"), (go_live.Cloud, "command", lambda cloud, release: ["wrangler"]),
            (tool_guard, "run_program", self.world.run_program), (tool_guard, "spare_the_faulty_core", lambda: None),
            *((go_live.Site, method, remembering(method)) for method in ("tree", "content", "parents", "contains")),
            (go_live, "address_of", lambda host: self.world.address), (go_live, "dns", self.fake_dns),
            (base, "user_variables", lambda: {}), (base, "gh", self.fake_gh), (base, "ci_state", lambda sha, name="ci": self.ci.get(sha, "pending")),
            (base, "alert", lambda key, text: self.alerts.append(text)),
            (go_live.issues, "wake_worker", lambda: None), (go_live.issues, "wait_until_listed", lambda number: None),
            (go_live.issues, "tell_live", lambda commit, since="": self.told.append((commit, since))),
        ):
            patch.object(target, name, value).start()
        if (self.home / "config.json").is_file():
            base.write_json(self.home / "config.json", {**base.read_json(self.home / "config.json"), "live": str(self.live)})

    # ----- Helpers

    def call(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as stream:
            try:
                return go_live.main(["--live", str(self.live), "--home", str(self.home), "--wait-minutes", "0", *args])
            finally:
                self.printed = stream.getvalue()

    def say(self, *args):
        self.call(*args)
        return self.printed

    def run_once(self):
        self.call()
        return self.state["result"]

    @property
    def state(self):
        return base.read_json(self.home / "state.json")

    def change_state(self, **values):
        base.write_json(self.home / "state.json", {**self.state, **values})

    def at_once(self):
        """As if all waiting times had passed."""
        state = self.state
        for name in ("disturbed", "databaseWaits"):
            if state.get(name):
                state[name].update(until=0)
        state["unproven"] = {}
        base.write_json(self.home / "state.json", state)

    def commit(self, files, ci="success", parents=None, message="change"):
        """A commit on main, tested or not."""
        sha = new_commit(self.world.root / "origin.git", files, [self.newest] if parents is None else parents, message=message)
        self.ci[sha], self.newest = ci, sha
        return sha

    def shown(self):
        """The commit that a visitor gets."""
        return go_live.visit(self.world.address.secure + "/release.json").json()["commit"]

    def deploy_by_hand(self):
        other = "00000000-0000-0000-0000-%012d" % len(self.world.cloud["deployments"])
        shutil.copytree(self.world.versions / self.world.shown(), self.world.versions / other)
        self.world.deployed(other, "by hand")
        return other

    def fake_dns(self, kind, name, server=""):
        self.assertTrue(server or name != HOST, "a resolver would remember that the address does not exist")
        if kind == "NS":
            return "%s  nameserver = one.ns.cloudflare.test" % name
        return self.host_record or ("Name:    " + HOST if self.world.cloud["deployments"] else "can't find it: Non-existent domain")

    def fake_gh(self, *args, stdin=None, timeout=60):
        if args[:2] == ("api", "graphql"):
            return "true"
        if args[0] == "api":
            path = args[1].split("?")[0].removeprefix("repos/%s/" % base.REPO_SLUG)
            return json.dumps(self.github.get(path, [] if path.endswith(("/pulls", "/approvals")) else {"check_runs": [], "workflow_runs": []}))
        if args[:2] == ("issue", "create"):
            number = len(self.issues) + 1
            labels = [args[at + 1] for at, word in enumerate(args) if word == "--label"]
            url = "https://github.com/%s/issues/%d" % (base.REPO_SLUG, number)
            self.issues.append({"number": number, "title": args[args.index("--title") + 1], "body": stdin, "labels": labels, "url": url})
            return url
        if args[:2] == ("issue", "close"):
            self.closed.append((args[2], args[-1]))
            return ""
        if args[:2] == ("issue", "comment"):
            self.said.append((args[2], stdin))
            return ""
        rows = [{**row, "author": {"login": base.GITHUB_LOGIN}, "labels": [{"name": name} for name in row["labels"]], "comments": []} for row in self.issues]
        if args[:2] == ("issue", "view"):
            return json.dumps(next(row for row in rows if str(row["number"]) == args[2]))
        return json.dumps(rows if args[:2] == ("issue", "list") else [])

    def owner_approves(self, sha, head=None):
        head = head or "head-of-" + sha
        self.github["commits/%s/pulls" % sha] = [
            {"number": 5, "merged_at": "2026-12-27T00:00:00Z", "merge_commit_sha": sha, "base": {"ref": "main"}, "head": {"sha": head}},
        ]
        self.github["commits/%s/check-runs" % head] = {"check_runs": [{"app": {"slug": "github-actions"}, "conclusion": "success"}]}
        self.github["actions/runs"] = {"workflow_runs": [{"id": 7, "path": ".github/workflows/owner-approval.yml"}]}
        self.github["actions/runs/7/approvals"] = [
            {"state": "approved", "user": {"login": base.GITHUB_LOGIN}, "environments": [{"name": "owner-approval"}]},
        ]
        return head

    def site(self):
        return go_live.Site(self.live, self.home)


class GoingLive(GoLiveCase):
    def test_a_green_commit_goes_live_by_itself(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertEqual((self.shown(), self.state["live"]["commit"], self.told), (two, two, [(two, self.first)]))
        newest = self.world.cloud["deployments"][-1]
        self.assertEqual((newest["annotations"]["workers/message"], newest["versions"][0]["version_id"]), (two, self.state["live"]["version"]))
        self.world.new_calls()
        self.assertEqual((self.run_once(), self.world.new_calls()), ("Current", []))
        self.assertEqual((self.alerts, self.issues), ([], []))

    def test_untested_and_failed_commits_stay_out(self):
        for ci in ("pending", "failure"):
            self.commit({"src/main.ts": ci}, ci)
            self.assertEqual(self.run_once(), "Current")
        self.assertEqual((self.shown(), self.world.new_calls()), (self.first, []))

    def test_the_newest_tested_commit_is_taken_and_never_an_older_one(self):
        self.commit({"src/main.ts": "two\n"})
        three = self.commit({"src/main.ts": "three\n"})
        self.commit({"src/main.ts": "four\n"}, "pending")
        self.assertEqual(self.run_once(), "Took %s live" % three[:7])
        self.assertEqual((self.run_once(), self.shown()), ("Current", three))

    def test_a_commit_of_another_line_does_not_replace_the_live_one(self):
        beside = new_commit(self.world.root / "origin.git", {"src/main.ts": "beside\n"}, [self.first], "side")
        two = self.commit({"src/main.ts": "two\n"})
        self.run_once()
        # Now "beside" is on the first line of main, and the live commit is not in it.
        self.commit({"docs/a.md": "both\n"}, "pending", [beside, two])
        self.ci[beside] = "success"
        self.assertEqual((self.run_once(), self.shown()), ("Current", two))

    def test_a_change_beside_the_site_deploys_nothing_but_goes_on_record(self):
        two = self.commit({"docs/a.md": "two\n", "tools/automation/new.py": "x = 1\n", "worker/test/a.ts": "x\n"})
        self.assertEqual(self.run_once(), "Took %s over; the site stays as it is" % two[:7])
        self.assertEqual((self.shown(), self.state["live"]["commit"], self.world.new_calls()), (self.first, two, []))
        self.assertTrue((self.home / "releases" / two / "tools/automation/new.py").is_file())
        self.assertEqual((self.run_once(), self.told), ("Current", [(two, self.first)]))

    def test_slow_servers_get_their_time(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.world.late = 12
        with patch.object(go_live, "CHECK_SECONDS", 20):
            self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertEqual((self.world.late, self.alerts), (0, []))

    def test_three_good_rounds_in_a_row_are_needed(self):
        answers = [None, None, go_live.Fault("a", "b"), None, None, None]
        with patch.object(go_live.Address, "look", side_effect=answers) as look:
            self.assertIsNone(self.world.address.steady(go_live.Wanted("x"), 60))
        self.assertEqual(look.call_count, 6)
        with patch.object(go_live.Address, "look", side_effect=[go_live.Fault("a", "b")] + [None] * 3), patch.object(go_live, "ROUND_PAUSE", 0.1):
            self.assertIsNone(self.world.address.steady(go_live.Wanted("x"), 0.05), "a row that has begun may end")

    def test_a_version_that_never_arrives_comes_back_and_is_not_blamed(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.world.does = {two: "commit"}
        self.assertRegex(self.run_once(), "WAITING: the site still answers with another version after .* the version before is back.*next try is in 10 minutes")
        self.assertEqual((self.shown(), self.state["live"]["commit"], self.issues, self.alerts), (self.first, self.first, [], []))
        self.world.new_calls()
        self.assertIn("next try", self.run_once())
        self.assertEqual(self.world.new_calls(), [])
        self.world.does = {}
        self.at_once()
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertNotIn("disturbed", self.state)


class Trouble(GoLiveCase):
    def test_whatever_is_wrong_on_the_real_address_brings_the_version_before_back(self):
        cases = {
            "script": "the first script does not load as it was built", "type": "the first script is not served as a script",
            "daily": "the daily board does not load as it was built", "header": "the first page lacks the header Strict-Transport-Security",
            "server": "/api/me does not answer that nobody is signed in", "player": "/api/me does not answer that nobody is signed in",
            "judge": "/judge/%s.json answers with 200 and not with 404, so everybody may read the solutions of the daily boards" % TODAY,
        }
        for number, (fault, words) in enumerate(cases.items()):
            with self.subTest(fault):
                bad = self.commit({"src/main.ts": "version %d\n" % number})
                self.world.does = {bad: fault}
                self.assertRegex(self.run_once(), "FAILED: " + words)
                self.assertEqual((self.shown(), self.state["live"]["commit"]), (self.first, self.first))
                self.assertEqual(self.world.cloud["deployments"][-1]["annotations"]["workers/message"], self.first)
        self.world.does = {"plain": "open"}
        self.commit({"src/main.ts": "last\n"})
        self.assertRegex(self.run_once(), "with the version before, http does not lead to https")

    def test_a_clear_fault_brings_the_version_before_back_at_once(self):
        wanted, clear, unclear, away = go_live.Wanted("x"), go_live.Fault("a", "b", certain=True), go_live.Fault("a", "b"), go_live.Fault("a", "b", False)
        for answers, on_trial, fault, rounds in (
            ([clear] * 9, True, clear, 3), ([clear, clear, away, clear, clear, None, clear, clear, clear], True, clear, 9),
            ([clear] * 5 + [None] * 3, False, None, 8), ([unclear] * 5 + [None] * 3, True, None, 8), ([clear, unclear] * 3 + [None] * 3, True, None, 9),
        ):
            with self.subTest(rounds), patch.object(go_live.Address, "look", side_effect=answers) as look:
                self.assertEqual((self.world.address.steady(wanted, 60, on_trial=on_trial), look.call_count), (fault, rounds))
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "server"}
        began = time.monotonic()
        with patch.object(go_live, "CHECK_SECONDS", 60):
            self.assertIn("FAILED: /api/me", self.run_once())
        self.assertLess(time.monotonic() - began, 30)

    def test_a_file_of_the_version_before_is_no_clear_fault(self):
        kinds = {}
        for fault in ("script", "header", "daily", "server", "judge", "type"):
            self.world.does = {self.first: fault}
            kinds[fault] = self.world.address.look(go_live.wanted_of(self.home / "releases" / self.first, self.first)).certain
        self.assertEqual(kinds, {"script": False, "header": False, "daily": False, "server": True, "judge": True, "type": True})

    def test_a_failed_version_raises_one_notice_and_one_issue_without_the_error_text(self):
        bad = self.commit({"src/main.ts": "bad\n", "docs/a.md": "two\n"})
        self.world.does = {bad: "script"}
        self.assertIn("FAILED", self.run_once())
        (issue,), self.issues = self.issues, []  # Somebody has closed it.
        for _ in range(2):
            self.assertIn("FAILED", self.run_once())
        self.assertEqual(self.issues, [])
        self.assertEqual((issue["title"], issue["labels"], len(self.alerts)), ("Going live fails: the first script", ["bug", go_live.issues.QUEUE], 1))
        for expected in (bad, self.first, "the first script does not load as it was built", "- `src/main.ts`"):
            self.assertIn(expected, issue["body"])
        self.assertNotRegex(issue["body"], "docs/a.md|%s" % re.escape(self.world.root.as_posix()))
        self.assertIn("Players have the version before.\nThe fixing agent has issue #1 about it. You do not need to do anything.", self.alerts[0])

    def test_a_version_that_failed_is_not_shown_to_the_players_again(self):
        bad = self.commit({"worker/src/index.ts": "export default BAD\n"})
        self.world.does = {bad: "server"}
        self.assertIn("The next version that changes worker/src/index.ts goes live by itself", self.run_once())
        self.world.new_calls()
        self.assertIn("FAILED: /api/me", self.run_once())
        for files in ({"docs/a.md": "only words\n"}, {"src/main.ts": "another text\n"}, {day_file(TODAY + timedelta(days=9)): '{"boards": []}'}):
            self.world.does[self.commit(files)] = "server"
            self.assertIn("The next version that changes worker/src/index.ts", self.run_once())
        self.assertEqual((self.world.new_calls(), len(self.alerts), len(self.issues)), ([], 1, 1))
        good = self.commit({"worker/src/index.ts": "export default GOOD\n"})
        self.assertEqual((self.run_once(), self.shown()), ("Took %s live" % good[:7], good))
        self.assertEqual(("failed" in self.state, [number for number, _ in self.closed]), (False, ["1"]))

    def test_a_cure_in_another_file_is_known_by_the_number_of_the_issue(self):
        self.world.does = {self.commit({"worker/src/index.ts": "bad\n"}): "server"}
        self.run_once()
        self.commit({"docs/a.md": "x\n"}, message="The agent only wrote a test (#1)")
        self.assertIn("FAILED", self.run_once())
        self.commit({"src/main.ts": "two\n"}, message="Another thing (#12)")
        self.assertIn("FAILED", self.run_once())
        good = self.commit({"worker/src/library.ts": "two\n"}, message="Going live fails: the server (#1) (#2)")
        self.owner_approves(good)
        self.assertEqual(self.run_once(), "Took %s live" % good[:7])

    def test_an_older_version_is_never_tried_after_a_failed_one(self):
        self.commit({"src/main.ts": "two\n"})
        bad = self.commit({"src/main.ts": "bad\n"})
        self.world.does = {bad: "script"}
        self.run_once()
        self.world.new_calls()
        self.assertIn("FAILED", self.run_once())
        self.assertEqual((self.shown(), self.world.new_calls()), (self.first, []))

    def test_after_three_failed_versions_in_a_row_the_agent_stops_and_a_cure_does_not_wait(self):
        for number in range(3):
            self.world.does[self.commit({"src/main.ts": "bad %d\n" % number})] = "script"
            self.assertIn("FAILED", self.run_once())
            self.issues[-1]["title"] = "closed"  # As if its pull request had been merged.
        self.assertEqual([issue["labels"][1] for issue in self.issues], [go_live.issues.QUEUE, go_live.issues.QUEUE, go_live.issues.HELD])
        self.assertIn("It is number 3 in a row.\nNobody works on it: issue #3 waits for you.", self.alerts[-1])
        self.assertNotIn("in a row", self.alerts[1])
        good = self.commit({"src/main.ts": "good\n"})
        self.assertEqual(self.run_once(), "Took %s live" % good[:7])
        self.assertEqual([number for number, _ in self.closed], ["1", "2", "3"])
        self.world.does[self.commit({"src/main.ts": "bad again\n"})] = "script"
        self.run_once()
        self.assertEqual(self.issues[-1]["labels"][1], go_live.issues.QUEUE)

    def test_a_version_that_nobody_cures_is_told_again_after_a_day(self):
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "server"}
        self.run_once()
        self.change_state(failed={**self.state["failed"], "at": time.time() - go_live.REMIND_SECONDS - 1})
        for _ in range(2):
            self.run_once()
        self.assertEqual(len(self.alerts), 2)
        self.assertRegex(self.alerts[1], r"nothing new has gone live since yesterday\n\w{7}: /api/me .* goes live by itself\. .*--mode on")

    def test_an_issue_that_waits_for_the_owner_is_told_as_it_is(self):
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "server"}
        self.run_once()
        self.issues[0]["labels"].append(go_live.issues.HELD)
        self.alerts.clear()
        worse = self.commit({"src/main.ts": "worse\n"})
        self.world.does = {worse: "server"}
        self.run_once()
        self.assertEqual((len(self.issues), len(self.alerts), [number for number, _ in self.said]), (1, 1, ["1"]))
        self.assertIn("Nobody works on it: issue #1 waits for you.", self.alerts[0])
        self.assertTrue(self.alerts[0].endswith("/issues/1"), "the notice opens it")
        self.assertNotIn("You do not need to do anything", self.alerts[0])
        self.assertIn(worse, self.said[0][1])

    def test_a_version_that_works_at_a_later_try_closes_its_issue(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.world.does = {two: "server"}
        self.assertIn("FAILED", self.run_once())
        self.world.does = {}
        self.assertIn("FAILED", self.run_once())
        self.call("--mode", "on")
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertEqual(self.closed, [("1", "`%s` is live. What failed here works now.\n\n%s" % (two, go_live.issues.MARK))])
        self.run_once()
        self.assertEqual(len(self.closed), 1)

    def test_going_back_in_git_ends_the_trouble_without_a_deploy(self):
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "script"}
        self.run_once()
        self.world.new_calls()
        undone = self.commit({"src/main.ts": "one\n"})
        self.assertEqual(self.run_once(), "Took %s over; the site stays as it is" % undone[:7])
        self.assertEqual((self.world.new_calls(), [number for number, _ in self.closed], self.run_once()), ([], ["1"], "Current"))

    def test_an_issue_waits_for_github_and_is_dropped_once_a_version_is_live(self):
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "script"}
        with patch.object(go_live.issues, "new_issue", side_effect=base.Offline("no network")):
            self.run_once()
            self.assertIn("The fixing agent gets an issue as soon as GitHub answers.", self.alerts[0])
            self.assertIn("tries again", self.state["issueResult"])
            late = {**self.state, "issues": [{**self.state["issues"][0], "until": 0}]}
            line, done = go_live.file_issue(late, late["issues"][0])
        self.assertEqual(("no network" in line, done, len(self.alerts)), (True, True, 2))
        self.assertIn("the fixing agent does not know about it", self.alerts[1])
        self.run_once()
        self.assertEqual((len(self.issues), self.state["issues"], len(self.alerts)), (1, [], 2))
        self.world.does[self.commit({"src/main.ts": "worse\n"})] = "script"
        with patch.object(go_live.issues, "new_issue", side_effect=base.Offline("no network")):
            self.run_once()
            self.commit({"src/main.ts": "good\n"})
            self.assertIn("Took", self.run_once())
        self.assertEqual(self.state["issues"], [])

    def test_an_issue_with_private_text_is_refused_and_raises_a_notice(self):
        state = {}
        waiting = {"title": "Going live fails: the build", "body": "Write to %s about this failure" % PRIVATE, "until": time.time() + 60, "queue": True, "commit": "a", "notice": ["a", "b", "c"]}
        line, done = go_live.file_issue(state, waiting)
        self.assertIn("e-mail address", line)
        self.assertEqual((self.issues, len(self.alerts), done), ([], 1, True))

    def test_the_version_before_must_answer_again_after_going_back(self):
        bad = self.commit({"src/main.ts": "bad\n"})
        self.world.does = {bad: "script", self.first: "server"}
        self.assertIn("WAITING: also with the version before, /api/me does not answer", self.run_once())
        self.assertIn("With the version before it", self.alerts[0])
        self.assertEqual((self.issues, self.state["live"]["commit"], "trial" in self.state), ([], self.first, False))

    def test_going_back_leads_to_what_was_live_right_before(self):
        bad = self.commit({"src/main.ts": "bad\n"})
        self.world.does = {bad: "script"}
        by_hand = self.deploy_by_hand()
        self.assertIn("FAILED: the first script", self.run_once())
        self.assertEqual(self.world.shown(), by_hand)

    def test_going_back_is_tried_until_it_works(self):
        bad = self.commit({"src/main.ts": "bad\n"})
        self.world.does = {bad: "script"}
        self.world.trouble("rollback", "fetch failed", 2)
        for _ in range(2):
            self.assertRegex(self.run_once(), "BROKEN: %s: the first script does not load.*, and going back did not succeed" % bad[:7])
            self.assertEqual((self.shown(), len(self.alerts)), (bad, 1))
        self.world.new_calls()
        self.assertIn("FAILED: the first script", self.run_once())
        self.assertEqual((self.shown(), self.world.new_calls()), (self.first, ["wrangler deployments list", "wrangler rollback"]))
        self.assertEqual(len(self.issues), 1)

    def test_wrangler_gets_new_packages_when_it_does_not_start(self):
        for on in ("deployments list", "rollback"):
            with self.subTest(on):
                self.world.does = {self.commit({"src/main.ts": on}): "server"}
                self.world.trouble(on, "SyntaxError: Invalid or unexpected token")
                self.assertIn("FAILED: /api/me", self.run_once())
                self.assertEqual((self.shown(), self.world.new_calls().count("npm ci")), (self.first, 1))
        self.world.trouble("deployments list", "SyntaxError: Invalid or unexpected token", 9)
        self.commit({"src/main.ts": "three\n"})
        self.assertIn("WAITING: wrangler deployments list failed", self.run_once())
        self.assertEqual(self.world.new_calls().count("npm ci"), 1, "once in a run")

    def test_a_login_that_ends_while_a_bad_version_is_out_is_told_as_it_is(self):
        said = "A request to the Cloudflare API failed. Authentication error [code: 10000]"
        for number, on in enumerate(("deployments list", "rollback")):
            with self.subTest(on):
                bad = self.commit({"src/main.ts": "bad %d\n" % number})
                self.world.does = {bad: "server"}
                deploy, self.alerts[:] = go_live.Cloud.deploy, []

                def deployed(cloud, release, commit):
                    self.world.trouble(on, said, 30)
                    return deploy(cloud, release, commit)

                with patch.object(go_live.Cloud, "deploy", deployed):
                    results = [self.run_once() for _ in range(3)]
                self.assertTrue(all(result.startswith("BROKEN: %s: /api/me" % bad[:7]) for result in results), results)
                self.assertEqual((self.shown(), len(self.alerts)), (bad, 1))
                self.assertRegex(self.alerts[0], "^Sudoku: the site runs a version that does not work\n%s: /api/me .*\nOnly your login at Cloudflare .* npx wrangler login$" % bad[:7])
                self.world.troubles.clear()
                self.assertIn("FAILED: /api/me", self.run_once())
                self.assertEqual(self.shown(), self.first)

    def test_a_good_version_is_accepted_without_a_login(self):
        two = self.commit({"src/main.ts": "two\n"})
        with patch.object(go_live.Address, "steady", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.call()
        self.world.trouble("", "Not logged in.", 9)
        self.assertEqual((self.run_once(), self.alerts), ("Took %s live" % two[:7], []))

    def test_without_a_network_the_check_goes_on_later(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.world.does = {two: "silent"}
        look, seen = go_live.Address.look, []

        def no_network(address, wanted):
            if not seen:
                seen.append(1)
                self.world.trouble("deployments list", "fetch failed")
            return look(address, wanted)

        with patch.object(go_live.Address, "look", no_network):
            self.assertIn("the next run goes on with the check", self.run_once())
        self.assertEqual((self.state["trial"]["commit"], self.world.shown()), (two, self.state["trial"]["version"]))
        self.world.does = {}
        self.world.new_calls()
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertEqual((self.world.new_calls(), self.issues), (["wrangler deployments list"], []))

    def test_an_interrupted_run_is_finished_by_the_next_one(self):
        two = self.commit({"src/main.ts": "two\n"})
        with patch.object(go_live.Address, "steady", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.call()
        self.assertIn("Open: %s was deployed" % two[:7], self.say("--status"))
        self.world.new_calls()
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        self.assertEqual(self.world.new_calls(), ["wrangler deployments list"])

    def test_a_run_that_was_cut_off_while_it_went_back_does_not_try_the_version_again(self):
        self.world.does = {self.commit({"src/main.ts": "bad\n"}): "server"}
        steady, save = go_live.Address.steady, go_live.Site.save

        def cut_off_in_the_check(address, wanted, seconds, on_trial=False):
            if not on_trial:
                raise KeyboardInterrupt
            return steady(address, wanted, seconds, on_trial)

        def cut_off_before_it_is_noted(site, state):
            if (state.get("trial") or {}).get("back"):
                raise KeyboardInterrupt
            save(site, state)

        for target, name, cut in ((go_live.Address, "steady", cut_off_in_the_check), (go_live.Site, "save", cut_off_before_it_is_noted)):
            with self.subTest(name):
                with patch.object(target, name, cut), self.assertRaises(KeyboardInterrupt):
                    self.call()
                self.assertEqual(self.shown(), self.first)
                self.world.new_calls()
                self.assertIn("FAILED: /api/me", self.run_once())
                self.assertEqual((self.world.new_calls(), self.shown()), (["wrangler deployments list"], self.first))
                self.call("--mode", "on")
        with patch.object(go_live.Address, "steady", cut_off_in_the_check), self.assertRaises(KeyboardInterrupt):
            self.call()
        self.alerts.clear()
        self.world.trouble("deployments list", "fetch failed")
        self.assertIn("WAITING: wrangler deployments list failed", self.run_once(), "the version before is back, so nothing is broken")
        self.world.trouble("deployments list", "Not logged in.", 2)
        self.assertIn("FAILED: /api/me", self.run_once(), "the rest can be done without a login")
        self.assertFalse(any("runs a version that does not work" in text for text in self.alerts))

    def test_an_open_check_does_not_wait_for_github(self):
        bad = self.commit({"src/main.ts": "bad\n"})
        with patch.object(go_live.Address, "steady", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.call()
        self.world.does = {bad: "script"}
        with patch.object(go_live.Site, "fetch", side_effect=base.Offline("git fetch failed")):
            self.assertIn("FAILED: the first script", self.run_once())
        self.assertEqual(self.shown(), self.first)

    def test_a_run_that_ended_before_the_switch_starts_anew(self):
        two = self.commit({"src/main.ts": "two\n"})
        with patch.object(go_live.Cloud, "deploy", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.call()
        self.assertEqual((self.state["trial"]["commit"], self.shown()), (two, self.first))
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])

    def test_an_interrupted_run_leaves_a_deploy_by_somebody_else_alone(self):
        self.commit({"src/main.ts": "two\n"})
        with patch.object(go_live.Address, "steady", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.call()
        other = self.deploy_by_hand()
        self.assertRegex(self.run_once(), "REVIEW: somebody else deployed after")
        self.assertEqual((self.world.shown(), "trial" in self.state), (other, False))

    def test_after_an_error_behind_the_switch_the_check_has_the_last_word(self):
        said = "A request to the Cloudflare API (/domains/records) failed. internal error [code: 10013]"
        two = self.commit({"src/main.ts": "two\n"})
        self.world.trouble("deploy", said, after=True)
        self.assertEqual((self.run_once(), self.shown()), ("Took %s live" % two[:7], two))
        self.assertIn("is live although the upload ended with an error: wrangler deploy failed", (self.home / "automation.log").read_text(encoding="utf-8"))
        bad = self.commit({"src/main.ts": "bad\n"})
        self.world.does = {bad: "script"}
        self.world.trouble("deploy", said, after=True)
        self.assertIn("FAILED: the first script", self.run_once())
        self.assertEqual((self.shown(), "trial" in self.state), (two, False))
        self.world.trouble("deploy", said)
        self.call("--mode", "on")
        self.assertIn("WAITING: wrangler deploy failed", self.run_once())
        self.assertEqual((self.shown(), "trial" in self.state), (two, False))

    def test_a_worker_that_cloudflare_refuses_is_the_fault_of_the_version(self):
        self.commit({"src/main.ts": "two\n"})
        self.world.trouble("deploy --dry-run", "Build failed with 1 error")
        self.assertIn("FAILED: wrangler refused the Worker", self.run_once())
        self.call("--mode", "on")
        self.world.trouble("deploy", "A request to the Cloudflare API failed.\n  Script startup exceeded CPU time limit. [code: 10021]")
        self.assertIn("FAILED: wrangler refused the Worker", self.run_once())
        self.assertEqual((self.shown(), len(self.issues), self.issues[0]["title"]), (self.first, 1, "Going live fails: the upload"))

    def test_trouble_at_cloudflare_waits_longer_each_time_and_raises_one_notice(self):
        two = self.commit({"src/main.ts": "two\n"})
        for number, minutes in enumerate((10, 20, 40, 60, 60)):
            self.world.trouble("deployments list", "A request to the Cloudflare API failed. internal error [code: 10013]")
            self.assertRegex(self.run_once(), "WAITING: .*The version is not the cause; the next try is in %d minutes" % minutes)
            self.assertEqual(len(self.alerts), int(number >= 2))
            self.at_once()
        self.assertEqual((self.run_once(), self.issues), ("Took %s live" % two[:7], []))

    def test_an_expired_login_raises_a_notice_and_blames_nobody(self):
        two = self.commit({"src/main.ts": "two\n"})
        said = "In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for Wrangler to work."
        self.world.trouble("", said, 2)
        self.assertIn("WAITING: Cloudflare does not accept the login of this PC", self.run_once())
        self.assertIn("npx wrangler login", self.alerts[0])
        self.assertIn("WAITING", self.run_once())
        self.assertEqual((len(self.alerts), self.issues, "failed" in self.state), (1, [], False))
        self.at_once()
        self.world.trouble("", said, 1)
        self.assertEqual(self.run_once(), "Took %s live" % two[:7], "once is no trouble: another wrangler may have renewed the login just then")

    def test_a_login_that_cannot_be_renewed_without_a_network_is_no_expired_login(self):
        self.commit({"src/main.ts": "two\n"})
        self.world.trouble("", "Not logged in. Your auth token has expired and could not be refreshed because the Cloudflare auth server could not be reached.")
        self.assertIn("The version is not the cause", self.run_once())
        self.assertEqual(self.alerts, [])

    def test_once_a_day_the_tool_looks_at_cloudflare_without_anything_new(self):
        self.change_state(askedAt=time.time() - go_live.LOOK_IN_SECONDS - 1)
        self.assertEqual((self.run_once(), self.world.new_calls()), ("Current", ["wrangler deployments list"]))
        self.assertEqual((self.run_once(), self.world.new_calls(), self.alerts), ("Current", [], []))
        self.deploy_by_hand()
        self.change_state(askedAt=0)
        self.run_once()
        self.assertIn("somebody else has deployed", self.alerts[0])

    def test_requests_carry_no_name(self):
        self.commit({"src/main.ts": "two\n"})
        self.run_once()
        self.assertEqual(self.world.visitors, {"Mozilla/5.0 (compatible; release-check)"})
        self.assertNotRegex(go_live.WHO_ASKS["User-Agent"].lower(), "sudoku|python|urllib|@")

    def test_a_check_for_robots_or_a_limit_is_not_the_fault_of_a_version(self):
        for status, ours in ((200, False), (404, False), (500, False), (503, False), (0, True), (429, True), (522, True), (530, True)):
            self.assertEqual(go_live.from_cloudflare(go_live.Reply(status, {}, b"")), ours, status)
        self.assertTrue(go_live.from_cloudflare(go_live.Reply(403, {"cf-mitigated": "challenge"}, b"")))

    def test_a_state_that_a_hard_reset_has_spoiled_comes_from_its_copy(self):
        self.call("--prepare")
        for number, (name, damage) in enumerate((("state", b""), ("state", b"\0" * 900), ("state", None), ("config", b"\0" * 200))):
            path = self.home / (name + ".json")
            path.unlink() if damage is None else path.write_bytes(damage)
            newer = self.commit({"src/main.ts": "version %d\n" % number})
            self.assertEqual(self.run_once(), "Took %s live" % newer[:7], damage and damage[:3])

    def test_a_state_that_is_lost_is_told_at_once_and_never_taken_for_a_first_start(self):
        for path in (self.home / "state.json", base.copy_of(self.home / "state.json")):
            path.write_bytes(b"\0" * 900)
        two = self.commit({"src/main.ts": "two\n"})
        for _ in range(4):
            self.assertIn("REVIEW: nobody knows what is live", self.run_once())
        self.assertEqual((len(self.alerts), self.shown()), (1, self.first))
        self.assertIn("go_live.py --first-start --yes", self.alerts[0])
        self.assertIn("Mode: not known", self.say("--status"))
        self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)
        self.assertIn("is live already, and nothing was deployed", self.printed)
        self.call("--mode", "on")
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])

    def test_a_copy_of_main_that_a_hard_reset_has_spoiled_is_made_anew(self):
        repo = self.home / "repo.git"
        git(self.world.root, "init", "-q")  # git takes the next repository above when it finds none in its own folder.

        def empty(kind):
            def spoil(commit):
                self.site().fetch()
                name = git(repo, "rev-parse", commit + kind)
                loose = repo / "objects" / name[:2] / name[2:]
                self.assertTrue(loose.is_file(), "it came alone, so git keeps it in a file of its own")
                loose.chmod(0o600)
                loose.write_bytes(b"")
            return spoil

        for number, spoil in enumerate((
            lambda _: (repo / "HEAD").write_bytes(b"\0" * 21), lambda _: (repo / "refs/remotes/origin/main").write_bytes(b""),
            empty(""), empty("^{tree}"), empty(":src/main.ts"),
        )):
            with self.subTest(number):
                newer = self.commit({"src/main.ts": "version %d\n" % number})
                git(repo, "update-ref", go_live.MAIN, go_live.MAIN)  # A file, and not a line in packed-refs.
                spoil(newer)
                results = [self.run_once() for _ in range(3)]
                self.assertIn("Took %s live" % newer[:7], results)
        self.assertEqual((self.alerts, "is damaged and is made anew" in (self.home / "automation.log").read_text(encoding="utf-8")), ([], True))
        self.assertEqual(git(self.world.root, "for-each-ref"), "", "nothing was fetched into that one")

    def test_rewritten_history_raises_one_notice(self):
        self.commit({**FILES, "docs/a.md": "another beginning\n"}, parents=[])
        for _ in range(4):
            self.assertIn("REVIEW: main no longer contains the live version", self.run_once())
        self.assertEqual(len(self.alerts), 1)

    def test_without_github_nothing_is_blamed_and_the_next_run_goes_on(self):
        with patch.object(go_live.Site, "fetch", side_effect=base.Offline("git fetch failed")):
            for _ in range(go_live.TROUBLE_RUNS + 1):
                self.assertEqual(self.call(), 1)
        self.assertEqual((self.state["result"], self.alerts), ("OFFLINE: git fetch failed", []))

    def test_repeated_errors_raise_one_notice(self):
        with patch.object(go_live, "TROUBLE_RUNS", 2), patch.object(go_live, "scheduled_run", side_effect=RuntimeError("odd")):
            self.assertEqual([self.call() for _ in range(3)], [1, 1, 1])
        self.assertEqual(len(self.alerts), 1)
        self.call()
        self.assertNotIn("troubleRuns", self.state)


class Building(GoLiveCase):
    def test_a_broken_build_changes_nothing_and_says_nothing_private(self):
        bad = self.commit({"src/main.ts": "STOP\n"})
        self.assertIn("FAILED: the build ends with an error", self.run_once())
        self.assertEqual((self.shown(), self.issues[0]["title"]), (self.first, "Going live fails: the build"))
        self.assertNotIn("wrangler deploy", self.world.new_calls())
        self.assertNotRegex(self.issues[0]["body"], "TS1005|private-mail|Users")
        self.assertIn(bad, self.issues[0]["body"])
        kept = (self.home / "last-output.log").read_text(encoding="utf-8")
        self.assertIn("npm run build\n\nerror TS1005", kept)
        self.assertNotRegex(kept + self.home.joinpath("automation.log").read_text(encoding="utf-8"), "private-mail")

    def test_trouble_of_this_pc_during_a_build_does_not_blame_the_version(self):
        self.commit({"src/main.ts": "DISK\n"})
        self.assertRegex(self.run_once(), "WAITING: the build of .* did not finish")
        with patch.object(tool_guard, "run_program", lambda args, cwd, env, seconds: (None, "", "") if args[1] == "run" else self.world.run_program(args, cwd, env, seconds)):
            self.at_once()
            self.assertRegex(self.run_once(), "WAITING: the build of .* did not finish")
        self.assertEqual((self.issues, "failed" in self.state), ([], False))

    def test_packages_that_a_hard_reset_has_spoiled_do_not_blame_the_version(self):
        two = self.commit({"src/main.ts": "two\n"})
        packages, = (self.home / "modules").iterdir()
        (packages / "node_modules/wrangler/bin/wrangler.js").write_text("")
        self.assertEqual((self.run_once(), self.issues), ("Took %s live" % two[:7], []))
        self.assertEqual([call for call in self.world.new_calls() if call.startswith("npm")], ["npm run", "npm ci", "npm run"])
        self.commit({"src/main.ts": "STOP\n"})
        self.assertIn("FAILED: the build ends with an error", self.run_once())
        self.assertEqual([call for call in self.world.new_calls() if call.startswith("npm")], ["npm run", "npm ci", "npm run"])

    def test_a_build_that_is_not_whole_does_not_go_live(self):
        self.commit({"src/main.ts": "MAP\n"})
        self.assertIn("FAILED: the build is not whole: assets/index.js.map is a source map", self.run_once())
        self.assertNotIn("wrangler deploy", self.world.new_calls())

    def test_packages_are_installed_once_for_each_lock_file(self):
        self.commit({"src/main.ts": "two\n"})
        self.run_once()
        self.assertNotIn("npm ci", self.world.new_calls())
        lock = self.commit({"package-lock.json": '{"lock": 2}\n'})
        self.owner_approves(lock)
        self.world.trouble("npm ci", "")
        self.assertIn("WAITING: the packages could not be installed", self.run_once())
        self.at_once()
        self.assertIn("Took", self.run_once())
        self.assertEqual(self.world.new_calls().count("npm ci"), 2)
        self.assertEqual((self.home / "releases" / lock / "node_modules/wrangler/bin/wrangler.js").read_text(), '{"lock": 2}\n')

    def test_the_last_releases_stay_and_the_packages_survive_the_others(self):
        taken = [self.first]
        for number in range(5):
            taken.append(self.commit({"src/main.ts": "version %d\n" % number}))
            self.assertIn("Took", self.run_once())
        kept = {path.name for path in (self.home / "releases").iterdir()}
        self.assertEqual(kept, set(taken[-2:]) | set(taken[1:4]))
        packages, = (self.home / "modules").iterdir()
        self.assertTrue((packages / "node_modules/wrangler/bin/wrangler.js").is_file())
        self.assertTrue(go_live.os.path.isjunction(self.home / "releases" / taken[-1] / "node_modules") or sys.platform != "win32")

    def test_a_release_folder_that_somebody_edited_is_made_anew(self):
        two = self.commit({"src/main.ts": "two\n"})
        site = self.site()
        site.fetch()
        release = site.export(two)
        (release / "src/main.ts").write_text("edited\n")
        self.assertEqual(site.altered(release, two), ["src/main.ts"])
        self.assertEqual((site.export(two) / "src/main.ts").read_text(), "two\n")

    def test_a_script_for_windows_keeps_its_own_line_ends(self):
        two = self.commit({".gitattributes": "* text=auto eol=lf\n*.cmd text eol=crlf\n", "src/start.cmd": "@echo off\necho hello\n"})
        self.owner_approves(two)
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])
        release = self.home / "releases" / two
        self.assertEqual((release / "src/start.cmd").read_bytes(), b"@echo off\r\necho hello\r\n")
        (release / "src/start.cmd").write_bytes(b"@echo on\r\necho hello\r\n")
        self.assertEqual(self.site().altered(release, two), ["src/start.cmd"])

    def test_release_json_is_never_kept_and_names_the_commit(self):
        dist = self.home / "releases" / self.first / "dist"
        self.assertEqual(base.read_json(dist / "release.json")["commit"], self.first)
        self.assertRegex(base.read_json(dist / "release.json")["builtUTC"], r"^\d{4}-\d\d-\d\dT")
        self.assertIn("/release.json\n  Cache-Control: no-store\n", (dist / "_headers").read_text())
        self.assertNotIn("release.json", (dist / "sw.js").read_text())

    def test_every_fault_of_a_build_is_found(self):
        release = self.home / "releases" / self.first
        dist = release / "dist"
        script = go_live.Build(release).page.script[1:]

        def write(name, text):
            return lambda: write_files(dist, {name: text})

        cases = {
            "there is no index.html": lambda: (dist / "index.html").unlink(),
            "index.html starts no script": lambda: (dist / script).unlink(),
            "sw.js does not belong to this page": write("sw.js", "[]"),
            "icon.svg is named and does not exist": lambda: (dist / "icon.svg").unlink(),
            "assets/more.js is named and does not exist": write("assets/extra.js", "import('./more.js')"),
            "the font a.woff2 is missing": lambda: (dist / "fonts/a.woff2").unlink(),
            "the campaign is missing": write(script, "const c = 1"),
            "the daily board of today is missing": lambda: (dist / "daily" / ("%s.json" % TODAY)).unlink(),
            "the daily board of tomorrow is missing": write("daily/%s.json" % (TODAY + timedelta(days=1)), "{}"),
            "assets/a.js.map is a source map": write("assets/a.js.map", "{}"),
            "assets/a.js points to a source map": write("assets/a.js", "//# sourceMappingURL=a.js.map"),
            "assets/a.js holds the solution of a board": write("assets/a.js", SOLVED[7]),
            "daily/a.json holds the solution of a board": write("daily/a.json", '["%s"]' % SOLVED[2]),
            "assets/a.js holds: e-mail address": write("assets/a.js", MAIL),
            "assets/a.js holds: path of a computer": write("assets/a.js", FOLDER),
        }
        self.assertEqual(go_live.Build(release).faults(), [])
        for words, spoil in cases.items():
            with self.subTest(words):
                kept = self.world.root / "kept"
                shutil.copytree(dist, kept)
                spoil()
                self.assertIn(words, go_live.Build(release).faults())
                shutil.rmtree(dist)
                kept.rename(dist)
        # Four numbers of a board look like an address of a computer.
        write_files(dist, {"assets/a.js": '"%s"' % (".".join(("7", "9", "5", "24")) + "." * 73)})
        self.assertEqual(go_live.Build(release).faults(), [])

    def test_a_day_without_a_file_takes_the_boards_of_an_earlier_one(self):
        release = self.home / "releases" / self.first
        self.assertEqual(go_live.wanted_of(release, self.first).files["/daily/%s.json" % TODAY][0], "the daily board")
        for path in (release / day_file(TODAY), release / day_file(TODAY + timedelta(days=1)), release / "dist/daily" / ("%s.json" % TODAY)):
            path.unlink()
        earlier = "daily/%s.json" % min(STOCK)
        self.assertEqual(go_live.boards_of_day(release, TODAY), STOCK[min(STOCK)])
        self.assertEqual(go_live.Build(release).faults(), [])
        (release / "dist" / earlier).unlink()
        self.assertEqual(go_live.Build(release).faults(), ["the daily board of today is missing"])

    def test_the_solutions_of_a_day_are_asked_for_and_must_be_out_of_reach(self):
        release = self.home / "releases" / self.first
        self.assertEqual(go_live.wanted_of(release, self.first).closed, "/judge/%s.json" % TODAY)
        (release / "dist/judge" / ("%s.json" % TODAY)).unlink()
        self.assertRegex(go_live.wanted_of(release, self.first).closed, r"^/judge/[\d-]+\.json$")
        shutil.rmtree(release / "dist/judge")
        self.assertEqual(go_live.wanted_of(release, self.first).closed, "")


class Databases(GoLiveCase):
    NEW = {"worker/migrations/0002_more.sql": "CREATE TABLE more (id INTEGER);\n", "src/main.ts": "with more\n"}

    def tables(self):
        with contextlib.closing(sqlite3.connect(self.world.root / "remote.db")) as conn:
            return {name for name, in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}

    def test_a_change_of_the_database_waits_for_its_approval_then_copy_change_and_deploy(self):
        two = self.commit(self.NEW)
        self.assertEqual(self.run_once(), "HELD: %s waits for an approval" % two[:7])
        self.run_once()
        self.assertEqual((len(self.alerts), self.world.new_calls()), (1, []))
        self.assertIn("worker/migrations/0002_more.sql: a change of the database", self.alerts[0])
        self.owner_approves(two)
        self.assertIn("HELD", self.run_once())
        self.at_once()
        self.assertRegex(self.run_once(), r"^copied the database to \d{8}T\d{6}Z-%s\.sql; applied 0002_more\.sql; Took %s live$" % (two[:7], two[:7]))
        calls = self.world.new_calls()
        self.assertEqual([call for call in calls if call not in ("wrangler deployments list", "npm run", "wrangler deploy --dry-run")], [
            "wrangler d1 migrations list", "wrangler d1 export", "wrangler d1 migrations apply", "wrangler d1 migrations list", "wrangler deploy"])
        self.assertIn("more", self.tables())
        copied, = (self.home / "backups").iterdir()
        self.assertEqual(go_live.tables_after([copied.read_text()]), ({"players", "d1_migrations"}, ["0001_start.sql"]))

    def test_the_first_migration_of_an_empty_database_needs_no_copy(self):
        self.assertFalse((self.home / "backups").exists())
        self.assertIn("players", self.tables())

    def test_a_migration_that_fails_stops_the_run(self):
        bad = self.commit({"worker/migrations/0002_more.sql": "CREATE TABLE players (id INTEGER);\n"})
        self.owner_approves(bad)
        self.assertIn("FAILED: the database refused 0002_more.sql (SQLITE_ERROR): wrangler d1 migrations apply failed", self.run_once())
        self.assertNotIn("wrangler deploy", self.world.new_calls())
        self.assertEqual((self.shown(), self.issues[0]["title"]), (self.first, "Going live fails: the database"))
        for words in ("the database refused 0002_more.sql (SQLITE_ERROR).", "does not have `worker/migrations/0002_more.sql`, and every newer version has to apply it first"):
            self.assertIn(words, self.issues[0]["body"])
        self.assertNotIn("already exists", self.issues[0]["body"], "the words of the database may hold data")

    def test_a_migration_that_the_database_has_refused_can_be_corrected(self):
        for number, (cure, applied) in enumerate((("CREATE TABLE better (id INTEGER);\n", "0002_more.sql"), (None, "0003_new.sql"))):
            with self.subTest(cure=cure):
                self.enter("started")
                bad = self.commit({"worker/migrations/0002_more.sql": "CREATE TABLE players (id INTEGER);\n"})
                self.owner_approves(bad)
                self.run_once()
                self.owner_approves(self.commit({"worker/migrations/0003_new.sql": "CREATE TABLE new (id INTEGER);\n"}))
                self.assertIn("FAILED: the database refused 0002_more.sql", self.run_once(), "a newer one comes after it")
                cured = self.commit({"worker/migrations/0002_more.sql": cure})
                self.owner_approves(cured)
                self.assertRegex(self.run_once(), "applied %s.*; Took %s live" % (applied, cured[:7]))
                self.assertIn("new", self.tables())

    def test_a_migration_that_the_database_has_is_put_back_by_the_agent(self):
        old = FILES["worker/migrations/0001_start.sql"]
        held = self.commit({"worker/migrations/0001_start.sql": "CREATE TABLE players (id TEXT PRIMARY KEY, name TEXT) STRICT;\n"})
        self.owner_approves(held)
        for _ in range(2):
            self.assertIn("HELD: " + held[:7], self.run_once())
        self.assertEqual((len(self.issues), self.issues[0]["title"], len(self.alerts)), (1, "Going live fails: a changed migration", 1))
        self.assertIn("```sql\n%s```" % old, self.issues[0]["body"])
        self.assertIn("The fixing agent has issue #1 about it. You do not need to do anything.", self.alerts[0])
        back = self.commit({"worker/migrations/0001_start.sql": old.replace(" ", "  "), "worker/migrations/0002_name.sql": "ALTER TABLE players ADD COLUMN name TEXT;\n"})
        self.owner_approves(back)
        self.at_once()
        self.assertRegex(self.run_once(), "applied 0002_name.sql; Took %s live" % back[:7])
        self.assertEqual([number for number, _ in self.closed], ["1"])

    def test_a_migration_that_stayed_when_its_version_went_is_known_by_its_words(self):
        two = self.commit(self.NEW)
        self.owner_approves(two)
        self.world.does = {two: "server"}
        self.assertIn("FAILED: /api/me", self.run_once())
        three = self.commit({"worker/migrations/0002_more.sql": "CREATE TABLE more (id INTEGER, name TEXT);\n"})
        self.owner_approves(three)
        self.assertIn("HELD: " + three[:7], self.run_once())
        self.assertIn(self.NEW["worker/migrations/0002_more.sql"], self.issues[-1]["body"])
        self.world.does = {}
        four = self.commit({"worker/migrations/0002_more.sql": self.NEW["worker/migrations/0002_more.sql"], "src/main.ts": "better\n"})
        self.owner_approves(four)
        self.at_once()
        self.assertEqual(self.run_once(), "Took %s live" % four[:7])

    def test_without_a_good_copy_the_database_stays_as_it_is(self):
        two = self.commit(self.NEW)
        self.owner_approves(two)
        for spoiled, words in (("empty", "is empty"), ("cut", "cannot be read back"), ("other", "lacks d1_migrations|lacks players"), ("old", "lacks 0001_start.sql")):
            with self.subTest(spoiled):
                self.world.export = spoiled
                self.assertRegex(self.run_once(), "WAITING: .* the copy before it failed: the copy of the database (%s)" % words)
                self.world.new_calls()
                self.assertIn("the copy before it failed", self.run_once())
                self.assertEqual(self.world.new_calls(), [])
                self.at_once()
        self.assertEqual((len(self.alerts), self.tables() & {"more"}, list((self.home / "backups").iterdir()), self.shown()), (1, set(), [], self.first))
        self.world.export = ""
        self.assertIn("Took", self.run_once())

    def test_ten_copies_are_kept(self):
        folder = self.home / "backups"
        write_files(folder, {"2026010%dT000000Z-abc.sql" % (n % 10) if n < 10 else "20260110T0000%02dZ-abc.sql" % n: "x" for n in range(12)})
        release = self.home / "releases" / self.first
        self.site().cloud.back_up(release, "b" * 40, ["0001_start.sql"])
        names = sorted(path.name for path in folder.iterdir())
        self.assertEqual((len(names), names[-1][-11:]), (10, "bbbbbbb.sql"))

    def test_after_a_change_of_the_database_a_bad_version_still_goes_back(self):
        two = self.commit(self.NEW)
        self.owner_approves(two)
        self.world.does = {two: "server"}
        self.assertIn("FAILED: /api/me", self.run_once())
        self.assertEqual((self.shown(), "more" in self.tables()), (self.first, True))
        self.world.does = {}
        self.call("--mode", "on")
        self.world.new_calls()
        self.assertIn("Took", self.run_once())
        self.assertNotIn("wrangler d1 export", self.world.new_calls())

    def test_what_the_database_lacks_counts_and_not_what_git_says(self):
        with contextlib.closing(sqlite3.connect(self.world.root / "remote.db")) as conn:
            conn.executescript("DROP TABLE players; DELETE FROM d1_migrations;")
        self.commit({"src/main.ts": "two\n"})
        self.change_state(approved=[])
        self.assertIn("HELD", self.run_once())
        self.assertIn("0001_start.sql", self.alerts[0])
        self.world.new_calls()
        self.assertRegex(self.run_once(), "WAITING: .* brings changes of the database that nobody has approved")
        self.assertEqual(self.world.new_calls(), [])
        self.assertIn("Approved: what the database lacks", self.say("--approve"))
        self.assertIn("applied 0001_start.sql; Took", self.run_once())

    def test_a_list_that_cannot_be_read_is_never_taken_for_an_empty_one(self):
        self.commit({"src/main.ts": "two\n"})
        with patch.object(self.world, "database", lambda *_: print("Something new in this version of wrangler")):
            self.assertIn("WAITING: the list of migrations could not be read", self.run_once())
        self.assertEqual(self.shown(), self.first)

    def test_a_migration_that_changes_or_takes_away_needs_somebody_at_the_pc(self):
        for number, (files, words) in enumerate((
            ({"worker/migrations/0001_start.sql": "CREATE TABLE players (id TEXT);\n"}, "the database has this migration already, and it was changed"),
            ({"worker/migrations/0002_drop.sql": "DROP TABLE players;\n"}, "that takes something away"),
        )):
            with self.subTest(words):
                self.owner_approves(self.commit(files))
                self.assertIn("HELD", self.run_once())
                self.assertIn(words, self.alerts[number])


class Approvals(GoLiveCase):
    def test_changes_on_the_list_of_the_owner_wait_for_the_record_on_github(self):
        for name, text in (("worker/src/library.ts", "two\n"), ("public/_headers", FILES["public/_headers"] + "# more\n"), ("package.json", "{}\n")):
            with self.subTest(name):
                held = self.commit({name: text})
                self.assertIn("HELD: " + held[:7], self.run_once())
                self.assertIn(name + ": on the list of the owner", self.alerts[-1])
                self.owner_approves(held)
                self.at_once()
                self.assertIn("Took " + held[:7], self.run_once())

    def test_only_a_recorded_approval_by_the_owner_counts(self):
        head = self.owner_approves("abc")
        self.assertTrue(go_live.owner_reviewed(head))
        checks, runs, reviews = "commits/%s/check-runs" % head, "actions/runs", "actions/runs/7/approvals"
        owner = {"login": base.GITHUB_LOGIN}
        for path, reply in (
            (checks, {"check_runs": [{"app": {"slug": "github-actions"}, "conclusion": "skipped"}]}),
            (checks, {"check_runs": [{"app": {"slug": "another-app"}, "conclusion": "success"}]}),
            (runs, {"workflow_runs": [{"id": 7, "path": ".github/workflows/other.yml"}]}),
            (reviews, []),
            (reviews, [{"state": "rejected", "user": owner, "environments": [{"name": "owner-approval"}]}]),
            (reviews, [{"state": "approved", "user": {"login": "someone-else"}, "environments": [{"name": "owner-approval"}]}]),
            (reviews, [{"state": "approved", "user": owner, "environments": [{"name": "other"}]}]),
        ):
            with self.subTest(path=path, reply=reply), patch.dict(self.github, {path: reply}):
                self.assertFalse(go_live.owner_reviewed(head))

    def test_every_commit_behind_a_change_needs_its_approval(self):
        first = self.commit({"worker/src/library.ts": "two\n"}, "pending")
        self.owner_approves(first)
        from_the_live_folder = self.commit({"worker/src/library.ts": "three\n"}, "pending")
        newest = self.commit({"src/main.ts": "two\n"})
        self.assertIn("HELD: " + newest[:7], self.run_once())
        self.owner_approves(from_the_live_folder)
        self.at_once()
        self.assertIn("Took " + newest[:7], self.run_once())

    def test_a_merge_that_keeps_the_commits_of_its_branch_has_one_approval_for_all(self):
        origin = self.world.root / "origin.git"
        one = new_commit(origin, {"worker/src/library.ts": "two\n"}, [self.first], "side")
        head = new_commit(origin, {"src/main.ts": "two\n"}, [one], "side")
        merge = self.commit({"docs/a.md": "x\n"}, parents=[self.first, head])
        self.owner_approves(one, head)
        self.github["commits/%s/pulls" % one][0]["merge_commit_sha"] = merge
        site = self.site()
        site.fetch()
        self.assertTrue(site.owner_approved(one))
        self.github["commits/%s/pulls" % one][0]["head"]["sha"] = self.first
        self.assertFalse(site.owner_approved(one))

    def merged(self, files, sides, head=None, **more):
        """A merge on main, with the files that it has other than its first side. GitHub knows it as the end of the pull request with this
        last commit."""
        merge = self.commit(files, parents=sides, **more)
        if head:
            pull = self.github["commits/%s/pulls" % head]
            pull[0]["merge_commit_sha"] = merge
            self.github["commits/%s/pulls" % merge] = pull
        return merge

    def test_the_button_of_github_loses_no_approval(self):
        change = {"package.json": '{"a": 1}\n', "worker/migrations/0002_more.sql": "CREATE TABLE more (id INTEGER);\n"}
        head = new_commit(self.world.root / "origin.git", change, [self.first], "side")
        self.owner_approves(head, head)
        merge = self.merged(change, [self.first, head], head)
        self.assertRegex(self.run_once(), "applied 0002_more.sql; Took %s live" % merge[:7])
        self.assertEqual(self.alerts, [])

    def test_the_merge_of_the_sync_loses_no_approval(self):
        change = {"package.json": '{"a": 1}\n', "worker/migrations/0002_more.sql": "CREATE TABLE more (id INTEGER);\n"}
        squashed = self.commit(change, "pending")
        self.owner_approves(squashed)
        edit = new_commit(self.world.root / "origin.git", {"docs/a.md": "an edit in the live folder\n"}, [self.first], "live")
        merge = self.merged(change, [edit, squashed], message="Take main into the live folder")
        self.assertRegex(self.run_once(), "applied 0002_more.sql; Took %s live" % merge[:7])
        self.assertEqual(self.alerts, [])

    def test_a_merge_counts_when_somebody_has_put_more_into_it(self):
        origin, lines = self.world.root / "origin.git", [str(n) for n in range(12)]

        def text(**changes):
            return "\n".join(changes.get("l" + line, line) for line in lines) + "\n"

        start = self.commit({"worker/src/library.ts": text()})
        self.owner_approves(start)
        self.assertIn("Took", self.run_once())
        one = self.commit({"worker/src/library.ts": text(l1="one")}, "pending")
        two = new_commit(origin, {"worker/src/library.ts": text(l10="two")}, [start], "side")
        self.owner_approves(one)
        self.owner_approves(two, two)
        more = self.merged({"worker/src/library.ts": text(l1="one", l10="two", l5="more")}, [one, two], two)
        self.assertIn("HELD: " + more[:7], self.run_once())
        self.assertIn("worker/src/library.ts: on the list of the owner", self.alerts[0], "its approval is not one of what came into the merge")
        self.newest = one
        joined = self.merged({"worker/src/library.ts": text(l1="one", l10="two")}, [one, two], two)
        self.at_once()
        self.assertEqual(self.run_once(), "Took %s live" % joined[:7])

    def test_a_tested_change_before_a_held_one_still_goes_live(self):
        fine = self.commit({"src/main.ts": "two\n"})
        held = self.commit({"package.json": "{}\n"})
        self.assertIn("Took " + fine[:7], self.run_once())
        self.assertIn("HELD: " + held[:7], self.run_once())

    def test_what_came_from_the_live_folder_can_be_approved_at_the_pc(self):
        held = self.commit({"worker/src/library.ts": "two\n"})
        self.run_once()
        self.assertIn("go_live.py --approve", self.alerts[0])
        self.assertEqual(self.say("--approve").strip(), "Approved: worker/src/library.ts")
        self.assertIn("Took " + held[:7], self.run_once())

    def test_another_worker_address_database_or_library_needs_somebody_at_the_pc(self):
        changes = {
            "name": "library", "routes": [{"pattern": "other.example.test", "custom_domain": True}], "vars": {"LIBRARY_ORIGIN": "https://elsewhere.example.test"},
            "d1_databases": [{**SETTINGS["d1_databases"][0], "database_id": DATABASE.replace("1", "9")}],
        }
        for number, (name, value) in enumerate(changes.items()):
            with self.subTest(name):
                self.owner_approves(self.commit({"wrangler.jsonc": json.dumps({**SETTINGS, name: value})}))
                self.assertIn("HELD", self.run_once())
                self.assertIn("names another Worker, address, database or library", self.alerts[number])
        self.assertEqual([call for call in self.world.new_calls() if call.startswith("wrangler")], [])
        self.owner_approves(self.commit({"wrangler.jsonc": json.dumps({**SETTINGS, "compatibility_date": "2027-01-01"})}))
        self.assertIn("Took", self.run_once(), "everything is as it was, and GitHub has the approval")
        other = {**SETTINGS, "vars": {"LIBRARY_ORIGIN": "https://new.example.test"}}
        self.commit({"wrangler.jsonc": json.dumps(other)})
        self.assertIn("HELD", self.run_once())
        self.assertIn("Approved: wrangler.jsonc", self.say("--approve"))
        self.assertIn("Took", self.run_once())
        self.assertEqual(base.read_json(self.home / "config.json")["place"], go_live.place_of(json.dumps(other)))


class ByHand(GoLiveCase):
    def test_one_step_back_stays_until_a_newer_version(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.run_once()
        self.assertIn("Went back from %s to %s" % (two[:7], self.first[:7]), self.say("--rollback"))
        self.assertEqual((self.shown(), self.state["live"]["served"]), (self.first, self.first))
        self.world.new_calls()
        self.assertIn("HELD BACK: %s was taken back by hand" % two[:7], self.run_once())
        self.commit({"docs/a.md": "only words\n"})
        self.assertIn("HELD BACK", self.run_once())
        self.assertEqual(self.world.new_calls(), [])
        three = self.commit({"src/main.ts": "three\n"})
        self.assertEqual((self.run_once(), self.shown()), ("Took %s live" % three[:7], three))
        self.assertNotIn("back", self.state)

    def test_there_is_no_step_back_from_the_first_version(self):
        self.assertEqual(self.call("--rollback"), 1)
        self.assertIn("NOT DONE: there is no version before this one", self.printed)

    def test_a_version_that_was_taken_back_can_be_approved_again(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.run_once()
        self.call("--rollback")
        self.assertIn("Approved: " + two[:7], self.say("--approve"))
        self.assertIn("Took " + two[:7], self.run_once())

    def test_dry_run_and_off_change_nothing(self):
        two = self.commit({"src/main.ts": "two\n", "worker/migrations/0002_more.sql": "CREATE TABLE more (id INTEGER);\n"})
        self.owner_approves(two)

        def files():
            return {path: path.read_bytes() for path in self.home.rglob("*") if path.is_file() and path.suffix != ".lock" and "repo.git" not in path.parts}

        before = files()
        said = self.say("--dry-run")
        for words in ("Version: %s -> %s" % (self.first[:7], two[:7]), "back up, then apply 0002_more.sql", "the login works; the live version is the one of this tool"):
            self.assertIn(words, said)
        self.assertEqual((files(), self.alerts), (before, []))
        self.call("--mode", "dry-run")
        self.assertEqual(self.run_once(), "DRY RUN")
        self.call("--mode", "off")
        self.assertEqual(self.run_once(), "OFF")
        self.assertEqual((self.shown(), {call for call in self.world.new_calls()}), (self.first, {"wrangler deployments list"}))

    def test_a_dry_run_can_build_too(self):
        two = self.commit({"src/main.ts": "two\n"})
        said = self.say("--dry-run", "--build")
        self.assertRegex(said, r"The build of %s is whole: \d+ files" % two[:7])
        self.assertIn("The site starts another script", said)
        self.assertFalse((self.home / "releases" / two).exists())
        self.commit({"src/main.ts": "STOP\n"})
        self.assertEqual(self.call("--dry-run", "--build"), 1)
        self.assertIn("the build ends with an error", self.printed)

    def test_switching_it_on_gives_a_failed_version_a_new_try(self):
        two = self.commit({"src/main.ts": "two\n"})
        self.world.does = {two: "script"}
        for _ in range(3):
            self.run_once()
            self.at_once()
        self.world.does = {}
        self.assertIn("FAILED", self.run_once())
        self.world.does = {two: "script"}
        self.call("--mode", "on")
        with patch.object(go_live.time, "time", return_value=time.time() + 5):
            self.assertIn("FAILED", self.run_once())
        self.assertEqual((len(self.alerts), len(self.issues), self.said), (2, 1, []), "whoever has switched it on wants to know")
        self.world.does = {}
        self.call("--mode", "on")
        self.assertIn("Took " + two[:7], self.run_once())

    def test_the_owner_waits_for_a_run_in_progress_but_a_run_does_not(self):
        with base.hold_lock(self.home / "go-live.lock"):
            self.assertEqual((self.call(), self.printed.strip()), (0, "another run is active"))
            self.assertEqual(self.call("--mode", "off"), 1)
        self.assertEqual(self.state["mode"], "on")

    def test_status_says_what_is_live(self):
        two = self.commit({"docs/a.md": "two\n"})
        self.run_once()
        said = self.say("--status")
        for words in ("Mode: on", "Live: %s since 20" % self.first[:7], self.state["live"]["version"], "main is at %s; nothing on the site has changed since" % two[:7]):
            self.assertIn(words, said)


class FirstStart(GoLiveCase):
    started = False

    def test_it_only_looks_until_it_is_told_to_go_on(self):
        self.assertEqual(self.call("--first-start"), 0)
        for words in ("Version: " + self.first[:7], "the Worker is new", "%s is free" % HOST, "With --yes the tool will:", "0001_start.sql"):
            self.assertIn(words, self.printed)
        self.assertEqual(({*self.world.new_calls()}, self.home.exists()), ({"wrangler whoami", "wrangler d1 list", "wrangler deployments list"}, False))
        self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)
        self.assertEqual((self.shown(), self.state["mode"], self.state["live"]["served"]), (self.first, "dry-run", self.first))
        self.assertEqual(base.read_json(self.home / "config.json")["account"], "b" * 32)
        self.assertIn("is live already", self.say("--first-start", "--yes"))

    def test_it_says_what_is_in_the_way(self):
        cases = (
            ("wrangler.jsonc has no real database id", lambda: self.commit({"wrangler.jsonc": json.dumps(SETTINGS).replace(DATABASE, "SET-AT-SETUP")})),
            ("this PC is not signed in at Cloudflare", lambda: self.world.trouble("whoami", "You are not authenticated. Please run `wrangler login`.", 2)),
            ("none of its 2 accounts has the database", lambda: self.world.cloud.update(databases={})),
            ("lacks the right d1:write", lambda: self.world.cloud.update(rights=sorted(go_live.NEEDED_RIGHTS - {"d1:write"}))),
            ("GitHub would write the real e-mail address", lambda: patch.object(go_live.issues, "address_is_hidden", lambda: False).start()),
            ("something else is served at", lambda: setattr(self, "host_record", "Name:    " + HOST)),
            ("the name servers of the zone cannot be asked", lambda: setattr(self, "host_record", "*** Request timed out")),
            ("the zone of %s is not at Cloudflare" % HOST, lambda: patch.object(go_live, "zone_server", lambda host: "ns.example.test").start()),
            ("wrangler is not installed", lambda: shutil.rmtree(self.live / "node_modules")),
        )
        for words, spoil in cases:
            with self.subTest(words):
                patch.stopall()
                self.host_record = ""
                self.enter("new")
                spoil()
                self.assertEqual(self.call("--first-start", "--yes"), 1)
                self.assertIn(words, self.printed)
                self.assertNotIn("wrangler deploy", self.world.new_calls())

    def test_a_first_version_that_does_not_work_is_said_plainly(self):
        self.world.does = {self.first: "server"}
        self.assertEqual(self.call("--first-start", "--yes"), 1)
        self.assertIn("is the first version, so there is nothing to go back to: /api/me does not answer", self.printed)
        self.assertNotIn("live", self.state)
        self.world.does = {}
        self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)

    def test_nobody_asks_for_the_new_address_before_the_zone_has_it(self):
        asked, look = [], go_live.Address.look

        def fake_dns(kind, name, server=""):
            if kind == "NS":
                return "nameserver = one.ns.cloudflare.test"
            asked.append(name)
            return "Name:    " + HOST if self.world.cloud["deployments"] and len(asked) > 3 else "can't find it: Non-existent domain"

        def looked(address, wanted):
            self.assertGreater(len(asked), 3)
            return look(address, wanted)

        with patch.object(go_live, "dns", fake_dns), patch.object(go_live.Address, "look", looked), patch.object(go_live, "FIRST_CHECK_SECONDS", 20):
            self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)

    def test_what_is_live_already_is_taken_over_without_a_deploy(self):
        self.call("--first-start", "--yes")
        self.home.rename(self.home.with_name("lost"))
        self.world.does = {self.first: "server"}
        self.assertEqual(self.call("--first-start", "--yes"), 1)
        self.assertNotIn("live", self.state, "what does not work is not taken over")
        self.world.does = {}
        version = self.world.shown()
        self.world.new_calls()
        self.assertEqual(self.call("--first-start", "--yes"), 0, self.printed)
        self.assertIn("is live already, and nothing was deployed", self.printed)
        self.assertNotIn("wrangler deploy", self.world.new_calls())
        self.assertEqual(self.state["live"]["version"], version)
        self.call("--mode", "on")
        two = self.commit({"src/main.ts": "two\n"})
        self.assertEqual(self.run_once(), "Took %s live" % two[:7])

    def test_the_scheduled_run_does_nothing_before_the_first_start(self):
        self.call("--mode", "on")
        self.assertIn("PAUSED: nothing was taken live yet", self.run_once())
        self.assertEqual(self.world.cloud["deployments"], [])

    def test_the_installer_gets_the_tool_of_the_newest_tested_commit(self):
        self.commit({"src/main.ts": "two\n"}, "pending")
        self.assertEqual(self.call("--prepare"), 0, self.printed)
        config = base.read_json(self.home / "config.json")
        self.assertEqual((config["toolCommit"], config["live"], self.state["mode"]), (self.first, str(self.live), "dry-run"))
        self.assertEqual({path.relative_to(self.home).as_posix() for folder in ("tools", "guard") for path in (self.home / folder).iterdir()}, {
            "tools/go_live.py", "tools/auto_sync.py", "tools/tool_guard.py", "guard/tool_guard.py", "guard/auto_sync.py"})
        self.assertEqual(self.call("--check-login"), 0)
        self.assertIn("nothing is live yet", self.printed)

    def test_a_main_that_no_test_has_passed_is_not_taken(self):
        self.ci.clear()
        self.assertEqual(self.call("--first-start", "--yes"), 1)
        self.assertIn("no commit on main has passed CI yet", self.printed)


class Secrets(GoLiveCase):
    TOKENS = {name: "made-up-value-%d-0123456789" % number for number, name in enumerate(("CLOUDFLARE_API_TOKEN", "SUDOKU_GH_TOKEN", "OTHER_API_KEY"))}

    def test_a_build_gets_no_secret_and_wrangler_only_its_own(self):
        with patch.dict(os.environ, self.TOKENS):
            self.commit({"src/main.ts": "two\n"})
            self.run_once()
        self.assertEqual({name for name in self.world.variables["npm"] if name in self.TOKENS}, set())
        self.assertEqual({name for name in self.world.variables["wrangler"] if name in self.TOKENS}, {"CLOUDFLARE_API_TOKEN"})
        self.assertEqual((self.world.variables["wrangler"]["CLOUDFLARE_ACCOUNT_ID"], self.world.variables["wrangler"]["WRANGLER_WRITE_LOGS"]), ("b" * 32, "false"))

    def test_nothing_private_is_written_down(self):
        self.commit({"src/main.ts": "two\n"})
        self.world.trouble("deployments list", "internal error for %s, account %s, key %s, see %s [code: 10013]" % (MAIL, "c" * 32, self.TOKENS["CLOUDFLARE_API_TOKEN"], SIGNED_LINK), 3)
        with patch.dict(os.environ, self.TOKENS):
            for _ in range(3):
                self.assertIn("internal error for", self.run_once())
                self.at_once()
        files = [self.home / name for name in ("automation.log", "state.json", "last-output.log")]
        written = "\n".join([*self.alerts, *(path.read_text(encoding="utf-8") for path in files)])
        for private in ("private-mail", "c" * 32, "made-up", "signed.example.test"):
            self.assertNotIn(private, written)

    def test_the_link_to_the_whole_database_is_never_kept(self):
        two = self.commit(Databases.NEW)
        self.owner_approves(two)
        self.assertIn("copied the database", self.run_once())
        for path in (self.home / "automation.log", self.home / "state.json"):
            self.assertNotIn("signed.example.test", path.read_text(encoding="utf-8"))


class Parts(unittest.TestCase):
    def test_a_program_that_takes_too_long_is_ended(self):
        began = time.monotonic()
        code, out, _ = tool_guard.run_program([sys.executable, "-c", "import time; print('begun', flush=True); time.sleep(300)"], None, None, 3)
        self.assertEqual((code, time.monotonic() - began < 100), (None, True))
        self.assertIn(out.strip(), ("begun", ""))
        self.assertEqual(tool_guard.run_program([sys.executable, "-c", "import sys; sys.exit('no')"], None, None, 100)[::2], (1, "no" + os.linesep))

    def test_a_program_ends_with_everything_that_it_has_started(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            held = Path(folder) / "held.lock"
            second = (
                "import pathlib, sys, time; sys.path.insert(0, %r); import auto_sync; lock = auto_sync.hold_lock(pathlib.Path(%r)); "
                "print(1, flush=True); time.sleep(300)") % (str(HERE), str(held))
            first = "import subprocess, sys; subprocess.run([sys.executable, '-I', '-B', '-c', %r])" % second
            process = subprocess.Popen([sys.executable, "-I", "-B", "-c", first], stdout=subprocess.PIPE)
            self.addCleanup(process.stdout.close)
            self.assertEqual(process.stdout.readline().strip(), b"1")
            self.assertIsNone(base.hold_lock(held))
            tool_guard.end_tree(process)
            for _ in range(100):
                lock = base.hold_lock(held)
                if lock:
                    break
                time.sleep(0.1)
            self.assertIsNotNone(lock, "the second program goes on without the first")
            lock.close()

    @unittest.skipUnless(sys.platform == "win32", "the workstation runs Windows")
    def test_the_faulty_core_is_never_used(self):
        self.assertTrue(set(tool_guard.SAFE_PROCESSORS).isdisjoint({10, 11}))
        look = (
            "import ctypes; k = ctypes.windll.kernel32; k.GetCurrentProcess.restype = ctypes.c_void_p; a, b = ctypes.c_size_t(), ctypes.c_size_t(); "
            "k.GetProcessAffinityMask(ctypes.c_void_p(k.GetCurrentProcess()), ctypes.byref(a), ctypes.byref(b)); print(a.value)")
        start = (
            "import subprocess, sys; sys.path.insert(0, %r); import tool_guard; tool_guard.spare_the_faulty_core(); "
            "print(subprocess.check_output([sys.executable, '-c', %r]).decode())") % (str(HERE), look)
        code, out, err = tool_guard.run_program([sys.executable, "-I", "-B", "-c", start], None, None, 60)
        self.assertEqual((code, err), (0, ""))
        self.assertEqual(int(out) & ~0xFF, 0, "also what it starts stays on the first eight")

    def test_settings_with_comments_can_be_read(self):
        text = '{ // a word\n "a": "https://x/*y*/", /* more,\n } */ "b": [1, 2,], "c": "a, }",\n}'
        self.assertEqual(go_live.read_jsonc(text), {"a": "https://x/*y*/", "b": [1, 2], "c": "a, }"})
        self.assertEqual(go_live.place_of("no json"), {})

    def test_a_header_stands_only_as_it_was_written(self):
        self.assertTrue(go_live.stands("X", "a;  b", "a; b"))
        self.assertFalse(go_live.stands("X", "a", None) or go_live.stands("X", "a", "b"))
        for given, right in (("max-age=100", True), ("max-age=200; includeSubDomains", True), ("max-age=99", False), ("", False)):
            self.assertEqual(go_live.stands("Strict-Transport-Security", "max-age=100", given), right, given)


class RepositoryTests(unittest.TestCase):
    """What the tool reads in this repository. Whoever moves one of these files has to tell the tool."""

    def test_the_settings_name_one_worker_with_its_address_and_database(self):
        place = go_live.place_of((ROOT / "wrangler.jsonc").read_text(encoding="utf-8"))
        self.assertEqual((place["worker"], place["addresses"]), ("ag-sudoku", ["sudoku.a-v-a-n-t-g-a-r-d-e.com"]))
        self.assertEqual(place["databases"][0][1], "ag-sudoku")

    def test_the_headers_of_the_first_page_are_found(self):
        found = go_live.page_headers((ROOT / "public/_headers").read_text(encoding="utf-8"))
        self.assertLessEqual({"Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options"}, set(found))
        self.assertNotIn("Cache-Control", found)

    def test_the_boards_and_their_solutions_are_found(self):
        campaign, secret = go_live.campaign_boards(ROOT), go_live.solutions(ROOT)
        self.assertEqual((len(campaign), len(set(campaign))), (144, 144))
        self.assertGreaterEqual(len(secret), 144)
        days = [go_live.boards_of_day(ROOT, date.fromisoformat(path.stem)) for path in (ROOT / "daily").glob("2*/*.json")]
        self.assertGreater(len(days), 14)
        self.assertTrue(all(len(boards) == 12 for boards in days))
        self.assertTrue(all(go_live.BOARD.fullmatch(board) for boards in [campaign, *days] for board in boards))

    def test_a_day_without_a_file_is_the_same_one_as_in_the_game(self):
        first, stocks = date(2026, 12, 21), ([0], [0, 1, 2], [0, 1, 2, 5, 6], [3, 4, 9], list(range(21)), [0, 2, 3, 7, 8, 20])
        asked = [(stock, day) for stock in stocks for day in range(stock[0], 60)]
        days = [([str(first + timedelta(days=n)) for n in stock], str(first + timedelta(days=day))) for stock, day in asked]
        code = (
            "import { indexOf, sourceOf } from './src/data/days.ts'; let text = ''; for await (const part of process.stdin) text += part; "
            "console.log(JSON.stringify(JSON.parse(text).map(([stock, day]) => sourceOf(day, indexOf(stock)))))")
        done = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT, input=json.dumps(days).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(done.returncode, 0, done.stderr.decode("utf-8", "replace")[-500:])
        ours = [str(go_live.source_of(date.fromisoformat(day), {date.fromisoformat(name) for name in stock})) for stock, day in days]
        self.assertEqual(json.loads(done.stdout), ours)

    def test_the_build_writes_the_days_where_the_tool_looks(self):
        settings = (ROOT / "vite.config.ts").read_text(encoding="utf-8")
        for name in ("daily/", go_live.CLOSED):
            self.assertIn("`%s${date}.json`" % name, settings)
        self.assertIn('"/%s*"' % go_live.CLOSED, (ROOT / "wrangler.jsonc").read_text(encoding="utf-8"))

    def test_the_migrations_can_be_read_back(self):
        files = sorted((ROOT / go_live.MIGRATIONS).glob("*.sql"))
        self.assertIn("players", go_live.tables_after([file.read_text(encoding="utf-8") for file in files])[0])
        self.assertEqual([owner_only.refused_sql(file.read_text(encoding="utf-8")) for file in files], [[]] * len(files))

    def test_the_build_has_its_command_and_what_it_reads_belongs_to_the_site(self):
        scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
        self.assertIn("vite build", scripts["build"])
        read = set(re.findall(r"tools/[\w.-]+", " ".join(scripts.values()))) | {"src/main.ts", "index.html", "public/_headers", "vite.config.ts", "wrangler.jsonc", "package-lock.json"}
        for name in read | {"worker/migrations/0001_start.sql", "worker/src/app.ts", "daily/2026/2026-12-27.json"}:
            self.assertFalse(base.matches(name, go_live.NOT_ON_THE_SITE), name)


if __name__ == "__main__":
    unittest.main()
