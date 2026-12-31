---
title: PAF-422 Log the real cause when an action answers unavailable
type: development-log
permalink: docs/development-logs/task-paf-422-log-the-real-cause-when-an-action-answers-unavailable
---

# Development Log: PAF-422

## Metadata

- Task ID: PAF-422
- Date (UTC): 2026-12-31
- Project: padel-friend
- Branch: feature/PAF-422-log-unavailable-cause
- Commit: 4206ef2e, b94802b3, 013f4cd4, 4611dcfc, 5a6cbbad, da0c9599

## Objective

- Record the real cause on the server whenever a command or read falls back to `unavailable`, without changing what users receive or logging sensitive text.

## Implementation Summary

- A request-scoped operation record holds the failure codes; one `function.fallback` line, or the existing line with extra fields, reports operation, cause, duration and request ID.
- A `fetch` wrapper on the server Supabase clients keeps only a pattern-checked code or `NETWORK_ERROR`.
- Sites that swallow failures (Home, matches chrome, review queue, memberships, push) note them explicitly.
- A global server-function middleware in `src/start.ts` decides and writes the line.
- Review fixes: wrapper errors no longer replace a recorded 4xx code; push refusal, unreadable replay receipt and Home line-up now log the right cause.

## Files Changed

- `src/lib/diagnostics.server.ts`, `src/lib/supabase/observed-fetch.server.ts`, `src/lib/supabase/{server,admin.server}.ts`, `src/features/auth/invite-confirmation.server.ts` (recording)
- `src/start.ts`, `src/lib/observe-server-functions.ts` (middleware)
- `src/features/{home,community,matches,notifications,result-repairs}` server files, `src/lib/post-response.server.ts` (swallowed failures)
- `docs/security/release-integrity.md`, `docs/preview-runbook.md`, `docs/production-release-runbook.md` (where to find the lines)
- Matching tests under `test/`

## Key Decisions

- Log at two shared places instead of at each fallback site, so new server functions are covered and browser-shared mappers import no server code.
- `src/start.ts` lists the CSRF middleware because a start instance removes the framework's default.
- Failures hidden behind a successful answer log `code: PARTIAL`.

## Validation Performed

- `typecheck`, `lint`, `knip`, `check:server-errors`, `format:check`: pass.
- `pnpm test:changed`: unit 1768 passed; integration 316 passed, 1 skipped.
- Manual on test stack A: statement timeout `57014`, lock timeout `55P03`, stopped REST container `HTTP_503`/`HTTP_500`, found by request ID; cross-site server-function request answered 403.
- Independent code review: 1 major and 3 minor findings, all fixed (`docs/plan/PAF-422-findings.md`).
- Final `pnpm complete-check`: see the pull request.

## Risks and Follow-ups

- Live tail and stored logs not tried on a deployed Worker.
- When parallel reads fail together, the line shows the latest severe failure.
- Observed, out of scope: some timezone reads answer `not_found` on a database failure; an Auth outage reads as signed out.
