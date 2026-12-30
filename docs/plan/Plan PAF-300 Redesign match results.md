# Plan PAF-300: Redesign match results (record, approve, dispute, correct and report)

Sub-issues: PAF-301 to PAF-308. One branch `feature/PAF-300-redesign-match-results`, one PR to `main`, one commit per sub-issue (no issue ID in commit subjects, bodies or the PR title).

## Task analysis

- **Objective:** bring the "Review Result Section" (`XdzP1`) to the app: record, check, approve, dispute, settle, correct and report a result, without losing any action that exists today.
- **Dependencies:** PAF-273, PAF-278, PAF-285 and PAF-298 are Done and in the branch. Pencil file open and reachable. Test stack A at migration `20261231090000`. No prerequisite is missing.
- **System impact:** one additive migration (new estimate function, one nullable column, more recipients for one notice, one extra field in the notification context), two new routes, a rebuilt record page, match result page and match report. Rating maths, the 48-hour rule, who may approve and the background repair job do not change.
- **Pencil and matrix changes the issue calls "uncommitted":** already in `main`. The tree is clean and every named frame exists in the committed file. `DsXAh` and `Y0p4Wr` are not in the matrix yet (added in unit 308).

### What already exists, and the real gaps

| Piece | State | Gap to close |
| -- | -- | -- |
| `BottomSheet`, `PageHeading`, `Scoreboard`, `LevelChange`, `SwitchRow`, `RadioChip`, `OptionCard`, `ListCard`, `ProgressMeter`, `StickyActions` | Built, to the description in PAF-301 | None. Do not rebuild |
| `ListRow` | Has `isStatic` | No `red` tone |
| `ResultRow` | Built | No number tile, no status text at the end |
| `GlyphTile` red tone | Built | None |
| Icons | Most exist | `pause`, `equal`, `circle-slash`, `gavel`, `map-pin` |
| `SetScore`, `FactList` | Missing | New |
| `MatchResultScoreboard` | Wraps `Scoreboard` | Passes no viewer side, title or pill |
| `getResultDisputeResolutions` | Server function exists, no caller | Needed to recognise a voided result (see Risks) |

### Decisions

| # | Decision | Source |
| -- | -- | -- |
| D1 | An admin's score is a new version that players check for up to 48 hours. Copy: "Players get 48 hours to check it" | Parent default 1 |
| D2 | "We stopped here" under the last unfinished set | Parent default 2 |
| D3 | Estimate for the caller only; no number when unreliable | Parent default 3 |
| D4 | Extra report sections in one closed "More details" | Parent default 4 |
| D5 | Fourth category "Something else" (`OTHER`) | Parent default 5 |
| D6 | Build `DsXAh` and `Y0p4Wr`; record approval in the matrix | Parent default 6 |
| D7 | Routes: `_protected.matches.$eventId.results.$proposalId.dispute.tsx` and `_protected.matches.$eventId.results.$proposalId.correction.tsx`. They match the flat dotted convention, and `$eventId` already renders `<Outlet />` for children | Confirmed here |
| D8 | `s5TRC` (check a correction) lives on the same `/correction` address as the request. PAF-391 says its screens "use the same address" | Confirmed here |
| D9 | Only the creator or a community admin can ask for an estimate, as for `submit_match_event_result`. This also stops a player from trying team combinations to learn other levels | Planner |
| D10 | The result dialogs move to `BottomSheet` in the units that rebuild them (306, 307), not in 301, so they are not touched twice | Planner |

## Approach

- **Solution:** close the component gaps, add the data, put every sentence-deciding rule in pure tested functions, then rebuild the screens on top. Existing commands, hooks and server functions stay: `useMatchResultReview`, `useCorrectionCommand`, `useMatchResultFreshness`, `useUpdateGuard`.
- **Why this is the simplest fit:** `$eventId` already loads the event, proposals, amendments, admin flag and caller id, so the new routes read the parent data instead of adding readers. Rejected: a separate "sent", "confirmed" and "dispute sent" route. The issues ask for the same route, and the state is known from the command answer.
- **Components to create:** `src/components/ui/SetScore/`, `src/components/ui/FactList/`, `src/features/matches/result-rules.ts`, `ResultMeaning.tsx`, `use-result-clock.ts`, `result-comparison.ts`, `use-record-result.ts`, `RecordPlayersStep.tsx`, `RecordScoreStep.tsx`, `RecordReviewStep.tsx`, `ResultPlayedSheet.tsx`, `MatchResultSent.tsx`, `MatchResultOutcome.tsx`, `DisputeDecisionPage.tsx`, `ResultCorrectionPage.tsx`, `MatchResultGroups.tsx`, `src/lib/share-link.ts`, two route files, one migration.
- **Components to modify:** `ListRow`, `ResultRow`, `Icon`, `MatchResultScoreboard`, `RecordMatchResultPage`, `MatchResultReview`, `MatchResultPending`, `MatchResultDetail`, `MatchResultRejectDialog`, `MatchResultCorrections`, `MatchResultAmendmentCard`, `ResultCorrectionDialog`, `ConfirmedGroupDetail`, `notification-target.ts`, the `$eventId`, `record` and `groups.$groupId` routes, locales.

