# Plan PAF-265 — On-demand PR preview environment

Replaces the automatic release preview (PAF-180/PAF-255 Part B). One Worker `padel-friend-preview`, one Supabase preview project, deployed only by `/deploy-preview`.

## Design

**Build mode** (`cloudflare.config.ts`): `vite build --mode preview` (plain build, not `isPreview`) produces Worker `padel-friend-preview`: workers.dev on, version URLs off, no cron, route, domain or resource binding, push off, `APP_ORIGIN` from `PREVIEW_APP_ORIGIN` (`https://padel-friend-preview.<subdomain>.workers.dev`), one declared secret `SUPABASE_SERVICE_ROLE_KEY`. Deploy with `cf deploy --prebuilt --secrets-file`.

**Workflow** (`.github/workflows/preview.yml`, `issue_comment: created`, body exactly `/deploy-preview`):

1. Gate: open PR, commenter has admin/maintain/write (API check), head repo equals this repo; pin head SHA; react to the comment. Unauthorised commenters get no reply.
2. Build (PR head, public vars only, no secret, no dependency cache).
3. Deploy (checkout `main`, trusted scripts; build output, migrations and sample seed are data): preflight, guard build output, reset and seed database, deploy Worker, verify live CSP names only the preview project. One concurrency group, no cancel in progress.
4. Report: PR comment with URL and SHA or failure; notify the previously deployed PR (GitHub Deployments API record, environment `pr-preview`, holds the PR number). A failure after the database reset must say the live preview may be broken.

**Database** (replaces `scripts/preview-migrations.mjs`): refuse the production ref, check project identity and health (clear message for a paused Free project), link, reset the linked database, apply PR head migrations, create test users, apply sample data.

- Nothing from a previous deploy may survive or break the reset: auth users, storage buckets/objects, `padel-friend-*` cron jobs, migration history. Check what `supabase db reset --linked` (CLI 3.7.0) really clears, and prove repeated reset + seed on the local test stack.
- Synthetic users with completed profiles plus sample community/matches. Sample SQL lives in the repo and is taken from the PR head so it follows schema changes.
- Password from secret `PREVIEW_TEST_USER_PASSWORD`; never committed or printed.
- Optional secret `PREVIEW_TESTER_EMAILS` (comma separated): confirmed accounts without profile, so Google sign-in works with signups disabled.

**Guard** (`scripts/preview-deploy-guard.mjs`): same fail-closed allowlist and digest, for the new Worker name and plain `preview` mode. Production-deployment comparison goes away (token cannot reach production).

**GitHub environment `preview`** (deployment branch `main`, no reviewers): variables `PREVIEW_APP_ORIGIN`, `PREVIEW_SUPABASE_PROJECT_REF`, `PREVIEW_SUPABASE_URL`, `PREVIEW_SUPABASE_PUBLISHABLE_KEY`; secrets `PREVIEW_SUPABASE_ACCESS_TOKEN`, `PREVIEW_SUPABASE_DB_PASSWORD`, `PREVIEW_SUPABASE_SERVICE_ROLE_KEY`, `PREVIEW_CLOUDFLARE_ACCOUNT_ID`, `PREVIEW_CLOUDFLARE_API_TOKEN`, `PREVIEW_TEST_USER_PASSWORD`, `PREVIEW_TESTER_EMAILS` (optional).

**Docs**: replace `docs/release-preview-runbook.md` with a short `docs/preview-runbook.md`: numbered owner steps with console URLs, exact names/values and a verification per step (Cloudflare: create the empty Worker first, then a token scoped to it; Supabase project, keys, scoped access token permissions needed for reset, URL configuration, signups off, CAPTCHA off; Google OAuth client; GitHub environment; enable the workflow, currently disabled; first deploy), then use, limits (Free pause, last deploy wins, branches must contain this change) and troubleshooting. Verify console labels and token permissions against current provider docs. Update `INITIAL_SETUP.md`, `README.md`, `ARCHITECTURE.md`.

## Acceptance evidence

| Criterion | Implementation | Test |
| --- | --- | --- |
| Command trigger, access control, no auto deploy | workflow gate | `test/preview-workflow.test.ts` |
| Reset, migrate, seed preview only | database script, sample seed | `test/preview-database.test.ts` + local stack proof |
| Cannot target production | guard, script refusals, config | guard, database and `cloudflare-config` tests |
| PR comments, override notice | report job/script | workflow/script tests |
| Setup guide | `docs/preview-runbook.md` | `test/preview-runbook.test.ts` |
| Stale code and docs gone, gates green | cleanup, `ci.yml` preview guard step | `pnpm complete-check` |
| Real deploy works | owner setup | manual, post-merge |

## Units

1. Config, guard and build mode.
2. Database reset/seed.
3. Workflow and reporting.
4. Docs and cleanup.
