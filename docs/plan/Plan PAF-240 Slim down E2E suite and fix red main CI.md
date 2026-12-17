# Plan PAF-240 Slim down E2E suite and fix red main CI

One branch and one PR for the whole epic; each sub-issue is a unit with its own commit, in order:

1. PAF-241 Fix date-dependent visual E2E tests (this section, in progress)
2. PAF-242 Cut visual E2E to smoke tests and update Pencil rule
3. PAF-243 Cut functional E2E to happy paths and smoke tests
4. PAF-244 Reduce E2E CI lanes from 6 to 2
5. PAF-245 Trim per-PR integration run and add E2E policy

Units 2-5 get their own plan sections when started.

## Unit 1: PAF-241 Fix date-dependent visual E2E tests

This unit only makes main green.

## Problem

- `e2e/matches-visual.spec.ts:1946` fails on main: `wHaAb:details/dateChips: live height vs frame` (52px, tolerance 1). The "Suggested days" chips (`MatchDetailsForm`, `matchDatePresets(now, …)`, `now = Date.now()` on the client) wrap to a second row when the three weekend labels are wide (December: `Sat, Dec 19 | Sun, Dec 20 | Sat, Dec 26`). The snapshot then differs by 25,675 px. A failure here skips the 11 later tests of the serial block.
- `e2e/matches-management-visual.spec.ts:678` (`started-unavailable`, ccicygl) failed once on PR run 49909520095 (1,719 px). Cause unknown; its fixture sets `starts_at = clock_timestamp() - 1 minute` in SQL.

## Approach

1. Make chip labels deterministic in the create-wizard test: pin the page clock (`page.clock.setFixedTime`, as `auth-visual.spec.ts:238` does) to a date whose weekend labels are narrow, set after `signIn` and before `goto('/matches/create')`. Check SSR/hydration does not log a mismatch (browser error gate) and the date field/community cutoff logic still passes; if pinning breaks the flow, instead mask/skip only the chip geometry key, keeping the row count assertion out of scope.
2. Verify with at least two different pinned dates (one wide-label, one narrow-label) that the test passes.
3. Reproduce `started-unavailable` by running its spec repeatedly (and under a different clock); find the time-dependent element (probably a relative-time label) and mask it or pin the clock. If not reproducible, document in the dev log and leave unchanged.

## Acceptance → evidence

| Criterion | Evidence |
| --- | --- |
| Create wizard test passes for any date | `pnpm test:e2e e2e/matches-visual.spec.ts` green, plus a run with a different pinned date |
| started-unavailable cause identified | run output / dev log |
| Main CI green | CI on the PR |

## Unit 2: PAF-242 Cut visual E2E to smoke tests and update Pencil rule

Goal: keep ~12 visual smoke tests (one per key screen: mobile 390, light, English, fixed clock) and delete everything else visual.

Keep candidates (one per screen; pick the cheapest stable test already covering it, keep its Linux baseline): login Welcome (`auth-visual`), Home (`home.spec` en light 390), public homepage, create wizard Details (`matches-visual`), matches list, match detail (direct join), result recording, notifications center, community statistics, League standings, level-review request, community overview, Me/profile rating. Visual tests inside non-visual specs (`@visual`) count.

Delete: all other `*-visual.spec.ts` tests and `@visual` tests (locale/theme/width grids, Pencil frame-region/geometry/budget probes, hash-pinned reference provenance tests, comparator/self-check tests), then anything left unused: `e2e/references/**` not used by kept tests, orphaned snapshots, `frame-regions.ts`, `png-mask.ts`, `*-visual.ts` helpers, matching `test/*visual-references*.test.ts`, `test/e2e-png-mask.test.ts` and `docs/design` exports only if nothing else uses them (leave design exports otherwise).

Kept smoke tests use the plain `toHaveScreenshot` (reasonable `maxDiffPixelRatio`, mask clock-derived text, pin the page clock) and drop frame-region assertions. Keep structural a11y/overflow checks only where already cheap.

Config follow-ups in this unit: `VISUAL_GREP`/`VISUAL_SHARDS` stay working (lane reduction is PAF-244); `test/e2e-shards.test.ts` and `SPEC_WEIGHTS`/`SERIAL_SPECS` must stay consistent (remove deleted specs, e.g. result-corrections-visual from SERIAL_SPECS). `AGENTS.md`: rewrite the "Pencil visual truth" bullet: Pencil still defines look and feel; fidelity is checked at review time (ux-ui-reviewer, design-vision-loop), CI keeps only visual smoke screenshots; remove "Visual gates: exact structural/layout probes plus ... tolerances".

Evidence: knip, typecheck, lint, format, `pnpm test:unit`, `pnpm test:e2e` on the touched/kept specs, count of remaining visual tests (~12).
