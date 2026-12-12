# Replay design, experiment and release plan

Historical setup serves a returning general manager deciding whether to start another timeline. Daily mode serves competitors returning to the same conditions. Only historical setup participates in the experiment. Both modes remain free.

## Experience and implementation

| Surface | Decision and behavior | Implementation |
| --- | --- | --- |
| Entry | The existing press-box illustration anchors the entry. A warm serif headline leads to the draft and Daily actions. The three steps wrap beneath it on a phone. | `app/page.tsx`, `public/art/press-box.webp`, `app/globals.css` |
| Draft room | The active round has a numbered marker with a double outline. A confirmed historical pick reveals the selected player's identity, college and recorded measures. Remaining prospects keep their blind aliases. The Daily embargo follows the server clock. | `components/redraft/draft-console.tsx`, `lib/scouting.ts`, `app/api/game/route.ts` |
| Replay pass | Both variants state unlimited alpha play costs $0. A native disclosure contains a simulated confirmation. It changes local display state. Entering the draft is independent of the confirmation. | `components/redraft/replay-offer.tsx` |
| Results | Season book compares the two allocations under the same random streams. Each season opens into an away/home score table. Download includes names, selected picks, trades, versions, seed, actual-history rows, ensemble summaries and the detailed first pair after identities unlock. | `components/redraft/season-ledger.tsx`, `components/redraft/results.tsx` |
| Storage | The server assigns one variant per owner. A successful new historical run sets the first replay ID in the same transaction as the run and request receipt. Reopening a save and starting Daily do not count. | `db/schema.ts`, `drizzle/0001_replay_offers.sql`, `app/api/game/route.ts` |
| Authorization | Signed-in identity scopes private reads and writes. The update also matches the expected revision. SQLite triggers reject new or changed child links to a different owner's run and prevent reassignment of a run's identity. Leaderboard reads project alias, team and score. | `drizzle/0002_owner_links.sql`, `tests/api.integration.mjs` |

### Color and motion

The interface pairs a warm orange accent with a cool blue-green complement. The season book uses ivory paper #FAF6ED, ink #202E32, rust #923A24 for years and focus, and teal #195459 for disclosure controls. Text and outlines identify state independently of hue. The cover art sits outside the score table. Fine detail disappears from the header on small screens to preserve the available measure for text. A single 180 ms opacity/3 px entry on opened content gives the transition a visible origin. Reduced-motion requests bypass it. Native disclosure controls preserve keyboard interaction and expanded state. Review zoom, focus visibility, target size, score-table reading order and the whole purchase simulation with assistive technology before public release. [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [DOJ web accessibility guidance](https://www.ada.gov/resources/web-guidance/) · [Kowalski on motion](https://emilkowal.ski/ui/great-animations)

## Runtime ERD

The identity provider supplies the owner string. Rate windows are independent time buckets. The saved JSON contains the draft and simulation aggregates. The separate analytical warehouse has its own schema and diagrams.

```mermaid
erDiagram
    daily_challenges ||--o{ game_runs : schedules
    daily_challenges ||--o{ daily_attempts : admits
    daily_challenges ||--o{ daily_leaderboard_entries : ranks
    game_runs ||--o| daily_attempts : records
    game_runs ||--o{ request_receipts : deduplicates
    game_runs ||--o{ daily_leaderboard_entries : scores
    game_runs o|--o| replay_offers_v1 : converts
    replay_offers_v1 {
        text owner PK
        text variant
        text assigned_at
        text first_replay_id FK
    }
    rate_windows {
        text id PK
        integer count
        integer expires_at
    }
```

Apply the runtime migrations in numerical order. Audit existing owner and date links before rollout to a populated instance. The triggers validate future writes. Rows remain readable only through the application's authorized endpoints. Database administrators have direct database access. There is no payment processor, payment data or financial entitlement table.

## Decision protocol for the free replay experiment

