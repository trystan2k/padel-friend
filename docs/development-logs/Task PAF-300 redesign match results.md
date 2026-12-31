---
title: Task PAF-300 redesign match results
type: development-log
permalink: development-logs/task-paf-300-redesign-match-results
---

# PAF-300: Redesign match results: record, approve, dispute, correct and report

## Metadata

- **Task ID:** PAF-300 (sub-issues PAF-301 to PAF-308)
- **Date:** 2026-12-30
- **Project:** PadelFriend
- **Branch:** `feature/PAF-300-redesign-match-results`
- **Commits:** `d72de6fa..HEAD` (planning, one commit per sub-issue, design and review-fix commits), plus the closing commit with this log

## Objective

Bring the redesigned result journey to the app: enter, check, send, approve or dispute, settle, correct and report a result, with every action ending on a screen that says what happened and what comes next.

## Implementation summary

- **Components (PAF-301):** `SetScore`, `FactList`, numbered `ResultRow`, new icons. Later added: `SelectField`, `TextButton`, `TextAreaField`, `Disclosure`, `FactRows`.
- **Database (PAF-302):** `preview_match_result_level`, correction `category`, dispute notices to community admins.
- **Rules (PAF-303):** `result-rules.ts` decides outcome, meaning, who can answer, clock and phase; copy in en, es and pt-BR.
- **Screens (PAF-304 to PAF-308):** score and review steps, check, confirmed and sent screens, dispute sheet, admin decision route, correction route, match report, several-group results, voided report.

## Files changed

- `src/features/matches`, `src/features/statistics`, `src/components/ui`, `src/routes`, `src/locales`, `src/lib`
- `supabase/migrations/20270101090000_match_result_estimate_category_disputes.sql`
- `docs/design/padel-friend-clubhouse.pen`, `docs/design/clubhouse-approval-matrix.md`
- Unit, component, integration and E2E tests

## Key decisions

- The six defaults of PAF-300 were taken (an admin's score keeps the 48-hour review, among others).
- Owner: an unfinished third set after 2–0 stays enterable.
- Owner: "We stopped here" only on the last set played.
- Owner: League name in the league row; level change shows the number only; no cancelled heading.
- Owner: approving is final for that player (no dispute on "You said yes").
- Owner: third set column hidden when not played; match page keeps its photo header.
- Frames missing for built states were drawn first or afterwards and approved by the owner.

## Validation performed

- Unit: 410 files, 7327 tests passing on the final code.
- E2E: affected specs passing after each unit and fix round.
- Integration: affected suites during PAF-302; the full set runs in the final gate.
- Code review and UX review of the whole change, a follow-up on the first fix round, and a UX check of the second.
- `pnpm complete-check`: run after this log; result reported in the PR.

## Risks and follow-ups

- Manual checks not done: phone keyboard, screen reader, 200% text, one level estimate compared with the dev stack.
- Spanish and Portuguese copy has had no native review.
- The estimate test for an adjusted player can skip its comparison on a used test database.
- A correction withdrawn during score entry ends on the unavailable page after reload.

## After the first log (2026-12-30 and 2026-12-31)

### Review fixes

- OpenCode review of PR 135: `Disclosure` on Base UI `Collapsible`, `TextButton` in `SetScore`, a faster record page read, and an applying poll that no longer restarts on every render (O1–O4).
- Result frames updated to show the extras the owner accepted.
- Later PR notes: the `PAF-420` layout probe became a unit style test (O5), the repair job waits in scenario 10 got their reason (O6), and removing the avatar `aspectRatio` was rejected after measuring it (O7).

### Verification rounds

Scenarios for the journey live in `verify/PAF-300/`; each round is logged there.

| Round              | Code     | Result                                            |
| ------------------ | -------- | ------------------------------------------------- |
| local-1 to local-4 | c5b7bb82 | spec errors fixed; local-4 showed two app defects |
| local-5            | 257b6461 | 13 of 13 passed                                   |
| preview-1          | c29e47a7 | no scenario ran: a seed helper failed             |
| preview-2          | 8762d48a | 12 passed, 2 failed                               |
| preview-3, local-6 | 1c01b1e9 | preview 12 passed, 2 failed; local 13 of 13       |
| preview-4, local-7 | cc4c3ccc | preview 10 passed, 4 failed; local 13 of 13       |
| preview-5, local-8 | a5c5dc04 | preview 13 passed, 1 failed; local 13 of 13       |
| preview-6, local-9 | 21bc666b | preview 14 of 14; local 13 of 13                  |

preview-6 was the first full preview pass. The failures of the rounds just before it were mostly database statement timeouts on the preview.

### Defects found by verification (sub-issues)

- `PAF-415`: voided message missing on a single-result match.
- `PAF-416`: an unfinished set read to screen readers as "In progress".
- `PAF-417`: avatar initials overflowing their circle at 200% text.
- `PAF-418`: focus ring of the picked group too tight.
- `PAF-419`: "Court Court 2" in the report details.
- `PAF-420`: the invalid set wrapping its row at 390.
- `PAF-421`: the old disputed card showing after "Result kept".

Follow-ups left in the backlog:

- `PAF-422`: log the real cause when an action answers unavailable.
- `PAF-423`: reduce database load from live refresh and result approval to stop statement timeouts.

### Page refresh

- A stored dispute left both answer buttons on screen: each refresh cancelled the loaders of the one before, so slow reads never landed (O8). Refresh loops, the applying poll and the result commands now wait for the read.
- Review of that fix (R1–R5): a 15 s deadline in `src/lib/refresh-route.ts`, the same waiting read for League and repair pages, the record page no longer remounting before the match opens, and at least 1 s between a finished read and the next.
- preview-5 showed the deadline's cost: "Decision recorded" with the old actions still enabled. After a command whose re-read fails or times out, the result actions are now held, with "Loading…", until newer data arrives (O9, `src/features/matches/awaiting-result-read.ts`).
- Scenarios 09 and 10 now wait for the stored correction after sending a corrected score (O10).

### Other changes

- `js-yaml` override for a security advisory.
- The push preferences E2E test waits for the setup button before pressing it (it raced the page).

### Validation of the last fix (on a5c5dc04, before commit)

- Typecheck and lint clean; unit: 413 files, 7360 tests passing.
- E2E: the match result, review, correction and repair specs, 5 tests passing.
- The five new tests fail with the hold switched off.
- `pnpm complete-check`: passed on 21bc666b on its second run. The first failed one integration test (`release-integrity … restores the representative source twice`), which did not reproduce.
- Verification on 21bc666b: passed with gaps (local-9 13 of 13, preview-6 14 of 14). No read was slow enough to show the held actions, and the Spanish report was not captured on preview.

### Held actions, second review (on c40bb157)

- "Loading…" is now shown and announced once per screen (O11).
- The hold is taken from the data on screen when the command is answered, so a read that landed while waiting no longer releases it (O12).
- A re-read that is given up also drops preloaded pages, which could hold older facts than the screen (O13).
- Typecheck, lint, 7366 unit tests and the 5 result E2E tests passed before commit. `pnpm complete-check` and verification rounds were not run on this change.
