# PAF-300 verification scenarios (proposed, waiting for the owner's approval)

Code on `feature/PAF-300-redesign-match-results` (`c5b7bb82`, PR #135). Mobile only, 390×844 (360 and
414 for layout), light and dark. Frames are in the Review Result Section (`XdzP1`) of
`docs/design/padel-friend-clubhouse.pen`.

Accounts are `verify.sNN-<role>@example.com` with invented names. Each scenario owns its data, in its
own community. "Organizer" is a member who published the match and is not a community admin, unless
said otherwise. "Admin" created the community and does not play, unless said otherwise. Played matches
are published through the RPCs and then moved into the past.

## Scenarios

| # | Proves (criterion) | Actors | Seed | Steps and expected result | Screens (frame) |
| --- | --- | --- | --- | --- | --- |
| 01 | Ranked League match from record to report; the estimate equals the official change; every action ends on a next step (300, 302, 304, 305, 308). Manual test 1 | organizer (plays), partner, two opponents | ranked match in an active League, four with levels, planned pairs, played; League start and memberships back-dated | Organizer records 6–3, 6–4. Outcome notice. Review names venue and League, "Autumn League adds a win", "Your level goes up · About +x", "They get 48 hours". Send, then "Result sent", "0 of 48 hours", "It confirms itself" equal to the deadline in the match timezone, level and league under "Nothing counts yet". Partner sees only "Something's wrong". Opponent sees score, sender, meaning and deadline, no "You won", approves: "Result confirmed", level line. Organizer opens the report: heading, games count, `LevelChange` delta **equals x**, League row, "approved by" the opponent, "More details" holds levels, strength, reliability, confirmation and history. Share copies the report address only. Plain rows are not buttons or links | `mychJ`, `lKv9B`, `GPo9z`, `alZmm`, `sLXK7`, `DsXAh`, `BcpYH`, `Dqhpx`, `lsvda` |
| 02 | Friendly: draw, third set switch, invalid set, time and court, offline, no level shown (303, 304, 305, 308) | organizer (plays), opponent, two others | friendly match, played | 6–5 and "Review result": button reacts, focus moves to set 1, helper "Fix set 1 first", no outcome notice. Sets filled with the buttons (44 px) and by typing. 6–3, 4–6: draw notice and third set switch; on, filled, off, on: numbers kept. Off. Review is the friendly variant: "No level changes", no number. Sheet: change court and time; 2026-10-25 02:30 asks for the offset; save. Offline "Send result": explained, nothing lost. Online, send: "No level or league changes" line left out. Opponent approves, confirmed with no level row. Report: "Draw, 1–1", no `LevelChange` | `lKv9B`, `wsXWA`, `XySt5`, `sutFE`, `AqK5W`, `NZk5H`, `alZmm`, `sLXK7`, `DsXAh` |
| 03 | 2–0 plus an unfinished third set; a stopped match counts as incomplete (303, 304; decision 2) | organizer (plays), opponent, two others | two unranked competitive matches, played | Match A: 6–2, 6–4, "Add an unfinished third set", 3–2; recorded as stopped, win stands; a finished 6–x third set is refused; review, send, approve; Scoreboard says "Not finished" for set 3. Match B: only 6–3 shows "Only one set was finished"; then set 2 2–3: range message, "We stopped here", "It counts as incomplete", "No level changes", no number; send | `bBkPc`, `fYzda`, `wsXWA`, `c0wbmu`, `sLXK7`, `DsXAh` |
| 04 | Sender did not play: a yes from each pair; last 24 hours; automatic confirmation (300, 303, 305, 308) | organizer (not playing), four players | match A with a result sent 30 hours ago (back-dated); match B with a result past its deadline, confirmed by the seed calling `process_due_match_event_results` | A: organizer sees "18 hours left" (or the value for the run), "30 of 48 hours", and a link to correct the score. Player sees "A/`name` sent it" and "One yes from each pair confirms it", approves: "You said yes. The other pair still has to answer", no "Something's wrong" afterwards. Player of the other pair sees "Your yes confirms it", approves: confirmed. B: report says "It confirmed itself"; a player who lost reads "You lost 0–2" | `JXjNs`, `sLXK7`, `pSEXy`, `DsXAh`, `BcpYH` |
| 05 | Score changed while reading; a second result is refused; a double tap sends one answer (300, 304, 305) | organizer (plays), admin, two opponents | two matches, one with a sent result, one with none | Opponent has the check screen open; admin corrects the score; opponent presses "Approve result": "The score changed", new score, asked again; double tap approves once (one confirmation, no error). Second match: admin is on the review step, organizer sends first; admin's "Send result" says another result is pending and keeps the draft | `sLXK7`, `DsXAh` |
| 06 | Dispute, then admin **keeps** it (302, 306). Manual test 2 | organizer (plays), partner, two opponents, admin, second admin | ranked match with a sent result | Opponent opens the sheet: seven reasons, none "outcome"; "Other" needs text; Escape and "Cancel" close and focus returns. Sends a note with a line break: "Dispute sent", "Disputed" pill, note quoted, "deadline is off", "Done". Partner of sender and the other opponent see the disputed state and note, no actions. Admin opens the **notification** and lands on the decision page: neutral Scoreboard, both sides; "Keep" needs a reason; "Keep result", message "Result kept. It is confirmed now.", report says an admin confirmed. Second admin, page already open, decides too: told it was decided, current state | `H6VcqC`, `Y0p4Wr`, `VH7by`, `CWJkF`, `s4xrbl`, `g0sY9`, `lHqej`, `gk9oP`, `BcpYH` |
| 07 | Dispute, then admin **voids** it (306, 308). Manual test 2 | organizer (plays), two opponents, a partner, admin | a ranked and a friendly match, each with a disputed result | Friendly sheet and decision page mention no level or league. Void needs a reason, red "Void result", message "Result voided". Players see "Result voided · It counts for nobody", League row only for the ranked one. Organizer and admin see their voided view; report shows no winner and no level change | `UIcZb`, `v3nSP`, `kLPas`, `mzwW5`, `W98Ao5`, `ZW4NG` |
| 08 | Dispute, then admin **enters the right score**; no promise it is final (304, 306). Manual test 2 | organizer (plays), admin, two opponents, partner | competitive match with a disputed result | Organizer who is not admin sees "correct the score", no "Settle dispute". Admin's match page has one "Settle dispute" entry. Decision page says "Players get 48 hours to check it", "Continue to score"; record page is filled in, "Send corrected score". The result is pending again, not confirmed; one yes from each pair confirms it, and each player sees the new score | `xoPOj`, `lxZZe`, `CWJkF`, `lKv9B`, `sLXK7`, `pSEXy`, `DsXAh` |
| 09 | Correction: request, cancel, enter, check, dispute, admin keeps (302, 307). Manual tests 3 and disputed correction | organizer (not playing), four players, admin | confirmed competitive match with court and time | Player: send needs a category and a text; "The organizer or an admin enters the right score"; "Request sent". A second request shows the open one. Admin cancels it; history keeps it. Player requests again; admin sees the category, enters a score that changes sets, outcome, teams, time and court. Player's check names each difference, "The current result stays valid until then"; approves: "You said yes". Opponent presses "Something's wrong", sends: correction disputed. Match page card shows the category; admin opens "Resolve result", keeps the confirmed result; official score unchanged, history lists it all. Admin's own request screen says "Next, you enter the right score." | `N6dNk`, `adujr`, `U9710`, `oovY8`, `s5TRC`, `E2ZXi`, `TSj3J`, `CBxOY`, `aOYVT` |
| 10 **preview only** | An accepted correction is applied; admin replaces and voids a disputed one (307, 308). Depends on the result repair job. Manual test 3 | admin, four players per match | three confirmed matches, played | A: request, enter new score, both pairs approve (three players and the admin): "The new result is being applied", then "applied"; report shows the new score and says it was corrected. B: disputed correction, admin accepts the corrected result, applied. C: disputed correction, admin voids; after it applies, the match is voided, not "Confirmed", and no report shows a winner. One job a minute: long waits | `zLhL4` (only if still applying at capture), `w0xOLB`, `ZW4NG`, `BcpYH` |
| 11 | Several groups: the waiting group first, every action per role kept (300, 308) | organizer, admin, twelve players | match with three groups (confirmed, disputed, pending), a match with two groups (one pending, one without result), a match with two confirmed groups | Viewer in the pending group: "Group N is waiting for you or …", own Scoreboard first with both actions; rows with pills; pick confirmed (report), disputed and empty groups; a notification-style address opens that group, a wrong value is ignored. Member who did not play: rows only. Admin and organizer: record the missing result, correct, settle. After the viewer approves: outcome screen, "Done" back to the groups. All confirmed: "All 2 confirmed" | `GMcbD`, `vdSg7`, `lUTwf`, `TRc3h`, `u0AZIu`, `mKDWO`, `ehU5p`, `u6KFJb`, `creKZ`, `DsXAh` |
| 12 | Blocked Ranked result; access to the new routes; report not available (300, 306, 307) | player, organizer, admin, admin of another community, outsider, signed-out visitor | ranked match with a pending and one with a disputed result, one player's membership moved after the played time; a private confirmed match | Blocked: "Can't count as Ranked yet", no approve, no promise it confirms itself; decision page offers "Correct result". Decision address as player, organizer and other community's admin: "not available", no names; signed out: login. Correction address as outsider: not available. Member who can open a match but not its results sees the unavailable report | `o6Tg2`, `w5Fki`, `brGQc` |
| 13 | es and pt-BR; 200 % text; keyboard (301, 303). Manual test 4 | es player, pt-BR player, organizer | long names and venue; a match to record, a pending result, a disputed one, an open correction, two groups | es and pt-BR on record, review, check, dispute sheet, dispute sent, correction check, report and groups at 390 and 320 px: no raw key, "null", clipped action or overflow. At 200 % text (asserted doubled): sheet actions stay reachable, focused controls not under the sticky bar. Set score filled by keyboard; its error is linked to the field | layout and copy only |

