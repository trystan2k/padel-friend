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
