"""Regression tests for the paired models and their pre-draft information boundary."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import pandas as pd
import score_marginal as bench
from scoring_environment import review as scoring
from qb_age_transitions import review as qb
from scoring_environment import prospective


class RetrospectiveTests(unittest.TestCase):
    def test_scoring_control_reproduces_and_future_scores_cannot_change_prediction(self):
        rows = [{"game_type": "REG", "season": y, "home_team": "ABCD"[w % 4],
                 "away_team": "ABCD"[(w + 1 + w % 3) % 4],
                 "home_score": (y*3 + w*7) % 41, "away_score": (y + w*9) % 37}
                for y in range(1999, 2017) for w in range(32)]
        forecasts = []
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "games.csv"
            for poison in (False, True):
                frame = pd.DataFrame(rows)
                if poison:
                    frame.loc[frame.season >= 2015, ["home_score","away_score"]] = 300
                frame.to_csv(path, index=False)
                games = scoring.prepare(path)
                law, cal = bench.fit(games, 2015)
                params = scoring.fit_environment(games, 2015, law)
                schedule = games.loc[games.season == 2015]
                candidate = list(scoring.generator(params)(schedule, 2015, law, cal, 128))
                baseline = list(bench.draw(schedule, 2015, law, cal, 128))
                for control, paired in zip(baseline,candidate):
                    np.testing.assert_array_equal(control[4], paired[4])
                    self.assertTrue(np.all(np.asarray(paired[5]) >= 0))
                    self.assertFalse(np.any(np.asarray(paired[5]) == 1))
                forecasts.append(np.array([r[5] for r in candidate]))
        np.testing.assert_array_equal(*forecasts)

    def test_qb_transitions_follow_observed_pairs_and_ignore_future_rows(self):
        panel = pd.DataFrame([dict(pfrId=f"Q{c}_{n}",cohort=c,year=c+age,age=age,
                                   snaps=(age+1)*n*22,games=(age+1)*n)
            for c in range(2008,2018) for n in range(3) for age in range(5)])
        draws, sizes = qb.paths(panel, 2016)
        self.assertTrue(all(n > 0 for n in sizes))
        self.assertTrue(np.all(draws[:, :, 0] == 22 * draws[:, :, 1]))
        panel.loc[panel.year >= 2016, ["snaps","games"]] = 999
        repeated, _ = qb.paths(panel, 2016)
        np.testing.assert_array_equal(draws, repeated)

    def test_frozen_score_matches_empirical_crps_and_requires_complete_outcomes(self):
        arm = dict(totalCounts=[1,0,2,1], shutoutCount=1)
        frozen = dict(draws=4,forecasts=[dict(id="fixture",control=arm,candidate=arm)])
        frame = pd.DataFrame([dict(season=2026,game_type="REG",game_id="fixture",home_score=2,away_score=0)])
        result = prospective.assess(frozen, frame)
        self.assertEqual(result["status"], "complete")
        self.assertEqual(result["metrics"]["control"]["totalCrps"], scoring.scores.crps([0,2,2,3],2))
        self.assertEqual(result["metrics"]["candidate"]["shutoutBrier"], .75**2)
        frame["away_score"] = np.nan
        pending = prospective.assess(frozen, frame)
        self.assertEqual(pending["pending"], ["fixture"])
        self.assertNotIn("metrics", pending)
