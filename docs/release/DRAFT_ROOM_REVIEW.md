# Draft room review — December 12, 2026

Branch `review/replay-studio`, starting from `2356341`. All screenshots come from a local Chromium build of the app, not a physical iPhone.

## Method

[`tests/capture-moments.mjs`](../../tests/capture-moments.mjs) plays one Historical draft (CLE, 2018 class, seed `moments-v1`) and one Daily challenge. It captures the same five moments at 390 × 844 and 1440 × 900: first entry, on the clock, prospect comparison, selection confirmation (review and confirmed pick), and results plus the season book. Blind aliases use a per-run salt, so two UI versions would normally show different aliases. The harness therefore fixes the salt in the disposable local D1 file (`REDRAFT_D1_FILE`). After the first pick it finishes the draft through the API, always taking the lowest available alias. The baseline UI ran from a worktree at `2356341` against the same database.

Both versions produced the same game. The selection list hash is `20ee70c17005` in each. The 256-pair replicate hash is `890cbef1147a` in each. The decision score is 37 in each.

Contact sheets: [Historical phone](evidence/historical-phone-before-after.webp) · [Historical desktop](evidence/historical-desktop-before-after.webp) · [Daily phone](evidence/daily-phone-before-after.webp) · [Daily desktop](evidence/daily-desktop-before-after.webp). Individual frames are in `evidence/before/` and `evidence/after/`. Their metrics are in `*-moments.json`.

## The three biggest obstacles to "Who should I pick, why, and what happened after I picked him?"

| # | Obstacle (before) | Evidence | Change |
|---|---|---|---|
| 1 | **Who:** the board sat below the fold and showed one profile per screen on a phone. The guided board showed 3 cards of about 470 px each. The first card started 968 px from the top on a 844 px phone. | `before/historical-2-on-the-clock-phone.webp`; `probeTop` 968 (phone), 788 (desktop) | A **prospect ledger** with one row per blind profile. Each row shows role, the three shared ranges, the scouted rookie-role band, Scout, Review & pick and Compare. The default order takes one profile from each role first. "Best scouted outlook" sorts by the unlocked band. On a phone the clock panel drops its art, intro and resource line. Save and Help become 44 px icon buttons. The first row now starts at 640 px on a phone and 702 px on desktop. Eight roles fit on a desktop screen. |
| 2 | **Why:** the comparison was not side by side on a phone. Each profile stacked as a separate column of about 600 px. The review dialog put the only decision signal (the rookie-role estimate) below a privacy note and an 8-tile measurement grid. | `before/*-3-comparison-phone`, `before/*-4a-review-phone` | **Comparison is one aligned table.** Attributes are rows and profiles are columns. Rows where the profiles differ are tinted. Rookie role comes first. Draft and Full-report actions sit at the foot of each column. It fits 390 px for two profiles without horizontal scroll. The **review dialog** now opens with the rookie-role card, before the privacy note and measurements. |
| 3 | **What happened:** after a pick the player saw only the toast "Selection submitted". The immediate Historical identity reveal was hidden on another tab. After simulation, per-player results were two tabs and a drop-down away. | `before/historical-4b-after-pick-*`, `before/*-5a-results-*` | **Your picks tracker.** Every confirmed pick lands there. Historical shows the real name, position and college immediately. Daily shows the alias with "identity sealed until 00:00 UTC". A screen-reader status announces the pick. **Results open with "Your picks, five seasons later":** games, starts and a five-cell starter strip per pick from the featured timeline. Daily outcomes stay sealed with identities. |

Smaller fixes: the axe `label-content-name-mismatch` on the board switch is gone (draft room 1 → 0 violations). The compare bar's disabled button used to be an unlabeled grey block; it now reads "Select one more". The comparison tray no longer hides behind the confirmation toast because the pick toast was removed.

## Palette and jobs

On the color wheel, rust (9°) and gold (47°) form a warm analogous pair. Teal (185–193°) is the complement of rust. Neutrals stay warm. Each color has one job:

| Token | Hex | Job | Contrast |
|---|---|---|---|
| `--rd-ink` | #193F4A | Text, rules that carry structure | 10.6 : 1 on paper; 8.8 : 1 on clock |
| `--rd-ink2` | #4A5D58 | Secondary text, labels, control borders | 6.6 : 1 on paper; 5.4 : 1 on clock; 6.1 : 1 on zebra |
| `--rd-action` | #A63A26 | "You": primary action, your picks, your shortlist | white-paper text on it 6.3 : 1; as text 6.0 : 1 |
| `--rd-yours` | #F7E1CA | Background of your pick cards and class chips | ink on it 9.0 : 1 |
| `--rd-clock` | #F3E2A6 | On-the-clock state only | ink 8.8 : 1 |
| `--rd-info` | #1E5B60 | Scouted evidence: bands, scout control, starter strip | 7.2 : 1 on paper; 6.5 : 1 on its tint |
| `--rd-info-tint` | #E3EFE6 | Rows that differ in a comparison | — |
| `--rd-focus` | #1F6FB2 | Focus ring (existing #217AC0 kept globally) | 4.9 : 1 on paper (≥ 3 : 1 non-text) |

