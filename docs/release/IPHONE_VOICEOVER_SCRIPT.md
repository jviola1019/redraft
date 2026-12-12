# iPhone + VoiceOver acceptance script

One person, one physical iPhone (iOS 18 or later, Safari), about 20 minutes. Use a disposable local or staging account. Record each step as **Pass**, **Fail** or **Blocked**, with a sentence on what you heard or saw. Browser emulation and axe cannot replace this run. It is the open "physical device" release item.

**Setup.** Turn on VoiceOver (Settings → Accessibility → VoiceOver), keep Safari text size at default, and lock the screen in portrait. Open the app and sign in. Swipe right moves to the next element, double-tap activates, and the rotor (two-finger twist) jumps between headings.

| # | Step | Pass when |
|---|---|---|
| 1 | Home: swipe through the hero and the three steps. | Headline, "Start a draft" and "Play the daily challenge" are announced as buttons, in visual order. |
| 2 | Start a draft → choose Cleveland, 2018, seed `voiceover-1` → Enter the draft room. | Each select announces its label and current value. The draft room heading announces the team. |
| 3 | Rotor → Headings → "You're up. Make your pick." | The heading exists and the round/pick line is read before it. |
| 4 | Move to "Your picks". | Announced as a heading with "0 made · 9 to go". |
| 5 | Move into "Available prospects". On the first row, swipe through it. | Order: alias, role, height, weight, 40 yd, then "Scout · 1 point" (with the alias as description), "Review & pick", "Compare checkbox, not checked". No unlabeled buttons. |
| 6 | Double-tap "Scout · 1 point". | You hear the shared-report status. The row now reads "Scouted" and a percentage band. Points left drops to 11. |
| 7 | Check Compare on two rows, then activate "Compare" in the tray. | The dialog opens and focus lands inside it. Swiping reads a table: column headers are the two aliases, row headers are "Rookie role", "Role", "Height"… VoiceOver's table navigation works. |
| 8 | Close with the Close button, then reopen and close with a two-finger scrub (Escape). | Focus returns to the page. Nothing behind the dialog was reachable while it was open. |
| 9 | Review & pick on any row → "Draft this prospect". | The dialog leads with the rookie-role card. After drafting you hear "Pick 1 saved: <name>, <position>, <college>." The Your picks row shows the real name (Historical). |
| 10 | Jump to my pick, pick again, then Save. Close Safari, reopen, Continue your saved draft. | Progress and both picks survive. |
| 11 | Finish the draft (use Jump to my pick and pick the first row each time), then Simulate. | Progress is announced. Results heading "Here's what changed." You hear "Your five-season comparison is ready." No visual banner covers the verdict. |
| 12 | Move to "Your picks, five seasons later". | Table: each row header is a player name, cells read games, starts and "N of 5 seasons as a starter". |
| 13 | Season book tab → open 2018 → swipe a few rows. | Each row reads week, matchup, "Win 27–15" or "Loss …". The disclosure announces expanded/collapsed. |
| 14 | Settings → Accessibility → Display & Text Size → Larger Text, one step up. Repeat step 5 on one row. | Nothing is clipped or overlaps; no sideways scrolling. |
| 15 | Settings → Accessibility → Motion → Reduce Motion on. Make one pick. | The pick appears without sliding; the highlight ring still shows. |
| 16 | Daily challenge (fresh account/day): make one pick. | The Your picks row reads the alias and "identity sealed until 00:00 UTC", never a real name. |

**Accept** when steps 1–13 and 16 pass and 14–15 have no blocking issue. File every failure with the step number, a screen recording, and what VoiceOver said.
