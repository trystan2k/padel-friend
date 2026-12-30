# PAF-291 verification scenarios (proposed)

Code on `feature/PAF-291-match-detail-redesign` (`71aed1b6`, PR #134). Mobile only, 390×844 (360 and 414
for layout), light and dark. Accounts are `verify.*@example.com` with invented names. Each scenario
owns its data, in its own community.

| # | Proves (criterion) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Players, time, place and one action before joining; venue address (293, 295) | member, organizer | competitive match in range at a saved venue with address, price, notes, one full group and 2 more; a second match whose saved venue was renamed | Member sees names, levels, average, address, Details and "Also playing", joins directly, and is in a filling group with "Share match" and no status card. The join is announced, with no success line left on screen. The renamed venue shows no address | `fo8Zn`, `PNmYG` |
| 02 | Join the community from the match, no dead end (295) | two non-members, admin | ranked match in an instant community and one in an approval community | Instant: join community, focus moves to the match button, then join. Approval: "… is checking your request", still so after reload, no match button | `JLqMT` |
| 03 | Request, approve, decline, request again; no promised place (296) | two requesters, organizer, returning organizer outside the range | friendly and unranked matches that need approval; a level-range match the organizer left | Pending card holds no place. Approved into a filling group shows "Your group is filling". Declined shows "Request again". The organizer outside the range rejoins and is seated at once, with no request. No success line stays on screen after requesting or rejoining. The create form refuses a range that excludes the organizer's level, and publishes nothing (no edit form has range fields) | `eYIgj`, `nNzWb`, `Za6r4`, `NWqBP` |
| 04 | Reserve queue, moving up, limit, closed; no player told they play before four (294, 296) | two players, organizer | queue match; match at its registration limit; closed match with a player in an unfilled group | Join as "reserve", with no success line left on screen; a playing player leaves and the open page says "You moved up". Limit and closed offer "Find another match", with no disabled button. Closed unfilled: "You didn't get to play" | `SYMLa`, `vZO5e`, `tYXlh`, `t1ywa` |
| 05 | Leave, rejoin, removal reason (296, 297) | player, organizer, removed player | open match; closed match with a player who left and one removed | Leave with the dialog, "You left this match", rejoin. Organizer removes from the Players page with a reason; the player sees it and can rejoin. After closing: no rejoin, a way forward | `Lo5ki`, `qdCyr`, `rnFT7`, `L54S5` |
| 06 | Players page (297) and pairs privacy | player, organizer, non-member | two full groups (one paired), a filling group, then a queue match | "All players" and a group row (focus on that group), Back, direct address. Summary counts only the real queue. Only the organizer has Remove. Non-member sees names but no pairs | `xC04T`, `ZCoJN` |
| 07 | Started match and what happens next (298) | organizer who plays, player, reserve | two started matches (one with a reserve), moved into the past | Organizer: "Record result", records it, page then shows the result with the scoreboard; the other player can approve. Player without permission: no bar. Reserve: status and "Find another match" | `iXRPp` |
| 08 | Everything an organizer could do still works (291) | organizer, player | one-group match; full group to pair; match for a big change | One-group "All players" row. The Pairs card is directly below the hero. Set, change and clear pairs; edit time (player is asked to reconfirm); add a player; transfer offered; cancel leaves "Find another match" | `W24p2`, `iMmhW` |
| 09 | Invitations and access (291, 295) | invitee, second invitee, outsider | invite-only matches, one of them full; a private community match | One bar with Accept and Decline, also when full. Declined has "Find another match". Outsider gets "not available" on detail and `/players`, and no names | Layout only (`Fyhbv`) |
| 10 | Three languages, 200% text, keyboard, offline (291, 295, 297) | es player, pt-BR player, en player | long venue and player names, a filling group and a queue | es and pt-BR on detail and Players: no raw key or overflow. At 200% text (asserted doubled) the group row stays readable and focused controls are not under the sticky bar. Offline: the page says so and the write is refused | Layout only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Anonymous and unreadable-match API results; no user ids in the roster; `venue_address` output otherwise unchanged | Not observable in the browser | Integration tests |
| Group, queue and average tables for 0 to 12 players; forecast equals the server; timezones and daylight saving | Rule level, not a journey | Unit and forecast integration tests |
| Held places while players reconfirm (card and page agree) | Narrow server state | Unit tests |
| Loading and failed-read states (players unavailable, community read failed) | Cannot force a read failure on either target | Component tests |
| Screen reader pass | No screen reader in the run | None: owner to check by hand |
| Real device text scaling | No real device; 10 emulates it | Partly scenario 10 |
| Frames added in Pencil; approval matrix updated; `complete-check` green | Not a browser behaviour | Committed files, `complete-check` and CI |
| Sent-result pages (PAF-305), expired request card (PAF-316) | Out of scope | – |

No scenario is preview only.

## Log

- Sign-off, code `344cdb34`: `local-13` 10/10 on a clean tree; `preview-2` 10/10 (deployment 8944332827).
  390 light and dark on `preview-2`: the 20 planned frames match, with only the differences PR #134 lists;
  `Fyhbv` and scenario 10 are layout only and match. Create form: the help line and error match `ekbYa` and
  `vAxZh`; the rest of that step is drawn differently and is not part of this issue. Report:
  `report.html`, overall "OK with gaps", waiting for the owner to validate.
- Since `preview-1`: the fixture waits 60 s for sign-in (`6c803616`); this issue's specs wait 45 s
  (`344cdb34`). This replaces "Not fixed" in the `preview-1` table below.
- Fix round 2 of 3: PAF-414 (a refresh moved the scroll position), found by scenario 10 on preview-1. The
  03 and 04 failures of preview-1 were slow responses; waits were raised, no assertion changed.
