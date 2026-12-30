# PAF-300 harness issues

- PAF-302: the shared test database keeps future-dated rating groups and adjustment boundaries (about a day ahead) from earlier suites, so a test cannot play a match after a new level adjustment without a fresh reset; the estimate test skips that one case then.
- PAF-301: no way to render a shared component without the app and test stack; the visual check needed a throwaway Vite page (deleted afterwards).
- PAF-301: re-reading a screenshot path just overwritten showed stale content once; reading a copy under a new name showed the current file.
- PAF-300 design: Pencil `execute` helper functions saved without `const` are not available in the next call, and a patched retry had to redefine them.
- PAF-300 design: `Get` does not see nodes inside a replaced instance slot without `resolveInstances: true`; the first script failed on it.
- PAF-300 design: `Result row` variant `disputed` ships with its `Score` frame disabled, so `GMcbD` hid its "Disputed" status until enabled on the instance.
- PAF-300 design: Pencil `execute` keeps warning about `fill_container` on node `c7WPko` (a Stepper step outside the Review Result Section); not caused by this change.
