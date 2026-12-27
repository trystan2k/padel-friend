# Plan PAF-408 Add /verify-feature command for automated feature verification

Design (approved, not reopened here): `docs/verify-feature-design.md`.

## Task analysis

- Objective: `/verify-feature <Linear ID>` prepares data, runs disposable scenarios headed and recorded at 390 px on test stack A, then on the PR preview, and ends in a report with an honest overall result.
- Dependencies: no issue. Owner-side prerequisites for the preview half only: `.env.operator.verify.local`, an approved push and an open PR (see "Manual test").
- System impact: developer tooling only. No `src/`, migration, workflow, CI or dependency change (`pg`, `@supabase/supabase-js`, `@playwright/test` are installed). One new write path to a hosted database, guarded in step 1.

### Facts checked while planning

| Fact | Consequence |
| ---- | ----------- |
| `db.<ref>.supabase.co` has only an AAAA record and this machine has no IPv6 route | Preview SQL must use the **session pooler**. Its host contains a region and cannot be derived from the seven agreed values without an access token |
| `*.pooler.supabase.com` validates against Supabase's public root CA (tested with Node TLS, no login) | Pin that CA; never use `rejectUnauthorized: false` |
| `supabase db query --remote` needs an access token | Not in the agreed credentials, so the CLI is not used. `psql` is not installed |
| Playwright 1.64: `browser.newContext()` in a test inherits `use` options and trace, but **not** `video` | The actor fixture sets `recordVideo` itself |
| Playwright's JSON reporter writes only `test.step` steps, but a failed `fill` puts its value in the error text | The sign-in helper must replace the error with a fixed message |
| The app switches theme by setting `document.documentElement.dataset.theme` (`src/routes/__root.tsx:122`) | Screenshots can switch theme in place and keep open dialogs and form state |
| `preview-report.mjs` records each deploy as a GitHub deployment in `pr-preview`, only **after** the reset | Superseding is detected from the deployment **and** the `preview.yml` runs |
| Ordinary PR comments also start `preview.yml`, with conclusion `skipped` | Skipped runs are ignored |

## Approach

### Layout

```text
.verify/<ID>/                     git-ignored
  scenarios.md                    approved proposal, not-covered list, round and repeat-failure log
  actors.json                     optional: ["verify.owner@example.com", ...]
  seed/NN-slug.sql                one DO statement each
  scenarios/NN-slug.spec.ts
  preview-only/NN-slug.{spec.ts,sql} optional: needs the preview (scheduled jobs)
  runs/<target>-<n>/run.json      target, sha, startedAt, deployment (preview)
  runs/<target>-<n>/results.json  Playwright JSON reporter
  runs/<target>-<n>/artifacts/    videos, screenshots, traces
  report.html                     written by the agent
```

### Script

`pnpm verify:feature <local|preview> <ID> [--slow-mo=<ms>]` runs `scripts/verify-feature.mjs`. ID must match `^[A-Z]+-\d+$` (it becomes a path). No other target or option exists. A run always executes every scenario of its target, so a partial run cannot pass for a full one. `preview-only/` is neither collected nor seeded by `local` (no skip); the local output and `run.json` (`notRunLocally`) list its specs. `preview` applies its SQL after `seed/`.

| | `local` | `preview` |
| -- | ------- | --------- |
| Guard | `resolveTestStackEnv(undefined, 'a')` (loopback and fixed ports) | `assertPreviewTarget` (below) |
| Lock | `acquireStackLocks(['a'])` for the whole run; children reuse it through `childEnv` | None: stack A is not touched |
| Fresh data | `node scripts/test-stack.mjs reset --stack=a` | Done by the deploy |
| Base data | Create `SAMPLE_EMAILS`, apply `supabase/preview-seed.sql` | Done by the deploy |
| Scenario data | Create `actors.json` users, apply `seed/*.sql` in name order | Same code |
| App | `free-port.mjs 4173`, then the config's `webServer` (`pnpm build && pnpm preview --port 4173`) | No `webServer`: no build, no `.dev.vars.e2e`, port untouched |
| Playwright | Through `runWithTestStack` (reuses the lock, replaces inherited dev values) | Spawned directly |

### Viewing runs (owner addition)

`pnpm verify:feature report <ID> [--local] [--port=<n>]` (`scripts/verify-report.mjs`, `node:http`, no dependency; `/verify-report <ID>`). No DB, credentials, lock or preview guard.

- Binds the local network by default (owner decision); `--local` binds 127.0.0.1. Every URL sits under a random per-start path; anything else is 404.
- GET and HEAD only, byte ranges for video. Serves html, css, png, jpg, webm and zip inside `.verify/<ID>/` after following links; no dot entry, so no `.env*`.
- An index lists the report and each run's videos, screenshots and traces. Traces open in the installed playwright-core's viewer on 127.0.0.1; a plain-HTTP network address offers the download, because the viewer's service worker needs a secure context. A self-only content security policy keeps trace data on this server.

