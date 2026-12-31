---
title: PAF-423 Reduce database load and stop statement timeouts
type: development-log
permalink: development-logs/paf-423
---

# Task PAF-423: Reduce database load and stop statement timeouts

## Metadata

- Task ID: PAF-423
- Date: 2026-12-31
- Project: PadelFriend
- Branch: `feature/PAF-423-remove-polling-and-stop-statement-timeouts`
- Commits: `04728821` to `6d6f0a81` (`git log origin/main..HEAD`)

## Objective

Stop idle pages loading the backend, and keep result approval well under the statement timeout.

## Implementation Summary

- No periodic re-read. Pages re-read on open, own action, foreground return, reconnect, pull-to-refresh and "Try again". Cutoff and deadline timers read once.
- Pull-to-refresh in the installed app only. Stale notice with retry. Pages holding input or extra rows skip the re-read and say so.
- A failed re-read keeps the previous values, grouped so old and new facts are not mixed.
- Approval computes statistics summaries in one set-based pass (`20270102090000_statistics_summary_single_pass.sql`), still in the same transaction.

## Files Changed

- Refresh: `src/lib/` (authoritative refresh, page re-read, read failures), signed-in routes and feature hooks
- UI: `PullIndicator`, `Notice`, `RefreshStatusProvider`, `app-shell/PullToRefresh`, locales, `.pen`
- Database: one migration and an old-versus-new equivalence test
- Measurement: `perf/`, `docs/plan/PAF-423-measurements.md`, `docs/plan/PAF-423-hypotheses.md`

## Key Decisions

- Owner dropped the 5 s convergence budget; PRD 45.1 updated. Web push unchanged: it runs every 5 minutes and does not update open pages.
- Result submission does not re-read after a lost response: the record wizard would lose the typed score and its retry request id.
- Statistics stay synchronous.

## Validation Performed

- Idle minute: 40–320 server calls and 140–460 Supabase requests before, 0 after.
- Approval p95 at 1,042 groups: 3,794 ms to 719 ms. One community with 1,000 groups: 732 ms. Worst case, the same four players in all of them: 8,095 ms to 2,476 ms.
- Code and design reviews in several rounds; findings in `docs/plan/PAF-423-findings.md`.
- Final gate: see the pull request.

## Risks and Follow-ups

- Preview cause not confirmed (H1, H4). Three preview verification runs with no `57014` are still due.
- Pull gesture and iOS bounce not tried on a real installed app.
- Approval still grows with the approving players' own history.