## Design map

All frames use existing tokens. **New tokens: none.** One frame serves both themes. Every screen: `TopBar titleAs="p"` with `PageHeading` as the only `h1`.

| Screen / state | Frame | Components (reuse unless marked) | New tokens |
| -- | -- | -- | -- |
| Set score valid / invalid | `P4zZva` / `yedv4` (`u0j1tz`) | **SetScore (new)** on Base UI `NumberField` | None |
| Record: players | `mychJ` (exists) | Stepper, PageHeading, StickyActions | None |
| Record: score, win / draw / invalid | `lKv9B` / `XySt5` / `wsXWA` | Avatar, SetScore, SwitchRow, Notice, StickyActions | None |
| Record: review, win / incomplete / friendly | `GPo9z` / `c0wbmu` / `NZk5H` | Scoreboard, **FactList (new)**, StickyActions | None |
| Record: change time or court | **To add** | BottomSheet, TextField | None |
| Sent: just sent / last 24 hours | `alZmm` / `JXjNs` | Scoreboard, Card, ProgressMeter, FactList | None |
| Check result | `sLXK7` | Scoreboard, FactList, StickyActions | None |
| Approved and confirmed | `DsXAh` | Scoreboard, FactList, Button, ghost link | None |
| Approved, other pair still to answer | **To add** | Same as `DsXAh`, "Pending" pill | None |
| Dispute sheet | `H6VcqC` | BottomSheet, RadioChip, Notice, textarea | None |
| Dispute sent | `Y0p4Wr` | Scoreboard, FactList | None |
| Admin decision: enter score | `CWJkF` | Scoreboard, FactList, OptionCard, StickyActions | None |
| Admin decision: keep / void | **To add** | Same, with reason field | None |
| Result voided | **To add** | Scoreboard with neutral pill, FactList | None |
| Request a correction, admin or organizer | `adujr` | Scoreboard, RadioChip, textarea | None |
| Request a correction, player; Request sent | **To add** | Same, with player helper; FactList | None |
| Check a correction | `s5TRC` | Scoreboard, FactList, StickyActions | None |
| Correction being applied | One line of text; screens are PAF-391 | Notice | None |
| Match report | `BcpYH` | Scoreboard, LevelChange, FactList | None |
| Results of several groups | `GMcbD` | Scoreboard, SectionHeader, ListCard, ResultRow | None |
| All groups confirmed; viewer did not play | **To add** | Same as `GMcbD`, without main Scoreboard or actions | None |

### Pencil additions

The implementer of the unit adds the frame before coding it, through the pencil MCP and with the `design-system` skill loaded. Each one is composed from existing components. The caller shows them to the user together with `DsXAh` and `Y0p4Wr` at the approval step.

| Unit | Addition |
| -- | -- |
| 301 | `u0j1tz` invalid: message action "We stopped here" |
| 304 | Same action on `wsXWA`; time and court sheet; align `mychJ` with the new page frame |
| 305 | "You said yes. The other pair still has to answer." |
| 306 | `CWJkF`: first option meta becomes "Players get 48 hours to check it"; Keep and Void states with reason field; "Result voided" |
| 307 | `adujr`: "Something else"; player version of the helper; "Request sent" |
| 308 | `GMcbD`: all groups confirmed; viewer who did not play |

## Order and parallel work

```text
301 (components) ─┐
                  ├─> 303 ─> 304 ─> 305 ─> 306 ─> 307 ─> 308 ─> final gate
302 (database) ───┘
```

- **301 and 302 can run at the same time.** They share no file, and 301 needs only unit tests. 302 owns test stack A while both run.
- **303 waits for 302** (shape of the estimate).
- **304 to 308 run one after another.** 304 and 305 have no dependency on each other, but both rewrite `match-result.styles.ts`, `MatchResultPending.tsx` and the three locale files.
- Only one session at a time runs a database command (`pnpm test`, `test:integration`, `test:e2e`, `test:changed`, `db:*`, `complete-check`).
- Commits are made in order 301 to 308.

## Steps

### Unit 1: PAF-301, shared components

