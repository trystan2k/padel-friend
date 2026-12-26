# AGENTS.md

## Response style

Terse like caveman. Technical substance exact. Only fluff die.
Drop: articles, filler (just/really/basically), pleasantries, hedging.
Fragments OK. Short synonyms. Code unchanged.
Pattern: [thing] [action] [reason]. [next step].
Applies to every response for the whole session.
Code/commits/PRs: normal. Off: "stop caveman" / "normal mode".

## Rules

- Ask questions when needed to understand the task intent or there is ambiguity.
- When an approved plan exists, implement from it. Stop for approval only where the user asked for plan/design approval or a scope decision is still open; otherwise proceed without re-confirming routine steps.
- Prefer simple solutions over complex ones.
- Don't write throwaway Python (or other ad-hoc) scripts for simple tasks — JSON parsing, text extraction, counting, formatting. Use the available tools, `jq`, `node -e`, or an existing `pnpm` script. Ad-hoc scripts only for logic a one-liner cannot express; delete them when done.
- Explain the reasoning behind every code change.
- **Pencil visual truth:** `docs/design/padel-friend-clubhouse.pen` sets colors, typography, spacing, layout intent, overall look. Match visually as close as possible; implement with production UX, a11y, responsive and i18n best practices. Use fluid flex/percent sizing over literal fixed widths, Base UI over hand-rolled widgets, tokens over literal pixels, ≥44px touch targets (exception: the seven availability day chips are 44px tall but may be 40px wide, to share one row from 360px), and layouts that tolerate translated text. Literal markup/implementation may differ. Pencil and Chromium rasterize fonts differently: pixel-identical output is neither required nor achievable; accept small cross-renderer pixel residuals. Review visual fidelity **and** engineering quality, not literal markup/pixel equality; never reject visually equivalent, better-engineered accessible work. UI work follows the design contract in the `delivery-workflow` skill: frame first, component first, tokens only, running screen compared with its frame in light and dark, no unapproved difference; Pencil unreachable means blocked, not skipped. Fidelity is checked by the implementer and again at review time (ux-ui-reviewer) with the `design-system` skill's visual check; CI keeps only a few visual smoke screenshots (one per key screen) as a regression net, never as the Pencil gate. Design tokens live in `design-tokens/dist/*.css` after `pnpm tokens:build`.
- Route all user-facing copy through the i18n system — visible strings, labels, helper text, aria labels, status text. No hardcoded copy in components.
- Use an existing design token / CSS variable for colors, spacing, radii, typography sizes and other design values whenever one fits. Prefer semantic tokens, then primitive palette/space/typography variables; snap an accidental off-scale value to the nearest token, and ask the user before adding a new one. Reuse the shared components in `src/components/`; don't redraw them in a feature. Any UI work or `.pen` edit: load the `design-system` skill (token-first, component-first, one frame for both themes). `pnpm lint` rejects raw style values and native controls (`design-system/*` rules, `scripts/oxlint-design-system.mjs`); their baselines in `.oxlintrc.json` only go down.
- Change vitest coverage thresholds only with the user's approval.
- If the environment or harness gets in your way (missing file, broken credential, tool failing silently, instruction that contradicts another), say so in your report and, during a delivery, append one line to `docs/plan/<ID>-harness-issues.md`. These notes are how the harness gets fixed.

## Code navigation and edits (Serena)

Serena MCP (project `padel-friend`, Code Mode `tools.mcp_serena.*`) gives symbol-level reads and edits that are cheaper and more precise than whole-file reads on TS/TSX. Before your first Serena call in a session, call `initial_instructions`, check `get_current_config`, and `activate_project` if `padel-friend` isn't active. If Serena is unavailable, say so once and use native tools.

- Prefer `get_symbols_overview` / `find_symbol` / `find_referencing_symbols` over reading whole code files; prefer `replace_symbol_body` / `insert_after_symbol` / `replace_content` for symbol-scoped edits.
- Native read/edit is fine for non-code files, short known ranges and unique exact-text edits.
- Don't mutate files through the shell (`sed -i`, `cat >`, heredocs, `tee`): edits should go through edit tools so they show up as reviewable changes.

## Testing and gates

