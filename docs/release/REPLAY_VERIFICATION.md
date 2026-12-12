# Replay verification

> **December 12, 2026 update (draft room v2).** Re-run on this branch:
> - TypeScript, lint (0 errors) and 105 Node tests pass.
> - The API suite has 20 cases and 572 requests. It now includes a two-identity owner-scope matrix and the experiment denominator fixture.
> - Playoff backtests (8/8) and all classes 2018–2026 pass, as do the build and local HTTP checks.
> - Chromium passes at four viewports, the full Historical and Daily phone journeys (axe: 0 violations on 4 surfaces), the draft-room interaction suite and the replay-offer check.
> - The statistical ledger is unchanged: 40 / 6 / 7 / 0.
>
> WebKit was not available in this workspace; CI runs it. Evidence: [draft room review](DRAFT_ROOM_REVIEW.md), [validation status](VALIDATION_STATUS_2026-12-12.md), [journey audit](evidence/journey-moments-v1.json). The rest of this file describes `52703fd`.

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

All 30 archived raw files have now been recovered and verified against the original manifest, including the 2017 roster and the 2021 reference test's draft-picks input. All 23 historical data tests pass, including the previously blocked reconstruction and reference checks. All five QB experiments were rerun on the frozen schedule. Their predictions and statistical results reproduced exactly. The fresh source URLs had returned different bytes for ten inputs. The research tests now use the original dated snapshot. [Forecast follow-up and prospective scorecard](FORECAST_FOLLOWUP.md)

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
