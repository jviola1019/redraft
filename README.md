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
- An illustrated press-box entry, numbered round tracker, reduced-motion transitions and a season book with keyboard-operable score tables.

The app lists enabled scenarios; [the coverage manifest](data/processed/scenario-coverage.json) records source limitations. A dataset existing on disk is not a claim that its forecasts are calibrated.

## What is not cleared

The original release criteria remain unmet. Quarterback tail uncertainty, scoring distribution, score-weight sensitivity, exact draft-day rosters, historical schemes and individual future roster/draft management need further work. Five-year snaps are sampled from a limited empirical donor model; their conversion to team strength is an assumption. Later classes use a frozen pre-2018 rookie-role model, with unsupported cases labeled as fallback priors. No causal alternate-history accuracy is claimed.

Eligibility is restricted to verified/source-recorded combine participants or invitees, not every draft-eligible player. The actual historical baseline includes additional reference-only players. These unequal pools limit decision comparisons. Original publication timestamps are incomplete. Full net-touchdown tiebreaks, detailed overtime, contracts and future-pick trades are not implemented.

Browser checks cover four viewport sizes plus complete Historical and Daily journeys in mobile emulation. Physical iPhone, assistive-technology review and production authorization checks are separate acceptance items. [Current verification](docs/release/REPLAY_VERIFICATION.md)

[Phone entry](tests/results/browser-full-run/press-box-phone.png) · [Season book](tests/results/browser-full-run/season-book.png) · [Simulated pass](tests/results/browser-full-run/replay-pass.png)

## Business analyst review

| Question for the product review | Current answer or decision owner |
| --- | --- |
| Who benefits from a second historical draft? | A returning GM comparing a different class, franchise or draft strategy. Save and resume remains available separately. |
| Can a player finish or repeat without entering payment information? | Yes. Both variants are free. The simulated confirmation is optional, takes no card details and creates no subscription. |
| How will we know whether the itemized offer helps? | Compare seven-day repeat starts per assigned returning GM, including non-starters. Product owns the baseline, sample target and launch window. [Experiment protocol](docs/release/REPLAY_STUDIO.md) |
| What would justify charging? | A separate price and demand study, an approved refund and cancellation policy, and working payment reconciliation. A free-pass conversion cannot answer this question. |
| What can a player verify about a result? | Inspect a named team's week-by-week scores in either world. Download the saved outcomes after disclosure. Replicate zero has full game and player detail. |
| Who can see a private save or change a score? | Authenticated owners can request supported actions for their saves. The server computes scores. Daily ranking exposes an alias, team and score. |
| What evidence blocks a calibrated forecast claim? | Six failed and seven unsupported statistical gates, including QB interval coverage, scoring distributions and insufficient data to establish causal player impact. |

## One reproducible result

The CLE 2018 example uses seed `season-book-v1`, the production CPU policy, 256 selections and 15 trades across the league. In the featured alternate timeline Cleveland went 6–10, 9–7, 5–11, 7–10 and 10–7. Across all 256 paired simulations it averaged **0.015625 extra wins over five seasons**, with a Monte Carlo standard error of **0.21229 wins**. That observed mean is too small to distinguish from Monte Carlo noise. The model's decision score was **50/100**.

```sh
node scripts/replay-example.mjs > replay.json
gzip -dc examples/cle-2018-season-book.json.gz | cmp - replay.json
```

## Reproduce checks

```sh
pnpm test
pnpm exec tsc --noEmit
pnpm run test:api
pnpm run test:playoffs
node tests/all-years.mjs
python3 tests/warehouse_test.py
node tests/local-http.mjs
# On a machine that permits browser execution:
pnpm exec playwright install --with-deps chromium webkit
pnpm run test:browser
REDRAFT_BROWSER=webkit pnpm run test:browser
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