## Not covered

| Criterion | Reason | Covered elsewhere |
| --- | --- | --- |
| Web Push for result and dispute notices; real email | Preview cannot send them | Unit and integration tests |
| Screen reader: error announced, focus and change announcements, time not read every minute (301, 305) | No screen reader in the run; 13 asserts only roles and links | Component tests; owner by hand |
| Phone keyboard over a bottom sheet, safe area, drag to close (301 manual test) | No real device | Partly component tests; owner by hand |
| Real device text scaling | 13 only emulates 200 % | – |
| Sheet cannot close while a command runs; removed trigger focus fallback | Needs a held request; narrow | Component tests |
| Deadline passes while the page is open; "It is being confirmed" | Needs the auto-confirm job or a 48-hour clock mid-run | Unit tests (`use-result-clock`, review UI) |
| Level late: "Your level updates soon" | Cannot be delayed | Component tests |
| "Could not load" states and failed reads of results (`flqWB`, groups never "No result yet") (300, 308) | A read cannot be forced to fail on the server-rendered page | Component and page tests |
| Estimate `unavailable` for later match, missing level, inactive; level 0 or 7; outsider and anonymous; writes no row, takes no lock (302) | Server rule, not a journey | Integration tests |
| Old requests without category, unknown category, repeat command, removed or former admin gets no notice (302) | Server rule | Integration tests |
| Every score from 0–0 to 7–7; each outcome and meaning row per viewer side; each of the seven reasons sent; `CLASSIFICATION_INCORRECT`; `ALREADY_OPEN`/`BASE_CONFLICT` races (303, 304, 306, 307) | Rule tables | Unit and integration tests |
| Deleted or provisional player, emoji names (`GFvjR`) | Needs account deletion in seed | Component tests |
| Share sheet itself and closing it | Native dialog; 01 tests the copy fallback | Unit tests (`share-link`) |
| Contrast AA, 272–640 px containers, no literal values or copy, no unused styles or keys (301, 308) | Not a journey | Lint, component and copy tests |
| Pencil additions, approval matrix and code comments updated, `db:types:check`, privacy coverage, `complete-check` (300, 302) | Not browser behaviour | Committed files, `complete-check`, CI |
| Request withdrawn while the score is being entered (finding O-1) | Known, recorded as observed | – |

