"""Tests of the notices. No notification is shown and no registry is touched."""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import xml.etree.ElementTree as ElementTree
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import notices


class NoticeTests(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        for name in ("ROOT", "HOME", "WORK"):
            self.enterContext(patch.object(base, name, self.home))

    def waiting(self):
        return [json.loads(path.read_text(encoding="utf-8"))["text"] for path in base.notices_path().glob("*")]

    def save(self, *texts):
        for age, text in enumerate(reversed(texts)):
            base.alert(text, text)
            path = next(path for path in base.notices_path().glob("*.json") if json.loads(path.read_text(encoding="utf-8"))["text"] == text)
            os.utime(path, (time.time() - age * 60,) * 2)

    def test_a_notice_waits_until_it_is_shown_and_is_shown_once(self):
        self.save("First\nbody", "Second\nbody", "Third")
        self.assertEqual(len(self.waiting()), 3)
        with patch.object(notices, "show") as show:
            self.assertEqual((notices.main([]), notices.main([])), (0, 0))
        self.assertEqual([call.args[0] for call in show.call_args_list], ["First\nbody", "Second\nbody", "Third"])
        self.assertEqual(self.waiting(), [])

    def test_the_newest_text_of_a_waiting_notice_wins(self):
        for text in ("old", "new"):
            base.alert("same", text)
        self.assertEqual(self.waiting(), ["new"])

    def test_a_newer_notice_that_arrives_while_the_old_one_is_shown_has_its_turn(self):
        base.alert("same", "old")
        with patch.object(notices, "show", side_effect=lambda text: base.alert("same", "new") if text == "old" else None) as show:
            notices.main([])
            self.assertEqual(self.waiting(), ["new"])
            notices.main([])
        self.assertEqual(([call.args[0] for call in show.call_args_list], self.waiting()), (["old", "new"], []))

    def test_a_notice_that_cannot_be_shown_stays_and_does_not_block_others(self):
        self.save("First", "Second")
        with patch.object(notices, "show", side_effect=[subprocess.TimeoutExpired("powershell", 60), None]):
            self.assertEqual(notices.main([]), 1)
        self.assertEqual(self.waiting(), ["First"])

    def test_a_broken_file_is_thrown_away(self):
        self.save("Good")
        (base.notices_path() / "broken.json").write_text("{", encoding="utf-8")
        with patch.object(notices, "show") as show:
            self.assertEqual(notices.main([]), 0)
        show.assert_called_once_with("Good")
        self.assertEqual(list(base.notices_path().glob("*.json")), [])

    def test_the_text_is_data_and_a_github_link_can_be_opened(self):
        body = "</text><script> & \"quotes\" https://github.com/stranger/trap\n" + "x" * 1000 + "\nhttps://github.com/owner/repo/issues/7"
        root = ElementTree.fromstring(notices.toast("Issue #7 <needs> you\n" + body))
        title, text = (node.text for node in root.iter("text"))
        self.assertEqual((title, text), ("Issue #7 <needs> you", body[:notices.TEXT_CHARS]))
        self.assertEqual(root.get("scenario"), "reminder")
        self.assertEqual([a.get("arguments") for a in root.iter("action")], ["https://github.com/owner/repo/issues/7", "dismiss"])
        other = ElementTree.fromstring(notices.toast("Title\nhttps://example.org/x"))
        self.assertEqual([a.get("arguments") for a in other.iter("action")], ["dismiss"])

    def test_signs_that_windows_refuses_do_not_hold_a_notice_back(self):
        root = ElementTree.fromstring(notices.toast("Red\n\x1b[31mAssertionError\x1b[0m \x00\x07\ufffe 数独 스도쿠 \U0001f916"))
        self.assertEqual([node.text for node in root.iter("text")], ["Red", "[31mAssertionError[0m  数独 스도쿠 \U0001f916"])

    @unittest.skipUnless(sys.platform == "win32", "needs Windows")
    def test_the_text_reaches_powershell_through_the_environment_only(self):
        with patch.object(notices, "register_name") as name, patch.object(notices.subprocess, "run") as run:
            notices.show("Title\n$(whoami)")
        name.assert_called_once_with()
        self.assertNotIn("whoami", " ".join(run.call_args.args[0]))
        self.assertIn("$(whoami)", run.call_args.kwargs["env"]["SUDOKU_NOTICE"])
        self.assertEqual(run.call_args.kwargs["env"]["SUDOKU_NOTICE_APP"], "Sudoku")
        self.assertEqual(run.call_args.kwargs["env"].get("PATH"), os.environ.get("PATH"))


if __name__ == "__main__":
    unittest.main()
