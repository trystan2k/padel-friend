# PAF-424 harness issues

- A reviewer's probe in a temporary copy that shared `node_modules` made pnpm rewrite the `.bin` launchers with the copy's path; restored, and `pnpm install --frozen-lockfile` run.
- The implementer made a few edits with `sed`/`node` in the shell, against the edit-tool rule.
