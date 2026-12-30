# PAF-300 harness issues

- PAF-302: the shared test database keeps future-dated rating groups and adjustment boundaries (about a day ahead) from earlier suites, so a test cannot play a match after a new level adjustment without a fresh reset; the estimate test skips that one case then.
- PAF-301: no way to render a shared component without the app and test stack; the visual check needed a throwaway Vite page (deleted afterwards).
- PAF-301: re-reading a screenshot path just overwritten showed stale content once; reading a copy under a new name showed the current file.
- PAF-300 design: Pencil `execute` helper functions saved without `const` are not available in the next call, and a patched retry had to redefine them.
- PAF-300 design: `Get` does not see nodes inside a replaced instance slot without `resolveInstances: true`; the first script failed on it.
- PAF-300 design: `Result row` variant `disputed` ships with its `Score` frame disabled, so `GMcbD` hid its "Disputed" status until enabled on the instance.
- PAF-300 design: Pencil `execute` keeps warning about `fill_container` on node `c7WPko` (a Stepper step outside the Review Result Section); not caused by this change.
- PAF-304: the PAF-302 migration left `test/release-rehearsal.scripts.test.ts` expecting the previous last version, so `pnpm test:unit` was red from that commit; fixed in this unit.
- PAF-304: `pnpm exec vitest related` uses the default config and picks up integration tests without the test stack (18 false failures); `--config vitest.unit.config.ts` or `pnpm test:unit` is needed.
- PAF-304: no fixture for a screenshot of a ranked result; the visual check needed a throwaway E2E spec inserting a League by SQL, and the spec must delete it before the community cleanup, or the cleanup error hides the real one.
- PAF-305: the first `pnpm test:e2e` failed at `test:stack:reset` with only storage container logs as output (no cause shown); a plain retry worked.
- PAF-305: running `pnpm test:unit` while an E2E run builds fails `test/build.dev-style-artifact.test.ts`; both use the same build output.
- PAF-305: `docs/design/padel-friend-clubhouse.pen` changed on disk during the unit (the Pen app saved it) although the unit only read frames; left uncommitted and unreverted.
- PAF-305: a ranked result screenshot still needs a League created by hand in a throwaway E2E spec.
- PAF-305: the throwaway screenshot spec could not clean up its League (`league_events`, `league_projection_confirmations` restrict the delete); the test stack needed a reset afterwards.