- Fix rounds: 1 of 3. Sub-issues: PAF-411 (organizer's own request, `cb656ff5`), PAF-412 (success line
  after joining, `c11efd4d`), PAF-413 ("Pairs" card below the hero, `4610f4c8`).
- The owner approved the changes to 01, 03, 04 and 08 that go with those fixes. The defect and the three
  differences recorded below for `71aed1b6` are what fix round 1 addresses.

### Local runs, code `4610f4c8`, fix round 1

| Run | Result | Cause |
| --- | --- | --- |
| local-8 | setup error | 03 seed: the highest level must not be below the current one |
| local-9 | 10/10 passed | Inputs not yet committed (`dirty`) |
| local-10 | 10/10 passed | Final local run, code `9c6b0647` (`4610f4c8` plus these inputs), clean tree |

No app defect failed an assertion in `local-10`.

### Preview run `preview-1`, code `910ef4c4`: 7/10

| Scenario | Class | Cause |
| --- | --- | --- |
| 03 sign-in | environment | The auth token request took 12.9 s (0.3–2.2 s elsewhere in the run); the fixture waits 15 s. Not fixed: `e2e/verify-fixture.ts` |
| 04 reserve | environment | The join request took 10.5 s (0.1–1.6 s for other writes), then the page re-read; the wait ended at 15 s |
| 10 keyboard | app defect, older than this branch | A background `router.invalidate()` restores the scroll position it saved when it started, so it undoes the scroll to a newly focused control, which ends under the sticky bar |

- This issue's specs now wait 45 s per assertion (`expect` in `helpers.ts`); no assertion changed.
- 10 is unchanged and stays able to fail. Local passes because a refresh takes milliseconds there. With
  server functions delayed 800 ms, a Tab during a refresh reproduces it (`y` 1662 → 1244, 138 px under).
- `local-12`: 10/10, with these changes uncommitted.

Design comparison, 390 light and dark, `local-10` (this replaces the `local-7` differences below):

- `PNmYG`, `Za6r4`, `t1ywa`, `iMmhW`: **match**. The success lines are gone and the "Pairs" card is under
  the hero. The organizer's rejoined page is a new screen with the court and no status card.
- Create form with a refused range: no frame planned for this issue, not compared. Seen in both themes.
- Every other frame keeps its `local-7` verdict: its screenshots are unchanged apart from match times.
- Still not covered: `Za6r4` approved into a group, approved as reserve and expired; `xC04T` "Not playing"
  and "Awaiting reconfirmation"; `JLqMT` "checking your request" has no frame.
- Still seen: at 200% text, player names break mid-word on Players and in the group row.

### Local runs, code `71aed1b6`, uncommitted inputs (`dirty`)

| Run | Result | Cause (all seed or scenario errors, none repeated) |
| --- | --- | --- |
| local-1 | setup error | 02 seed: League start in the past |
| local-2 | setup error | 06 seed: pairs take attempt ids, not user ids |
| local-3 | 5/10 | 12-hour times in `en-US`; ambiguous text locator; pairs hero has no "Team A"; past-match link lookup; edit page stays open after save |
| local-4 | 7/10 | 01 helper says "one more"; 07 needs a played time; 08 confirm button is behind "Review changed terms" |
| local-5, local-6 | 9/10 | 07: played-time field locator; approving player was on the submitter's team (seed order) |
| local-7 | 10/10 passed | – |

### App defect (not caught by an approved assertion)

- **03, organizer's own request cannot be approved.** The organizer who left a level-range match and
  presses "Rejoin" is told "Your request needs your approval" and gets Approve and Decline for
  themselves (`Za6r4-own-request`). `decide_match_registration` refuses:
  `Creator cannot decide their own registration` (checked with SQL on stack A, rolled back). Only
  the organizer may decide, so the request can only expire. Approve was not pressed in the browser.
  Scenario 03 passes because it only checks the message and the jump to the queue; asserting the
  approval changes what it proves and needs approval.

### Design comparison, 390, run local-7

Dark frames were not rendered (Pencil read only): dark screenshots were compared with the light
frames, and background, surface, deep green and green were sampled against the Pencil variables.

| Scenario | Frame | Light | Dark | Notes |
| --- | --- | --- | --- | --- |
| 01 | `fo8Zn` | match | match | |
| 01 | `PNmYG` | difference | difference | "Your place is confirmed." under "Share match" after joining |
| 02 | `JLqMT` | match | match | "checking your request" has no frame |
| 03 | `eYIgj`, `nNzWb`, `NWqBP` | match | match | |
| 03 | `Za6r4` | difference | difference | cards match; "Request sent to the organizer." stays at the page end. Approved into a group, approved reserve and expired: not covered |
| 04 | `SYMLa`, `vZO5e`, `tYXlh` | match | match | |
| 04 | `t1ywa` | difference | difference | cards match; "Your place is confirmed." under "Share match", also for a reserve player |
| 05 | `Lo5ki`, `qdCyr`, `rnFT7`, `L54S5` | match | match | |
| 06 | `xC04T` | match | match | "Not playing" and "Awaiting reconfirmation": not covered |
| 06 | `ZCoJN` | match | match | |
| 07 | `iXRPp` | match | match | |
| 08 | `W24p2` | match | match | |
| 08 | `iMmhW` | difference | difference | "Pairs" card is below "Change of plans?"; frame and plan put it under the hero |
| 09 | `Fyhbv` | match (layout) | match (layout) | invitation content is PAF-317, not built here |
| 10 | layout only | match | match | at 200% player names break mid-word on Players and the group row |
