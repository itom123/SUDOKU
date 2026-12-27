import contextlib
import io
import json
import os
import posixpath
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import owner_only

ROOT = Path(__file__).resolve().parents[2]
TABLES = "-- The first tables\nCREATE TABLE players (\n  id TEXT PRIMARY KEY\n) STRICT;\n"


class Repository(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(ignore_cleanup_errors=True)))
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(
            GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
            GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.invalid",
        )
        self.g("init", "-q", "-b", "main")
        self.base = self.commit({
            "worker/migrations/0001_start.sql": TABLES, "worker/src/app.ts": "export const x = 1\n", "ops/windows/run.ps1": "a\n",
            "worker/src/old.ts": "const SQL = 'CREATE TABLE a (b)'\nexport const y = 1\n",
        })

    def g(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, env=self.env, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE).stdout.decode().strip()

    def commit(self, files):
        for name, text in files.items():
            path = self.root / name
            if text is None:
                path.unlink()
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(text.encode())
        self.g("add", "-A")
        self.g("commit", "-q", "-m", "c")
        return self.g("rev-parse", "HEAD")

    def after(self, files):
        self.g("checkout", "-q", "--detach", self.base)
        return self.commit(files)

    def reasons(self, files):
        return owner_only.reasons(self.base, self.after(files), self.root)

    def refusals(self, files):
        return [(path, line, reason.split(";")[0]) for path, line, reason in owner_only.refusals(self.base, self.after(files), self.root)]


