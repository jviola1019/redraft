# REDRAFT — The NFL Draft Time Machine

[Review plan, runtime ERD and implementation map](docs/release/REPLAY_STUDIO.md) · [Statistical gate ledger](analytics/STATISTICAL_GATES.md) · [Complete example outcome](examples/cle-2018-season-book.json.gz)

Take over a franchise, draft seven rounds and compare two versions of the next five seasons. On this review branch, returning players can preview a simulated $0 pass. Historical replays remain unlimited. A/B assignment changes the presentation of that offer. It has no effect on gameplay, rankings or price.

REDRAFT is a playable **research alpha**, with exactly two modes: historical drafting and a shared UTC daily challenge. Both use the same seven-round draft, scouting, trade and five-season simulation engine. It is not a completed or statistically cleared production release.

## Run locally

Use Node 24 and pnpm 11.25.0. No paid API key or Cloudflare account is required for local play.

```sh
git clone --branch review/replay-studio https://github.com/jviola1019/redraft.git
cd redraft
pnpm install --frozen-lockfile
pnpm run build
pnpm run db:local-init
pnpm run dev:local
```

Open `http://127.0.0.1:5173/signin-with-chatgpt?return_to=%2F`. This is a loopback-only development identity. Local saves stay in the local D1 emulator. See [INSTALL.md](INSTALL.md) for setup, tests, research dependencies and deployment limits.

## What is implemented

- Real recorded prospects and draft slots, with explicit per-year source/cutoff metadata.
- Anonymous shared scouting profiles and explanations for beginners. Historical selections reveal individually as they are drafted. Daily identities remain hidden until the challenge closes at midnight UTC.
- CPU selections, current-year pick trading, persistent saves and reproducible keyed random streams.
- Paired historical-baseline and alternate five-season league simulations, plus completed actual-history comparisons. Unobserved actual outcomes remain null.
- Historical 12/14-team playoff formats, reseeding and score-level tiebreak criteria.
- A prospect ledger (one row per blind profile with the scouted rookie-role band), an aligned comparison table, a Your picks tracker that receives each confirmed pick, and a results table of each pick's five simulated seasons.
- An illustrated press-box entry, numbered round tracker, reduced-motion transitions and a season book with keyboard-operable score tables.

The app lists enabled scenarios; [the coverage manifest](data/processed/scenario-coverage.json) records source limitations. A dataset existing on disk is not a claim that its forecasts are calibrated.

## What is not cleared

The original release criteria remain unmet. Quarterback tail uncertainty, scoring distribution, score-weight sensitivity, exact draft-day rosters, historical schemes and individual future roster/draft management need further work. Five-year snaps are sampled from a limited empirical donor model; their conversion to team strength is an assumption. Later classes use a frozen pre-2018 rookie-role model, with unsupported cases labeled as fallback priors. No causal alternate-history accuracy is claimed.

Eligibility is restricted to verified/source-recorded combine participants or invitees, not every draft-eligible player. The actual historical baseline includes additional reference-only players. These unequal pools limit decision comparisons. Original publication timestamps are incomplete. Full net-touchdown tiebreaks, detailed overtime, contracts and future-pick trades are not implemented.

Browser checks cover four viewport sizes, complete Historical and Daily journeys in mobile emulation, and the draft-room ledger, comparison table and pick motion. Physical iPhone, assistive-technology review and production authorization checks are separate acceptance items. [Current verification](docs/release/REPLAY_VERIFICATION.md) · [Draft room review with before/after screenshots](docs/release/DRAFT_ROOM_REVIEW.md)

[Draft room, phone, before/after](docs/release/evidence/historical-phone-before-after.webp) · [Season book](tests/results/browser-full-run/season-book.png) · [Simulated pass](tests/results/browser-full-run/replay-pass.png)

## For business analysts

Everything below comes from the code on this branch. Each claim names the test or file that checks it. "Fixture" means test identities on a local database. **No live users have been measured.**

### 1. Runtime data model (ERD)