All eight sub-issues delivered (PAF-300) is the sum of 01–13.

## Log

Local round, 2026-12-30, sha c5b7bb82 (dirty: the untracked verify/ inputs).

- local-1: 13 failed (spec errors). local-2: 10 failed, 3 passed. local-3: 4 failed, 9 passed.
- local-4: 11 passed, 2 failed (03 and 07), both only on soft assertions that show app defects:
  - 03: an unfinished set is announced to screen readers as "In progress", not "Not finished".
  - 07: after voiding on a single-group match, "Result voided. It counts for nobody." is not shown.
- Expectations adjusted while triaging: 05 ends on "You said yes" (the admin sent the score, so each pair answers);
  11 reads the finished match as an admin who did not play; 12 expects "Continue to score" on the decision page
  and opens the unavailable report as a signed-in non-member of a public community.
- Not run locally: 10 (preview only).

Fix round 1 of 3, 2026-12-30.

- Owner approved the four expectation changes (05, 11, 12 twice) and the extras (frames updated apart).
- Fixed: PAF-415 (voided message), PAF-416 ("Not finished"), PAF-417 (avatar at 200% text), PAF-418 (focus ring).
- Green: typecheck, lint, test:unit (7335), 10 affected E2E tests. Verify local round not rerun yet (waits for the commits).

