# Plan PAF-261 — Align design tokens with Pencil Foundations

Source of truth: `Foundations` frame in `docs/design/padel-friend-clubhouse.pen` (read via Pencil MCP `GetVariables()`), CSS names per `.opencode/skills/design-system/SKILL.md`. Comparison and decisions: Linear PAF-261 comment.

## Decisions (user)

1. Remove off-scale tokens; snap all usages to the nearest Foundations step.
2. Shadow ink fixed `#0F1B15` both themes (card 14%, popover 12%).
3. Add all NEW tokens (google, scrim, turnstile-*, shadow-card, space 24/32, radius 4/28/full, font-size 52).
4. Remove `--font-family-heading`; use `--font-family-body`.

## Target token set

- space: 1,2,3,4,6,8,10,12,14,16,18,20,24,32,40
- radius: 4,8,10,11,12,14,15,16,18,20,28,full(999px)
- font-size: 10,12,13,14,15,16,17,18,22,24,28,52
- weights: regular 400, semibold 600, bold 700, extrabold 800 (no medium)
- new colors: google #4285F4; scrim #0B1A12 @60%; turnstile-bg #FAFAFA/#232323, -border #E0E0E0/#666666, -text #232323/#FAFAFA
- shadows: card `0 1px 3px #0F1B15@14%`, popover `0 4px 16px #0F1B15@12%` (fixed ink palette token)

## Units (one commit each)

| Unit | Work | Evidence |
| --- | --- | --- |
| 1 | Tokens JSON + `pnpm tokens:build`; add palette/semantic entries, remove dropped ones, remove heading alias | `tokens.css` regenerated; token tests |
| 2 | Migrate usages of removed tokens (space, radius, font-size, weight-medium, family-heading) in `src/`, `test/`, `e2e/` to nearest step by role (snap rules in design-system skill) | grep finds no removed token; typecheck/lint/unit green |
| 3 | Use new tokens where code has equivalent literals (scrim, shadows, turnstile, google, full radius) | grep literals; unit tests |
| 4 | Update visual smoke baselines only if the diff is intended; E2E for affected screens | `pnpm test:e2e` |

## Notes

- Staged pre-existing changes (Pencil file, skills, AGENTS.md etc.) belong to the Foundations revision; commit them in a separate `docs`/`chore` commit before unit 1.
- Contrast stays AA in both themes (no color values change).
