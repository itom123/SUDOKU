import contextlib
import io
import os
import re
import subprocess
import sys
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_repo
from test_owner_only import TABLES, Repository

# Put together here, because the check reads this file too.
MAIL = "someone" + "@" + "somewhere.org"
ADDRESS = "100.67.1" + ".2"
FOLDER = "E:" + "/Documents/Sudoku"
TOKEN = "gh" + "p_" + "a1" * 18
PNG = b"\x89PNG\r\n\x1a\n"
BOARD = "75.9.6.82..31.56....1...4....6.9.3...3.....7.8..4.3..54.......9....7....325...746"


def reasons(text, path="docs/a.md"):
    return [reason for _, reason in check_repo.file_problems(path, text.encode())]


class FileTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(check_repo.base, "secret_env_values", return_value=[("MADE_UP_KEY", b"made-up-value-of-a-key")]))
        self.enterContext(patch.object(check_repo.base, "private_names", return_value=[re.compile("swallowtail", re.I)]))

    def test_private_data_is_found_with_its_line(self):
        for text, reason in (
            ("write to %s." % MAIL, "e-mail address"),
            ("ssh to %s." % ADDRESS, "IP address"),
            ("see %s" % FOLDER, "path of a computer"),
            ("see %s" % FOLDER.replace("/", "\\\\"), "path of a computer"),
            ("see D:" + "\\data\\x", "path of a computer"),
            ("see /c/Us" + "ers/ada/x", "path of a computer"),
            ("https://other" + ".a-v-a-n-t-g-a-r-d-e.com/", "host that is not public"),
            ("ping desk.tail1234" + ".ts.net", "host that is not public"),
            ("key = made-up-value-of-a-key", "the value of a secret"),
            ("the project SwallowtailSync", "private name"),
            ("log in to desk7", "private name"),
        ):
            with self.subTest(reason=reason, text=text[:12]):
                self.assertEqual(check_repo.file_problems("docs/a.md", ("one\r\ntwo\r\n%s\r\n" % text).encode(), [re.compile("desk7")]), [(3, reason)])

    def test_what_only_looks_like_private_data_is_left_alone(self):
        for text in (
            "ada@example.org, noreply@github.com, 1+itom123@users.noreply.github.com, git@github.com:itom123/SUDOKU.git, logo@2x.png, noto-sans-kr@6.0.0",
            "127.0.0.1:8788, 0.0.0.0, 203.0.113.7, version 1.2.3, rows[0::2], a::before, 12:30:45",
            '{"givens":"%s","rating":1.5}' % BOARD, '["%s","%s"]' % (BOARD, BOARD),
            "toContainText(/\\d:\\d\\d/), https://sudoku.a-v-a-n-t-g-a-r-d-e.com/, https://library.a-v-a-n-t-g-a-r-d-e.com/waitlist",
            "C:\\Program Files\\Git\\cmd\\git.exe", "the site key 0x4AAAAAAG6-qNz8Qh34-9zc", "swallow, desk78", "password: 'too short 1'",
        ):
            with self.subTest(text=text[:30]):
                self.assertEqual(reasons(text), [])

    def test_keys_are_found(self):
        for text in (
            TOKEN, "cf" + "ut_" + "Ab1-" * 12, "CLOUDFLARE_API_" + "TOKEN=" + "Ab1_" * 10, "X-Auth-" + "Key: " + "0a1b" * 9, "0x4" + "AbC-" * 8,
            "const " + "password = 'x1y2" + "z3w4" * 5 + "'",
        ):
            with self.subTest(text=text[:8]):
                self.assertEqual(len(reasons(text)), 1)

    def test_invented_accounts_may_have_a_password_only_in_tests(self):
        text = "{ username: 'ada', " + "password: 'analytical-engine-1843' }"
        for path, found in (("worker/test/world.ts", 0), ("tests/a.ts", 0), ("e2e/serve.ts", 0), ("tools/automation/test_x.py", 0), ("worker/src/app.ts", 1)):
            self.assertEqual(len(reasons(text, path)), found, path)

    def test_a_secret_over_two_lines_is_not_missed(self):
        with patch.object(check_repo.base, "private_data", side_effect=lambda text: ["odd"] if "a\nb" in text else []):
            self.assertEqual(check_repo.file_problems("docs/a.md", b"x\na\nb\n"), [(1, "odd, over two lines")])

    def test_files_that_stay_on_the_pc_are_refused_by_name(self):
        for path in (
            "scratch/a.md", "node_modules/a/b.js", "dist/index.html", ".wrangler/state/a", ".dev.vars", ".env", ".env.local", "a.log", "a.sqlite", "a.db", "a.zip",
            "copy.sql", "docs/research/09-ag-identity.md", "docs/design/field-home.png", "docs/design/field/app.js",
        ):
            self.assertEqual(len(reasons("x", path)), 1, path)
        for path in ("src/data/boards.ts", "daily/2027/2027-01-01.json", "src/env.d.ts", "worker/src/env.ts", "docs/design/ring-home.png", "worker/migrations/0001_start.sql"):
            self.assertEqual(reasons("x", path), [], path)

    def test_large_files_and_closed_files_are_refused(self):
        limit = check_repo.MAX_FILE_BYTES
        self.assertEqual(check_repo.file_problems("a.json", b"1" * limit), [])
        self.assertEqual(check_repo.file_problems("a.json", b"1" * (limit + 1)), [(1, "larger than 2 MB")])
        self.assertEqual(len(check_repo.file_problems("a.bin", b"\0\1\2")), 1)

    def test_a_picture_may_not_carry_notes(self):
        def png(*kinds):
            return PNG + b"".join(len(data).to_bytes(4, "big") + kind + data + b"\0\0\0\0" for kind, data in kinds)
        plain = ((b"IHDR", b"\0" * 13), (b"IDAT", b"..tEXt.."), (b"IEND", b""))
        self.assertEqual(check_repo.file_problems("a.png", png(*plain)), [])
        for kind in (b"tEXt", b"iTXt", b"zTXt", b"eXIf"):
            self.assertEqual(check_repo.file_problems("a.png", png(plain[0], (kind, b"Author\0ada"), *plain[1:])), [(1, "notes inside the picture")])
        self.assertEqual(check_repo.file_problems("a.jpg", b"\xff\xd8\xff\xe1\0\x20Exif\0\0" + b"\0" * 20), [(1, "notes inside the picture")])

    def test_a_migration_that_takes_something_away_is_refused(self):
        self.assertEqual(reasons("CREATE TABLE a (b);\nDROP TABLE b;\n", "worker/migrations/0003_x.sql"), ["it drops something; migrations only add"])
        self.assertEqual(reasons("DROP TABLE b;\n", "docs/a.md"), [])


