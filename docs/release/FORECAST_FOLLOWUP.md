# ReDraft forecast validation follow-up

Both research candidates passed their implementation checks. Neither met all published forecast promotion criteria. They remain outside the playable engine. All training uses completed seasons before the forecast origin. The historical outcomes have appeared in previous research.

The historical research suite passed 23 tests after restoring all 30 inputs from the original manifest. The analytics suite passed 61 tests, including checks that changing future outcomes leaves earlier forecasts identical and that the two scoring models use identical control draws. The conditioned and mature QB suites passed three and five tests respectively.

The local 22-step release audit completed with zero source drift. All 21 steps before the statistical release decision passed. The decision returned exit 2 with 40 passes, six failures and seven unsupported checks. The four team-level distribution failures share the same league scoring baseline.

## NFL scoring

Each game has 4,096 paired simulations. The control uses the same draws as the existing score benchmark. Lower scores are better for both metrics. CRPS measures the error of the entire predictive distribution. The Brier score measures the squared error of the probability that either team is shut out.

| Seasons | Games | Total CRPS, control → candidate | Shutout Brier, control → candidate | All criteria |
|---|---:|---:|---:|---|
| 2013–15 | 768 | 7.87445 → 7.79570 | .015708 → .015459 | Pass |
| 2016–17 | 512 | 7.77349 → 7.84386 | .026638 → .026668 | Fail |
| 2018–22 | 1,311 | 7.98344 → 7.94807 | .020259 → .020222 | Pass |
| 2023–25 | 816 | 7.66384 → 7.57917 | .020581 → .020471 | Pass |

The 2016–17 nominal 90% total-score interval covered 88.87% of games, compared with 90.04% under the control. The first two periods both have to pass. The later rows measure one-season rolling forecasts. The four original release checks evaluate a different task, a five-season forecast issued at one date. [Protocol](../../analytics/scoring_environment/PROTOCOL.md) · [Full measurements](../../analytics/scoring_environment/results.json)

## Quarterback participation

The candidate follows age-specific transitions observed for the same player in consecutive seasons. It predicts both recorded snaps and games. Each draft origin uses 8,192 paths. The full assessment includes 98 known-ID quarterbacks at six draft dates. The 2018 production intervals contained 12/16 snap outcomes and 13/16 games outcomes. Candidate intervals contained 15/16 for each. Mean 95% interval width increased from 1,971 to 4,951 snaps and from 63 to 76 games. The proper interval scores improved, accounting for both width and misses.

| Draft origins | QBs | Candidate minus comparator CRPS, snaps (95% interval) | Candidate minus comparator CRPS, games (95% interval) |
|---|---:|---:|---:|
| 2016–17 | 32 | +7.72 (−31.60 to +49.59) | +0.054 (−0.790 to +0.964) |
| 2018–21 | 66 | −44.59 (−90.83 to −3.06) | −0.228 (−0.563 to +0.083) |

Only the later snap result cleared the required upper confidence bound. The early comparator repeats rookie usage because no complete five-year donor history was available at those draft dates. The later comparator uses complete histories available by each origin. The separate 2018 coverage comparison uses the actual production weights. The intervals resample players within cohorts and do not estimate between-era uncertainty. [Protocol](../../analytics/qb_age_transitions/PROTOCOL.md) · [Full measurements and player predictions](../../analytics/qb_age_transitions/results.json)

## Prospective scorecard

Both forecasts were recorded for all 78 games listed from December 13, 2026 through January 10, 2027 in the frozen regular-season schedule. Fits end in 2025. The inputs exclude 2026 scores, injuries and in-season updates. The forecast file stores every total-score count and shutout count before kickoff. Match by game ID, including rescheduled games. A canceled or unidentifiable game keeps the scorecard pending until its disposition is reported. Use an outcome file independently reconciled to the official NFL finals. The scorer checks that each game ID has both scores and withholds aggregate metrics until all 78 are present. The CSV has no game-final status field. These two endpoints give a fresh comparison after the season. They cannot substitute for the fixed historical release criteria.

```sh
python3 analytics/scoring_environment/review.py
python3 analytics/qb_age_transitions/review.py
python3 analytics/scoring_environment/prospective.py score --source /path/to/final/games.csv
```

The saved [prospective forecasts](../../analytics/scoring_environment/prospective-2026.json) are the source of record. To verify generation separately, use the original inputs and run `prospective.py freeze --forecast /tmp/fresh-forecast.json` with a new output path, then compare the files.