- local-5 (sha 257b6461, clean tree): 13 of 13 passed, preview-only 10 not run. No scenario or seed changes.
- preview-1 (sha c29e47a7): no scenario ran (exit 2). `10-applied.sql` failed with
  `RESULT_AMENDMENT_CANDIDATE_VERSION_CONFLICT`: the seed helper disputed candidate version 1.
- Fixed: the helper reads the candidate version; scenario 10 opens history entries to find its matches and waits on
  the open page for "Correction applied". Scenario 10 passed alone on the local stack; frames `zLhL4`, `w0xOLB`,
  `ZW4NG` matched in light and dark. Needs a fresh preview deploy.
- preview-2 (sha 8762d48a): 12 scenario runs passed, 2 failed (exit 1); preview-only 10 passed.
  09: "Send dispute" got `unavailable` after 15 s. 11: a match page took over 40 s, then the next load was aborted.
  Both read as preview slowness (cause not confirmed); both passed on local-5. No scenario changed.
  50 frames compared at 390 light/dark. Open, low: "Court Court 2" in the report details; the invalid-set card stacks
  its label unlike `wsXWA`; "Result kept" shows over the disputed card for under 3 s.
- Fix round 2 of 3 (on `8762d48a`, uncommitted): PAF-419 court named once; PAF-420 invalid set stays on one row at 390;
  PAF-421 the dispute decision waits for the re-read before opening the match. Each has a regression test that failed
  before the fix. Typecheck, lint, 7340 unit tests and 8 affected E2E tests passed. Scenarios 09 and 11 unchanged; no
  verify round run.
- preview-3 (sha 1c01b1e9, fresh deploy): 12 scenario runs passed, 2 failed (exit 1); preview-only 10 passed.
  01 and 04: after "Approve result" the app showed "Could not confirm this change" with "Retry review". Read as a slow
  preview (environment, cause not confirmed). Not rerun. 09 and 11 passed. No scenario changed.
- local-6 (sha 1c01b1e9, clean tree): 13 of 13 passed, preview-only 10 not run.
  Design, 390 light/dark: PAF-420 (preview and local) and PAF-421 (preview) confirmed; PAF-419 seen on local only, as
  preview 01 stopped before the report. `GFvjR` and `gk9oP` are captured by no scenario.
- local-7 (sha cc4c3ccc, clean tree): 13 of 13 passed, preview-only 10 not run.
- preview-4 (sha cc4c3ccc, fresh deploy): 10 scenarios passed, 4 failed (exit 1). Not rerun. No scenario changed.
  04, 05, 10: approve, send and dispute decision cancelled by the database statement timeout (environment).
  09: the dispute was accepted and reads returned "disputed", but the page did not change before the test timeout
  (unexplained). 10 also: a timed-out background read showed "Something went wrong!" on an open page.
  Design, 390 light/dark: PAF-419 and PAF-420 confirmed on both targets; no new difference from the frames.
- local-8 (sha a5c5dc04, clean tree): 13 of 13 passed, preview-only 10 not run.
- preview-5 (sha a5c5dc04, fresh deploy): 13 runs passed, 1 failed (exit 1). Not rerun. No scenario changed.
  09: "Send corrected score" was cancelled by the database statement timeout (environment). The wait after it,
  /sent|Correction/, passes before the send ends and should wait for the receipt instead.
  10 passed; one read over 15 s left "Resolve result" offered for at least 15 s after "Decision recorded".
  Design, 390 light/dark: no new difference from the frames.

Fix after preview-5, 2026-12-31 (on a5c5dc04, uncommitted).

- App: after a command whose re-read fails or passes 15 s, the old result actions stay held until newer data arrives.
- 09: the wait after "Send corrected score" is now the match address and "Corrected result in review", not
  /sent|Correction/. 10 had no wait there at all and got the same one. What each proves is unchanged; no timeout changed.
- The other scenarios were checked for the same pattern: none found. No verify round run.

- local-9 (sha 21bc666b, clean tree): 13 of 13 passed, preview-only 10 not run.
- preview-6 (sha 21bc666b, fresh deploy): 14 of 14 runs passed, 10 included. No scenario changed.
  Longest command wait 3.9 s, so the held actions were never shown; no statement timeout in the preview database.
  13 es: the report screenshot shows the match page, because the step waits only for the address (scenario weakness,
  also seen in preview-3; not changed). Design, 390 light/dark: no new difference from the frames.
