# PAF-272 verification scenarios (proposal, awaiting approval)

Accounts: own `verify.*@example.com` accounts, onboarded by seed, each scenario with its own community and matches. Both targets run all scenarios. Mobile 390x844, light and dark; 360 and 414 for layout on local.

| # | Proves | Actors and seed | Steps and expected result | Screens (frames) |
| --- | --- | --- | --- | --- |
| 01 | 276 set pairs; 276/275 court only with real pairs; 274 caller's own group; 275 main action visible | organizer (playing) + 3; full predefined-teams match in 3 days | Player Home: four avatars, no court. Organizer: Match detail, Set pairs with the keyboard, save. Player Home: court with their pair on the left, balance line, "Open match" within the first screen, directions link | `hULFU`, `iMmhW`, `aK81P`, `w0NGot`, `ZCoJN`, `hKncV` |
| 02 | 276 change and clear; nobody else can | organizer + 3; pairs already set | Organizer changes the split (player Home follows), then clears (player Home back to avatars). Player and organizer views: player has no pair controls | `w0NGot`, `aK81P`, `hULFU` |
| 03 | 276 pairs vanish after a player change; 274 reserve never gets a group | organizer + 4; pairs set, fifth on reserve | A player leaves. Organizer sees "players changed"; no court on Home or Match detail; the promoted player sees the group | `kLaMz`, `hULFU` |
| 04 | 275 reserve state | organizer + 4; full match, fifth on reserve | Reserve's Home: "on the reserve list, place 1", no court or group | `qM5uU` |
| 05 | 276 result starts from the pairs, and can change | organizer + 3; pairs set, match moved into the past | Record result: teams equal the planned pairs with the note; swap two players, send; accepted | `mychJ` |
| 06 | 275 open places; 274 only joinable matches, places left | player with no match; community with one joinable match, one full, one outside their level | "Your court is waiting" with count 1; only the joinable match listed with places left; "Find a match" opens Matches | `UESso` |
| 07 | 275 no match and no places; 272 nothing invented | new player in a public community with no matches | "No match planned yet", real member count, "Create a match"; no chart, no level change | `tcgh1` |
| 08 | 275 attention rows; 274 one result carries score, submitter, deadline; level change and chart from real history | players with two confirmed results and one pending; one join request | Reviewer's Home: score, "From …", due time, level change and chart. Organizer's Home: "1 player wants a place". Each row opens its page | `hKncV` |
| 09 | 272 copy in three languages; 275 no horizontal scroll, one `h1`, no floating controls | player with a next match, in `es` and `pt-BR`, long venue and name | Home renders translated, one `h1`, no language or theme controls, no overflow | `hKncV` (layout) |
| 10 | 275 switching community resets sections | player in two communities with different next matches and ranks | Switch community: next match, places and rank are the new community's only | `hKncV` |

Any console error (including hydration warnings) or HTTP error fails a scenario.

## Not covered

| Criterion | Reason |
| --- | --- |
| 276 race, uneven split, wrong group, community admin rejected | The UI cannot produce them; integration tests |
| 276 ratings, statistics and standings unaffected; erasure; database types | No screen; integration tests and `complete-check` |
| 274 failed roster read; 272/275 per-section error, partial and loading states | Cannot be induced on the preview; unit and component tests |
| 274 no other player's user id; calls per read measured | Payload test and measurement, not visible |
| 273 component frames in isolation, court 272 to 640px, guest header unchanged | Components are only judged inside Home and Match detail; component and visual tests |
| 275 targets of 44px, WCAG AA contrast, screen reader, 200% text | Need manual or audit tooling |
| 275 hydration in every timezone | Only the runner's timezone |
| 276 frames approved before UI; 273 no literal values; 272 approval matrix | Process and lint checks, not app behaviour |
| Frame `xz4Pe` (sheet error after players change) | Needs a change while the sheet is open; component test |

## Log

- Fix rounds: 0 of 3.
- local-1: 9/11 passed. Scenario errors (1st time): 03 expected the toast "You left the match." but the page shows "You left this match. …" after leaving; 05 regex needed a gap between two names that the page text has none of. Both fixed; no scenario proof changed.
- Data notes: onboarding levels take one decimal (3.8, 3.7, …); 01's match is Ranked (Autumn League) so the frames' Ranked pill can be compared.
- local-2: 11/11 passed, sha 31e8940a, clean tree. No app defect found. Fix rounds: 0 of 3.
- Weak spot, 10: both communities have a next match, so "places" is only proven absent in both, not switched.
- Also not covered: "Not ranked" row (tcgh1), ten-bar chart, "both pairs average" line, another event time zone, dark Pencil frames (dark judged from tokens).
- preview-1: 11/11 passed, sha 31e8940a, deployment 8881677640. 390 comparison repeated; report.html written: OK with gaps.