### How SQL reaches each database

One function, `applySql(connection, files)`, using a `pg` `Client` for both targets. Each file is sent as one simple query, so it is atomic. Only the connection differs:

- Local: `DATABASE_URL` from the resolved tuple.
- Preview: `{ host: PREVIEW_SUPABASE_POOLER_HOST, port: 5432, user: 'postgres.' + ref, password, database: 'postgres', ssl: { ca, servername: host } }`. The host must match `^[a-z0-9-]+\.pooler\.supabase\.com$` (same rule as `preview-database.mjs`). The ref in the user name selects the project, so the pooler host cannot redirect writes elsewhere.

SQL errors print file name, SQLSTATE and message through `sanitize` (`scripts/test-stack.mjs`). Connection errors print a fixed reason and code only.

### Preview guard and credentials

1. Parse `.env.operator.verify.local` with `parseEnv`. Use **only** the file, never `process.env`. Refuse a missing file or one readable by group or others (`chmod 600`).
2. `assertPreviewSecrets(values, [...])` for service key, DB password, test user password and pooler host. It names the missing variable, never a value.
3. `validatePreviewTarget(values)`: refuses production and a URL that does not match the ref.
4. Ref, URL and origin must equal `gh variable list --env preview --json name,value`. `gh` failing or a missing variable is a refusal.
5. Only then is any client created. The Playwright child gets the base URL and test user password only; the DB password and service key are not passed, and inherited `PREVIEW_*` are removed.

Local actors use a fixed password constant that meets the stack's policy, so a local run needs no credentials file.

### Freshness of the preview

`previewState(gh)` returns the latest `pr-preview` deployment (id, sha, status) and the newest non-skipped `preview.yml` run.

- **Before seeding**: refuse if a non-skipped run is not completed, the deployment is not `success`, its SHA differs from local `HEAD`, or an earlier `run.json` of this ID already used that deployment (its data is dirty: redeploy).
- **After the run**: if the deployment or the newest run changed, or one is active, exit 3 "preview replaced during the run: result invalid". The result is not used.

### Scenarios that run on both targets (`scenarios/`)

They import one fixture, use relative URLs, find data by the unique names their seed wrote, and never read the target:

```ts
import { expect, test } from '../../../e2e/verify-fixture';

test('AC1: a player joins an open match', async ({ actor, shot }) => {
  const player = await actor('preview.player3@example.com');
  await player.getByRole('link', { name: 'Verify PAF-1 open match' }).click();
  await expect(player.getByRole('heading', { name: '…' })).toBeVisible();
  await shot(player, 'match-detail-open');
});
```

`e2e/verify-fixture.ts` provides:

- `actor(email, { locale = 'en' })`: new context with `recordVideo` 390×844 in the test output directory, locale cookie, sign-in through `/login` (same steps as `e2e/matches-registration.spec.ts:205`, reusing `waitForHydratedPage`), `watchBrowserErrors` attached. Returns the page: one context, page and video per actor. On sign-in failure it goes to `about:blank` and throws `Sign-in failed for <email>` without the original error.
- `shot(page, name)`: full-page PNG in light and dark by switching `data-theme` in place, then restoring it. Always at 390×844; on local also at 360×800 and 414×896, restoring the viewport after. Soft-asserts no horizontal overflow. Files are `<name>-<width>-<theme>.png`.
- `allowBrowserError(pattern)`: for a scenario that expects a failure, for example a refused request.
- Teardown per actor: drain errors, close context, save `video-<actor>.webm`, add files to `testInfo.attachments`, then assert that no unexpected console, page or HTTP ≥ 400 error remains.

`playwright.verify.config.ts` (root): one project per spec folder under `VERIFY_DIR` (the issue directory): `scenarios/`, plus `preview-only/` for `preview`, `respectGitIgnore: false`, `outputDir` in the run directory, one worker, `retries: 0`, `forbidOnly: true`, 5 min test timeout, 15 s expect timeout, reporters `list` and `json`. `use`: `headless: false`, viewport 390×844, `deviceScaleFactor: 2`, `locale: 'en-US'`, `trace: 'on'`, `launchOptions: { slowMo, args: ['--hide-scrollbars'] }`. It adds `webServer` with `e2eBuildEnv(ensureTestStackEnv(process.env, undefined, { stack: 'a' }))` for `local` only, and throws if `VERIFY_*` is missing. It does not import `playwright.config.ts`, because that resolves stack A on load.

