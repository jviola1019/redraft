"""Guards for the 78 prospective scoring forecasts frozen before kickoff.

The forecast file is the source of record. These tests pin its bytes and check that the
scorer withholds aggregate metrics until every listed game has a final score. Outcome rows
below are unit-test fixtures only; they never enter a data path.
"""
import hashlib
import json
import sys
import unittest
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "scoring_environment"))
import prospective  # noqa: E402

FROZEN = HERE / "scoring_environment" / "prospective-2026.json"
PINNED_SHA256 = "a48fad0772b958975375deb98901d562db9a6e831a804f6e007dd0f9d2cada3d"


class FrozenProspectiveForecasts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = FROZEN.read_bytes()
        cls.frozen = json.loads(cls.raw)

    def test_bytes_are_pinned(self):
        self.assertEqual(hashlib.sha256(self.raw).hexdigest(), PINNED_SHA256,
                         "The frozen forecast file changed. Never regenerate it in place; freeze to a new path and compare.")

    def test_78_complete_pre_kickoff_forecasts(self):
        rows = self.frozen["forecasts"]
        self.assertEqual(len(rows), 78)
        self.assertEqual(len({r["id"] for r in rows}), 78)
        self.assertEqual(self.frozen["fitThrough"], 2025)
        self.assertEqual(self.frozen["firstDate"], "2026-12-13")
        for r in rows:
            self.assertTrue("2026-12-13" <= r["date"] <= "2027-01-10", r["id"])
            for method in ("control", "candidate"):
                self.assertEqual(sum(r[method]["totalCounts"]), self.frozen["draws"], r["id"])
                self.assertTrue(0 <= r[method]["shutoutCount"] <= self.frozen["draws"])

    def _outcomes(self, n):
        rows = [dict(game_id=r["id"], game_type="REG", season=2026, home_score=24, away_score=17)
                for r in self.frozen["forecasts"][:n]]
        return pd.DataFrame(rows, columns=["game_id", "game_type", "season", "home_score", "away_score"])

    def test_metrics_withheld_until_every_game_is_final(self):
        partial = prospective.assess(self.frozen, self._outcomes(77))
        self.assertEqual(partial["status"], "pending")
        self.assertEqual(len(partial["pending"]), 1)
        self.assertNotIn("metrics", partial)
        complete = prospective.assess(self.frozen, self._outcomes(78))
        self.assertEqual(complete["status"], "complete")
        self.assertEqual(set(complete["metrics"]), {"control", "candidate"})

    def test_missing_score_and_duplicates_are_not_scored(self):
        outcomes = self._outcomes(78)
        outcomes.loc[0, "home_score"] = float("nan")
        self.assertEqual(prospective.assess(self.frozen, outcomes)["status"], "pending")
        with self.assertRaises(ValueError):
            prospective.assess(self.frozen, pd.concat([self._outcomes(78), self._outcomes(1)]))


if __name__ == "__main__":
    unittest.main()