```mermaid
erDiagram
    daily_challenges ||--o{ game_runs : "schedules (daily only)"
    daily_challenges ||--o{ daily_attempts : admits
    daily_challenges ||--o{ daily_leaderboard_entries : ranks
    game_runs ||--o| daily_attempts : "is the official attempt"
    game_runs ||--o{ request_receipts : "deduplicates writes"
    game_runs ||--o| daily_leaderboard_entries : "publishes score"
    game_runs |o--o| replay_offers_v1 : "first replay after assignment"
    replay_offers_v1 ||--o| replay_offer_exposures_v1 : "browser-reported exposure"
    game_runs {
        text id PK
        text owner "immutable (trigger)"
        text mode "historical | daily"
        text challenge_date FK "daily only"
        text team
        int year
        text status "drafting | ready | simulating | complete"
        int revision "compare-and-swap"
        text state "JSON: picks, selections, trades, scouting, results"
        real score "server-computed"
    }
    daily_challenges { text date PK
        text config "team, class, seed, blind salt, versions" }
    daily_attempts { text id PK
        text owner
        text date FK
        text game_id FK }
    daily_leaderboard_entries { text id PK
        text owner
        text game_id FK
        text alias
        text team
        real score }
    request_receipts { text id PK
        text owner
        text game_id FK
        text request_hash }
    replay_offers_v1 { text owner PK
        text variant "compact | itemized"
        text assigned_at
        text first_replay_id FK }
    replay_offer_exposures_v1 { text owner PK
        text first_shown_at
        text last_shown_at
        int shown_count
        text opened_at
        text confirmed_at }
    rate_windows { text id PK
        int count
        int expires_at }
```

Picks, selections, trades, scouting and all five-season results live inside `game_runs.state`. They are not separate tables. Pair 0 keeps every game, standing, player season and award. Pairs 1–255 keep team summaries only. Schema: [`db/schema.ts`](db/schema.ts), migrations [`drizzle/`](drizzle/). The analytical warehouse is separate ([`docs/warehouse`](docs/warehouse)).

### 2. Who owns each row

| Table | Owner column | Who can read | Who can write | Enforcement |
|---|---|---|---|---|
| `game_runs` | `owner` = signed-in user ID | Owner only (`load`, `history`) | Owner only; every update matches `id`, `owner` and `revision` | API filter + trigger `game_runs_fixed_identity` (owner/mode/date cannot change) |
| `daily_attempts`, `request_receipts`, `daily_leaderboard_entries` | `owner` | Owner; leaderboard is public as alias + team + score | Server only, in the same transaction as the run | Triggers reject a child row whose owner differs from its run's owner |
| `replay_offers_v1` | `owner` (primary key) | Owner gets only their own variant | Server: one assignment, first replay set once | Trigger rejects linking another owner's run |
| `replay_offer_exposures_v1` | `owner` (primary key → assignment) | Not exposed by any read endpoint; analysis SQL only | Server, from the owner's own browser events; only if that owner has an assignment | Foreign key + triggers: requires the owner's assignment, owner immutable; purged after 180 days |
| `daily_challenges`, `rate_windows` | none (shared) | Server | Server | Not user data |

Checked with two signed-in test identities against a completed run. The second identity gets **404** for load, save, pick, scout, board, advance, trade and simulate. The owner's row (state, revision, score) and experiment row are byte-identical afterward (`tests/api.integration.mjs`, check "a second identity cannot read or change…"). Database administrators can still read everything directly. Production identity isolation on the hosted gateway has **not** been reviewed.

### 3. From a tap to the database and the simulator

| User action | UI code | API (`app/api/game/route.ts`) | Engine | Persistence |
|---|---|---|---|---|
| Enter the draft room | `create()` in `app/page.tsx` | `POST action=new` → `identity()` → `createGame` | `lib/engine.ts createGame` (seeded picks, CPU policy) | `INSERT game_runs`; `request_receipts`; Daily: `daily_attempts`; first replay: `replay_offers_v1.first_replay_id` (one transaction) |
| Scout · 1 point | ledger row → `scout()` | `POST action=scout` with blind alias → alias→canonical map | `scout` (group unlock, −1 point) | `UPDATE game_runs … WHERE id AND owner AND revision` + receipt |
| Review & pick → Draft this prospect | `pick()` → Your picks tracker | `POST action=pick` | `select`, then CPU picks up to your next turn | same compare-and-swap update |
| Jump to my pick / Trade | `DraftConsole`, trade desk | `POST action=advance` / `trade` | `advance`, `proposeTrade`/`applyTrade` (Johnson chart) | same |
| Simulate the next five seasons | `simulate()` loops in batches | `POST action=simulate` | `lib/simulation.ts simulateReplicate` × 256 pairs, `compactReplicate`, `summarizeResults`; score by `scoreIfNeeded` | state + `score`; Daily: `daily_leaderboard_entries` |
| Read results | `components/redraft/results.tsx`, `pick-outcomes.tsx`, `season-ledger.tsx` | `GET action=load` → `view()` remaps IDs to blind aliases; Daily identities held until 00:00 UTC | `lib/scouting.ts prospectDisclosure` | read-only |
| Replay offer | `components/redraft/replay-offer.tsx` | `POST action=replay-offer`; then `replay-offer-event` (`shown` / `opened` / `confirmed`) | — | `INSERT replay_offers_v1` once per returning GM; upsert `replay_offer_exposures_v1` |

