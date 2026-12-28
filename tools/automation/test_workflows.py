import os
import re
import shutil
import subprocess
import sys
import textwrap
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_sync as base
import issues

ROOT = Path(__file__).resolve().parents[2]
CI = (ROOT / ".github/workflows" / issues.CI_WORKFLOW).read_text(encoding="utf-8")
APPROVAL = (ROOT / issues.APPROVAL_WORKFLOW).read_text(encoding="utf-8")
# On Windows "bash" alone can be the one of the Linux subsystem, which may hold no Linux. Git brings its own.
PLACES = [folder / "bin" / "bash.exe" for folder in Path(base.GIT).parents] if sys.platform == "win32" else [Path(shutil.which("bash") or "bash")]
BASH = str(next(path for path in PLACES if path.is_file()))


def jobs(workflow):
    return dict(re.findall(r"^  ([\w-]+):\n((?:    .*\n|\n)+)", workflow.partition("\njobs:\n")[2] + "\n", re.M))


def passes(job, **values):
    """Whether the last step of this job ends well with these values in its environment."""
    line = re.search(r"^        run: (?!\|)(.+)\n", job, re.M)
    script = line[1] if line else textwrap.dedent(re.search(r"^        run: \|\n((?:          .*\n)+)", job, re.M)[1])
    env = {**os.environ, **values}
    return subprocess.run([BASH, "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", script], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


class WorkflowTests(unittest.TestCase):
    def test_the_tools_and_the_workflows_use_the_same_names(self):
        self.assertIn("branches: [%s, %s]" % (base.MAIN_BRANCH, base.LIVE_BRANCH), CI)
        self.assertIn("branches: [%s]" % base.LIVE_BRANCH, APPROVAL)
        self.assertIn(base.CHECK_NAME, jobs(CI))
        self.assertIn("    environment: %s\n" % base.APPROVAL_NAME, jobs(APPROVAL)["hold"])
        self.assertIn(base.APPROVAL_NAME, jobs(APPROVAL))
        self.assertIn("tools/automation/issues.py approve $NUMBER", APPROVAL)

    def test_the_last_job_waits_for_every_other_one(self):
        last = jobs(CI)[base.CHECK_NAME]
        needs = re.search(r"needs: \[(.+)\]", last)[1].split(", ")
        self.assertEqual(sorted(needs), sorted(set(jobs(CI)) - {base.CHECK_NAME}))
        self.assertIn("    if: always()\n", last)
        self.assertIn("RESULTS: ${{ join(needs.*.result, ' ') }}\n", last)

    def test_the_tools_are_tested_where_the_workstation_tests_them(self):
        # The guard of the go-live tool runs the tests in a release folder on Windows. What fails only there would stop every new version.
        self.assertRegex(jobs(CI)["automation"], r"runs-on: windows-latest\n(?s:.*)run_tests\.py --in-release ")

    def test_only_success_everywhere_passes(self):
        last = jobs(CI)[base.CHECK_NAME]
        self.assertTrue(passes(last, RESULTS="success success success"))
        for results in ("success failure success", "success skipped", "cancelled success", ""):
            self.assertFalse(passes(last, RESULTS=results), results)

    def test_an_approval_is_needed_when_something_was_held(self):
        last = jobs(APPROVAL)[base.APPROVAL_NAME]
        self.assertIn("    if: always()\n", last)
        for event, inspected, hold, approved, expected in (
            ("pull_request", "success", "false", "skipped", True),
            ("pull_request", "success", "true", "success", True),
            ("pull_request", "success", "true", "failure", False),
            ("pull_request", "success", "true", "cancelled", False),
            ("pull_request", "success", "true", "skipped", False),
            ("pull_request", "failure", "false", "skipped", False),
            ("pull_request", "cancelled", "", "skipped", False),
            ("push", "skipped", "", "skipped", True),
        ):
            with self.subTest(event=event, inspected=inspected, hold=hold, approved=approved):
                self.assertEqual(passes(last, EVENT=event, INSPECTED=inspected, HOLD=hold, APPROVED=approved), expected)

    def test_a_new_commit_ends_the_old_run_but_never_one_of_main_or_live(self):
        self.assertIn("group: ci-${{ github.event.pull_request.number || github.run_id }}\n", CI)
        self.assertIn("group: owner-approval-${{ github.event.pull_request.number || github.sha }}\n", APPROVAL)
        for workflow in (CI, APPROVAL):
            self.assertIn("  cancel-in-progress: true\n", workflow)

    def test_one_commit_gets_one_run_for_its_approval(self):
        # Marking a draft as ready brings no new commit. A run for it cancelled the one that waited, and the merge was blocked for good.
        self.assertIn("    types: [opened, synchronize, reopened]\n", APPROVAL)

    def test_the_rules_for_an_approval_come_from_main(self):
        inspect = jobs(APPROVAL)["inspect"]
        self.assertLess(inspect.index("ref: main\n"), inspect.index("owner_only.py"))
        self.assertNotIn("pull_request_target", APPROVAL + CI)

    def test_actions_are_pinned_and_get_no_rights_and_no_secrets(self):
        for path in (ROOT / ".github/workflows").glob("*.yml"):
            workflow = path.read_text(encoding="utf-8")
            for action in re.findall(r"uses: (\S+)", workflow):
                self.assertRegex(action, r"^[\w-]+/[\w-]+@[0-9a-f]{40}$")
            self.assertNotIn("secrets.", workflow)
            self.assertEqual(workflow.count("uses: actions/checkout@"), workflow.count("persist-credentials: false"))
        self.assertIn("permissions:\n  contents: read\n\n", CI)
        self.assertNotRegex(CI, r": write\b")
        self.assertIn("permissions: {}\n", APPROVAL)


if __name__ == "__main__":
    unittest.main()
