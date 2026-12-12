"""Keep the 2027 prospective registration from being edited after the fact."""
import hashlib
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST_SHA256 = "502495b7b4e8b99ad2c7b912b002f087e6890d8e29413d4cbf94644ebda59a60"


class Registration(unittest.TestCase):
    def test_manifest_is_unchanged(self):
        self.assertEqual(hashlib.sha256((HERE / "MANIFEST.sha256").read_bytes()).hexdigest(), MANIFEST_SHA256,
                         "Never edit a registered manifest; register a new protocol instead.")

    def test_protocol_and_verifier_match_the_manifest(self):
        for line in (HERE / "MANIFEST.sha256").read_text().splitlines():
            expected, path = line.split("  ", 1)
            if path.startswith("analytics/prospective_2027/"):
                actual = hashlib.sha256((HERE.parents[1] / path).read_bytes()).hexdigest()
                self.assertEqual(actual, expected, path)

    def test_freeze_deadline_and_endpoints_are_stated(self):
        text = (HERE / "PROTOCOL.md").read_text()
        for phrase in ("2027-04-29T00:00:00Z", "2027–2031", "upper bound below zero", "at least 90 %", "seed `2027042900`"):
            self.assertIn(phrase, text)


if __name__ == "__main__":
    unittest.main()