### 4. The experiment

| Item | Definition in code |
|---|---|
| Who | A signed-in GM with at least one historical run who opens historical setup. New GMs get no assignment. Daily mode never participates. |
| Assignment | The server draws one random byte and splits at 128 into `compact` or `itemized`. The first successful assignment is stored. Concurrent and repeat requests reuse it. |
| What differs | Presentation only: `itemized` adds two receipt lines. Price ($0), gameplay, ranking and access are identical. Drafting never waits on the offer. |
| Exposure | **Recorded as a diagnostic since `0003_offer_exposures`.** `shown` = at least half the offer entered the viewport (once per time the setup screen mounts). `opened` = the simulated checkout disclosure was opened. `confirmed` = the $0 confirmation was pressed. The first open and confirm times are kept. These are browser reports, so ad blockers or a closed tab can lose them. The analysis stays intent to treat on assignment. On a 390 px phone the offer starts at 853 px, just below the fold, so expect exposure well below assignment. |
| Primary metric | Share of assigned GMs whose **first** later historical run starts within 7 days of assignment. The denominator is every assigned GM in matured cohorts (≥ 7 days old), non-starters included, analyzed by original arm. Query: [`analytics/replay_offer_v1.sql`](analytics/replay_offer_v1.sql). |
| Fixture result | 24 test GMs, randomly split each run; 12 started, 3 of them after day 7 → numerator 9, denominator 24. Each GM counted once even with two replays. Immature cohorts excluded. Recording 10 exposures leaves the denominator at 24. **This is a test of the query, not user behavior.** |
| Live result | None. No live enrollment has been approved. Planning figure: 1,377 GMs per arm to detect +5 points from a 30 % baseline (80 % power, two-sided 5 %). The baseline is illustrative until a pilot measures it. |

### 5. Release criteria and where they stand

| Criterion | Status | Evidence |
|---|---|---|
| Software: types, unit, API, playoff rules, every class/team/seed, build, local HTTP | Pass | CI on PR #3; `TEST_RESULTS.md` |
| Browser: four viewports, full Historical + Daily phone journeys, axe WCAG 2.2 A/AA, draft-room interaction | Pass (Chromium here; WebKit in CI) | `tests/browser*.mjs`, `tests/draft-room-interaction.mjs` |
| One journey reconciles to its records | Pass, 40/40 checks | `docs/release/evidence/journey-moments-v1.json` |
| Owner-scoped server access (two identities) | Pass locally | `tests/api.integration.mjs` |
| Physical iPhone + VoiceOver walkthrough | **Open** | Needs a person and a device |
| Statistical release gates | **Blocked: 40 pass, 6 fail, 7 unsupported, 0 stale** | [`analytics/STATISTICAL_GATES.md`](analytics/STATISTICAL_GATES.md) · [what would unblock each](docs/release/VALIDATION_STATUS_2026-12-12.md) |
| Staging/hosted identity review, retention policy, telemetry | **Open** | `DEPLOYMENT.md` |

### 6. Open business decisions

| Question | Current assumption in the code | Evidence needed to decide |
|---|---|---|
| What counts as a repeat redraft? | **Accepted as the working definition (Dec 12):** a new **historical** run started by a GM who already has one, after assignment. Resuming a save, starting Daily, or replaying the same request does not count. A second start counts once. | Agree whether a different team or class is required. Agree whether an abandoned start (no first pick) should count. Measure how many repeat starts reach round 1. |
| Does a repeat need to finish? | **Accepted (Dec 12):** no; the metric counts starts. Completion is reported as a secondary measure. | Completion rates by arm once live, and whether finishers return more often. |
| Is assignment the right denominator, or exposure? | **Decided (Dec 12):** assignment stays the denominator; exposure is logged as a diagnostic only. | Exposure share by arm in the pilot. A large gap between arms would be a sample-ratio-style warning, not a reason to switch denominators. |
| Which metric would justify introducing a paid tier? | None. A $0 pass cannot measure willingness to pay. | A separate consented price test with a real price, refund and cancellation terms, payment reconciliation, and a guardrail on free-play retention. Product sets the minimum conversion × price that covers cost. |
| How long is a cohort observed? | **Accepted (Dec 12):** 7 days after assignment; matured cohorts only. Revisit after the pilot. | A pilot showing the time-to-repeat distribution, to confirm 7 days captures most repeats. |
| What blocks enrollment? | Any blocked start, real charge, or isolation regression suspends it. | Monitoring thresholds and an on-call owner. |
| Who owns the model claims shown to players? | Results say "simulated" and show labeled limits. The model is not cleared. | The statistical gates in section 5. |

