---
title: PAF-284 Redesign Matches with filters, clearer match cards and one history
type: development-log
permalink: docs/development-logs/task-paf-284-redesign-matches
---

# Development Log: PAF-284

## Metadata

- Task ID: PAF-284 (sub-issues PAF-285 to PAF-290)
- Date (UTC): 2026-12-28
- Project: padel-friend
- Branch: feature/PAF-284-redesign-matches
- Commits: one per sub-issue plus review fix commits; see `git log origin/main..HEAD`

## Objective

- Bring the new Matches design to the app: shared components, database filters, server data and the three tabs.

## Implementation Summary

- PAF-285: `CourtSeats`, `ResultRow`, `ChipRow`, new `MatchCard`, seat and pill rules, caller types.
- PAF-286: `list_match_events` rebuilt with level, today and type filters, caller fields, the invitation rule and `organized_past`.
- PAF-287: partner in match history (on request), one "results to review" reader for Home and Past.
- PAF-288: page frame with `TabPageHead`, community in the URL, Available with filters and empty states, PRD 16.1.
- PAF-289: My matches with replies first, next match second, answers in the list.
- PAF-290: Past as results to review, one history by month and "Organized by you".
- Pencil: two frame corrections, "All communities", reconfirmation and cancelled cards, two empty screens, "Organized by you".

## Files Changed

- Database: `supabase/migrations/20261228090000_match_list_filters.sql`, `supabase/migrations/20261228100000_statistics_history_partner.sql`
- Features: `src/features/matches/`, `src/features/statistics/`, `src/features/community/memberships.server.ts`, `src/features/home/home.server.ts`
- Shared: `src/components/ui/`, `src/lib/offline-navigation.ts`, `src/lib/session-loss.server.ts`, `src/lib/capitalize-first.ts`, route guards, locales
- Tests and docs: `test/`, `e2e/`, design file, approval matrix, PRD, plan and findings ledger

## Key Decisions

- Epic defaults apply: no filter on first visit, "All communities" by default, "Today" replaces "This week", one history plus "Organized by you", no score for disputed results.
- Owner: cancelled matches of withdrawn, refused or pending players may leave Past; accepted invitations awaiting approval stay in My matches with "Approval".
- Owner: Pencil edits pre-approved; League link moves to the result page; no URL shown as text.
- Owner: future cancelled matches are hidden from Past until their start time.
- Owner: connection drop during filtering is fixed in this delivery. The `__root` and `_protected` guards reuse the last server answer only when a request gets no response. A session that ends while offline redirects at the next answered request.
- Owner: a reserve player of a started match whose cutoff is not yet processed may be briefly absent from Past.
- The partner field is returned only on request, so the old Worker keeps reading history. Run migrations before the Worker.

## Validation Performed

- Fast gate and static pre-commit checks green per unit.
- Old and new `list_match_events` compared for eight callers: only the invitation rule and new keys differ (`docs/plan/PAF-286-notes.md`).
- `available` read at 500 events (SQL median): 1015.1 ms before, 292.0 ms after. API p95 `my`: 833.8 ms before, 864.5 ms after. No index added.
- Independent code and UX reviews with delta re-reviews; findings in `docs/plan/PAF-284-findings.md`.
- `pnpm complete-check`: recorded in the pull request for the final commit.

## Risks and Follow-ups

- Not checked: screen reader pass, real device text scaling (200% was simulated by doubling font tokens).
- `available` still runs access and count checks on past events; filtering by status and start earlier is the next gain.
- Tab bar labels overlap at doubled text size (outside this epic).
- A list with "Load more" can show short pages in Past because future cancelled matches are hidden after loading.
