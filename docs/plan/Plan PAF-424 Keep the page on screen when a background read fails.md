# Plan PAF-424: keep the page on screen when a background read fails

Single unit, one commit, on `feature/PAF-424-keep-page-when-background-read-fails`.

## Decisions

1. **Which errors may reuse the last answer:** any failed read (`isReadFailure`: no response, or a server
   error that is not a refusal). Never a redirect, never `UNAUTHENTICATED`, never without an earlier answer.
2. **Account match:** for a server error, reuse only when the browser session still belongs to the
   remembered `userId` (`auth.getSession()`). A sign-out or account switch in another tab then never
   gets the old answer. The offline fallback keeps today's behaviour.
3. **Liveness read (`is_actor_live`) failing:** reuses too. The answer is unknown, not "frozen"; RLS and
   server functions still check every request, and the next successful read redirects.
4. **Notice:** when a re-read reused the guard's answer, the refresh counts as failed, so the existing
   stale notice shows and the next successful refresh clears it. A navigation shows no notice.
5. **Root guard:** `__root.tsx` reuses the rendered locale/theme on the same failed reads.
6. **Error screen:** router `defaultErrorComponent` = existing `LoadError` (retry: `router.invalidate()`
   + `reset`). No new copy, component or token. It must also render without the i18n provider or
   document shell (root match failure), in the right locale.

## Design map

| Screen / state | Pencil frame | Components | New tokens |
| --- | --- | --- | --- |
| Page could not be loaded | `AkVpC` (new, pending approval) | `LoadError` (`koEMK`): `EmptyState`, `GlyphTile`, `Button` | None |
| Page kept after a failed refresh | existing stale notice | `Notice`, `Button` | None |

## Files

- `src/lib/offline-navigation.ts`: failed-read fallback with the account check.
- `src/routes/_protected.tsx`, `src/routes/__root.tsx`: use it.
- `src/lib/keep-page-on-lost-read.ts`: let a guard mark the running re-read as failed.
- `src/router.tsx` + new shared error component: `defaultErrorComponent`.
- `docs/design/padel-friend-clubhouse.pen`, `docs/design/clubhouse-approval-matrix.md`: new frame.

## Acceptance criteria → evidence

Tests use the real router (pattern: `test/router.lost-reread.test.tsx`). No new E2E journey.

| Criterion | Implementation | Test |
| --- | --- | --- |
| Server error on refresh keeps page and typed input | decisions 1, 5 | guard throws on re-read: page and input stay, notice shows, `refreshRoute` rejects |
| Recovers on next successful refresh | decision 4 | second re-read succeeds: notice clears |
| First load shows translated screen with retry | decision 6 | en, es, pt-BR; retry loads the page; root failure renders too |
| Signed-out, expired, erased, frozen still redirected | decision 1 | each answer redirects, also when the next read fails |
| Password owed goes to onboarding | remembered `complete: false` | redirect kept when the next read fails |
| Nothing from another account | decision 2 | session user differs or is gone: answer not reused |
| Edge: command in flight, offline | unchanged paths | refresh after command reports failed; offline tests stay green |

Manual check: open a match page, make `get_password_setup_state` fail on the local stack, refresh.
