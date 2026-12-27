---
title: PAF-277 Redesign Notifications
type: development-log
permalink: docs/development-logs/task-paf-277-redesign-notifications
---

# Development Log: PAF-277

## Metadata

- Task ID: PAF-277 (sub-issues PAF-278 to PAF-283)
- Date (UTC): 2026-12-27
- Project: padel-friend
- Branch: feature/PAF-277-redesign-notifications
- Commits: de677f0e, fe3b2726, 4a8b5bf9, 91fa4ea0, d3d37716, f17a46df, 93bb9f3e, c804f0ae, f2efb4aa, b75c14ff, fadeccd6, 180db1be, 534b3991, dcf23f38, ee9b7611, cdc212d5, d91c4319

## Objective

- Bring the redesigned Notifications block to the app: shared components, data, inbox, detail pages, settings and push setup.

## Implementation Summary

- PAF-278: `SwitchRow`, `NotificationRow`, `Scoreboard`, `LevelChange`, `ListCard`, `EmptyState`, `LoadError`, `PageHeading`, `StatusIntro`; `BottomSheet` moved to Base UI Drawer.
- PAF-279: `get_my_notification_attention`, and teams, sets, level changes and request decision data in notification contexts.
- PAF-280: inbox with Needs you, Today and Earlier; approve or decline from the list.
- PAF-281: detail pages with scoreboard and level change.
- PAF-282: grouped settings that save at once; `push_requests` preference.
- PAF-283: push setup and blocked screens, per-kind push titles, test push with a server limit.
- Review round: stale preloaded settings, setup lost update, 200% text reflow and smaller UX fixes.
- Install panel rebuilt from `Card`, `GlyphTile`, `Button` and `Notice` (owner); frame `nFLou`.
- Needs-you read no longer joins back to all of a recipient's notices; it grew quadratically and timed out.
- Unrelated owner request: `/verify-feature` inputs tracked in `verify/<ID>/` (PAF-272 added), and it asks before opening the report.

## Files Changed

- `supabase/migrations/20261227090000_…`, `20261227100000_…`, `20261227110000_…` (data, preference, push)
- `src/components/ui/` (shared components)
- `src/features/notifications/`, `src/features/matches/DeclineRequestSheet.tsx`, `src/features/pwa/sw-push.ts`
- `src/routes/_protected.notifications.*`, `src/locales/{en,es,pt-BR}`
- `docs/design/padel-friend-clubhouse.pen`, `docs/design/clubhouse-approval-matrix.md`
- `test/`, `e2e/`

## Key Decisions

- "Needs you" is a separate database read, because the feed is paginated.
- Push titles are per kind and carry no private details.
- Test push limit is stored on `notification_preferences`; no new table.
- Today/Earlier use Home's default community timezone; the app saves no community selection.
- Scoreboard heading follows frame `dkFFb` over the PAF-281 text (owner).
- Install app panel kept on settings (owner); new frames `i4Ozo`, `HLoZj`, `hHbAl`, `nFLou`.
- Settings route uses `preload: false`, because preloaded matches ignore `gcTime`.

## Validation Performed

- Typecheck, lint, format and `db:types:check` green; affected unit, integration and E2E runs per unit.
- Code review and UX review against Pencil; all findings fixed (`docs/plan/PAF-277-findings.md`).
- Final `pnpm complete-check`: all stages passed on d91c4319.

## Risks and Follow-ups

- Apply the migrations before deploying the app.
- Real push delivery not tested: installed iPhone app, Android Chrome, desktop, and update with push already on.
- No screen reader or real device pass.
- Load-only integration flakes listed in `docs/plan/PAF-277-harness-issues.md`.
