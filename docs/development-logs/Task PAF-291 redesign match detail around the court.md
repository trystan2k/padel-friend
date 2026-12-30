---
title: PAF-291 Redesign match detail around the court
type: development-log
permalink: docs/development-logs/task-paf-291-redesign-match-detail-around-the-court
---

# Development Log: PAF-291

## Metadata

- Task ID: PAF-291 (sub-issues PAF-292 to PAF-298)
- Date (UTC): 2026-12-29
- Project: PadelFriend
- Branch: feature/PAF-291-match-detail-redesign
- Commits: f7b547b6, fb3a9d7e, fcc64229, be9e0769, 876379a9, 9e96c553, 76b2004b, c92501a4, 3ce66b38, 828558bc, 6ee7586b, 3001d48b

## Objective

- Match detail answers when, where, with whom and what next on one page, in every state, for every caller.

## Implementation Summary

- PAF-292: `StatStrip`, `PlayerRow`, `MatchHero`, `GroupRow`, `GroupCard`, `VenueCard`, `PlaceCard`; `claim` avatar and court place.
- PAF-293: `get_match_event` returns `venue_address` (patches the live definition).
- PAF-294: pure view model for groups, queue, forecast, averages and dates.
- PAF-295: page before joining, names visible, community join as a separate step, Details card.
- PAF-296: joined, reserve and request states with one status at a time.
- PAF-297: `/matches/$eventId/players` page; `MatchRosterCard` removed.
- PAF-298: started page, shared `Scoreboard` on result pages, E2E updates, approval matrix.
- Pencil: limit reached, Details, removal, declined, left, filling group and one-group screens.

## Files Changed

- `supabase/migrations/20261230090000_match_detail_venue_address.sql`
- `src/features/matches/`, `src/components/ui/`, `src/routes/_protected.matches.$eventId*.tsx`
- `src/locales/{en,es,pt-BR}/translation.json`
- `test/`, `e2e/`, `integration-partition.ts`, `.oxlintrc.json` (baseline lowered)
- `docs/design/` (Pencil file, approval matrix), `docs/ci.md`, `docs/plan/`
- Full list: `git diff --stat origin/main..HEAD`

## Key Decisions

- Owner: while players must reconfirm their places stay held, as on the match card, even though the server would seat a newcomer.
- Owner: the "Your group is filling" card shows only after an approved request.
- Owner: "All players" row on one-group matches; paired courts of other groups stay on detail; one match detail screenshot added.
- Venue address is hidden when the saved venue no longer matches the match's name and map link.
- Returning organizer outside the level range is treated as a request, because the server creates a pending one.

## Validation Performed

- Unit suite green (399 files, 7105 tests at the last fix round).
- Integration suite green on both stacks during PAF-298 (736 and 670 tests, 1 skipped).
- E2E full run during PAF-298: 71 passed, 6 failed, 1 not run; failing specs rerun green. Later affected specs rerun green.
- Code review and UX review, then a UX re-review of the fixes. Ledger: `docs/plan/PAF-291-findings.md`.
- Keyboard checks at 390px and 200% zoom. Screen reader not checked.
- `pnpm complete-check` on the final state is reported in the PR.

## Feature verification (`/verify-feature`)

- Ten scenarios in `verify/PAF-291/`. It found five problems, filed as sub-issues and fixed:
  - PAF-411 (`cb656ff5`, migration `20261231090000`): an organizer's own request could not be approved. Owner: the level
    range must include the organizer's level, and a returning organizer is seated directly. This replaces the
    "treated as a request" decision above.
  - PAF-412 (`c11efd4d`): success line repeated the status card.
  - PAF-413 (`4610f4c8`): "Pairs" card moved below the hero.
  - PAF-414: a background refresh moved the scroll position (also on `main`); found on the preview.
- Pencil: `ekbYa` and the help line in `vAxZh`.
- Final local run and preview run: 10/10 at `344cdb34`; CI green on the same commit. `complete-check` last run locally
  at `ab4eb761`. Result: OK with gaps.
- Open: requests of this kind left pending before the migration stay pending until the cutoff. No path in the old UI
  created them.

## Risks and Follow-ups

- `privacy-requests` E2E failed once and passed on rerun; cause unknown.
- The new screenshot baseline was generated on macOS and first meets Linux rendering in CI.
- An organizer of an invite-only match cannot rejoin after leaving (server refuses; needs a migration).
- Non-members do not see the league name (server returns it to members only).
- At 200% zoom, court player names truncate and the sticky bar takes about a third of the screen.
- Observed, not fixed: group row average has no spoken label; cancelled banner mentions management to players.
- Out of scope: PAF-305 (sent result pages), PAF-316 (expired request card).
