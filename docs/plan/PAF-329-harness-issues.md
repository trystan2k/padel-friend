# PAF-329 harness issues

- PAF-331: `pnpm test:stack:reset` without `--stack=a` also resets stack B when it is up, although `AGENTS.md` describes B as usable by another session at the same time. It wiped B's data once while PAF-332 may have been using it. Use `--stack=a` when two sessions split the stacks.
- PAF-331: `psql` is not installed on this machine; ad-hoc SQL needs `docker exec -i supabase_db_padel-friend-test psql -U postgres`.
- PAF-330: shared components have no gallery route, so the visual check before any screen uses them needs a throwaway Vite harness at the repo root (deleted afterwards).
- PAF-330: `vitest related` on shared UI files also selects DB integration suites (`matches.management.notifications.integration.test.ts` fails without a stack), which a session told not to touch the DB cannot tell apart up front.
- PAF-331: `push.outbox.integration.test.ts` "overlapping claimants skip locked jobs" failed once in the full suite (claimed a second, leftover job) and passed in the rerun; it does not isolate itself from queued jobs of earlier files.