1. `Icon.tsx`: add `pause`, `equal`, `circle-slash`, `gavel`, `map-pin` in the existing SVG style.
2. `ListRow`: add tone `red`. No other change; its static mode exists.
3. `FactList/FactList.tsx`: a real `<ul>` that composes `ListCard` and `ListRow isStatic`. Item: `icon`, `tone`, `title`, `meta?`, `render?`. With `render`, the row is a link or button with chevron. No row styles of its own.
4. `SetScore/SetScore.tsx`: props `label`, `pairs` (key, value, `onChange`, field label, add and remove labels), `error?`, `errorAction?`, `onBlur`, `ref` with `focus()`. Range 0 to 7, buttons at least 44px, `aria-invalid` and `aria-describedby`, error text in a live region.
5. `ResultRow`: accept `number` as a neutral or amber tile, and `status?: { label, tone }` after the score. Existing callers stay unchanged.
6. Tests: new `test/ui.set-score.test.tsx`, `test/ui.fact-list.test.tsx`; extend `ui.list-row`, `ui.result-row`, and `ui.scoreboard` or `ui.bottom-sheet` only where a case in the issue's test plan has no test yet.

Gate: affected unit tests, `pnpm lint`, visual check of the new components at 272, 390 and 640px, light and dark.

### Unit 2: PAF-302, database and server functions

One new migration, with a timestamp after `20261231090000`. Copy every replaced function from `pg_get_functiondef` on the live test database, never from an old migration file.

1. **Estimate**
   - New internal helper `rating_projection_member_states(uuid[]) returns jsonb`: the state object the projector builds today, including `exception`, without locks. Not granted to any client role.
   - `project_confirmed_rating_group`: lock the four rows with `perform … for update` in the same order, then call the helper. The check for four rows stays. No other line changes.
   - New `preview_match_result_level(p_match_event_id, p_group_number, p_teams, p_sets, p_played_local, p_court_label)`, `stable security definer`, empty `search_path`. Read `match_events` directly; do not call `lock_match_event_registration` or `protect_match_event_results`.
   - Order of checks: signed in, not anonymous, not provisional; creator or community admin (else forbidden); match not cancelled; `validate_match_event_result_facts`.
   - Answers:

     | Status | Reason | When |
     | -- | -- | -- |
     | `not_rated` | none | Friendly or incomplete |
     | `unavailable` | `not_player` | Caller is not one of the four |
     | `unavailable` | `ranked_blocked` | Validation raises `MATCH_RESULT_RANKED_*` |
     | `unavailable` | `level_missing` | Fewer than four states |
     | `unavailable` | `later_match` | One of the four has an active rating source at or after the played time, an admin adjustment boundary at or after it, or an eligible group not yet counted |
     | `unavailable` | `already_rated` | This group already has rating events (a correction) |
     | `unavailable` | `inactive` | `activation_enabled` is false |
     | `estimated` | `before`, `after`, `delta` | Otherwise, for the caller only |

   - Call `rating_v1_calculate_group('app-wide-level', '1.0.0' or '1.1.0' when any state has exception, 1, inputs)` with the input shape of `rating_projection_apply_group`. Strip `exception` from the states as that function does.
2. **Correction category**
   - `alter table result_amendment_requests add column category text` with a check on `SCORE`, `TEAMS`, `PLAYERS`, `OTHER`. Null for old rows.
   - Drop and create `request_result_amendment` with a last argument `p_category text default null`. Restore its grants (`authenticated`, `service_role`) and revoke `public` and `anon`. Assert that one version is left.
   - Fingerprint: append the category to the array only when it is not null, so old commands still match.
   - `guard_result_amendment_request`: category is fixed. Keep the `erasure_active()` bypass.
   - `result_amendment_dto`: return it. Keep `participant_ref`.
   - Add it to the `requested` event data (today `'{}'`) and to the key list of the audit entry in `record_result_amendment_event`.
3. **Dispute notice for admins**
   - `notify_match_result_lifecycle`: for `result_disputed`, union the active admins, selected as in `20261108100000_notification_gap_producers.sql`, only when the version has no row in `result_amendment_candidates`. `union` keeps one notice per person.
   - `get_my_notification_attention` already counts it for admins and drops it once a resolution exists. No change.
   - Drop and create `get_my_result_notification_contexts` with one more column, `caller_can_settle boolean`: kind `result_disputed`, current version, proposal disputed, no amendment candidate, no resolution, caller is an admin. Restore grants. `get_my_notification_target_v3` reads it as a record and needs no edit.
4. **TypeScript**
   - `result-level-estimate.ts` (type and strict decoder), `previewMatchResultLevel` in `match-result.functions.ts` with `getClaims()` and `private, no-store`.
   - `result-amendment-model.ts`, its validator and `requestResultAmendment`: `category`, missing reads as null.
   - `notification-target.ts`: decode `caller_can_settle`, missing reads as false. The link itself changes in unit 6, when the route exists.
   - `pnpm db:types`.
