# PAF-341 harness issues

- `pnpm exec vitest run <integration file>` without `scripts/with-test-stack.mjs` and `vitest.integration.config.ts` exits green with the database tests skipped (1 passed, 7 skipped). `AGENTS.md` does not give the command for one integration file.
