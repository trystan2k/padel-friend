---
title: Task PAF-309 Redesign place requests and match invitations
type: note
permalink: development-logs/task-paf-309-redesign-place-requests-and-match-invitations
---

# PAF-309 Redesign place requests and match invitations around what a yes does

## Metadata

- Task: PAF-309 (sub-issues PAF-310 to PAF-317)
- Date: 2027-01-01
- Project: PadelFriend
- Branch: `feature/PAF-309-place-requests-invitations`
- Commits: one per sub-issue, design/plan commits and two review-fix commits (`git log origin/main..HEAD`)

## Objective

Give the organizer a page that says what each yes does and keeps the answers, and rebuild what a waiting or invited player sees.

## Implementation summary

- Shared `RequestCard` and a small `MatchHero` variant.
- One migration (`20270103090000_match_place_requests.sql`): answered requests, `eligible`, `inviter_name`, and one eligibility function shared with `decide_match_registration`.
- Pure rules in `place-request-rules.ts`, translated text in `place-request-copy.ts`.
- New route `/matches/$eventId/requests` with changed, closed, limit, offline, empty, loading and error states.
- Waiting screen, "No answer in time" card and rebuilt invitation states on Match detail.
- Entry row on Match detail and notification links to the new page. Old panel, `RosterRow` and unused texts removed.
- 14 new Pencil frames and two corrections.

## Files changed

- `supabase/migrations/`, `src/lib/supabase/database.types.ts`
- `src/components/ui/` (RequestCard, Icon, CourtLineup, StatStrip)
- `src/features/matches/`, `src/features/notifications/`, `src/routes/`
- `src/locales/` (en, es, pt-BR)
- `test/`, `e2e/`
- `docs/design/`, `docs/plan/`

## Key decisions (user)

- Card line shows the group average when one exists, otherwise the effect of a yes.
- Full names on open cards and button names; first names in sentences.
- Invitation states show the average also in friendly matches.
- Invitation pages follow their frames exactly.
- `dq6Hz` replaces the old pending card.
- Missing frames added to Pencil; the card "Could not save" notice approved.

## Validation performed

- Per unit: typecheck, lint, affected unit and integration tests, affected E2E specs.
- Visual checks against Pencil in light and dark.
- Independent code review and UX review; one UX delta re-review. See `docs/plan/PAF-309-findings.md`.
- Final `pnpm complete-check`: see the PR description.

## Feature verification

- `/verify-feature PAF-309`: 11 scenarios, local and preview (`c87ec0d6`), all passed; OK with gaps.
- One fix round: PAF-426 (focus after a refused approval), PAF-427 (leave wording), PAF-428 (disabled Decline), PAF-429 (organizer Match detail).
- Accepted by the user: Decline on the changed card; "Needs 2 more", the "You are in Group 1" card, "All players" and the Details card on organizer Match detail.

## Risks and follow-ups

- Spanish and Brazilian Portuguese copy needs a read by a speaker.
- No manual screen-reader pass.
- Long names or long approval text can put the invitation line under the sticky bar at 390px until scrolled.
- A decline sheet left open after a lost answer hides the read retry until closed.
- The migration must run before the Worker deploys; old and new are compatible both ways.