5. Tests
   - New `test/matches.results.level-estimate.integration.test.ts`: win, loss, draw, equal draw with a real zero, level at 0 and 7, exception player, incomplete, friendly, older match, unledgered match, blocked ranked, organizer who did not play, outsider, anonymous, already rated. Compare with the level after real confirmation. Row counts are the same before and after, and the call succeeds while another transaction holds the rating rows `for update`.
   - Extend `result-amendments.schema`, `.rls`, `.functions`, `account-erasure.text`, `matches.results.notifications`, `notifications.result-context`, `notifications.attention`, `notifications.targets`.
   - `player.rating.projection.integration` must pass unchanged.
   - `e2e/matches-results-review.spec.ts`: add the admin to `expectedDisputeRecipients`. That flow has a non-playing admin, so it would fail otherwise.

Gate: affected integration tests, `pnpm db:types:check`, privacy and erasure tests.

### Unit 3: PAF-303, shared rules and text

1. `result-rules.ts`, pure, returns codes and values:
   - `viewerSide(teams, callerId)` and `setsFromSide(sets, side)`
   - `resultOutcome(...)` on `classifyMatchResultSets` and `resultSetWins`
   - `resultMeaning(...)`: league row and level row per the issue table
   - `whoCanAnswer(proposal, viewer)` from the coverage counts
   - `reviewClock({ submittedAt, deadlineAt, asOf })`: hours left rounded as in `MatchResultPending`, hours passed kept between 0 and 48, `elapsed`, `lastDay`
   - `resultPhase(proposal, { asOf, resolutions, amendments })`: `pending`, `confirming`, `ranked_blocked`, `disputed`, `voided`, `confirmed`
   - `singleLine(text)`: control characters become one space, then trim
2. `use-result-clock.ts`: the one-minute tick, moved out of `MatchResultPending` and `CompactResultSummary`.
3. `ResultMeaning.tsx`: translates the codes into `FactList` rows. Used by review, check and confirmed.
4. `MatchResultScoreboard.tsx`: accept `callerId`, `title`, `place`, `phase` or `notSent`, and `neutral` (no "You"). Pill tones: neutral, warning, error, positive.
5. Copy in en, es and pt-BR under `matches.results`, `matches.corrections`, `statistics.detail`. Whole sentences with values. Each later unit removes the keys it stops using.
6. Tests: new `test/matches.results.rules.test.ts` with one case per table row, for a viewer in each team and one who did not play; daylight saving change; missing names; estimate of zero; negative estimate after a win. Extend `matches.results.copy.test.ts`.

### Unit 4: PAF-304, record a result

1. `use-record-result.ts`: move state and commands out of `RecordMatchResultPage` unchanged in meaning: one request id per payload, in-flight lock, offline, conflicts, update guard, offsets, `onCorrect`, `amendment`. Page keeps loading, access and group choice.
2. Players step: same content. Remove "Remove last set".
3. Score step:
   - `SetScore` for sets 1 and 2; `SwitchRow` only at 1–1; set 3 numbers are kept while the page is open.
   - `completed` is derived: a valid final score is complete. Other scores show the message after blur or after "Review result".
   - "We stopped here" on the last played set, not for impossible scores such as 7–4. It removes later sets and is undone by a score change.
   - 0–0 in set 2 or 3 means not played. In set 1, 0–0 also offers "We stopped here", so a match that stopped at once can still be recorded.
   - "Review result" is always enabled and moves focus to the first wrong set.
4. Review step: `MatchResultScoreboard` "Not sent", `ResultMeaning`, the 48-hour row, the time and court row.
   - Load the estimate after render. Ignore an answer for older facts. No number for any status except `estimated`.
   - `ResultPlayedSheet`: date and time, ambiguous hour, court (100 characters). The played time starts empty today, so with no time the row says it is needed and "Send result" opens the sheet.
5. After success: refresh, then go to the match (`onCorrected` does this today). If navigation fails, keep the receipt.
6. Tests: update `matches.results.page` and `matches.results.route`; new table test in `test/matches.results.score-entry.test.ts` for every score 0–0 to 7–7 in each set position against `validateMatchResultSets`. Update `e2e/matches-results-fixtures.ts` (`enterScore`, `review`, `correctTeams`) and `e2e/matches-results.spec.ts`. These helpers are also used by `matches-ranked`, `release-integrity`, `realtime-convergence`, `release-accessibility` and `player-ratings`.

### Unit 5: PAF-305, sent, check, approve, confirmed