## One reproducible result

The CLE 2018 example uses seed `season-book-v1`, the production CPU policy, 256 selections and 15 trades across the league. In the featured alternate timeline Cleveland went 6–10, 9–7, 5–11, 7–10 and 10–7. Across all 256 paired simulations it averaged **0.015625 extra wins over five seasons**, with a Monte Carlo standard error of **0.21229 wins**. That observed mean is too small to distinguish from Monte Carlo noise. The model's decision score was **50/100**.

```sh
node scripts/replay-example.mjs > replay.json
gzip -dc examples/cle-2018-season-book.json.gz | cmp - replay.json
```

### A full app journey, audited

A second run was played through the app: Cleveland, 2018 class, seed `moments-v1`, with the blind-alias salt fixed so the run can be reproduced. The first pick (#1) was **Van Smith, S, Clemson**. He went undrafted in the recorded 2018 draft. In the featured simulated timeline he played 12, 16, 14, 6 and 16 games, with 1, 0, 6, 2 and 16 starts (2018–22), and won no award. Cleveland's simulated records were 6–10, 0–16, 2–14, 3–14 and 4–13. The recorded seasons were 7–8–1, 6–10, 11–5, 8–9 and 7–10. Across 256 pairs the draft averaged **−0.15 wins** over five seasons (MCSE 0.23), improved in 40 % of pairs, with a decision score of 37/100. That is indistinguishable from no effect. The remaining picks took the lowest available alias, a mechanical rule for reproducibility rather than a strategy.

`node tests/journey-audit.mjs <run-id> <local-d1.sqlite>` re-derives 40 checks from the saved run. They cover pick ownership from the original allocation plus 18 trades, duplicate players, standings from every game row, the playoff field, seeding, reseeding and champion, the cohort award, five-season totals, career sums, the ensemble summary and the recorded history. Each of five deliberately corrupted copies of the run failed the matching check. The exact run ID is local, so reproduce it with `REDRAFT_D1_FILE=… node tests/capture-moments.mjs historical <dir>`. [Full report](docs/release/evidence/journey-moments-v1.json)

The engine **cannot** produce individual box scores, overtime detail, league-wide MVP/All-Pro awards, contracts, veteran moves, injuries, future-pick trades, or player-level outcomes for pairs 1–255.

## Reproduce checks

```sh
pnpm test
pnpm exec tsc --noEmit
pnpm run test:api
pnpm run test:playoffs
node tests/all-years.mjs
python3 tests/warehouse_test.py
node tests/local-http.mjs
python3 -m unittest discover -s analytics -p test_prospective_freeze.py
# On a machine that permits browser execution:
pnpm exec playwright install --with-deps chromium webkit
pnpm run test:browser
REDRAFT_BROWSER=webkit pnpm run test:browser
node tests/browser-full-run.mjs --start-server
node tests/draft-room-interaction.mjs --start-server
```

The historical research audit uses the 30 files pinned in the original source manifest. Restore the dated private research-input ZIP into a fresh checkout. The restoration command validates every hash and preserves conflicting local files by stopping before copying.

```sh
node scripts/setup.mjs --python
. .venv/bin/activate
python scripts/restore-research-inputs.py /path/to/ReDraft-frozen-research-inputs-2026-11-20.zip
node scripts/gauntlet.mjs --label independent-check
```

For a new upstream snapshot, use `python research/ingest.py` in a separate checkout. Ten current downloads differ from the historical snapshot. The [forecast follow-up](docs/release/FORECAST_FOLLOWUP.md) reports the recovered input checks, two new candidate comparisons and 78 prospective game forecasts.

Exit 2 means adverse statistical evidence remains. Repeating the audit until it happens to pass is not validation. Source hashes, logs, finite seed matrices, rejected experiments and limitations are retained.

## Architecture and documentation

`app/` contains the interface and authoritative API; `lib/` holds the draft/simulation contracts; `drizzle/` contains runtime D1 migrations; `research/` and `analytics/` contain reproducible data/model work; `tests/` contains software and analytical checks. The normalized analytical warehouse is separate from the runtime schema.

Start with [the release plan](docs/release/PLAN_2026-11-12.md), [test evidence](TEST_RESULTS.md), [known limitations](KNOWN_LIMITATIONS.md), [source registry](SOURCE_REGISTRY.md) and [deployment instructions](DEPLOYMENT.md). The remaining required project reports are maintained at the repository root.

No official NFL affiliation is implied. Source-specific data rights and attribution are documented separately. Official logos and athlete photographs are not bundled.
