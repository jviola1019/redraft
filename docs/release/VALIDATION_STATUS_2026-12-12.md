# Model validation status — December 12, 2026

## What was rerun here

| Step | Result | Notes |
|---|---|---|
| `python3 analytics/forecast_audit.py` | Exit 0 | Metrics reproduce to the last floating-point digit or two (e.g. mean CRPS 786.8365398637874 → …873) on a different NumPy/BLAS build. The committed artifacts were left unchanged. |
| `python3 analytics/statistical_gates.py` | Exit 2: **40 pass, 6 fail, 7 unsupported, 0 stale** | Same ledger as the previous verified commit. The UI work changed no simulation dependency (`simulation_fresh_*` pass). |
| Analytics unit tests (`unittest discover -s analytics`) | 52 pass; **9 entries error** (one is a whole module that cannot import) | All 9 need the private research inputs (`data/raw/combine.csv`, `data/raw/games.csv`) from the dated ZIP. That ZIP is not in this workspace. This is missing evidence, not a failure. CI runs the subset that needs no raw files. |
| `scoring_environment/review.py`, `qb_age_transitions/review.py` | Not run (same missing inputs) | Prior results stand as recorded in [FORECAST_FOLLOWUP.md](FORECAST_FOLLOWUP.md). |
| 78 prospective forecasts | Unchanged; now byte-pinned | SHA-256 `a48fad07…cada3d`, guarded by `analytics/test_prospective_freeze.py` (in CI). The scorer withholds metrics until all 78 games are final. |

## Reading the two latest candidates

- **QB age transitions.** The candidate covered 15/16 (2018 cohort) on both snaps and games, which would clear the 90 % coverage gate. It failed the broader promotion rule. That rule needs the paired CRPS 95 % upper bound below zero in both origin windows. In 2016–17 the bound was +49.59 snaps (difference +7.72). In 2018–21 it was −3.06, a pass for snaps. The games bound included zero in both windows (+0.964, +0.083). Intervals were about 2.5× wider (1,971 → 4,951 snaps). The thresholds are fixed. Wider intervals that cover more outcomes do not on their own justify promotion.
- **Scoring environment.** It passed 2013–15 but failed the required 2016–17 window. Total CRPS was 7.773 for the control and 7.844 for the candidate. Total-score 90 % interval coverage was 90.04 % vs 88.87 %. Both early windows must pass, so the runtime control stays.

## No new model was run

I looked for a materially different, evaluable hypothesis and did not find one that the available records can test:

- **More QB donor cohorts.** The 2012 snap release has zero data rows. 2013 remains the only complete five-season cohort before the strict 2018 cutoff ([qb_2012_extension_REPORT.md](../../analytics/qb_2012_extension_REPORT.md)).
- **Passing volume (1999–2013).** This target was already studied ([qb_attempts](../../analytics/qb_attempts/README.md)). Attempts are a different target from snaps and games and cannot be substituted into the snap gates ([feasibility review](../../analytics/qb_legacy_source_feasibility_REPORT.md)).
- **Another scoring variant.** Tuning toward the failed 2016–17 window would select on an evaluation window that has already been seen. That would make any result post hoc.

If someone proposes one, it must state its mechanism, comparator, cutoff and promotion rule in a protocol file committed before its first comparison. That follows the convention of the existing `PROTOCOL.md` files and `protocol.sha256`.

## Exact observations that would unblock each gate

| Gate(s) | Status | Observation needed | Earliest availability |
|---|---|---|---|
| `coverage95_QB_snaps`, `coverage95_QB_games` | fail (12/16, 13/16) | A model meeting the fixed rule in **both** windows. 2016–17 is weak because no complete pre-origin donor histories exist. It needs a second complete five-season QB snap cohort ending before the origin: verified player-season scrimmage snaps for QBs drafted before 2012 from an independent source. | Unknown; no source identified |
| `strict_independent_chronological_validation`, `forecast_distribution_skill` | unsupported | The same cohort, or prospective outcomes for classes drafted **after** a model freeze. A freeze before the April 2027 draft yields five-season outcomes after the 2031 season. The 2022 class completes after 2026, but its 2022–25 seasons were visible before any freeze, so it is reused rather than independent. | 2032 (prospective). **Registered Dec 12:** [`analytics/prospective_2027/PROTOCOL.md`](../../analytics/prospective_2027/PROTOCOL.md); generator due before the 2027 combine data, predictions frozen before 2027-04-29T00:00:00Z |
| `conditional_support_QB/RB/TE` | unsupported | At least 10 donors per conditional stratum, meaning more complete pre-cutoff cohorts (same constraint as above). | Same |
| `simulation_distribution_CLE/KC/NE/SF` | fail; one shared cause | A league scoring model that passes 2013–15 **and** 2016–17 under the marginal protocol. It must then be implemented in the versioned engine, and the four five-season diagnostics rerun. Nothing historical is missing. The 78 prospective finals (Dec 13, 2026–Jan 10, 2027) add fresh evidence but cannot replace these windows. | Finals reconciled after Jan 10, 2027 |
| `specialist_quality` | unsupported | A validated position-appropriate kicker/punter quality target. | Not started |
| `counterfactual_snaps_to_wins` | unsupported | An identification strategy for player→team-win effects with sensitivity analysis. Correlation in the replay cannot establish it. | Research design needed |

## Engineering done that does not depend on the science

- Frozen forecasts pinned, with scorer completeness checked in CI.
- The journey audit (`tests/journey-audit.mjs`) checks that what the simulator saves is internally consistent: standings, playoffs, awards, totals and summary statistics. Software correctness and model calibration are separate questions. This addresses only the first.
- The UI labels every simulated outcome as one timeline from a research model. Daily outcomes stay sealed with identities.