1. `MatchResultReview` picks one view from `resultPhase` and permissions:

   | Viewer | View |
   | -- | -- |
   | `can_approve` | Check (`sLXK7`): approve and "Something's wrong" |
   | `can_reject` only | Check with "Something's wrong" only |
   | Sender's side, nothing to answer | `MatchResultSent` (`alZmm`, `JXjNs`) |
   | Already answered | What they answered, no action |
   | Not a player | Score and state, no question |
   | `can_correct` | Any of the above, plus the link to correct the score |

2. `MatchResultSent.tsx` replaces `MatchResultPending.tsx`. One component; `lastDay` from `reviewClock` picks the heading. The visible time updates each minute outside any live region.
3. `MatchResultOutcome.tsx`: after `useMatchResultReview` reports `recorded`, show `DsXAh` when the server says confirmed, else "You said yes". It lives in component state, so a later visit shows the normal page. Focus goes to the heading.
4. Level on `DsXAh`: `getMatchEventRatingChanges`, the caller's row. Extract the loading part of `MatchResultRatingChanges` into a hook. Late level: "Your level updates soon", refreshed by `useMatchResultFreshness`.
5. Keep offline, stale version, deadline, `MatchResultRankedBlocked`, retry and history. Keep `data-result-status` and `data-match-action-bar`, which E2E uses.
6. The overview card of today (photo, notes, venue, map link) and `MatchResultRatingChanges` go into a closed "Match details" section, so nothing is lost.
7. Tests: update `matches.results.review-ui`, `matches.results.review-controller`, `matches.results.page`; labels in `e2e/matches-results-review.spec.ts` and `e2e/realtime-convergence.spec.ts` if it reads them.

### Unit 6: PAF-306, disputes

1. `MatchResultRejectDialog` on `BottomSheet`: seven `RadioChip`s in a Base UI `RadioGroup`, field label per reason, note required for Other, `singleLine` before sending, primary "Send dispute". `CLASSIFICATION_INCORRECT` keeps its text and is not offered. Fix the `H6VcqC` comment in `button.styles.ts`.
2. "Dispute sent" in `MatchResultOutcome`. Later visits show the disputed state with the same facts, from `dispute_evidence`.
3. `loadResultCorrections`: also read `getResultDisputeResolutions`. A failed read hides "Settle dispute" and shows the existing unavailable note.
4. New route `…results.$proposalId.dispute.tsx` and `DisputeDecisionPage.tsx`. The loader checks the UUID, uses the parent match data and `getResultAdminCapability`, and throws `notFound()` for anybody who is not an admin. The command checks again.
   - Enter the right score: link to `/record` with `correctionProposalId` and `groupNumber`.
   - Keep and Void: `resolveResultDispute` through `useCorrectionCommand`, reason required.
   - After success go to the match with a one-time message in router history state, so a reload does not repeat it.
   - `ALREADY_RESOLVED` or version change: refresh, then show the decision or the new state. `useCorrectionCommand` already refreshes on conflict.
5. Match page: one "Settle dispute" link for an admin when the phase is `disputed`. Remove `FirstConfirmationResolution`. A voided result shows "Voided", no winner and no level; an organizer or admin can still correct it, as today.
6. `notificationResultHref`: with `caller_can_settle`, link to the dispute route. The inbox row and the detail page both use this function.
7. Tests: update `matches.results.review-ui`, `result-corrections.ui`; new `test/matches.results.dispute-route.test.tsx` (access per role, three decisions, faster admin, missing reason, blocked ranked); `notifications.functions` for the link. In `e2e/matches-results-review.spec.ts`, the admin now goes through "Settle dispute" and "Continue to score". No new file.

### Unit 7: PAF-307, corrections

1. `result-comparison.ts`: official facts against candidate, from the viewer's side: sets, outcome, pairs, players, time, court.
2. New route `…results.$proposalId.correction.tsx` and `ResultCorrectionPage.tsx`. It picks the state from the open amendment of the proposal:

   | State | Shows |
   | -- | -- |
   | None open, may ask | Request form (`adujr`) |
   | `requested` | Request with category; enter score, cancel, or "Request sent" |
   | `proposal_pending` | Check (`s5TRC`); actions only with `can_approve` or `can_reject` |
   | `disputed` | State; admin decision through the card |
   | `approved_pending_repair` | "The new result is being applied" |
   | May not ask | Normal "not available" page |

3. Request: category and text required, `singleLine`, `requestResultAmendment` with `category`. Then a person who may enter the score goes to `/record` with `amendmentId`; a player sees "Request sent". `ALREADY_OPEN` and `BASE_CONFLICT` refresh and show the current state.
4. Check: `reviewResultAmendment` as today, dispute through the sheet of unit 6.
5. `MatchResultCorrections`: the request card becomes a link. `MatchResultAmendmentCard` keeps cancel, admin decisions, repair state and history, and shows the category. `ResultCorrectionDialog` moves to `BottomSheet`, keeps only the decision mode. The record page shows category and reason while a candidate is entered.
6. Tests: new `test/matches.results.comparison.test.ts` and `test/matches.results.correction-route.test.tsx`; update `result-corrections.ui`, `result-corrections.i18n`, `result-amendments.functions`. `e2e/result-amendments.spec.ts` only drives the database, so no label in it changes; run it, do not extend it.

