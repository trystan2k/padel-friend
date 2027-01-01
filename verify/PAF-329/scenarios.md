# PAF-329 verification scenarios (proposed)

Branch `feature/PAF-329-redesign-ranking-leagues` (PR #143). Mobile only, 390×844 (360 and 414 for layout), light and dark.
Accounts are `verify.*@example.com` with invented names. Each scenario owns its data, in its own community.
League results are seeded through the app's RPCs (propose and confirm). No seed edits standings or ranking rows.

| # | Proves (sub-issue) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Ranking by level, load all, own row (330, 331, 333) | member | community with 55+ ranked members, two with an equal level | Ranking tab: hero place, "of N", gap line; own row "(you)"; shared places; "Show more members" loads the rest, nobody twice; row opens the player's statistics; "How it works" sheet opens and closes. Place equals the one on Home and profile | `y4Zeg`, `SHsUD` |
| 02 | Only members read it; one header (329, 331, 333, 334) | admin, outsider | community with an active league | Tabs Overview, Ranking, Leagues keep the same vertical position; Back works; gear in the app header on Overview only and opens settings. Outsider opening the ranking, leagues and league URLs sees no name and no table | `y4Zeg`, `Fj5bc` |
| 03 | Ranking by league and failures (332, 333) | member | active league with results, next match with pairs | `?by=league`: hero by wins, "Full standings", "Next league match", tie rule text; unknown `by` opens the level view. A failed list read shows the message and "Try again", which recovers | `WF3uW`, `kMkqi` |
| 04 | Leagues tab sections (334) | admin, member | active, upcoming (one blocked), finished league | Season hero with place, headline and bar; "Up next" with the blocked reason; "Finished" with "You finished Nth"; "Open standings"; member has no create button | `Fj5bc`, `NbiHo` |
| 05 | No leagues (334) | admin, member | community without leagues | Admin: "Start the first league" with button. Member: "An admin can start the first league.", no button | `ACbEE` |
| 06 | Create a league (335) | admin | community with an active league | Submit empty: messages under the fields, focus on the first. End before start: "dates to fix". Season length text updates; "When I end it" hides Ends; row opens the active league; create once on double tap and land on the new league | `ik5JC`, `MYsDp`, `PmItI` |
| 07 | Edit with locked dates and upcoming league (335, 336) | admin, member | upcoming normal, upcoming blocked, active with a ranked match | Upcoming pages with their reason; "Manage" offers Edit and Activate only when allowed; edit the active league: dates locked with reason, save keeps values; member has no "Manage" | `EYNdM`, `p3ZC0`, `qKvLn`, `GUYoQ`, `IOR5D` |
| 08 | Active league and no results (332, 336) | member, admin | (a) 8 players with results, next match against the player ahead; (b) no results | (a) heading is true for the table, six rows plus "Show all", "All stats", "About this league"; no "End league" on a fixed-date league. (b) "Everyone starts at zero", create-match action | `ywfn7`, `DGxOS`, `ZjqR5`, `fr9le`, `VVxx4` |
| 09 | End a league, then a late result (332, 336, 337) | admin, member | manual league with results and one result waiting | Sheet names the winner and "1 result is waiting", focus on "Keep it going", Escape returns focus to "Manage". End: final page, heading, podium, "You finished Nth". Member confirms the waiting result: correction row appears; versions sheet; older version marked, one action back; unknown `?version=` shows the current table; audit list for admin only | `d6ANDN`, `xbIxj`, `zy3BE`, `m2gwlx`, `IjnhI`, `JK9XU`, `Cpzbx` |
| 10 | Finished without winner or results (337) | admin | closed league below the minimum; closed league without matches | "ended without a winner" with "Didn't qualify"; "ended without results"; no podium | `lHFZp`, `P0Xm1h` |
| 11 | Former member (337) | removed member | finished and active league, then the member removed | Notice "You're no longer a member of …", own place, table, no community links, no "Manage", Back to match history; ranking URL gives no data | `r9r34` |
| 12 | es and pt-BR, long names, 320px (329, 330) | es member, pt-BR admin | long names, plural and singular counts | Ranking, leagues, create, league and final pages: translated, ordinals, no raw key, no horizontal scroll at 320, targets at least 44px, no mid-word break in names | Layout only |

Release order (329, 331, 332) is not a journey: see `Not covered`.

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Screen reader pass (330, 333, 336, 337) | No screen reader in the run | Accessible names and focus asserted in 01, 06, 09; component tests |
| Old app keeps working after the migrations (329, 331, 332) | Needs the previous build against the new database | `main` tests run on the new schema during delivery |
| `Q65VP` player without a level (333) | Cannot be produced with real data | Component test |
| `G6xi3` audit list failure; other single-part failures (337) | Server reads during first load cannot be failed from the browser | Component tests |
| `m2gwlx` causes "result corrected/removed/recalculated" (337) | Only the late-confirmation cause is seeded | Copy and component tests |
| Admin level correction, erased account, rebuild (331) | Not observable as a journey | Integration tests |
| Season length across clock changes, tie rules of the headline (332, 335) | Table of cases | Unit tests |
| Code properties: unused styles and keys, docs, Pencil audit (338) | Not a journey | Lint, knip, review |

No scenario is preview only.

## Log

- Fix rounds: 0 of 3.
- All runs: local, test stack A, `f8ae125c`, dirty tree (`verify/PAF-329/` untracked), `--slow-mo=150`.
- `local-1`: 6 passed, 6 failed (02, 03, 07, 08, 09, 12). `local-2`: 9/3 (02, 09, 12). `local-3`: 10/2 (09, 12). `local-4`: 11/1 (12). The fixed failures were seed or spec errors:
  - 02: the outsider's refused reads are now allowed browser errors (`LEAGUE_FORBIDDEN`, `LEAGUE_NOT_FOUND`, HTTP 500 on the leagues URLs). **This widens what the scenario accepts: refused League pages answer 500 and log console errors.**
  - 03: expects "of 5 players". 07: edits the description before saving (an unchanged save shows no message). 08: seed now has exactly 8 players with results. 09: opens the waiting result from the dashboard "Review result" link.
- `local-5`: 10/2 (04, 12). An added 04 step for `NbiHo` (member without a result) was wrong: an active league gives every active member a row. Step and actor removed; the Leagues tab shot is now `Fj5bc-member`.
- `local-6` (final specs): 11 passed, 1 failed (12).
  - 12, **app defect**: names break mid-word. At 390 and 320: ranking hero gap stops, by level and by league (es, pt-BR). At 320: standings table on the league and final pages. No other check in 12 failed (raw keys, sideways scroll, 44px targets).
- `NbiHo` (active league, viewer without a place): not covered, not reachable with member data.
- Not reached by any scenario: `uhI5g`, `zXlDb`.
- Design comparison: 29 frames compared in light and dark against `local-4` screenshots (same app code as `local-6`); `NbiHo` not compared. `m2gwlx` compared only down to the top of the table.

- PAF-430 fix (uncommitted app change): `local-9` 12 passed, including 12. Fix rounds: 1 of 3.

- PAF-431 fix (uncommitted app change): 02 is strict again (both error allowances removed). `local-10`: 13 passed, including a temporary spec (removed afterwards) that saw HTTP 200 on the league list, create and detail pages for the outsider. This replaces the note under `local-4` about 500 answers. Fix rounds: 2 of 3.

- PAF-432 (uncommitted app change, owner: follow the frames): `local-11` 12 passed. Spec changes, each because the asserted item was removed: 01 "All 58 members" (was "ranked members"); 09 no "You finished" for a viewer on the podium (was "You finished 1st/2nd"), and "About this league" shows "closed manually" and no published line (was the published line). 12 listed frames match in light and dark.

- Final local run `local-12`: clean tree, `8a458b94`, 12 passed. Preview run `preview-1`: same SHA, 12 passed.
- Fix rounds, final count: 1 of 3 (owner's count: PAF-430, PAF-431 and PAF-432 are one round, closed by `local-12`; replaces the running counts above). Commits: `19f56a52`, `25fbf10d`, `5fe73bb7`.
- Final design comparison: `preview-1` 390 light and dark against frames exported again; 29 frames, `NbiHo` not reached. No new difference. Layout: `local-12` 360 and 414 (light) and 320 (es, pt-BR).
