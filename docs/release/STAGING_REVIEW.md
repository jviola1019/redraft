# REDRAFT staging review | November 20, 2026

This build adds a veteran playing-time outlook to each of the nine draft classes and 32 franchise snapshots per class. Its original regression uses prior snaps and position. The estimate concerns the following regular season across the whole NFL. The display identifies the prior team and separates the observed contributor count from the expected future count. A projected 12.6 of 21 for Cleveland entering 2025 includes veterans who may reach the threshold with another team.

## EA research and staging decision

The official Madden ratings page and dated nflscraPy releases were examined. The 2024 pre-draft matched veteran sample had 1,689 players. Adding the archived overall rating improved next-season 500-snap Brier loss from 0.16547 to 0.15271. This result applies to matched veteran participation only. A supported EA bulk API, redistribution grant, and EA's internal progression formula were not verified. Raw EA ratings are excluded from the source and staging build. [Archive study](../../analytics/veteran_ratings/REPORT.md)

The EA-free staging regression was assessed across eight chronological seasons and 15,444 player-seasons. The curved trajectory model scored 0.14174 Brier versus 0.14280 for a flexible last-season usage baseline; the initial straight-line trajectory scored 0.14582. The flexible comparison followed review of the original results and uses already examined holdouts. Staging presents an exploratory informational outlook. It has no effect on draft decisions, official scoring or the five-year simulation. Missing age or membership is never inferred from a rating. [Model, subgroup results and caveats](../../analytics/workload_regression/README.md)

## Historical and design changes

- Official sources establish 32 compensatory slots for 2019 and 37 for 2021. A verified sidecar classifies the slots in the loaded scenarios and preserves their flags through trades. The 2020 setup still uses the April 15 order. Its coverage notes identify the April 21 picks 139/241 transaction before the April 23 draft opening. An opening-day reconstruction requires a separate scenario/version. [Historical evidence](../../data/clean/historical_compensatory_slots.json)
- Cleveland's 2025 team snapshot links eight dated personnel and coaching facts and separates roster moves, expected availability, observed participation and reported strategy. The snapshot does not establish all team rosters, contracts or scheme assignments. [Personnel research](../../research/PRE_DRAFT_PERSONNEL_2025_CLEVELAND.md)
- The landing, setup and draft-room screens share original pixel stadium artwork with current pick and trade feedback. The novice board distinguishes research from selection, and reduced-motion preferences are respected.
- The draft-class results allow inspection of a selected player's five modeled seasons, including games, starts, start share and contribution. The view identifies the detailed simulation replicate. Missing measurements are preserved. Daily player-specific trajectories unlock only after reveal.
- Staging uses a separate private Site and database from the existing live game. The portable source checkout continues to identify the existing live Site. Dated research reports and saved versions refer to their own source hashes.

## December 12, 2026 — staging checklist for the replay-studio branch

Not run yet: it needs staging access, and that requires the owner. Nothing below changes production or billing.

1. **Deploy the reviewed commit.** Deploy the exact head of PR #3 to a staging copy. Compare the served build to that commit by content (a known string in the bundle), not by deployment status.
2. **Migrate a copy of the data.** Apply `drizzle/0001`–`0003` in order to a copy of the populated database. Before applying `0002`/`0003`, list existing child rows whose owner differs from their run, because the triggers only guard future writes:
   `SELECT 'receipt', r.id FROM request_receipts r JOIN game_runs g ON g.id=r.game_id WHERE g.owner<>r.owner` (repeat for `daily_attempts`, `daily_leaderboard_entries` and `replay_offers_v1.first_replay_id`). The expected result is zero rows.
3. **Two real signed-in identities (A, B) through the hosted identity gateway.**
   - A creates, scouts, picks, saves and simulates a historical run.
   - B then requests A's run ID with `load`, and sends `save`, `pick`, `scout`, `board`, `advance`, `trade` and `simulate` to it. Every request must return 404, and A's row must be unchanged. This repeats `tests/api.integration.mjs` against the real gateway.
   - Confirm that a caller cannot add `oai-authenticated-user-*` headers of their own to impersonate another user.
4. **Experiment wiring.** As a returning GM, open setup twice and confirm the variant is stable. Scroll the offer into view and confirm exactly one `replay_offer_exposures_v1` row with `shown_count` ≥ 1. Confirm that no network request goes anywhere except the app origin.
5. **Limits.** Time one complete 256-pair simulation and record CPU time per request and stored state size, against the platform limits.
6. **Retention.** Run `analytics/replay_offer_retention.sql` with `:now` set to today; it should delete nothing. Schedule it before enrollment opens.
7. **Sign-off.** The owner approves the data retention policy, monitoring owner and sample plan before any live enrollment.