### Unit 8: PAF-308, report and several groups

1. `src/lib/share-link.ts`: move `shareMatchLink` there with an optional title. Match detail and report use it. The report shares the address and "Match report" only.
2. `ConfirmedGroupDetail`: heading and games from the viewer's side, `Scoreboard`, `LevelChange`, `FactList`, closed "More details" with today's sections. Caller, creator, admin flag and open correction come from the parent route data. Without them the report shows the neutral version.
3. `$eventId` route: `validateSearch` with optional `result_group`, `result_proposal`, `result_version`. A wrong value becomes undefined. Keep the `#result-group-N` ids.
4. `MatchResultGroups.tsx`, used by `MatchResultDetail` for more than one group: heading, the viewer's group or the selected one on a `Scoreboard` with its actions, then "Other groups" as `ResultRow`s. The sticky bar belongs to the group that waits for the viewer. Group links select a group on the same page; confirmed groups open the report.
5. Failed read: error with reload, never "No result yet".
6. Remove `CompactResultSummary`, `resolutionBanner` and unused styles in `match-result.styles.ts`, `result-correction.styles.ts`, `statistics-history.styles.ts`, plus unused keys in three languages. Fix comments that cite old frames.
7. `docs/design/clubhouse-approval-matrix.md`: routes, frames and data sources of the journey, new and changed frames, `DsXAh` and `Y0p4Wr` with their approval, and the `CWJkF` route, which lines 251, 258 and 297 call undefined.
8. Tests: update `statistics.history.ui`, `matches.results.page`, `app-shell.ui`; one test per row of the inventory below. Check the `matches-visual` and `statistics-visual` screenshots.

### Final gate

`pnpm complete-check` once on the final code, then the manual test of the parent issue: 390px light and dark against each frame, 320px in es and pt-BR, 200% text.

## PAF-308: actions per role

"Before" is the code today. Every row gets a test in unit 8.

| Action | Who | Before | After |
| -- | -- | -- | -- |
| Record a missing result | Creator, admin | Button on the group card | Row "No result yet" opens the group with "Record result" |
| Approve | `can_approve` | Card, or sticky bar with one group | Sticky bar |
| Dispute | `can_reject` | Same | Sticky bar, "Something's wrong" |
| Correct a pending, disputed or blocked result | `can_correct` | Link in the card | Link in the selected group |
| Settle a first dispute | Admin | Dialog in the corrections section | "Settle dispute", own route |
| Request a correction | Player of the group, creator, admin | Dialog | Link on the report, confirmed screen and match page |
| Enter a corrected score | `can_submit_candidate` | Amendment card | Correction page and amendment card |
| Approve or dispute a correction | Amendment `can_approve`, `can_reject` | Amendment card | Correction page; the card links to it |
| Cancel a request | `can_cancel` | Amendment card | Same card |
| Keep, replace or void a disputed correction | `can_resolve` | Dialog | Same card, `BottomSheet` |
| Retry a repair | Admin | `ResultRepairStatus` in the card | Unchanged |
| Open the report | Reader of a confirmed group | Button | Group row, or link with one group |
| Levels of all players | Reader | Card on the page | "Match details" and "More details" |
| Open the map | Reader | Overview card | "Match details" |

## Acceptance criteria and evidence

"Visual check" means the running screen beside its frame at 390px, light and dark, by the implementer and again by the UX reviewer.

### Parent (PAF-300)

| AC | Step | Proven by |
| -- | -- | -- |
| All eight sub-issues delivered | Units 1–8 | Eight commits, tables below |
| Screens match at 390px, light and dark | 4–8 | Visual check |
| Player can read effect and deadline before acting | 3.3, 4.4, 5.1 | `matches.results.rules`, `.page`, `.review-ui` |
| Every action ends on a screen that explains it | 4.5, 5.3, 6.2, 6.4, 7.3 | `.page`, `.review-ui`, dispute and correction route tests |
| No level, league, deadline or name without a source | 2.1, 3.1 | Estimate integration test, rules test |
| Everything possible today is still possible | Inventory | One test per row |
| Offline, conflict, deadline, blocked, failed read | 4.1, 5.5, 8.5 | `.review-controller`, `.page` |
| No local score table, sheet or header left | 6.1, 7.5, 8.6 | `pnpm lint`, review of the diff |
| Copy in three languages | 3.5, each unit | `matches.results.copy`, `result-corrections.i18n`, `statistics.history.i18n` |
| Frames in the decisions added or corrected | Pencil additions | Pencil file in the diff |
| Matrix and comments correct | 8.6, 8.7 | Review of the diff |
| `pnpm complete-check` green | Final gate | Its output |