After Playwright, the script reads `results.json` and fails when `stats.skipped > 0` or `stats.expected === 0`. Exit codes: 0 passed, 1 scenarios failed or skipped, 2 refused or setup error, 3 preview replaced.

### Why this is the simplest fit

- `pg` for both targets instead of a linked CLI workspace: one code path, no access token.
- Playwright's runner, reporter and trace do the recording. No report generator: the agent writes `report.html` from the rules in the command file.
- One new fixture file. Error gate, hydration wait, build env, lock and guards are reused unchanged.

### Components

- Create: `scripts/verify-feature.mjs` and `.d.mts`, `scripts/supabase-root-2021-ca.crt`, `playwright.verify.config.ts`, `e2e/verify-fixture.ts`, `test/verify-feature.test.ts`, `.opencode/commands/verify-feature.md`.
- Modify: `package.json`, `.gitignore`, `.oxlintrc.json`, `.oxfmtrc.json`, `knip.json`, `test/test-stack-call-sites.test.ts`, `docs/preview-runbook.md`.

### Static gates

| Gate | `.verify/` | New files |
| ---- | ---------- | --------- |
| tsc | Outside `include` | `*.ts` and `e2e/**/*.ts` already cover config and fixture; `.d.mts` types the script for the test |
| oxlint, oxfmt | Add `.verify/**` to both `ignorePatterns` (as `.tanstack/**`) | Covered by default |
| knip | Git-ignored | `verify:feature` makes the script an entry. Add config and fixture to `playwright.entry`, and the `.d.mts` to `ignore` |
| vitest | Outside `test/**` | `test/verify-feature.test.ts` runs in the unit lane, DB-free |
| E2E | Outside `testDir` | `verify-fixture.ts` is not a `.spec.ts`, so it is never collected |
| lint-staged, build fingerprint | Git-ignored | Normal |

## Steps

Each step is one commit with `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm knip` and the affected unit tests green. Steps 1 to 3 build one script; every export is used by the script or its test.

1. **Target guard and credentials.** `scripts/verify-feature.mjs` with `parseArgs`, `readCredentials`, `assertPreviewTarget`, `previewConnection`; `.d.mts`; the CA file from `https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt` (SHA-256 fingerprint `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`, expires 2031-04-26); `package.json` script; knip, ignore patterns and `.gitignore` entry `.verify/`. File reads and `gh` are injected.
   Tests: production ref refused; other valid hosted project refused; ref, URL and origin mismatch each refused; `gh` failure and missing variable refused; missing file, loose mode and each missing name refused; ambient `PREVIEW_*` ignored; bad pooler host refused (including `x.pooler.supabase.com.evil.test`); TLS verification on; bad ID, target and option refused; no canary secret in any error or output (pattern of `test/preview-database.test.ts`).
2. **Data.** `readActors` (only `verify.*@example.com`, no duplicates or sample accounts), `createActors(admin, emails, password)` (email confirmed; an existing account means "redeploy the preview first"), `applySql`, `seed`. `pg` and Supabase clients are injected.
   Tests: order is base accounts, base seed, actors, scenario files by name; preview skips the base; the first SQL error stops and names file and SQLSTATE; connection error text is redacted; the client is always closed.
3. **Runs.** `previewState`, `runLocal`, `runPreview`, `checkResults`, run directories, `main`; `playwright.verify.config.ts`; `e2e/verify-fixture.ts`; add the script to `CALL_SITES` with `/resolveTestStackEnv/`.
   Tests: local order lock → reset → seed → free port → Playwright, with the lock released on failure; a busy lock stops before the reset; a refused preview target creates no client and spawns nothing; preview takes no lock and spawns no reset, build or free-port; child env has no DB password or service key; every freshness refusal, the skipped-run exception and exit 3; skipped or zero scenarios fail; the config with `VERIFY_TARGET=preview` has no `webServer`, and is headed, 390 wide, slowed and traced.
   Smoke check, with DB clearance: a throwaway `.verify/PAF-408/` scenario with two actors and one seed file, `pnpm verify:feature local PAF-408`. Confirm one 390 px video per actor, six screenshots per `shot`, a trace holding both contexts, and that a deliberate console error and a `test.skip` each fail the run.
4. **Command and guide.** `.opencode/commands/verify-feature.md` (contents below) and a "Feature verification" section in `docs/preview-runbook.md`: the eight variable names, where the pooler host is (dashboard → Connect → Session pooler), `chmod 600`, placeholders only, outside the marked GitHub table (`test/preview-runbook.test.ts` checks both).
5. **Manual test** (below), fixes, dev log, then `pnpm complete-check`.

### What the command file must say

