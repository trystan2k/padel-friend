---
title: Task PAF-410 Matches redesign follow-ups
type: development-log
permalink: development-logs/task-paf-410-matches-redesign-follow-ups
---

# Task PAF-410: Matches redesign follow-ups

## Metadata

- Task ID: PAF-410
- Date: 2026-12-28 to 2026-12-29
- Project: PadelFriend
- Branch: `feature/PAF-410-matches-follow-ups`
- Commits: `151af833` to `dbc68e1b` (units 1–7, plan and review fixes), then this log

## Objective

Close what the Matches redesign (PAF-284) left open: large text, two flaky suites, "reserve" wording, a cut court note, two offline messages at once, and a screen reader and text-scaling pass.

## Implementation summary

- Flaky suites: the ranked-results test now sorts ahead of leftover proposals and the auto-confirm job is paused; the backend count is polled for up to 5 seconds.
- Tab labels no longer overlap at 200% text (the bar scrolls) and the unread badge grows with its number.
- The court note wraps on match and Home cards. Only one offline message shows.
- One rule decides between a filling group and a true queue. Matches, Home, match detail, inbox, notification detail and push use it. A maximum of 8 with 4 players shows group 2 open.
- Migration `20261229090000_notification_group_filling.sql` gives notifications the maximum (and the playing count for reserve pushes). Functions only; grants unchanged.
- Accessibility pass fixes: seat label and clock at 200% text, offline state read on mount.

### After verification (PR #133)

- A promoted player's old reserve notice reads "You joined the match".
- The match detail count line drops "more needed" when no group can fill.
- The tab bar wraps to two rows when labels do not fit, instead of scrolling; content clearance follows its height.
- Spanish level box reads "Cualquier nivel"; Past shows the offline line above its list.
- Scenario 08 also asserts that all five destinations are in view. Findings F23–F27.

## Files changed

- UI: `src/components/ui/{TabBar,IconButton}`, `src/features/{home,matches,notifications}`
- Data: the migration and `database.types.ts`
- Copy and docs: `src/locales/*`, PRD 7.6 and 15.10, Pencil file, plan and findings
- Tests: unit, integration and E2E assertions; new `test/helpers/wait-for-baseline.ts`

## Key decisions (owner)

- "Group filling" while another group can be completed; "Reserve #N" only in a true queue.
- A promoted player's push title is "You moved up to playing".
- The rule applies to all screens and notification texts.
- Pencil edits P1–P6 approved.
- Browser checks are enough for accessibility and text scaling.

## Validation performed

- Per unit: typecheck, lint, format and affected tests; affected E2E specs.
- Full integration run during unit 6: 1397 passed, 3 failed, 1 skipped; the 3 passed on rerun.
- Visual checks against Pencil in light and dark.
- Accessibility: browser only (accessibility tree, keyboard, 200% text and zoom, offline). No real device or screen reader was used.
- Independent code and UX reviews; findings F9–F13 fixed.
- Final `pnpm complete-check`: see the PR.

## Risks and follow-ups

- The migration must run before the Worker is deployed; the old wording shows until then. The dev database does not have it yet.
- Open observations are in `docs/plan/PAF-410-findings.md` (F4–F8, F14–F20), including three integration files that failed once.

Review of the verification fixes: F28–F30 fixed (safe-area height, plan note, redundant check), F31 observed.

Month heading at 200% text (F32) fixed and verified again on `1daaf78e` (local-9, preview-5: 12/12) after two failed preview attempts of unproven cause.

OpenCode review on PR #133: late reserve push title fixed (migration 20261229100000) and tab bar height shared; complete-check green on 0b32df7e. The verification report covers 1daaf78e.