### PAF-301

| AC | Step | Proven by |
| -- | -- | -- |
| Matches frames | 1.3–1.5 | Visual check |
| `BottomSheet` keyboard, focus, blocked closing | Exists | `ui.bottom-sheet` |
| `SetScore` with buttons or keyboard, error announced | 1.4 | `ui.set-score` |
| `Scoreboard` readable without colour | Exists | `ui.scoreboard` |
| Static rows are not buttons or links | 1.3 | `ui.fact-list`, `ui.list-row` |
| No hardcoded copy or literal values | 1.1–1.5 | `pnpm lint` |
| 44px targets, AA contrast | 1.4 | `ui.set-score` styles, visual check |
| No overflow from 272 to 640px, double text | 1.3–1.5 | Visual check at both widths |

### PAF-302

| AC | Step | Proven by |
| -- | -- | -- |
| Estimate equals the change after confirmation | 2.1 | Estimate integration test |
| `not_rated` or `unavailable` in every listed case, never zero | 2.1 | Same, one case each |
| Non-player, outsider and anonymous get no level | 2.1 | Same |
| Writes nothing, takes no rating lock | 2.1 | Same, row counts and held lock |
| Category stored and returned; old rows null | 2.2 | `result-amendments.schema`, `.functions` |
| Unknown category refused; repeat returns first answer | 2.2 | `result-amendments.schema`, with and without category |
| Admin gets one notice and can open it; former admin none | 2.3 | `matches.results.notifications`, `notifications.targets` |
| Types current, privacy tests pass | 2.4 | `db:types:check`, `account-erasure.*` |

### PAF-303

| AC | Step | Proven by |
| -- | -- | -- |
| Every table row tested per viewer | 3.1 | `matches.results.rules` |
| 1–1 is a draw everywhere | 3.1 | Same, plus `matches.results.scoring` |
| No component works out outcome, deadline or meaning | 3.2–3.4, 5, 8.6 | Review of the diff |
| Same text on server and browser, three languages | 3.1, 3.5 | Server render test per language; `asOf` as first clock value |

### PAF-304

| AC | Step | Proven by |
| -- | -- | -- |
| Six frames match | 4.3, 4.4 | Visual check |
| Every accepted result can be entered | 4.3 | `matches.results.score-entry` (one named exception, see Open questions) |
| 1–1 as draw or with third set | 4.3 | `.page`, E2E for one path |
| "Review result" always reacts, focus on first error | 4.3 | `.page` |
| Outcome and meaning correct per match type | 3.1, 4.4 | `.rules`, `.page` |
| No estimate, no number | 4.4 | `.page`, each status and a failed read |
| Time and court changeable, ambiguous hour | 4.4 | `.page` |
| Problems never lose input | 4.1 | `.page`: offline, conflict, refusal |
| Dispute correction and candidate still work | 4.1 | `.route`, `.page`, E2E review flow |

### PAF-305

| AC | Step | Proven by |
| -- | -- | -- |
| Four frames match | 5.1–5.3 | Visual check |
| Deadline equals `review_deadline_at` in match timezone | 3.1 | `.rules`, `.review-ui` |
| "Until then" correct per match type | 5.2 | `.review-ui` |
| Score, sender, meaning, deadline before answering | 5.1 | `.review-ui` |
| Helper correct for one or both pairs | 3.1 | `.rules`, `.review-ui` |
| "Result confirmed" only when the server says so | 5.3 | `.review-controller`, `.review-ui` |
| Official level, or "soon" | 5.4 | `.review-ui` |
| Every state handled | 5.1, 5.5 | `.review-ui`, one case each |
| Double tap sends one answer | Exists | `.review-controller` |

### PAF-306

| AC | Step | Proven by |
| -- | -- | -- |
| Three frames match | 6.1, 6.2, 6.4 | Visual check |
| Seven reasons; Other needs text | 6.1 | `.review-ui` |
| Old `CLASSIFICATION_INCORRECT` shows | 6.1 | `.review-ui` |
| Player knows nothing counts and who decides | 6.2 | `.review-ui` |
| Admin can keep, void or correct | 6.4 | Dispute route test, E2E for correct |
| Others cannot open or use it | 6.4 | Dispute route test; `result-disputes.rls.integration` |
| Keep and Void need a reason | 6.4 | Dispute route test |
| No promise that a corrected score is final | 6.4 | Dispute route test, copy test |
| Notice takes an admin to the decision | 2.3, 6.6 | `notifications.result-context`, `notifications.functions` |

