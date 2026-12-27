#!/usr/bin/env python3
"""Show the saved notices as Windows notifications. A notice waits until somebody is signed in, and is shown once."""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from xml.sax.saxutils import escape, quoteattr

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base

APP_ID = "Sudoku"
TEXT_CHARS = 400
SHOW_SECONDS = 60
LINK = re.compile(r"https://github\.com/[\w./#-]+")
# XML 1.0 has no way to write these signs, and one of them in a notice would stop it for ever.
NOT_IN_XML = re.compile(r"[^\t\n\r\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")
SHOW = """$ErrorActionPreference = 'Stop'
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$content = [Windows.Data.Xml.Dom.XmlDocument]::new()
$content.LoadXml($env:SUDOKU_NOTICE)
$notice = [Windows.UI.Notifications.ToastNotification]::new($content)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:SUDOKU_NOTICE_APP).Show($notice)
Start-Sleep -Seconds 1"""


def toast(text: str) -> str:
    title, _, body = NOT_IN_XML.sub("", text).partition("\n")
    # Our own link stands last. One before it can come from the title of a stranger's issue.
    links = LINK.findall(body)
    opening = '<action content="Open" activationType="protocol" arguments=%s/>' % quoteattr(links[-1]) if links else ""
    return (
        '<toast scenario="reminder"><visual><binding template="ToastGeneric"><text>%s</text><text>%s</text></binding></visual>'
        '<actions>%s<action content="Close" activationType="system" arguments="dismiss"/></actions></toast>'
    ) % (escape(title), escape(body[:TEXT_CHARS]), opening)


def register_name() -> None:
    """Windows shows the name of the app that sent a notification only when it knows the app."""
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, r"Software\Classes\AppUserModelId" + "\\" + APP_ID) as key:
        winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, APP_ID)


def show(text: str) -> None:
    register_name()
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", SHOW],
        # The text is data: it reaches PowerShell as a variable, never as a part of the command.
        env={**os.environ, "SUDOKU_NOTICE": toast(text), "SUDOKU_NOTICE_APP": APP_ID},
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=SHOW_SECONDS, check=True,
        creationflags=base.NO_WINDOW,
    )


def saved() -> list[Path]:
    def age(path: Path) -> float:
        try:
            return path.stat().st_mtime
        except OSError:
            return 0.0

    return sorted(base.notices_path().glob("*.json"), key=age)


def show_waiting() -> int:
    failed = 0
    for path in saved():
        try:
            raw = path.read_bytes()
            try:
                text = str(json.loads(raw)["text"])
            except (ValueError, KeyError, TypeError):
                base.log("ERROR: a notice could not be read and is gone: %s" % path.name)
                path.unlink(missing_ok=True)
                continue
            show(text)
            if path.read_bytes() == raw:  # Otherwise a newer notice has taken its place, and has its turn in the next run.
                path.unlink()
        except (OSError, subprocess.SubprocessError) as exc:
            failed += 1
            base.log("ERROR: a notice was not shown: %s" % type(exc).__name__)
    return int(failed > 0)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Show the waiting notices of the Sudoku automation to the signed-in user")
    parser.add_argument("--test", action="store_true", help="show a test notice")
    base.add_places(parser)
    args = parser.parse_args(argv)
    base.use(args.live, args.home, args.work)
    if args.test:
        base.alert("test", "Sudoku notices work\nA notice like this one tells you when the automation needs you. It stays until you close it.")
    return show_waiting()


if __name__ == "__main__":
    raise SystemExit(main())
