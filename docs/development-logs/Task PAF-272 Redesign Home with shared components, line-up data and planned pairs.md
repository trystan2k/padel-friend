---
title: Task PAF-272 Redesign Home with shared components, line-up data and planned pairs
type: development-log
permalink: development-logs/task-paf-272-redesign-home
---

# PAF-272: Redesign Home with shared components, line-up data and planned pairs

## Metadata

- Task: PAF-272 (sub-issues PAF-273, PAF-274, PAF-275, PAF-276)
- Date: 2026-12-26
- Project: PadelFriend
- Branch: `feature/PAF-272-redesign-home`
- Commits: `43670a87` components, `ffd011e5` data, `1c2be770` style test, `5a71ce4f` Home screen, `c23425fc` frames, `db72fe73` planned pairs, `6c973e96` and a follow-up review-fix commit

## Objective

Put the next match first on Home, with real players, result details, open places and level trend, and let organizers set the pairs of a full group before the match.

## Implementation summary

- Shared components: `SectionHeader`, `Avatar`, `ProgressMeter`, `CourtLineup`, `BottomSheet`; extended `StatusBadge`, `AppHeader`, `IconButton`, `ListRow`.
- Home data: line-up, result details, open places and their count, community timezone, level trend. One seat rule, `fillingGroup`, for PAF-285 and PAF-294 to reuse.
- Home screen: `HomeGreeting`, `NextMatchCard`, `LevelCard`, attention rows with icons.
- Planned pairs: table, write function, validated reads, Match detail section and sheet, result preselection, court on Home.
- Pencil: new frames for line-up without pairs, reserve, pairs states and the record-result players step, all approved by the owner.

## Files changed

`git diff --stat origin/main..HEAD`. Main areas: `src/components/ui/`, `src/features/home/`, `src/features/matches/`, `supabase/migrations/20261226090000_match_planned_pairs.sql`, `src/locales/`, `test/`, `e2e/`, `docs/design/`.

## Key decisions

- Pair rows are validated on every read and share a `pair_set_id`, so players from two old groups cannot form a false split.
- Three fixed splits offered as a radio group; uneven splits cannot be built.
- Match detail frames are based on the PAF-291 redesign; only the pairs parts were added to today's page.
- League rows no longer carry other players' `user_id`.
- Member count is readable only for public communities.
- A reserve player after cutoff is shown as not playing and gets no reserve attention row.

## Validation performed

- Before review: typecheck, lint, db types check green; unit 6105 passed; full integration 1352 passed with 1 failure (unclassified new column), fixed and that file rerun 2/2.
- After review fixes: typecheck, lint, format green; unit 6117 passed; `home.reads` and `matches.planned-pairs` 13/13; E2E home, matches-management and community specs 20/20.
- Visual checks against Pencil at 390, 360 and 320 in light and dark.
- Independent code and UX reviews; ledger `docs/plan/PAF-272-findings.md`.
- Calls per Home read (`rpcPerHomeRead`, release integrity performance test): 10.35 before, 12.75 after the data step. With a next match: +3 calls (roster, own registration, timezone). Without one: +1 to +4, plus up to 2 more from the open-match count when a community has 20 or more open matches. The benchmark does not cover the no-match case, and it was not rerun after the review fixes.

## Risks and follow-ups

- Deploy the migration before the app. The app accepts a missing `planned_team`.
- Restyled `StatusBadge` changes other screens slightly (pills 4px taller, no border on two tones).
- Not checked: screen reader, voice control, a real phone, measured contrast, slow-connection community switch.
- Observations not in scope: PAF-294 should settle whether players awaiting reconfirmation count toward a filling group; avatar initials overflow if only font tokens are enlarged.