class ApprovalTests(Repository):
    def test_sensitive_paths_need_an_approval_and_others_do_not(self):
        sensitive = [
            ".github/workflows/owner-approval.yml", ".claude/settings.json", "tools/automation/owner_only.py", "ops/windows/a.ps1",
            "wrangler.jsonc", "public/_headers", "worker/migrations/0003_more.sql", "worker/src/library.ts", "worker/src/session.ts",
            "AGENTS.md", "CLAUDE.md", ".gitignore", ".gitattributes", "package.json", "package-lock.json", ".npmrc",
            "vite.config.ts", "vitest.config.ts", "playwright.config.ts", "tools/make-server-boards.ts", "tools/make-fonts.mjs", "src/sw/plugin.ts",
        ]
        self.assertEqual(owner_only.owner_paths(sensitive), sensitive)
        self.assertEqual(owner_only.owner_paths([
            "src/ui/App.vue", "worker/src/app.ts", "worker/test/session.spec.ts", "tools/daily.ts", "daily/2027/2027-01-01.json", "docs/AUTOMATION.md", "README.md",
        ]), [])

    def test_what_every_build_runs_on_the_workstation_is_on_the_list(self):
        scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
        command = re.sub(r"npm run (\w+)", lambda run: scripts[run[1]], scripts["build"])
        waiting, seen = ["vite.config.ts", *re.findall(r"\bnode (tools/\S+)", command)], {}
        while waiting:
            name = waiting.pop()
            if name not in seen:
                seen[name] = re.findall(r"^import (?!type\b)[^;'\"]*?['\"]([^'\"]+)['\"]", (ROOT / name).read_text(encoding="utf-8"), re.M)
                waiting += [posixpath.normpath(posixpath.join(posixpath.dirname(name), other)) for other in seen[name] if other.startswith(".")]
        # A file without any import but those of its own kind can only calculate.
        reaching = {name for name, others in seen.items() if any(not other.startswith(".") for other in others)}
        self.assertLessEqual({"vite.config.ts", "tools/make-server-boards.ts", "tools/make-fonts.mjs", "src/sw/plugin.ts"}, reaching)
        self.assertEqual(sorted(reaching - set(owner_only.owner_paths(sorted(reaching)))), [])

    def test_ordinary_changes_need_nobody(self):
        self.assertEqual(self.reasons({
            "worker/src/app.ts": "export const x = 'create a table view of the results'\n", "docs/a.md": "ALTER TABLE x\n",
            "worker/test/a.spec.ts": "db.exec('DROP TABLE sessions')\n",
        }), [])

    def test_changes_of_tables_are_named(self):
        for files, path in (
            ({"worker/src/app.ts": "db.exec(`ALTER TABLE players\n  ADD COLUMN a`)\n"}, "worker/src/app.ts"),
            ({"worker/src/old.ts": "const SQL = 'CREATE TABLE a (b)'\nexport const y = 2\n"}, "worker/src/old.ts"),
            ({"worker/src/old.ts": None}, "worker/src/old.ts"),
            ({"tools/x.sql": "select 1;\n"}, "tools/x.sql"),
        ):
            with self.subTest(files=files):
                self.assertEqual(self.reasons(files), [path + " (database schema)"])
        self.assertEqual(self.reasons({"worker/migrations/0002_more.sql": "CREATE TABLE a (b TEXT);\n"}), [
            "worker/migrations/0002_more.sql (owner-only)", "worker/migrations/0002_more.sql (database schema)"])
        self.assertFalse(owner_only.changes_schema("worker/migrations/0001_start.sql", b"create table a (b);", b"create  table a (b);\n"))

    def test_deleting_a_sensitive_file_needs_an_approval(self):
        self.assertEqual(self.reasons({"ops/windows/run.ps1": None}), ["ops/windows/run.ps1 (owner-only)"])

    def test_changes_made_on_main_meanwhile_are_not_blamed(self):
        self.g("checkout", "-q", "-b", "work", self.base)
        head = self.commit({"worker/src/app.ts": "export const x = 3\n"})
        self.g("checkout", "-q", "main")
        main = self.commit({"ops/windows/run.ps1": "b\n", "worker/migrations/0002_more.sql": "CREATE TABLE a (b TEXT);\n"})
        self.assertEqual((owner_only.reasons(main, head, self.root), owner_only.refusals(main, head, self.root)), ([], []))

    def test_the_command_reports_to_github(self):
        output, report = self.root / "output", self.root / "report.md"
        for found, refused, hold, code in (
            (["ops/`x`.ps1 (owner-only)"], [], "true", 0), ([], [], "false", 0), ([], [("a.sql", 3, "it drops something")], "false", 1),
        ):
            with (
                patch.object(owner_only, "reasons", return_value=found), patch.object(owner_only, "refusals", return_value=refused),
                patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}), contextlib.redirect_stdout(io.StringIO()) as said,
            ):
                self.assertEqual(owner_only.main(["a", "b", "--report", str(report)]), code)
            self.assertEqual(output.read_text().splitlines()[-1], "hold=" + hold)
            self.assertEqual(report.read_text(), "- `ops/?x?.ps1 (owner-only)`\n" if found else "")
            self.assertEqual("REFUSED a.sql:3: it drops something" in said.getvalue(), bool(refused))


