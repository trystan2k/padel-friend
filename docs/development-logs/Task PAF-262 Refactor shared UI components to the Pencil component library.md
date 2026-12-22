---
title: Task PAF-262 Refactor shared UI components to the Pencil component library
type: development-log
permalink: development-logs/task-paf-262-shared-component-library
---

# PAF-262 Refactor shared UI components to the Pencil component library

## Metadata

- **Task ID:** PAF-262
- **Date:** 2026-12-22
- **Project:** PadelFriend
- **Branch:** `feature/PAF-262-shared-component-library`
- **Commits:** `ea5afb8c` to `3a16503c` (see `git log main..HEAD`)

## Objective

Make `src/components/ui` the implementation of the Pencil "Reusable Components" library, with one folder per component and no feature-local duplicates.

## Implementation summary

- Moved every shared component into its own folder.
- Extended Button (ghost, solid destructive, sizes, leading icon, ButtonLink) and TextField (leading icon, trailing action).
- Added AppHeader, StickyActions, Notice, SegmentedControl, SegmentedNav, Chip, OptionCard, CommunityCard, Stepper, IconButton, ListRow, CommunitySwitcher, TabBar, Card, Divider and Icon.
- Removed SurfaceCard, HeroCard, OrDivider, StepBadge, MatchChoiceGroup, AuthTopBar, AuthActionBar and other local versions.

## Files changed

- `src/components/ui/**`: component library.
- `src/features/**`, `src/routes/**`: call sites and dead styles.
- `test/**`, `e2e/**`: component tests, selectors, visual snapshots.
- `docs/plan/*PAF-262*`: plan, findings ledger, harness notes.

## Key decisions

- Match Pencil, so pages changed appearance (user decision).
- Replace feature-folder versions in this delivery (user decision).
- No password show/hide toggle: new behavior, not requested.
- RosterRow, StatusBadge and ProvisionalBadge stay: no Pencil counterpart.
- Community page uses the switcher component, not the large title drawn on frame `Ex7RD`.
- Solid destructive text uses `--color-surface`, not the design's white, for dark-mode contrast.

## Validation performed

- Unit tests, typecheck, lint and knip per unit.
- E2E: one full run (14 failures, fixed, failing specs rerun), then targeted specs after review fixes.
- Independent code review and UX/UI review plus a UX re-review. Findings in `docs/plan/PAF-262-findings.md`.

## Risks and follow-ups

- Large visual change across most pages.
- Pencil frames that hand-draw older chips, rows and the community title need updating.
- Base UI radios and checkboxes do not submit the form on Enter.
- Pre-existing, not addressed: green focus ring on some feature-local controls; pt-BR win-rate label breaks at 320px.
