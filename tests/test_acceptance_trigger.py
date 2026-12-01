"""Keep the main-push synthetic build and product gate distinct."""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class AcceptanceTriggerTests(unittest.TestCase):
    def test_main_push_build_is_explicitly_synthetic(self) -> None:
        workflow = (ROOT / ".github/workflows/console-build.yml").read_text()
        self.assertIn("on:\n  push:\n    branches: [main,", workflow)
        self.assertIn("name: console-build / synthetic bundle", workflow)
        self.assertIn("node ui/build.mjs", workflow)

    def test_product_acceptance_still_fails_closed(self) -> None:
        result = subprocess.run(
            [sys.executable, str(ROOT / "tools/acceptance_gate.py"), "console-build"],
            capture_output=True,
            text=True,
            check=False,
            timeout=10,
        )
        self.assertEqual(result.returncode, 78)
        self.assertEqual(json.loads(result.stdout)["status"], "blocked")


if __name__ == "__main__":
    unittest.main()
