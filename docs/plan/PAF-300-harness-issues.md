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
