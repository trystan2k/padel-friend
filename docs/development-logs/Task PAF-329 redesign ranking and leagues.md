---
title: Task PAF-329 redesign ranking and leagues
type: development-log
permalink: development-logs/task-paf-329-redesign-ranking-and-leagues
---

# PAF-329 Redesign Ranking and Leagues

## Metadata

- Task: PAF-329 (sub-issues PAF-330 to PAF-338)
- Date: 2027-01-01
- Project: PadelFriend
- Branch: `feature/PAF-329-redesign-ranking-leagues`
- Commits: `a801c344` plan, `6de514a7` 330, `6f04b055` 331, `b45bda77` 332, `220c4b86` 333, `06658220` 334, `418f45e4` 335, `b70303b4` 336, `c4943670` 337, `4812c129` 338, `9fe4bd96` and `e50d8bed` review fixes

## Objective

Bring the new Pencil ranking and league screens to the app: full member ranking by level, Ranking and Leagues as Community tabs with one header, and rebuilt create, active, final and former-member league pages.

## Implementation summary

- Shared components: `RankRow`, `RankHero`, `HeroCard`, `FieldLabel`, `DateField`, community variant of `TabPageHead`, `SeasonHero`, `Podium`, `StandingsTable`.
- Database: `get_community_skill_ranking`, `get_my_league_positions`, `get_league_viewer_context`; rank order is level only, admin level corrections are applied, members without a level no longer hide places; history rebuild in its own migration.
- Screens: ranking with paging and "How it works", Leagues tab, league creation, active and upcoming league with "Manage" and end sheet, final standings with versions and audit, former member.
- Design: new user-approved frames F1–F9, `destructiveOutline` button style, approval matrix and PRD §39.1 updated.

## Files changed

About 150 files, mainly `src/features/{community,leagues,home}`, `src/components/ui`, `src/locales`, `supabase/migrations/20270104090000_*`, `20270104100000_*`, `20270105090000_*`, `test/`, `e2e/`, `docs/design`.

## Key decisions

- Rank rule changed in one place (`statistics_rank_compute`); new data only through new functions, so the live app keeps working after migrations.
- Rebuild migration ships: every production community has under 100 members (synthetic timing: 0.3 s at 100, 2.8 s at 250, 165 s at 1,000).
- Podium numbers 1-2-3 among qualified players; the table keeps real places.
- Settings gear moved to the app header on Overview so the tabs do not move.
- Former member text: "You're no longer a member of …".

## Validation performed

- Fast gate and affected unit, integration and E2E tests per unit; 7950 unit tests at the last fix round.
- Release-order check: `main`'s league, home and statistics tests against the new schema; only the expected rank and function-list differences.
- Visual checks per UI unit in light and dark; code review and two UX review passes, findings in `docs/plan/PAF-329-findings.md`.
- `pnpm complete-check`: run on the final state; result recorded in the PR.

## Risks and follow-ups

- Places change for everybody at release, and best rank can jump (periods with few ranked members now count). Put it in the release note.
- Rank recomputation runs inside an 8 s limit per confirmation; large communities (several hundred members) would exceed it.
- A very large community makes the rebuild migration fail on its timeout; run `statistics_rank_rebuild` per community then.
- Not done: screen reader pass and on-device keyboard and date picker check.
- Observed, not in scope: 1.5px border renders as 1px in Chromium; "Unavailable" metric breaks at 320px on Overview (PAF-346); two unknown node IDs in `e2e/onboarding.spec.ts`.