### PAF-307

| AC | Step | Proven by |
| -- | -- | -- |
| Two frames match | 7.2 | Visual check |
| No request without category and text | 7.3 | Correction route test |
| Category visible to score enterer and admin | 7.5 | `result-corrections.ui`, `.page` |
| Every difference named | 7.1 | `matches.results.comparison` |
| Current result valid until applied | 7.2 | Correction route test, each state |
| Old requests without category | 2.4, 7.5 | `result-corrections.ui` |
| Cancel, decisions, repair, history | 7.5 | `result-corrections.ui`, `result-repairs.status` |
| One open correction, explained | 7.3 | Correction route test (`ALREADY_OPEN`) |

### PAF-308

| AC | Step | Proven by |
| -- | -- | -- |
| Two frames match | 8.2, 8.4 | Visual check |
| Heading and games per viewer | 8.2 | `statistics.history.ui` |
| Official level, hidden when none | 8.2 | Same |
| Automatic, player, admin texts | 8.2 | Same |
| Nothing in the report is lost | 8.2 | Same, each old section inside "More details" |
| Waiting group first | 8.4 | `.page` |
| Every action per role | Inventory | `.page`, `result-corrections.ui` |
| No personal data in share text | 8.1 | `statistics.history.ui` |
| No unused style or key | 8.6 | Lint, copy tests, search for each removed key |

## Risks

- **Voided first result still reads as "disputed".** `resolve_result_dispute` with `void` stores a resolution and leaves the proposal status unchanged. Without a fix, "Settle dispute" would stay after the decision and players would keep reading "An admin decides". Mitigation: load the resolutions (6.3) and derive `voided`.
- **Editing the rating projector.** Only the read of the four states moves to a helper; the row locks stay in place. Mitigation: `player.rating.projection` and the estimate comparison. Fallback if any projector test changes: leave the projector alone and keep the helper for the estimate only.
- **A score that can no longer be recorded.** Mitigation: the table test in 4.6.
- **Functions patched by later migrations.** Copying an old file would drop the erasure bypass or `participant_ref`. Mitigation: start from the live definition; privacy tests.
- **Two functions are dropped and created.** Grants can be lost. Mitigation: grants in the same migration, checked by the RLS tests.
- **Shared E2E helpers.** Changing `enterScore` and `review` reaches five more specs. Mitigation: run those specs in unit 4.
- **Rollback:** the migration only adds, and an old Worker works with it. Revert the PR and leave the migration in place.

## Open questions

Work can start. Each has a default that applies unless the user changes it.

**Owner answers (2026-12-30), these override the defaults below:**

- Question 1: **allow it**. An unfinished third set after two sets to none stays enterable (unit 4; frame drawn first).
- Question 3: **draw in Pencil first**, complete screens, tokens and shared components; owner approves before those screens are coded.
- Question 4: approved, number only; correct the frame.
- Question 5: approved, no cancelled heading (the PAF-308 line is dropped with owner approval).

1. **Two sets to none plus an unfinished third set.** The validator accepts 6–0, 6–0, 2–1 unfinished. PAF-304 shows set 3 only at 1–1, and also says that every accepted result can be entered. Default: follow the 1–1 rule; the table test names this one exception. The winner is the same without that set.
2. **Who may record.** The parent's manual test says "Record a result as one player". The database allows only the match creator or a community admin. Default: no change; test with a creator who played.
3. **Frames that do not exist** (see "To add" in the design map). Default: compose them from existing components and show them to the user for approval with `DsXAh` and `Y0p4Wr`.
4. **`DsXAh` meta "A draw with a lower-rated pair, −0.01".** PAF-305 asks only for "−0.01". Default: follow the issue and correct the frame.
5. **Cancelled heading in `GMcbD`.** A cancelled match never opens the result page, and one group cannot be cancelled in the data. Default: no heading for a state that cannot happen.

## Where the issues differ from the code

- PAF-301: `ListRow` does not always render something interactive; it has `isStatic`.
- PAF-304: a frame for the players step exists (`mychJ`).
- PAF-305: the sample date is "Fri 20 Sep", the frame says "Fri 27 Sep". Both are sample data.
- PAF-307: `e2e/result-amendments.spec.ts` has no labels or pages to update; it only drives the database.
- PAF-300: Pencil and matrix changes are committed, not waiting in the working tree.
- PAF-302: says no E2E, but one existing recipient list must include the admin.

## Observations (not in scope)

- About 14 other dialogs still draw their own sheet (named in the parent as later work).
- Textareas are styled by hand in several features; there is no shared text area component.
- No result screen has a visual smoke screenshot. The E2E policy allows one per key screen, but no issue asks for it.