class CheckoutTests(Repository):
    def setUp(self):
        super().setUp()
        self.home = self.root / ".git" / "home"
        self.home.mkdir()
        for name in ("ROOT", "HOME", "WORK"):
            self.enterContext(patch.object(check_repo.base, name, self.root))
        self.enterContext(patch.object(check_repo, "local_names", return_value=[]))
        self.enterContext(patch.object(check_repo.base, "secret_env_values", return_value=[]))
        self.enterContext(patch.dict(os.environ, {**self.env, check_repo.base.HOME_VARIABLE: str(self.home)}))

    def check(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as said:
            code = check_repo.main(["--root", str(self.root), *map(str, args)])
        self.said = said.getvalue()
        lines = self.said.splitlines()
        self.assertEqual(code, int(any(re.search(r":\d+: ", line) for line in lines)))
        return [line for line in lines if re.search(r":\d+: ", line)]

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text if isinstance(text, bytes) else text.encode())

    def test_it_reads_what_git_would_add_and_nothing_else(self):
        self.write(".gitignore", "secret.txt\n")
        self.write("secret.txt", MAIL)
        self.assertEqual(self.check(), [])
        self.write("new/file.txt", "x\n" + MAIL)
        self.write("new/large.txt", "x" * (check_repo.MAX_FILE_BYTES + 1000))
        self.assertEqual(self.check(), ["new/file.txt:2: e-mail address", "new/large.txt:1: larger than 2 MB"])
        self.assertEqual(self.check("--tree", "HEAD"), [])

    def test_a_file_that_git_ignores_is_refused_when_somebody_adds_it_all_the_same(self):
        self.write(".gitignore", "notes/\n")
        self.write("notes/a.md", "x")
        self.g("add", "-f", "notes/a.md")
        self.assertEqual(self.check(), ["notes/a.md:1: left out by .gitignore"])

    def test_two_names_that_are_one_on_windows_are_refused(self):
        self.assertEqual(check_repo.twins(["src/App.vue", "src/app.ts", "src/app.vue"]), [("src/app.vue", 1, "the same name as src/App.vue on Windows")])
        blob = self.g("hash-object", "-w", "--stdin")
        self.g("update-index", "--add", "--cacheinfo", "100644,%s,a/One.ts" % blob, "--cacheinfo", "100644,%s,a/one.ts" % blob)
        self.g("commit", "-q", "-m", "twins")
        self.assertEqual(self.check("--tree", "HEAD"), ["a/one.ts:1: the same name as a/One.ts on Windows"])

    def test_a_repository_inside_this_one_is_refused(self):
        subprocess.run(["git", "init", "-q", str(self.root / "inner")], env=self.env, check=True)
        self.write("inner/a.txt", "x")
        self.assertEqual(self.check(), ["inner/:1: a link, or another repository"])

    def test_the_words_come_from_a_list_that_is_not_in_the_repository(self):
        self.write("a.md", "one\nSwallowtail\n")
        self.write("notes/swallowtail.md", "x")
        self.assertEqual(self.check(), [])
        self.assertIn("nobody looks for private words", self.said)
        (self.home / "private-words.txt").write_text("# people\nswallowtail\n", encoding="utf-8")
        self.assertEqual(self.check(), ["a.md:2: private name", "notes/swallowtail.md:1: private name in its name"])
        self.assertNotIn("remark", self.said)

    def test_a_name_is_as_public_as_what_is_in_the_file(self):
        names = [re.compile("swallowtail", re.I)]
        for path, found in (
            ("docs/letter to %s.md" % MAIL, ["e-mail address in its name"]), ("docs/backup of %s/a.md" % ADDRESS, ["IP address in its name"]),
            ("docs/Swallowtail/plan.md", ["private name in its name"]), ("src/ui/icon@2x.png", []), ("docs/research/10-fact-check.md", []),
        ):
            self.assertEqual([reason for _, _, reason in check_repo.name_problems(["a.md", path], names)], found, path)

    def test_a_worktree_uses_the_list_beside_the_live_folder(self):
        tree = self.root / ".git" / "elsewhere" / "tree"
        self.g("worktree", "add", "-q", "--detach", str(tree))
        self.assertEqual(check_repo.live_folder(tree).resolve(), self.root.resolve())
        self.assertEqual(check_repo.live_folder(self.root).resolve(), self.root.resolve())

    def test_a_worktree_is_checked_itself_and_not_the_live_folder(self):
        tree = self.root / ".git" / "elsewhere" / "tree"
        self.g("worktree", "add", "-q", "-b", "change", str(tree))
        (tree / "note.md").write_text("see " + FOLDER, encoding="utf-8")
        with patch.object(check_repo, "__file__", str(tree / "tools" / "automation" / "check_repo.py")), contextlib.redirect_stdout(io.StringIO()) as said:
            self.assertEqual(check_repo.main([]), 1)
            subprocess.run(["git", "add", "note.md"], cwd=tree, env=self.env, check=True)
            subprocess.run(["git", "commit", "-q", "-m", "note"], cwd=tree, env=self.env, check=True)
            self.assertEqual(check_repo.main(["--range", "main", "HEAD"]), 1)
        self.assertEqual(said.getvalue().count("note.md:1: path of a computer"), 2)
        self.assertEqual(self.check(), [])

    def test_a_copy_that_lies_in_no_checkout_reads_the_live_folder(self):
        with patch.object(check_repo, "__file__", str(self.home / "tools" / "automation" / "check_repo.py")):
            self.assertEqual(check_repo.own_checkout(), self.root)

    def test_a_branch_is_checked_with_every_version_of_its_files(self):
        self.commit({"a.md": "x\n" + MAIL, "b.md": "fine"})
        head = self.commit({"a.md": "x\n"})
        self.assertEqual(self.check("--tree", head), [])
        found = self.check("--range", self.base, head)
        self.assertIn("a.md:2: e-mail address", found)
        self.assertFalse([line for line in found if line.startswith("b.md") or MAIL in line])

    def test_messages_and_addresses_of_commits_are_public_too(self):
        def commit(message, mail):
            self.g("commit", "-q", "--allow-empty", "-m", message, "--author", "Ada <%s>" % mail)
            return self.g("rev-parse", "HEAD")
        noreply = "1+itom123@users.noreply.github.com"
        with patch.dict(self.env, {"GIT_COMMITTER_EMAIL": noreply}):
            start = self.g("rev-parse", "HEAD")
            good = commit("Fix it\n\nCo-Authored-By: Claude <noreply@anthropic.com>", noreply)
            self.assertEqual(self.check("--range", start, good), [])
            good = commit("Fix it", "41898282+github-actions[bot]@users.noreply.github.com")
            self.assertEqual(self.check("--range", start, good), [])
            bad = commit("Fix it", MAIL)
            self.assertEqual(self.check("--range", good, bad), [
                "commit %s:1: e-mail address of its author; use the noreply address of the GitHub account" % bad[:7]])
            said = commit("Fix it\n\nat %s" % ADDRESS, noreply)
            self.assertEqual(self.check("--range", bad, said), ["commit %s:3: IP address" % said[:7]])
        with patch.dict(self.env, {"GIT_COMMITTER_EMAIL": "noreply@github.com"}):
            merged = commit("Merged on GitHub", MAIL)
            self.assertEqual(self.check("--range", said, merged), [])

    def test_a_branch_with_a_migration_that_takes_something_away_is_refused(self):
        start = self.g("rev-parse", "HEAD")
        for name, files, words in (
            ("a new one", {"worker/migrations/0002_more.sql": "DROP TABLE players;\n"}, "worker/migrations/0002_more.sql:1: it drops something; migrations only add"),
            ("one of main", {"worker/migrations/0001_start.sql": "UPDATE players SET id = 1;\n"}, "worker/migrations/0001_start.sql:1: it changes rows that are there"),
            ("a number that is taken", {"worker/migrations/0001_more.sql": TABLES}, "worker/migrations/0001_more.sql:1: a new migration is called 0002_what_it_adds.sql or higher"),
        ):
            with self.subTest(name):
                self.g("checkout", "-q", "--detach", start)
                self.assertTrue([line for line in self.check("--range", start, self.commit(files)) if line.startswith(words)])

    def test_a_daily_board_that_is_live_never_changes(self):
        start = self.commit({"daily/2027/2027-01-%02d.json" % day: "{}" for day in (4, 5, 6, 7)})
        head = self.commit({"daily/2027/2027-01-04.json": None, "daily/2027/2027-01-05.json": "{1}", "daily/2027/2027-01-06.json": "{1}", "daily/2027/2027-01-07.json": "{1}"})
        found = check_repo.changed_days(self.root, start, head, date(2027, 1, 5))
        self.assertEqual([path[-7:-5] for path, _, _ in found], ["04", "05", "06"])
        self.assertEqual(check_repo.changed_days(self.root, self.base, start, date(2027, 1, 5)), [])
        for hour, live in ((9, ["04", "05"]), (11, ["04", "05", "06"])):
            with patch.object(check_repo, "datetime", wraps=datetime) as clock:
                clock.now.side_effect = lambda zone: datetime(2027, 1, 5, hour, tzinfo=zone)
                self.assertEqual([path[-7:-5] for path, _, _ in check_repo.changed_days(self.root, start, head)], live)


    def test_git_ignores_what_the_check_refuses_by_name(self):
        self.write(".gitignore", (Path(__file__).resolve().parents[2] / ".gitignore").read_bytes())
        names = [
            "scratch/a.md", "node_modules/a/b.js", "dist/index.html", ".wrangler/a", "test-results/a.png", ".dev.vars", ".env", ".env.local", "a.log", "a.db", "a.sqlite",
            "a.zip", ".claude/settings.local.json", ".claude/worktrees/a/b", "docs/research/09-ag-identity.md", "docs/design/field-home.png", "docs/design/field/app.js", "tools/_x.mjs",
            ".automation-pause", ".idea/workspace.xml", ".vscode/settings.json", "a.har", "a.pem", "a.key",
        ]
        self.assertEqual([name for name in names if not check_repo.base.forbidden_reason(name)], [])
        self.assertEqual(check_repo.left_out(self.root, names), names)
        open_names = ["src/main.ts", "src/data/boards.ts", "docs/design/ring-home.png", "daily/2027/2027-01-01.json", ".claude/launch.json", "worker/src/env.ts"]
        self.assertEqual(check_repo.left_out(self.root, open_names), [])


if __name__ == "__main__":
    unittest.main()
