---
title: PAF-258 Release marker instructions
type: development-log
permalink: docs/development-logs/task-paf-258-release-marker-instructions
---

# Development Log: PAF-258

## Metadata

- Task ID: PAF-258
- Date (UTC): 2026-12-21
- Project: padel-friend
- Branch: feature/PAF-258-release-marker-instructions
- Commit: 2858f850 (feat), followed by the review-fix commit

## Objective

- Put the exact preflight and marker commands, and the pending-migration status, into each release.

## Implementation Summary

- `scripts/record-approved-pending.sh`: records exactly one marker after confirmation; rereads the body after the prompt.
- Release notice: copy-paste steps and deploy run link.
- New `publish` job and `scripts/production-release-result.mjs`: writes the preflight result block into the release body.

## Files Changed

- `.github/workflows/release-preflight.yml`
- `scripts/record-approved-pending.sh`, `scripts/production-release-{notice,preflight,result}.{mjs,d.mts}`, `knip.json`
- `test/record-approved-pending.test.ts`, `test/production-release-{notice,preflight,result}.test.ts`, `test/release-preflight-workflow.test.ts`
- `docs/production-release-runbook.md`, `docs/ci.md`, `.opencode/commands/release-preflight.md`, plan, findings, harness issues

## Key Decisions

- Only a job without Supabase secrets or dependency install may write the release; it runs the writer from `main`.
- The marker is still recorded by a human; no record command on stale or failed preflight.
- Reverses PAF-256's "preflight never edits the release body", at the user's request.

## Validation Performed

- Affected tests, typecheck, lint, oxfmt, knip green; independent review with 3 nits (2 fixed, 1 observed).
- `pnpm complete-check` result recorded in the PR.

## Risks and Follow-ups

- Two-job workflow not exercised live; watch the next release.
- On `release: published` the workflow file comes from the tag, so the `v*` tag ruleset protects the write job.
- GitHub has no conditional body write: a hand edit at the same instant could be lost (deploy then fails closed).