class MigrationTests(Repository):
    def test_a_migration_that_takes_something_away_is_refused_with_its_line(self):
        for line, reason in (
            ("DROP TABLE players;", "it drops something"),
            ("alter table players drop name;", "it drops something"),
            ("ALTER TABLE players RENAME TO people;", "it renames something"),
            ("ALTER TABLE players RENAME name TO title;", "it renames something"),
            ("DELETE FROM players WHERE id = 1;", "it deletes rows"),
            ("REPLACE INTO players VALUES ('a');", "it replaces rows"),
            ("INSERT OR REPLACE INTO players VALUES ('a');", "it replaces rows"),
            ("ALTER TABLE players ADD COLUMN rung INTEGER NOT NULL;", "a new column with NOT NULL needs a DEFAULT"),
            ("CREATE TRIGGER t BEFORE INSERT ON players BEGIN SELECT RAISE(ABORT, 'no'); END;", "its trigger stops the code of the version before from writing"),
        ):
            with self.subTest(line=line):
                self.assertEqual(owner_only.refused_sql("-- one\nSELECT '--';\n" + line + "\n"), [(3, reason)])

    def test_a_migration_may_not_empty_what_is_there(self):
        new = "ALTER TABLE players ADD COLUMN note TEXT;\nALTER TABLE \"players\" ADD rung INTEGER;\nCREATE TABLE fresh (a, b);\n"
        for line, allowed in (
            ("UPDATE players SET name = NULL;", False), ("update games\n  set state = '';", False), ("UPDATE players SET note = 1, name = '' WHERE id = 1;", False),
            ("UPDATE players SET (note, name) = (1, 2);", False), ("UPDATE main.players SET name = 1;", False), ("UPDATE runs SET note = 1;", False),
            ("UPDATE players SET note = (SELECT max(a, b) FROM fresh), name = 2;", False),
            ("INSERT INTO players (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET name = '';", False),
            ("CREATE TABLE IF NOT EXISTS games (state);\nUPDATE games SET state = '';", False),
            ("CREATE TRIGGER t AFTER UPDATE OF id ON players BEGIN UPDATE players SET name = NULL; END;", False),
            ("UPDATE players SET note = 'name = 1', rung = 1 WHERE name = 'x';", True), ("UPDATE \"players\" SET \"rung\" = (SELECT count(a) FROM fresh WHERE b = 1);", True),
            ("UPDATE fresh SET a = 1, b = 2;", True), ("CREATE TABLE more (id REFERENCES players (id) ON UPDATE SET NULL);", True),
            ("CREATE TRIGGER t AFTER UPDATE OF id, name ON players BEGIN INSERT INTO fresh VALUES (1, 2); END;", True),
        ):
            with self.subTest(line=line):
                self.assertEqual([reason.split(";")[0] for _, reason in owner_only.refused_sql(new + line)], [] if allowed else ["it changes rows that are there"])

    def test_a_migration_that_only_adds_is_allowed(self):
        self.assertEqual(owner_only.refused_sql(
            "/* It does not DROP TABLE a; */\n-- nor RENAME anything\n"
            "CREATE TABLE a (b TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE);\nCREATE INDEX a_by_b ON a (b);\n"
            "ALTER TABLE players ADD COLUMN rung INTEGER NOT NULL DEFAULT 1;\nALTER TABLE players ADD COLUMN note TEXT;\n"
            "UPDATE players SET note = 'DELETE FROM a -- it''s a text';\n"
        ), [])
        self.assertEqual(self.refusals({"worker/migrations/0002_a.sql": TABLES, "worker/migrations/0003_b.sql": TABLES}), [])

    def test_a_migration_on_main_changes_only_with_an_approval_and_still_only_adds(self):
        # The database may have refused it. Then every newer version waits until it is corrected or gone.
        name = "worker/migrations/0001_start.sql"
        for text in (TABLES + "CREATE TABLE b (c TEXT);\n", None):
            self.assertEqual(self.refusals({name: text}), [])
            self.assertIn(name + " (owner-only)", self.reasons({name: text}))
        self.assertEqual(self.refusals({name: TABLES + "DROP TABLE b;\n"}), [(name, 5, "it drops something")])

    def test_a_new_migration_comes_after_those_on_main(self):
        for name in ("0001_again.sql", "0000_first.sql", "2_more.sql", "0002 more.sql"):
            path = "worker/migrations/" + name
            self.assertEqual(self.refusals({path: TABLES}), [(path, 1, "a new migration is called 0002_what_it_adds.sql or higher")])

    def test_no_approval_opens_the_way_for_a_refused_migration(self):
        head = self.after({"worker/migrations/0002_more.sql": "DROP TABLE players;\n"})
        with contextlib.chdir(self.root), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(owner_only.main([self.base, head]), 1)
            self.assertEqual(owner_only.main([self.base, self.after({"worker/migrations/0002_more.sql": TABLES})]), 0)


if __name__ == "__main__":
    unittest.main()
