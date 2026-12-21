# Plan PAF-258 — Exact preflight and marker commands in each release

Branch `feature/PAF-258-release-marker-instructions`. Builds on PAF-256.

## Approach

1. **Script** `scripts/record-approved-pending.sh` (already on disk, staged): keep behavior; add tests that run it with stubbed `gh`/`git` (confirm, abort, replace existing marker, bad tag, bad/duplicate/unknown version, CRLF body).
2. **Release notice** (`scripts/production-release-notice.mjs`): exact steps — wait for the preflight result block below; `git switch main && git pull`; read the SQL; `scripts/record-approved-pending.sh <tag> <value from the result block>`; verify command; approve at the deploy run URL (`GITHUB_SERVER_URL`/`GITHUB_REPOSITORY`/`actions/runs/GITHUB_RUN_ID`, available in `release.yml`); if the job already failed, rerun failed job only. Keep `/release-preflight` as fallback.
3. **Preflight result in body**: report job (read-only, holds secrets) exposes validated outputs (status, pending versions). New job `publish` in `release-preflight.yml`: `needs` report, `if: always()`, `contents: write`, only `GITHUB_TOKEN`, no environment, no Supabase secrets, no `pnpm install`; runs a node script that replaces/appends one block between `<!-- release-preflight-result -->` start/end markers. FRESH: no-op or "migrations to review" with versions, file SQL links at the tag, review checklist pointer, `git diff`/view commands, exact record command. STALE/FAILED/unknown: say so, run link, no record command. Every output re-validated against strict patterns before use. Never emits a line starting `Approved-pending:`; never alters other body text.
4. **Summary**: preflight job summary also shows the exact record command.
5. **Docs**: runbook §2/§5, `docs/ci.md`, `.opencode/commands/release-preflight.md` pointer.

## Acceptance criteria → evidence

| AC | Tests |
| --- | --- |
| Script behavior | new script test with stubbed binaries |
| Exact commands + deploy link in new release | notice tests |
| Result block: no-op / pending / stale / failed | result-writer tests |
| No `Approved-pending:` line start; idempotent; human marker preserved | result-writer + notice tests, round-trip with deploy parser |
| No job has secrets and write | workflow static test |
| Docs | lint/format |

Gates: typecheck, lint, format, knip, affected tests, then `pnpm complete-check`. No E2E.

Note: PAF-256 forbade editing the body from preflight; the user asked for it now. Marker recording and approval stay human.
