# PAF-341 harness issues

- `pnpm exec vitest run <integration file>` without `scripts/with-test-stack.mjs` and `vitest.integration.config.ts` exits green with the database tests skipped (1 passed, 7 skipped). `AGENTS.md` does not give the command for one integration file.

# PAF-342 harness issues

- `psql` is not on the host PATH; live function definitions (`pg_get_functiondef`) were read with `docker exec supabase_db_padel-friend-test psql`.
- `node scripts/with-test-stack.mjs vitest ...` fails with "could not start vitest"; it needs `pnpm exec vitest`.

# PAF-344 harness issues

- The visual check has no ready command for a screen with seeded data: it needs a temporary Playwright spec, and `community_invitations` can only be seeded with the service-role client (`test/helpers/trusted-client.ts`).
- Dark frames in Pencil need the wrapper's `theme` changed and set back to `{mode: "light"}`; setting `{}` removes the property instead of restoring it. `.pen` on disk stayed unchanged.
- TanStack Router keeps an unknown search value when `validateSearch` only omits the key. `onboarding_.community.tsx` still works that way; `/community/find` sets every key.

# PAF-343 harness issues

- StyleX is not applied in jsdom, so a unit test cannot see `visibility: hidden`; hiding is proven in the browser only.
- Failing one server function in a Playwright visual check is awkward: the URLs are hashed ids, and the protected guard tolerates a lost read, so aborting the first request does nothing.
- `e2e/community-lifecycle.spec.ts` broke in PAF-342 (discovery hides communities with an ended membership) and was only found by PAF-343's full E2E run: the unit fast gate does not run E2E. The failure shows as a 3-minute test timeout on `context.close()`; `DEBUG=pw:api` was needed to find the step.

# PAF-345 harness issues

- A visual check that seeds several communities hits `COMMUNITY_CREATE_RATE_LIMITED`; the temporary spec had to age `communities.created_at` with SQL between creations.
- `issueInvitation` no longer returns the token, so a test that redeems a token has to issue it with the `issue_community_invitation` database function.
- `e2e/*.spec.ts` read copy with placeholders straight from the locale files; a key that gains `{{name}}` still type-checks and only fails in the full E2E run.

# PAF-346 harness issues

- A visual check that creates communities beside the league fixtures fails in `cleanup()` (`communities_created_by_fkey`): the fixtures only remove their own community. Harmless, the next E2E run resets the stack.
- The epic's fast gate does not run E2E, and copy keys removed from the locale files show up in E2E specs only through `pnpm typecheck`; links and regions that moved (`community-admin`, `leagues`, `community-admin-expansion`) show only in a full E2E run.
- Screenshotting a Pencil frame in dark mode and setting the wrapper back to `{mode: "light"}` is saved to disk as a new `theme` property on the wrapper, so the `.pen` file shows as modified. `Update(id, {theme: {}})` removes it.

# PAF-347 harness issues

- Adding 13 frames gave a `.pen` diff of 13k insertions and 9k deletions. To check that nothing else changed, the committed file was opened in Pencil from a temporary copy and compared node by node.
- Playwright `Tab` presses with no pause escape a Base UI dialog before its focus guard runs, which reads as a broken focus trap. About 200ms between presses is enough.

# PAF-339 review fixes

- `pnpm exec vitest related --run` (the command in `AGENTS.md`) uses no unit config, so it also picks up integration files and runs them without the test-stack lock; they fail or skip. Add `--config vitest.unit.config.ts`.
- `d52ed481` added the join-request row to Home without an E2E run: `community-admin.spec.ts` asserted it was absent there and failed in the next full run.
- `page.emulateMedia({ colorScheme })` does not switch the app's theme (it follows `html[data-theme]`), so "dark" screenshots taken that way are light.
