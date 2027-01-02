# PAF-341 harness issues

- `pnpm exec vitest run <integration file>` without `scripts/with-test-stack.mjs` and `vitest.integration.config.ts` exits green with the database tests skipped (1 passed, 7 skipped). `AGENTS.md` does not give the command for one integration file.

# PAF-342 harness issues

- `psql` is not on the host PATH; live function definitions (`pg_get_functiondef`) were read with `docker exec supabase_db_padel-friend-test psql`.
- `node scripts/with-test-stack.mjs vitest ...` fails with "could not start vitest"; it needs `pnpm exec vitest`.
