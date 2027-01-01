---
title: Task PAF-424 Keep the page on screen when a background read fails
type: development-log
permalink: development-logs/task-paf-424
---

## Metadata

- Task ID: PAF-424
- Date: 2026-12-31
- Project: PadelFriend
- Branch: `feature/PAF-424-keep-page-when-background-read-fails`
- Commits: `bc24c901`, `311d9530`, `cf82552d`, `c2024f99`, `1ae66012`, `999e2bf5`, `e153c16e`

## Objective

A failed background read must not replace a page that is on screen, and a failed first load must show
a translated screen with a retry.

## Implementation summary

- The sign-in guard, the root guard and the platform admin guard reuse the earlier answer on a failed
  read; a refusal or a redirect still stands.
- A re-read that reused an answer counts as failed, so the stale notice shows until the next success.
- The router has a default error screen (`LoadError`, frame `AkVpC`), also when the root route fails.
- Its retry lives outside the router's error boundary and uses `refreshRoute`.

- After the verification run the owner asked for the shared header: the screen now shows `AppHeader`
  with the language and theme buttons (frames `AkVpC`, and `uU6ej` with the tab bar).
- The standalone document takes its head tags from the root `head()` only.

- PAF-425, found by the preview verification: the server bundle is built as one file, so an aborted
  request cannot leave a shared `import()` pending on Workers (`vite.config.ts`, a static
  `cloudflare:workers` import in `post-response.server.ts`, artifact test). `complete-check` passed on
  `e153c16e`.

## Files changed

- Guards: `src/routes/_protected.tsx`, `__root.tsx`, `_protected.platform-admin.tsx`,
  `src/lib/offline-navigation.ts`, `src/lib/keep-page-on-lost-read.ts`
- Screen: `src/components/RouteErrorScreen.tsx`, `route-error-retry.ts`,
  `ui/LoadError/LoadError.tsx`, `src/router.tsx`
- Shared controls: `src/components/ui/PreferenceControls/`
- Verification inputs: `verify/PAF-424/`
- Tests: `test/router.failed-guard.test.tsx`, `test/offline.navigation-guards.test.tsx`
- Design: `.pen` frame `AkVpC`, `docs/design/clubhouse-approval-matrix.md`

## Key decisions

- After a server error, an earlier signed-in answer is reused only when the browser session still has
  the same user.
- A failed liveness read also reuses the answer: the state is unknown, and RLS and server functions
  still check every request.
- Owner approved: the tab bar stays on a failed inner page, the locale and theme chips show, and short
  landscape scrolls slightly.

## Validation performed

- `pnpm test:unit`: 420 files, 7512 tests passed on the last source change.
- Real app on the local stack: with the password setup read failing, the page stayed and recovered;
  first load showed the error screen and retry worked.
- Visual checks in light and dark, short and narrow screens included.
- Independent code and UX reviews; findings in `docs/plan/PAF-424-findings.md`.

- `/verify-feature` before the header change: local 5/5 and preview 5/5.

## Risks and follow-ups

- Observed, not changed: the server preference read in `RouteErrorScreen` repeats the locale and theme
  functions; `reread_failed` is also logged for navigations and preloads.
- Short screens scroll; at 568×320 with the tab bar the retry button starts below the fold.