| Design choice | Protocol |
| --- | --- |
| Hypothesis | Itemizing the free pass improves repeat draft starts by making the cost explicit. A uses a compact receipt. B adds two line items. Checkout action and subsequent draft flow are identical. |
| Eligibility and assignment | One signed-in GM with an existing historical run who requests repeat setup. The server draws a uniform byte, splits at 128 and saves the first successful assignment. Concurrent requests reuse the stored variant. Assignment measures intent to treat. A request can be abandoned before the offer is painted. |
| Primary outcome | Proportion of assigned GMs whose first subsequent historical run starts within seven days. Use fully matured cohorts only. Analyze by original assignment. Exclude test environments. The reporting SQL returns aggregate counts including empty arms. |
| Sample planning | Illustrative 30% control rate, minimum detectable absolute gain of five percentage points, two-sided 5% type-I error and 80% power give 1,377 GMs per arm using the normal two-proportion approximation. Validate the baseline with a pilot before freezing the live protocol. |
| Decision | Freeze the enrollment window and analysis cutoff in advance. Run a 50:50 sample-ratio mismatch test (chi-square, one degree of freedom). Investigate p < .001 before interpreting outcomes. Report the absolute difference, a two-sided 95% interval and arm denominators. A positive lift with an interval entirely above zero and acceptable guardrails supports adopting B. Insufficient traffic or precision yields an inconclusive result. |
| Guardrails | Track setup/API failures and abandonment, keyboard completion, and free access across both arms. Suspend enrollment for a blocked start, real charge, or isolation regression. Production telemetry and a retention/deletion policy require a rollout decision. |
| Interpretation | Confirmations and clicks on a $0 pass measure interaction with a free offer. Willingness to pay requires a distinct consented pricing study. |

[Aggregate query](../../analytics/replay_offer_v1.sql) · [Microsoft Research on sample-ratio mismatch](https://www.microsoft.com/en-us/research/publication/diagnosing-sample-ratio-mismatch-in-online-controlled-experiments-a-taxonomy-and-rules-of-thumb-for-practitioners/)

## Simulation contract

For pair i, compute Dᵢ = five-season alternate wins − five-season baseline wins. The displayed difference is the mean of 256 Dᵢ. Its Monte Carlo standard error is the sample SD divided by 16. The stored lower and upper summaries are the interpolated 10th and 90th percentiles. The improvement probability counts strictly positive differences. The baseline uses recorded picks. Each pair shares underlying random streams. Pair zero retains every game's score, all standings, class player outcomes and modeled cohort awards. Other saved pairs retain team summaries to fit the storage budget. The browser displays the same persisted values it exports.

The GM score rounds the weighted sum of projected class value (30%), position diversity (10%), trade capital (15%), paired wins (35%) and scouting coverage (10%). Read the exact clamping, scaling and trade direction rules in [the production simulation](../../lib/simulation.ts). The score, team-strength mapping and simulated award scope are model choices. Historical records, missing actuals and simulated outcomes remain distinct.

### Decisions before release

1. **Gameplay review.** Validate the returning-GM flow, complete both modes on an actual iPhone with VoiceOver, and peer-review the screenshots at 320, 390, 768 and 1440 px. Accept when a player can set up, select, resume, finish and read the scores with keyboard or screen reader.
2. **Model review.** Retain the existing thresholds. Acquire fully elapsed draft cohorts with valid pre-draft features and role labels. Freeze a temporal split and compare quarterback tail coverage, interval width and CRPS. For scoring, compare total points, shutout calibration and win dispersion by held-out season. Admit a candidate only after it meets the frozen criteria. Limit awards to the modeled class until full-league player data supports a wider comparison.
3. **Staging review.** Apply the migrations to a staging copy, validate existing relationships, exercise two real signed-in test accounts and compare the delivered build to the reviewed revision. Check target-platform CPU/storage limits on complete ensembles.
4. **Experiment review.** Approve data retention, monitoring and sample plan before enrolling live users. Publish denominators and interval estimates after maturation. Decide separately on pricing, cancellation, receipts, payment-provider integration and support for existing saves.
