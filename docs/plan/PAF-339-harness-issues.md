# PAF-341 harness issues

- `pnpm exec vitest run <integration file>` without `scripts/with-test-stack.mjs` and `vitest.integration.config.ts` exits green with the database tests skipped (1 passed, 7 skipped). `AGENTS.md` does not give the command for one integration file.

# PAF-342 harness issues

- `psql` is not on the host PATH; live function definitions (`pg_get_functiondef`) were read with `docker exec supabase_db_padel-friend-test psql`.
- `node scripts/with-test-stack.mjs vitest ...` fails with "could not start vitest"; it needs `pnpm exec vitest`.

# PAF-343 harness issues

- StyleX is not applied in jsdom, so a unit test cannot see `visibility: hidden`; hiding is proven in the browser only.
- Failing one server function in a Playwright visual check is awkward: the URLs are hashed ids, and the protected guard tolerates a lost read, so aborting the first request does nothing.
- `e2e/community-lifecycle.spec.ts` broke in PAF-342 (discovery hides communities with an ended membership) and was only found by PAF-343's full E2E run: the unit fast gate does not run E2E. The failure shows as a 3-minute test timeout on `context.close()`; `DEBUG=pw:api` was needed to find the step.
