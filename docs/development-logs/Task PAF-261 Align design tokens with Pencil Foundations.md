# Task PAF-261 Align design tokens with Pencil Foundations

- **ID:** PAF-261
- **Date:** 2026-12-22
- **Project:** PadelFriend
- **Branch:** `feature/PAF-261-align-tokens-with-foundations`
- **Commits:** `f58577d0` refactor: align design tokens with Pencil Foundations; `d5c5ea6e` fix: address review findings

## Objective

Compare the Pencil `Foundations` frame with `design-tokens/`, resolve conflicts with the product owner, align the tokens and migrate the application.

## Implementation summary

- Compared Pencil variables (`GetVariables()`) with `primitives.tokens.json`/`semantic.tokens.json`; all semantic colors already matched.
- User decisions: remove off-scale tokens and snap usages; fixed shadow ink `#0F1B15`; add all NEW tokens; remove `--font-family-heading`.
- Added `--color-google`, `--color-scrim`, `--color-turnstile-*`, `--shadow-card`, space 24/32, radius 4/28/full, font-size 52. Removed space 5/7/9/11/13/15/17, radius 5/6/7/9/13/17/36, eleven font sizes, weight medium, heading family.
- Migrated ~50 files in `src/`, `scripts/pwa-build.mjs`, unit and E2E assertions; removed the unused Figtree 500 import.
- Review fix round: inventory test for Figtree weights, profile level number to Display 52, removed two vacuous assertions.

## Files changed

`design-tokens/*.tokens.json`, `src/**/*.styles.ts` (+ `components/ui`, `routes/__root.tsx`), `scripts/pwa-build.mjs`, `test/design-tokens.inventory.test.ts`, `test/matches*.styles.test.ts`, three E2E specs, plan and harness-issue notes.

## Key decisions

- Ties round up; role-based font snaps (titles 20→22; chevrons/values 20→18; hero level numbers → 52).
- 12–15px copy line-height uses 1.45 per design-system skill; the UX reviewer's Pencil-auto 1.2 suggestion was dismissed.
- `--color-google` and `--color-turnstile-*` are defined but unused; Google mark stays on `--color-text` for contrast.

## Validation performed

Typecheck, lint, format, knip, build; unit 5768; E2E full (one flaky rerun green); visual smoke within tolerance; code and UX independent reviews. Final `pnpm complete-check` recorded in the PR.

## Risks and follow-ups

- Pencil screen frames still draw some values the Foundations dropped (titles 20, chevrons 20, level numbers 40 on `vARtQ`/`lNj83`, a few 26/30 sizes); they need syncing to Foundations. Not done here (design-file change, needs a decision).
- Pre-existing: Home greeting 30 vs Pencil 28; page titles 24 vs Foundations Page title 28.
