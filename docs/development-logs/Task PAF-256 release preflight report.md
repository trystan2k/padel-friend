---
title: PAF-256 Release preflight report
type: development-log
permalink: docs/development-logs/task-paf-256-release-preflight-report
---

# Development Log: PAF-256

## Metadata

- Task ID: PAF-256
- Date (UTC): 2026-12-20
- Project: padel-friend
- Branch: feature/PAF-256-release-preflight-report
- Commit: 1042a43b (feat), 94a1e251 and fa9eb026 (fix: address review findings), 55e10bf7 (dev log)
- PR: https://github.com/trystan2k/padel-friend/pull/98. OpenCode review round: secretless stale-tag gate before secrets (protects `workflow_dispatch` only; `release: published` relies on the `v*` tag ruleset), plan aligned with the `release-preflight` environment, commit subject rewritten without the issue ID.

## Objective

- Automate the read-only production release preflight: a workflow that reports the true pending migration set and a proposed `Approved-pending:` marker, failing closed with sanitized reasons. Human SQL review, marker recording and the fresh `production` approval stay manual.

## Implementation Summary

- `scripts/production-migrations.mjs`: credential/CLI/workspace/project/link/history/dry-run steps extracted into a shared `inspect()`; `runMigrations` unchanged in behavior. New `runPreflightInspection` (two Supabase credentials only, stops after dry-run), exported `approvedPending` and `nodeFS`.
- `scripts/production-release-guard.mjs`: `resolveRelease(tag)` (stale result instead of throw), `GuardError` exported.
- `scripts/production-release-preflight.mjs`: tag/freshness check (stale → zero Supabase calls), allowlist-sanitized report with freshness verdict, tag/SHA, CLI version, applied count, pending versions/files, file links, proposed marker, deploy job reference.
- `.github/workflows/release-preflight.yml`: `release: published` + `workflow_dispatch` (main only), `contents: read`, dedicated `release-preflight` environment, tag-shape step before checkout, secrets only in the report step.
- Docs: runbook §2/§5/§10/§11, `docs/ci.md`, `INITIAL_SETUP.md` §4, pointer in `/release-preflight` command.

## Files Changed

- Workflow: `.github/workflows/release-preflight.yml`
- Scripts: `scripts/production-migrations.{mjs,d.mts}`, `scripts/production-release-guard.{mjs,d.mts}`, `scripts/production-release-preflight.{mjs,d.mts}`, `knip.json`
- Tests: `test/production-release-preflight.test.ts`, `test/release-preflight-workflow.test.ts`
- Docs: `docs/production-release-runbook.md`, `docs/ci.md`, `INITIAL_SETUP.md`, `.opencode/commands/release-preflight.md`, plan, findings, harness-issues

## Key Decisions

- Reuse the deploy helper's checks via shared `inspect()` so report and deploy gate cannot drift.
- Preflight secrets live in a dedicated `release-preflight` environment (main + `v*` rules, no reviewers) rather than repo secrets, after review F1: repo secrets are readable by any workflow on any ref.
- No artifact upload; sanitized report goes to stdout and job summary.
- Deploy reference is the job label plus the `release.yml` workflow link (the deploy run ID is unknown to the preflight run).

## Validation Performed

- Unit tests: 32 new tests; existing migrations/guard/workflow tests pass unmodified.
- Independent code review: 1 major (F1) + 2 nits, all fixed (docs/plan/PAF-256-findings.md).
- typecheck, lint, oxfmt, knip green; `pnpm complete-check` result recorded in the PR.
- Not verified live: GitHub environment rules, hosted credentials, real workflow run.

## Risks and Follow-ups

- Owner must create the `release-preflight` environment, its two secrets, deployment rules and a `v*` tag ruleset; security review required before enabling. Until then the workflow fails closed.
- Anyone able to create a `v*` tag or push to `main` can run code with the preflight secrets; mitigated by tag ruleset only.
- Report is advisory and can go stale; the deploy job still enforces.