- Read the issue, sub-issues, acceptance criteria, diff and Pencil frames. Write `scenarios.md` with criterion, actors, seed, steps, expected result and screens with frame IDs, plus `not covered` with reasons. **Stop for the owner's approval.** A later change to a scenario's meaning needs approval again.
- Authoring rules: every expected result has an assertion; seeds follow `supabase/preview-seed.sql`; scenarios own uniquely named data; no `pg_cron` job may change a scenario's state mid-run (keep cutoffs, deadlines and league dates well outside the run); job-dependent criteria are preview only and reported as such.
- Get clearance for the DB-touching local run; use a 3600000 ms timeout.
- Analyse `results.json`, screenshots and traces, not videos. Compare with Pencil by `visual-check.md`: `<name>-390-light` and `-dark` against each frame, 360 and 414 for layout. Pencil unreachable is `blocked`; an unreached frame state is `not covered`.
- Triage, sub-issue, one commit per sub-issue, regression test and ledger rules as in the design. Log rounds and repeat failures in `scenarios.md`: stop after 3 fix rounds, or when the same scenario, seed or environment error fails 3 times.
- Preview: a PR must exist. Ask once for push and `/deploy-preview`, covering later rounds. Comment exactly `/deploy-preview`, wait for the workflow run to end and the bot comment, then run `preview`. Exit 3 means redeploy and rerun. A failure returns to the local round.
- Never open, print or source `.env.operator.verify.local`. Never copy trace contents or credentials to the report, Linear or GitHub. Upload nothing.
- `report.html`: plain HTML with relative `<video controls>` and images, in the design's section order, gaps first. **Not OK** if anything failed or is `blocked`, including no preview sign-off; **OK with gaps** if something is only `not covered`; **All OK** otherwise. Open it with `open`.

## Acceptance criteria → evidence

| AC | Implemented in step | Proven by |
| -- | ------------------- | --------- |
| Proposes scenarios and waits for approval | 4 | Manual test, start |
| Runs locally on stack A, then on the preview; headed, slowed, recorded, 390 px | 2, 3, 4 | Unit tests for order and config; local smoke check; manual test on both targets |
| Screens compared with Pencil in light and dark | 3 (`shot`), 4 | Smoke check screenshots; design table in the manual test report |
| Defects become sub-issues, are fixed and rerun, at most 3 rounds | 4 | Manual test if it finds a defect; otherwise review of the command file, stated as such |
| Writes refused for any other target | 1, 3 | Unit tests: refusals happen before any client or process is created |
| Report has videos, screenshots, per-scenario and overall results | 3 (artifacts), 4 | Manual test report |

Edge cases: preview replaced and unknown target by unit tests (1, 3); Pencil unreachable and an error repeated 3 times by command-file review.

## Manual test

Use a delivered feature the owner picks. One already on `main` works, because this branch's preview contains it. Prefer one with two actors and mapped frames, such as match registration.

| Part | During this delivery |
| ---- | -------------------- |
| Proposal and approval, local round, analysis, report | Yes. Needs stack A up, this Mac's display and the owner's approval of the scenarios |
| Pencil comparison | Yes, with the Pen app open; otherwise `blocked` |
| Refusal without a credentials file | Yes: `pnpm verify:feature preview <ID>` exits 2 and writes nothing |
| Preview sign-off | Only after the owner creates `.env.operator.verify.local` and approves push, PR and `/deploy-preview`. It can then run on this PR before merge |

Until the preview part has run, the second acceptance criterion is `blocked`, not done, and the report is **Not OK**.

## Risks

- **Write to the wrong hosted project.** Four independent checks before any client exists, and the ref is part of the database user name. Preview data is disposable: `/deploy-preview` resets it.
- **Secrets in artifacts.** Traces contain the typed test password and sessions. They stay in git-ignored `.verify/`; the sign-in helper removes the password from error text; the powerful credentials never reach Playwright.
- **A replacement deploy starts just before the final check.** Any new non-skipped run invalidates the result, even one later cancelled. A false "invalid" only costs a rerun.
- **Resizing for 360 and 414 shows briefly in local videos.** Accepted: a separate page would lose dialog and form state. Preview videos stay at 390 px.
- **Supabase rotates its CA.** The connection fails closed; replace the file.

## Decision for the caller

- **One extra name in `.env.operator.verify.local`: `PREVIEW_SUPABASE_POOLER_HOST`.** The seven approved values cannot reach the database from this machine (IPv6-only direct host). The host is not a secret and is copied once from the dashboard. Steps 1 to 4 do not wait for it, but the owner should be told before creating the file.

## Observations (not in scope)

- `AGENTS.md` and the `delivery-workflow` skill do not mention the new command. Add a line later if agents should suggest it.
- Supabase CLI 3.8.0 is available; the repo pins 3.7.0.
