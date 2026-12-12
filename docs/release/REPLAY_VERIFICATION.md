# Replay verification

Reviewed against the November Draft Room branch at `52703fd`. The alpha supports the 2018 through 2026 draft classes. Product behavior and calibration have different acceptance criteria.

| Test | Result on the review implementation |
| --- | --- |
| TypeScript, build, lint | TypeScript and production build passed. ESLint completed with zero errors and nine unused-variable warnings in existing code. |
| Domain and database | 105 Node tests passed. The analytical warehouse suite passed 20 checks. Local D1 accepted fresh migrations and an upgrade from the existing runtime schema. |
| API | 18 cases, 471 requests. The run included one complete Historical and two complete Daily simulations, stable assignment across concurrent requests, first replay attribution, account isolation and rejection of cross-owner database links. [API report](../../tests/results/api-integration.json) |
| Structural model matrix | 864 drafts, 1,728 paired replicates, 288 deterministic replays and 17,280 simulated seasons. Every class/team/seed case passed. The matrix includes 4,663,296 regular-season games and 222,336 postseason games. [Per-class counts](replay-matrix.json) |
| League rules | All eight comparisons of recorded playoff fields, first-round matchups and reseeding for 2018–2025 passed. [Playoff report](../../tests/results/playoff-backtest.json) |
| Layout and interaction | Chromium and WebKit both completed draft, scout, select, save and reload journeys at desktop, tablet, iPhone-sized and 320 px widths. Checks include dialog bounds, focus, keyboard dismissal and horizontal overflow. [Chromium](../../tests/results/browser/chromium-report.json) · [WebKit](../../tests/results/browser/webkit-report.json) |
| Full phone journeys | Historical and Daily went through seven rounds and all 256 pairs. Browser checks compared both season-book tables against the returned game rows and the Historical download against the saved results. Daily publication and export embargo passed. The simulated pass confirmed at $0. [Journey and accessibility report](../../tests/results/browser-full-run/chromium-report.json) |
| Accessibility | axe-core 4.14.1 with WCAG A/AA rule tags found zero violations on the entry page, the two season-book surfaces and the confirmed pass in the checked phone viewport. Test coverage includes reduced motion and native keyboard disclosure. Manual screen-reader, physical-device and whole-site conformance reviews remain open. |
| Model and experiment | All four 256-pair team diagnostics and the frozen donor forecast audit were regenerated. The statistical ledger reports 40 passes, six failures, seven unsupported and zero stale. A/B enrollment, seven-day cohort counts and free access were verified using fixtures. Live conversion has no estimate. |

## Two findings that affect interpretation

On the reused 2018 quarterback sample, the nominal 95% intervals contained **12 of 16** observed five-year snap totals and **13 of 16** games-played totals. The release rule requires at least 90% coverage. The four team scoring gates share a baseline. Its mean combined score was **45.05 points** versus **46.29 observed**, and **1.61%** of team scores were zero versus **1.03% observed**. The four gate failures repeat the same league-level discrepancy. [Statistical ledger](../../analytics/statistical_gates.json) · [Detailed scoring comparison](../../analytics/score_marginal_REPORT.md)

The archived raw-input digests matter separately from the playable bundles. Re-fetching the public source URLs returned changed bytes for ten inputs. Re-executing five QB experiments on the refreshed inputs reproduced the saved predictions and statistical results. Their new provenance reports record the input hashes actually used. All 58 top-level analytics tests passed. Additional suites passed for mature and conditioned QB development, pass attempts, kicking, partial QB histories, scoring possessions/pace/game state, playoff benchmarking, workload regression, veteran ratings, college inputs and the recognition-study tooling. The pass-attempt and kicker checks used the nflverse play-by-play archive for 2001–2022 and 2001–2017 respectively. The Daily trade and multi-day rubric suites passed all 19 checks. The historical data suite still reported a 2017 roster digest mismatch and stopped the 2021 reference-alias suite at its draft-file hash guard. The seven five-year contract tests passed. Keep the archived manifests and historical guards in place. Any proposed source refresh needs a versioned comparison of the changed records. A separate reconstruction using the newly downloaded inputs found identical league group references but changed annual roster observations for 382 top-contributor entries across 199 team/position groups. The current draft feed still names Trey Lance at pick three for San Francisco in 2021. Those observations do not recover the original files. Committed scenario bundles powered all gameplay runs in this report.

The production dependency audit reported zero known vulnerabilities across 240 dependency entries on December 11 (Central time). This checks published advisories for those versions. The hosted identity gateway and production isolation review remain separate.

## Reproduction

Use the install commands from the root README and apply the runtime migrations. Run browser suites sequentially because the development server shares a checkout lock. A full Daily journey requires an unused test account/day in a disposable local database.

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm run test:api
pnpm run test:playoffs
node tests/all-years.mjs /tmp/redraft-class-matrix
python3 tests/warehouse_test.py
python3 analytics/forecast_audit.py
for team in CLE KC NE SF; do node analytics/simulation_diagnostics.mjs 256 "$team"; done
python3 analytics/statistical_gates.py
```

The last command reports exit 2 while scientific release gates remain open. To exercise the interface and extended source checks:

```sh
pnpm exec playwright install --with-deps chromium webkit
node tests/browser.mjs --start-server
REDRAFT_BROWSER=webkit node tests/browser.mjs --start-server
node tests/browser-full-run.mjs --start-server
RD_ROOT="$PWD" REDRAFT_GAMES_CSV="$PWD/data/raw/games.csv" python3 -m unittest discover -s analytics
python3 -m unittest discover -s research
python3 analytics/five_year_tests.py
```
