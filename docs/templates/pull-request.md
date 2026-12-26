<!--
Title: Conventional Commits, no issue ID (e.g. "feat: add match reminders"). Base branch: main.
Drop any section that doesn't apply.
-->

## Summary

<!-- One or two sentences: what changes for the user, and why. -->

## What changed

- **Area** — what changed — `path/to/file.ts`

## Design

<!--
UI changes only. One row per screen and state, from the visual check
(.opencode/skills/design-system/visual-check.md).
-->

| Screen / state | Pencil frame | Components (reused / created) | Light / dark checked |
| -------------- | ------------ | ----------------------------- | -------------------- |

**Differences from Pencil**: none

<!-- Or list each one: the difference, its reason, and who approved it. -->

## Migration note

<!-- Schema or data migrations, breaking changes, impact on existing data. -->

## Tests

<!-- Only results you have seen. Name anything that couldn't be validated, and why. -->

- `pnpm complete-check` green on `<sha>`
- New or updated tests: `path/to/file.test.ts` — what it covers

## Risk

**Level**: Low | Medium | High

<!-- Medium and High: the mitigation or rollback. -->

## Linear

<!-- Link the top-level parent and list its sub-issues. -->

Resolves <!-- issue link -->