- `pnpm complete-check` is the quality gate: static + unit + integration + E2E on the final code state. It must not modify source (no `--fix`). Run it before claiming a delivery done.
- While iterating, run affected tests only: `pnpm exec vitest related --run <touched files>` or `pnpm test:changed` (diffs against `HEAD`; `--passWithNoTests` means a green run may execute zero tests — check the count). `pnpm test:e2e:fast` skips visual specs.
- Run E2E only via `pnpm test:e2e` (it frees port 4173 so a stale preview can't serve an old bundle). Filter with `pnpm test:e2e <spec paths>` and **no** `--`: with `--` pnpm passes it through and the FULL suite runs.
- Give test commands an explicit shell timeout of 1800000 ms; `pnpm complete-check` gets 3600000 ms. The timeout is a ceiling, not a wait. A run killed by its timeout is re-run with a larger timeout, not reported as a failure.
- Single-run policy (user decision): run each suite once per code state. Green means move on — no confirmation reruns, and no targeted lane followed by the full suite for the same state. On failure, diagnose from logs/error-contexts, fix, then rerun the failing suite once.
- There are two local test stacks: **A** (always; `test/stack/supabase/`, `pnpm test:stack:up`) and **B** (optional, lean, generated `test/stack-b/`, `pnpm test:stack:up --stack=b`). Each has fixed ports and identity and its own run lock: every DB-touching command (`pnpm test`, `pnpm test:e2e`, `pnpm test:integration`, `pnpm test:changed`, `pnpm db:reset`, `pnpm test:stack:*`, `db:types[:check]`, `complete-check`) locks the stacks it uses for its whole run and fails fast (exit 2, holder pid and command named) when one is busy. Never run two DB-touching commands against the same stack — not across sessions, subagents or worktrees; A and B may run at the same time. `pnpm test:integration`, `pnpm test` and `complete-check` use both stacks (two concurrent shards) when B is up and fall back to A alone, with a notice, when it is not; `INTEGRATION_STACKS=1|2` forces one or requires two, and arguments, `CI`, `INTEGRATION_PHASE` or `TEST_STACK` keep a single-stack run. E2E runs on A only. Tests target the test stacks only; only `pnpm db:reset:dev` touches dev data. Unit-only runs are DB-free. Details: `docs/ci.md`, `INITIAL_SETUP.md`.
- Hooks: pre-commit runs lint-staged + static checks; pre-push runs `pnpm test:unit`. Never bypass them with `--no-verify`.
- Registry operations (`pnpm audit`/`view`/`install`) can hit transient `ETIMEDOUT`/`ENOTFOUND`. Retry once, then try `corepack pnpm <command>` or `pnpm install --frozen-lockfile --offline`.
- Editing CI workflows, `scripts/ci-*`, `scripts/run-integration.mjs`, `scripts/e2e-shards.mjs` or `complete-check` itself? Read `docs/ci.md` first. Local stack setup, ports and RAM budget: `INITIAL_SETUP.md`.
- When writing tests, specially E2E, avoid following impossible paths, do the simplest approach to cover the acceptance criteria.
- **E2E policy:** E2E covers happy-path user journeys and a few smoke checks only. Add an E2E test only for a new user journey (one per journey, not per rule). Rules, edge cases, validation, permissions, races and error states belong in unit or integration tests. No locale/theme/width grids, no Pencil geometry or pixel-budget probes; CI keeps one visual smoke screenshot per key screen. Pin the clock (`page.clock.setFixedTime`) or mask text that depends on the current date. Before deleting or skipping a test, name the lower-level test that still covers the behavior.

## Project management

Linear tracks issues; GitHub hosts code, Actions and PRs, with an on-demand OpenCode PR review (`/oc-review` comment). Delivery conventions (branches, commits, PRs, `/oc-review` requests, Linear statuses, dev logs): `delivery-workflow` skill.

## Conventions

- **Base branch**: `main` (no `develop`; PRs target `main`)
- **Branch**: `feature/[linear-issue-id]-[title]`, e.g. `feature/PAF-123-score-engine`
- **Commit**: `[type]: [description]` (feat/fix/docs/style/refactor/test/chore)
- **Indent**: 2 spaces
- **Files**: snake_case/kebab-case | **Code**: camelCase
- **Units**: px
- **Linear Team**: `PadelFriend` (<https://linear.app/trystanworkspace2>)
- **Linear Project**: `PadelFriend` (<https://linear.app/trystanworkspace2/project/padelfriend-d3c1aed70a18/overview>)
- **Task Tracking**: Create Linear Issues first, then work on them.
- **Issue IDs**: Use Linear issue identifier as task ID reference (e.g., `PAF-123`)
- **Dependencies**: Use `Depends On` with issue links (e.g., `PAF-1`, `PAF-3`)
- **PR ↔ Linear linking**: the PR body links the Linear issue it resolves. The issue identifier does not appear in the PR title or in any commit subject/body.
- Don't commit machine-local or tool-pinned files (e.g. `mise.toml`, `.DS_Store`); they belong in `.gitignore`.

## NPM Dependencies

Install new npm dependencies following `.npmrc` (e.g. `save-prefix=~`).

## Development guidelines

- Use React 19, TanStack Start SSR on Workers, Supabase for backend, Base UI for interactive primitives.
- React components: `PascalCase.tsx`; other modules: `kebab-case.ts`; routes: TanStack file-route names; tests: `.test.ts` or `.spec.ts`.
- Structure: `src/routes` for routing, `src/features` for domain/server functions, `src/components` for reusable UI, `src/lib` for infrastructure, `src/i18n` and `src/locales` for copy, `design-tokens` for theme values.
- Use StyleX for component styles, Style Dictionary semantic CSS variables for theme values, and `src/styles.css` only for global reset. Use Base UI for accessible widgets.
- Translate all user-visible strings into en, pt-BR, es. Server-rendered locale must agree with hydration; avoid singleton i18next instances on the server.
- Use server functions for private data, verify auth with `getClaims()` inside each function, use RLS, and never expose service-role secrets to browser code. Avoid shared caching on authenticated responses.
- Google OAuth uses Supabase PKCE and `/auth/callback`; preserve the code-verifier/session cookies on redirects. Configure Google Client ID/Secret in Supabase Auth, never in `VITE_` env values. Follow `INITIAL_SETUP.md` for environment URLs and deploy credentials.
- Do not cache SSR HTML or Supabase authentication requests in the service worker. `VITE_` keys are public; only publishable keys belong there.
