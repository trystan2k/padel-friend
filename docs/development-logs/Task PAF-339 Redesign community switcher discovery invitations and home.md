---
title: Task PAF-339 Redesign community switcher, discovery, invitations and home
type: development-log
permalink: development-logs/task-paf-339-redesign-community-switcher-discovery-invitations-home
---

## Metadata

- Task: PAF-339 (sub-issues PAF-340 to PAF-347)
- Date: 2027-01-02
- Project: PadelFriend
- Branch: `feature/PAF-339-redesign-community-switcher-discovery`
- Commits: be938fea, 3089402d, 66909628, 1ec07adb, 9a352ba6, d06aa1ee, 7fb88a83, f3bcd8ee, 26c8ecbc, d52ed481, 6380a777, 85ef3280

## Objective

Bring the redesigned community switcher, discovery, invitation and community home screens from Pencil into the app.

## Implementation Summary

- Shared components: `CommunityRow`, `DuelCourt`, additions to `CommunityCard`, `GlyphTile` and `Icon`.
- Database (functions only): `list_my_communities`, `get_community_overview`, `get_my_community_entry`, `accept_my_community_invitation`, `get_my_notification_community`. The accept functions share one internal function. Withdrawing a request no longer sends "declined". Discovery leaves out archived communities.
- Screens: switcher sheet on Home, Matches and Community; `/community/find`; `/community/$communityId/join` with five states; community home for members, admins and players without a community; join-request row on Home.
- Removed: the settings gear, the league and admin entry blocks, the raw invitation token and the unused accept paths. Discoverability moved to Me.

## Files Changed

- `supabase/migrations/20270106090000_my_communities.sql`, `20270106100000_community_entry.sql`
- `src/features/community/`, `src/features/home/`, `src/features/notifications/`, `src/components/ui/`, `src/routes/`, locale files
- Tests under `test/` and `e2e/`
- `docs/design/` (13 new frames, approval matrix), `docs/prd/`, `docs/plan/PAF-339-*`

## Key Decisions

- A switch preloads the target route and navigates only when the data is there, so a failure leaves URL and history untouched.
- The join and notification routes keep no cache after leaving (`gcTime: 0`), so a used invitation is never shown again.
- `declined` is told from `withdrawn` by the actor in the audit log; unclear cases are `unavailable`.
- "Active this week": distinct members with a confirmed result played in the last 168 hours.
- User decisions: the tab bar keeps the chosen community; unframed states are built then drawn; admins get the member parts too; Home shows join requests; "3 more to play" stays as the shared wording.
- `DuelCourt` (PAF-319) was built here and noted on that issue.

## Validation Performed

- Per unit: build, knip, typecheck, lint, format check, server-error check, unit, integration and E2E as relevant.
- Last round: 8123 unit tests and 82 E2E tests passed.
- Independent code and UX reviews plus a re-review; ledger in `docs/plan/PAF-339-findings.md`.
- Visual comparison with the Pencil frames at 390px, light and dark.
- `pnpm complete-check`: run on the final state; result is reported in the PR.

## Risks and Follow-ups

- The new functions show names, sizes and an inviter of private communities to people with an invitation or request. Each role has an access test.
- Not checked: a real screen reader, real devices, Safari and Firefox.
- On Me at 200% text, the language and theme buttons overflow by 18px; this predates the delivery.
