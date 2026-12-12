# Prospective five-season forecast of the 2027 draft class

Registered December 12, 2026, before any 2027 combine measurement, draft selection or NFL snap was observed. This is the first **untouched chronological cohort** for ReDraft's five-season participation forecasts. It is the evidence the `strict_independent_chronological_validation` and `forecast_distribution_skill` gates and the [QB hindcast decision criteria](../qb_rank_hindcast_PROTOCOL.md) require ("an independently untouched chronological cohort"). Nothing here changes the runtime engine, its thresholds or the frozen 2026 scorecard.

## Mechanism under test

The production forecast draws a five-season scrimmage-snap and games-played trajectory for each prospect from complete pre-cutoff donor careers. Donors are sampled within the prospect's broad position and rookie-role stratum, and the frozen shared-profile pooled rookie probability weights the strata. It assumes that the 2013 donor careers, rescaled to the current schedule, describe how a 2027 prospect's participation unfolds. The challenger for quarterbacks is the frozen age-transition model ([protocol](../qb_age_transitions/PROTOCOL.md)). It conditions each season on the previous simulated season, using transitions observed from completed careers available by the origin.

## Frozen inputs

`MANIFEST.sha256` pins every file that defines the forecasts as of the registration commit: models, donor tables, runtime code, the audit/scoring code and the QB challenger. Engine development can continue on other branches. The forecasts, however, must be generated from a checkout whose manifest files match byte for byte; `verify_freeze.py` refuses to proceed otherwise. `test_protocol.py` (in CI) keeps this protocol and its manifest from being edited. If a fix is needed, register a new protocol with a new name; never edit this one.

The 2027 inputs need one new piece of code: a generator that loads the 2027 combine file into the existing scenario format and calls the frozen forecast functions. It must make no modelling choice of its own. It must be committed, with its SHA-256 appended to `ADDENDA.md`, **before any 2027 combine data is downloaded** (the combine runs in late February–early March 2027). Changing it after data is seen voids this protocol.

## Population and origin

- **Population:** 2027 combine participants with a known nflverse/PFR identifier, drafted or undrafted, matching the runtime's playable pool. Specialists (K, P, LS) are forecast but excluded from the skill and coverage endpoints, as in the existing gates. Unknown identifiers are listed as exclusions, never scored as zero.
- **Inputs allowed:** combine measurements and the information available to the runtime at the origin. Draft slot is **not** an input; the forecast is pre-draft.
- **Origin and freeze:** predictions are generated with the manifest code and committed as `predictions-2027.json` before **2027-04-29T00:00:00Z**. The first round of the 2027 draft starts April 29, 2027 (NFL announcement). Each prediction carries its 4,096-draw snap and games distributions. The freeze commit's timestamp, plus the file's SHA-256 recorded in this directory's README, is the proof of order. A prediction file committed after that instant is void for this protocol.

## Outcomes and timing

- **Targets:** total regular-season scrimmage snaps (offense + defense) and games with at least one recorded snap, summed over 2027–2031. These come from the nflverse `snap_counts` releases, using the same identifiers and schedule-length conventions as `analytics/forecast_audit.py`. Players with no recorded snaps in a season score 0 for that season only if the season's release is complete.
- **Scoring date:** after the 2031 regular season's final week is published and reconciled (expected February 2032). No interim aggregate is reported as evidence, and partial seasons are not scored.

## Comparators and endpoints (fixed now)

1. **Production vs position baseline, all non-specialist groups.** Paired mean CRPS for snaps and for games, with a 95 % player-bootstrap interval (2,000 resamples, seed `2027042900`). The gate is the existing `forecast_distribution_skill` rule: pass when the interval's upper bound is below zero.
2. **Coverage per position group.** Nominal 95 % intervals cover at least 90 % of outcomes in each group with at least 10 scored players, for both targets (existing `coverage95_*` rule). Groups with fewer than 10 are reported as unsupported.
3. **QB challenger vs production (QBs only).** Apply the [QB hindcast decision criteria](../qb_rank_hindcast_PROTOCOL.md) unchanged to this cohort as one origin. The challenger must improve pooled CRPS for both targets with the bootstrap upper bound below zero, cover at least 90 % with 95 % intervals, and have a mean 95 % interval score no worse than production. Fewer than 10 scored QBs means unsupported, not pass.

All thresholds above copy the existing gates. None may be tuned. Every endpoint is reported, including failures, with denominators and exclusions.

## Promotion rule

- **Production passes** endpoints 1 and 2: the two unsupported independence gates may be marked pass for this cohort.
- **Challenger passes** endpoint 3: it becomes eligible for implementation in a new engine version. It still has to satisfy every other published release gate.
- **Anything else:** retain the current engine and record the failure.

A wider interval or a better-looking replay alone never justifies promotion.

## Known limits

One cohort of roughly 300 players. It measures this class's participation, not football quality or causal effects on team wins (`counterfactual_snaps_to_wins` stays unsupported). The donor model's 2013 cohort and the 2018 audit have already been examined; only the 2027 outcomes are new.