Direction is never carried by hue alone. Outcomes keep their sign and words, scouted rows say "Scouted", and shortlist rows add a bar and a word. Hairline row rules (#C7D2B9) are decorative. Control borders use `--rd-ink2`.

## Motion

| Element | Trigger | Duration and easing | Interruption | Reduced motion |
|---|---|---|---|---|
| Pick → tracker row | Server confirms a pick for the user's team | The row FLIPs from the confirm control's rectangle to its slot (translate + scale, opacity .35 → 1). 260 ms, `cubic-bezier(0.23, 1, 0.32, 1)`. A 3 px rust ring appears instantly and fades its opacity over 500 ms. | A running pick animation is `finish()`ed before the next one. Unmount cancels it. Only transform and opacity animate. | No movement. 120 ms opacity fade in place; same ring. |
| Results: Your picks, five seasons later | Results open (once per draft — the payoff) | Rows rise 6 px and fade in, 240 ms strong ease-out, staggered 40–150 ms. Input is never blocked. | — | No animation |
| Progress bars (draft, simulation) | Each saved pick or batch | `transform: scaleX` in 6 pixel steps, 300 ms (was `width`, a layout property) | Transition retargets | None |
| Buttons | Hover (fine pointer only) / press | Lift 1 px on hover; sink 2 px into the offset shadow on press. 160 ms out, 100 ms press, strong ease-out | Transition retargets | No transform |
| Existing entry, console cue | Unchanged | 180 ms opacity / 3 px | — | Bypassed (existing) |

Emil Kowalski's rules shaped these choices. The motion is short and ease-out. It starts from where the user acted, uses no bounce on a confirmation, and has a reduced-motion equivalent that keeps meaning. [Kowalski](https://emilkowal.ski/ui/great-animations)

### Audit against Kowalski's published standards (Dec 12)

Checked against `skills/review-animations/STANDARDS.md` in [emilkowalski/skills](https://github.com/emilkowalski/skills):

| Standard | Finding | Change |
|---|---|---|
| Sub-300 ms UI | The pick FLIP was 320 ms | 260 ms |
| GPU-only properties | Progress bars animated `width`; the fresh-pick ring animated `box-shadow` | `transform: scaleX`; the ring now fades a pseudo-element's opacity |
| Responsive easing | Buttons and modals used the browser's built-in `ease`/`ease-out` | Strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)` |
| Hover gating | The button lift fired on touch screens (false hovers on tap) | Disabled under `(hover: none), (pointer: coarse)` |
| Press feedback | Already present: buttons sink 2 px into their offset shadow. This fits the pixel style, so `scale(0.97)` was **not** added | Press transition shortened to 100 ms |
| Delight on rare moments | The results reveal (the climax of a draft, peak–end rule) had no entrance | One-time 40–150 ms stagger, no blocking |
| Kept with justification | Toasts and the pixel stadium use `steps()` keyframes. They are infrequent, non-blocking and carry the pixel-art personality (cohesion). The reduced-motion block removes them | — |

`tests/draft-room-interaction.mjs` asserts the easing, the press feedback, the touch gate and both pick-motion variants.

## Accessibility and interaction checks

[`tests/draft-room-interaction.mjs`](../../tests/draft-room-interaction.mjs), which also runs in CI, checks the following:

- **Keyboard:** Review & pick → Enter → dialog takes focus → Draft this prospect → Enter. The tracker row appears.
- **Reading order:** the evidence card precedes the measurement grid.
- **Pick announcement:** the status reads "Pick 1 saved: <name>, <position>, <college>."
- **Historical reveal:** the tracker shows a real name, not an alias.
- **Motion:** full motion is 320 ms with the stated easing and translate keyframes. Reduced motion is 120 ms with no transform.
- **Touch targets:** every ledger, tracker and header control is ≥ 44 × 44 CSS px on a 390 px phone.
- **Comparison:** the table has a measure column plus one column per profile and a row header for rookie role. It fits the dialog.
- **Zoom:** 200 % zoom (1280 → 640 CSS px) has no horizontal overflow.

The existing suites still check the 320 px reflow (equivalent to 400 % zoom), dialog bounds, focus and save/reload at four viewports (`tests/browser.mjs`). They also check full Historical and Daily journeys with axe WCAG 2.2 A/AA (`tests/browser-full-run.mjs`). Accessible names stay stable: `Review & pick`, `Scout · 1 point`, `Compare <alias>`, `Draft <alias>`.

Not checked: VoiceOver on a physical iPhone, Safari text-size settings, and Windows High Contrast. WebKit is not installed in this workspace; CI runs the WebKit suite.

## What did not change

- The scouting policy, blind aliases, and the server's Historical reveal and Daily embargo are unchanged.
- The CPU draft, trades, simulation and scoring are unchanged. The simulation diagnostics' freshness hashes still match (`simulation_fresh_*` pass).
- The season book table is unchanged. It was not one of the top three obstacles.
