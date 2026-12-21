# Production release runbook

Operational guide for the approval-controlled production release flow (`.github/workflows/release.yml`). It documents what the workflow and its helpers (`scripts/production-release-guard.mjs`, `scripts/production-migrations.mjs`, plus `scripts/production-release-preflight.mjs` for the read-only report in §5) actually do. Setup values (secrets, variables, GitHub settings) live in [INITIAL_SETUP.md](../INITIAL_SETUP.md) §2 and §4. Historical local rehearsal evidence lives in [release integrity](security/release-integrity.md).

No value in this document is a secret. Never paste tokens, passwords, keys, raw `supabase/.temp` metadata or raw CLI output into issues, PRs, logs or chat.

## 1. Flow

1. A push to `main` runs **CI**. Only a **successful push** run of CI on `main` from this repository starts the **Release** workflow.
2. The `release` job runs Release Please against the CI head commit. It publishes a GitHub release and tag only after the release PR is merged. When a release is created, the job runs `production-release-guard.mjs record`, which validates the CI provenance, the tag shape and that the **peeled tag commit equals the CI `head_sha`**, and exports that commit as `release_sha`.
3. The `deploy` job (display name `Production <tag> @ <release_sha>`) targets the `production` environment, so GitHub pauses it for the **single manual approval**. Nothing in the job (including checkout) runs before approval. The approval is required for every release, whether or not it contains migrations.
4. After approval, in order:
   1. Checkout of exactly `refs/tags/<tag>` and `verify` (identity and freshness, see §6).
   2. `pnpm install --frozen-lockfile`, assertion that the Supabase CLI is exactly **3.7.0**, nonprinting credential presence check (all four private names), then `pnpm build` with only the public `VITE_` variables. No private credential reaches install or build.
   3. Migration step: `verify` again, then `production-migrations.mjs` (pending migrations, or a checked no-op when nothing is pending).
   4. `verify` a third time, then `cf deploy --prebuilt --no-provision` (`pnpm exec cf`) with only the Cloudflare credentials. It deploys the production Build Output made in step 2 (mode `production`, Worker `padel-friend`); no `--mode` or `--worker` override, and `--no-provision` fails instead of creating resources.
5. A fixed, non-cancelling concurrency group (`padel-friend-production-release`) spans the whole deploy job. Preview deployments are outside it.

**A published GitHub release is not proof of deployment.** Publication can precede approval, and the production job can be pending, rejected, cancelled or failed. Treat a release as deployed only after §11 is complete.

Release Please is configured to generate `vX.Y.Z` tags, matching the guard. The historical
`padel-friend-v0.2.0` release was published before this format change but did not deploy. Before
merging the first release PR after the change, verify its version advances from 0.2.0 and its
changelog uses the correct baseline; a format change can affect Release Please's historical
release lookup. Do not rename or delete the historical tag to force recovery. The next release
still requires the full preflight and production approval below. §12 documents the recovery
procedure for the first production release (0.3.0), including the confirmed baseline defect.

## 2. Reviewer checklist (before approving)

The approver is the only human gate. For each published release, the `Release preflight` workflow (§5) posts a read-only report to its job summary: freshness verdict, true pending files with links to their SQL at the tag, and the proposed `Approved-pending:` line. Use that report as the first source instead of running the manual preflight; it is advisory, and you still read the full SQL and record the marker yourself. The OpenCode command `/release-preflight <tag>` remains the manual fallback (same §5 checks, records the marker after explicit approval); the checklist below is the contract both follow. In the pending run, check:

- [ ] The job label shows tag `vX.Y.Z` and `release_sha`. The SHA equals the CI run's head commit and the current tip of `main`. If `main` has advanced the run will be rejected anyway (§6); reject it instead of approving.
- [ ] **True pending set (read-only production-history comparison, required before approving).** The tag diff (`git diff <previous-tag>..<tag> -- supabase/migrations`) is **not** the pending set. The helper applies **everything production history reports as pending among the files in this tag**, which can include older files that are absent from the diff: for example when an earlier release was never fully applied or a manual recovery left production behind. Run the owner preflight in §5 (hosted, read-only: `link`, `migration list --remote`, `db push --remote --dry-run --skip-vault`; never the apply form) against project `nojecmdknaebczpfnfwa` from a checkout of this tag, and record the pending file names it reports. Read the **full SQL of every one of those files**, not just the tag diff. No pending files means a no-op release; it still needs approval.
- [ ] Production history is a strict prefix of this tag's files. If the comparison shows remote-only versions or an applied file after a missing one, do not approve; the job would fail closed (§8).
- [ ] **Record the reviewed pending set in the release body before approving.** Edit the GitHub release for this tag and add exactly one line `Approved-pending: <v1>,<v2>,…` listing the 14-digit versions of the files you reviewed, comma-separated (order does not matter), or exactly `Approved-pending: none` when the comparison reports nothing pending. The marker must reflect the reviewed set exactly. No marker means the release will fail closed (the environment approval remains the gate; the marker is the pending-set binding).
- [ ] Compatibility with the **currently running production Worker** and with the **six active pg_cron jobs** (§4). The old Worker keeps serving until the new one deploys.
- [ ] Destructive, locking and backfill assessment: table rewrites, `CREATE INDEX` without concurrency on large tables, long `ALTER`, data rewrites, dropped columns, changed function signatures, RLS/grant changes. A migration file runs as a single script; a failure part-way can leave earlier statements of the same file applied unless the SQL itself is transactional.
- [ ] File names are lowercase `<14 digits>_<name>.sql` (the helper rejects anything else, duplicate versions, symlinks and non-files).
- [ ] No secrets, `.env`, seed, roles or local config are being introduced into the release that you would expect the deploy to ship. The deploy copies **only** `supabase/migrations/*.sql`.
- [ ] Production credentials are valid and the `production` environment still has the intended protection (§ INITIAL_SETUP). The workflow only checks that credential names are non-empty, not that values work.

**Everything production history reports as pending will be applied, but only if it equals the set you recorded.** After approval the helper re-derives the pending set from `migration list --remote`, requires its dry-run plan to equal it exactly (same files, same order, no seeds or roles, no file outside the checked-out manifest), then fetches the release for the deployed tag from the GitHub API (read-only, `contents: read` job token) and requires the `Approved-pending:` marker to be present, well formed, with every version in the tag's manifest, and **equal as a set** to the derived pending set. A missing, ambiguous, malformed, mismatching, or unreadable marker or release (stage `approval`) fails the job **before any apply**, with only counts in the message (for example `reviewed=1 derived=2`). So if production history changed between your preflight and the run, the release fails closed instead of applying a different set; re-run the preflight, correct the marker and re-run the failed job (with its fresh approval, §6).

Trust boundary: editing a release body requires repository write access (`contents: write`), so the marker is only as trustworthy as the maintainers who hold it. A body edit **after** approval is not detected by the helper; that is covered by the policy of no concurrent manual production writers (§6), not by code. After the run, compare the `Migration pending: <version>` lines and the final `applied=<n>` with your marker; any difference is an incident to investigate before the next release.

## 3. Migration compatibility policy

Schema changes land **before** the new Worker and must tolerate the old Worker and cron jobs:

- Additive first: new nullable columns, columns with defaults, new tables, new functions, new indexes.
- No destructive rename or drop, no removed or incompatible RPC signature, no tightened constraint or RLS change that the running Worker would trip over, while the previous Worker is live.
- Backfills and the "contract" step (drop old column, enforce NOT NULL, remove old RPC) ship in a **later, separately reviewed release**, after the Worker that no longer needs the old shape is deployed and verified.
- `db push --dry-run` only prints which migration files would be applied. It does not execute SQL and is **not** a compatibility test; reviewers own that judgement.
- Never edit an already-applied migration. Fix forward with a new migration.

## 4. Active pg_cron baseline

Six production pg_cron jobs were observed active at intake (a historical observation, not a guarantee). The local seed removes jobs only locally; `db push` never runs the seed. Before the first approved release, and after releases that touch scheduling, inventory them:

```sql
select jobid, jobname, schedule, active from cron.job order by jobname;
```

Do not seed them away or recreate them manually as part of a release.

## 5. CLI, commands and sanitized output

The CLI is the lock-resolved `supabase@3.7.0` (`pnpm exec supabase`), asserted at runtime. There is no `latest` and no separate installer in this flow. Flags below were verified against `--help` of 3.7.0. In 3.x, `migration list` and `db push` target the local stack by default; the hosted project is selected with a bare `--remote` (the old `--linked` still works but is deprecated and prints a warning). The JSON result shapes the helper parses are unchanged from 2.x (3.x only adds `message` and `target` keys, which are ignored).

The helper builds a fresh temporary workdir containing a minimal `supabase/config.toml` (seed disabled, no schema paths) and byte-identical copies of `supabase/migrations/*.sql` only, runs the CLI with an isolated empty `HOME` and no ambient `SUPABASE_PROJECT_ID`, `PG*`, Cloudflare or release-token values, and always deletes the workdir. In order it:

1. Requires credentials/public inputs (`VITE_SUPABASE_URL` must be exactly `https://nojecmdknaebczpfnfwa.supabase.co`; `VITE_SUPABASE_PUBLISHABLE_KEY` must match `sb_publishable_…`) and CLI version `3.7.0`, before any remote call.
2. Builds the manifest (sorted versions + SHA-256), copies, and re-reads the copy.
3. Reads the project through the Management API (`GET /v1/projects/nojecmdknaebczpfnfwa`: ref, `ACTIVE_HEALTHY`, database host) with redirects disabled.
4. `supabase link --project-ref nojecmdknaebczpfnfwa`, then independently checks the linked metadata (`project-ref`, `linked-project.json`, pooler routing if present).
5. `supabase migration list --remote`: applied history must be an exact prefix of the local files. Remote-only versions, gaps or reordering stop the run.
6. `supabase db push --remote --skip-vault --dry-run`: the plan must equal the pending files, with no seeds or roles.
7. Fetches the release for the deployed tag and requires its `Approved-pending:` marker to equal the derived pending set (stage `approval`, before anything is applied).
8. Re-verifies the workdir (no extra files, unchanged bytes and config), prints the manifest, then `supabase db push --remote --skip-vault`.
9. Post-check: another dry-run reporting nothing pending and a history listing with nothing pending.

All commands add `--workdir <temp> --output-format json --yes`. `--skip-vault` is mandatory because, without it, `db push` updates Vault secrets from `config.toml` before migrations. The helper never uses `--include-all`, `--include-seed`, `--include-roles`, `--debug`, `reset`, `repair`, `pull` or `config push`. Timeouts: 60 s for the version check, 120 s for other commands, 30 min for apply, 30 s for the API call.

Job logs carry only: `Migration manifest: <14-digit version> <sha256>` per file in the tag, `Migration pending: <14-digit version>` per file about to be applied, `Production migrations verified: applied=<n> total=<m>`, and on failure one line `<stage>: <fixed reason>` (stages: `preflight`, `workspace`, `project`, `link`, `history`, `dry-run`, `approval`, `verify-manifest`, `apply`, `post-check`, `cleanup`; CLI failures show only the exit code). Raw CLI output, SQL, connection strings and API bodies are never logged. The guard prints `Release identity verified: <tag> <sha>` or a fixed reason (for example `stale release: main advanced`).

### Automated preflight report (`.github/workflows/release-preflight.yml`)

Runs when a `vX.Y.Z` release is published, or manually (`Actions` > `Release preflight` > `Run workflow` from `main`, input `tag`). It checks out the exact tag, stops there if the tag commit is not the current `main` tip (before any install, tag code or secret; that summary shows only `Verdict: STALE`, or `FAILED` if the ref lookup fails, and the tag), asserts CLI `3.7.0`, and calls `scripts/production-release-preflight.mjs`, which reuses the deploy helper's inspection (credentials, CLI version, manifest, project lookup, `link`, `migration list --remote`, `db push --remote --dry-run --skip-vault`) and stops before approval or apply. The job summary shows: verdict (`FRESH`, or `STALE` when the tag commit is not the current `main` tip, which stops before any Supabase call), tag and SHA (the script repeats the freshness check, in case `main` moves during the run), CLI version, applied/pending counts, each pending file with a link to its SQL at the tag, the proposed marker (`Approved-pending: none` or the comma-separated 14-digit versions), and the deploy job label `Production <tag> @ <sha>` with the release workflow link. Failures print one fixed line `preflight: [<stage>: ]<reason>` (stale, CLI version, target/link, history conflict/remote-only/gap/reorder, unexpected plan/seeds/roles, missing credentials). Failures outside the script also leave `Verdict: FAILED` and one fixed line in the job summary: `preflight: invalid release tag` (the rejected value is not echoed), `preflight: CLI version mismatch`, `preflight: setup failed` (checkout, tool setup or install), or `preflight: operation failed` (the script died before writing its report). A job that never starts its steps, for example one blocked by the environment rules, has no summary. Script output goes through an allowlist sanitizer: no raw CLI output, SQL, connection strings or secrets reach logs or the summary.

Boundaries: the workflow never edits the release body, never approves or reviews a deployment, and never uses the `production` environment (its job uses the separate `release-preflight` environment, below). Recording the marker and granting the fresh `production` approval stay human actions; the deploy job re-derives and enforces the pending set regardless of this report. The report goes stale if `main` advances or production history changes; re-run the workflow (or use the manual fallback) when in doubt.

Credential model: `PREFLIGHT_SUPABASE_ACCESS_TOKEN` and `PREFLIGHT_SUPABASE_DB_PASSWORD` are secrets of a dedicated GitHub environment `release-preflight` (INITIAL_SETUP §4), not repository secrets and never the `production` environment secrets. The environment's deployment rules allow only `main` and `v*` tags and it has **no required reviewers** (it must never block or approve; `production` stays the human gate). Only the job that declares `environment: release-preflight` can read them, and only on those refs, so a workflow added on another branch cannot. The secrets are exposed to the single report step. A first step validates the tag shape from an env var before checkout. Because the secrets reach the database, triggers stay limited to `release: published` and `workflow_dispatch` from `main`, with `contents: read` and no PR, fork or comment trigger; do not add one. The main-tip check after checkout protects the `workflow_dispatch` path only, where the workflow file comes from `main`. On `release: published` GitHub runs the workflow file from the tag commit, which could omit that check or any other step, so only the `v*` tag ruleset protects that path. Residual risk: anyone able to create a `v*` tag or push to `main` can run code with these secrets, so protect `v*` tags with a tag ruleset (restrict creation, updates and deletion to maintainers) and keep `main` protected. A security review is required before the secrets are created. Until they exist the workflow fails closed with `required credential missing`.

### Owner preflight (read-only, authorized hosted use only)

Manual fallback to the automated report above.

Run only with the owner's explicit authorization, from a clean checkout of the candidate tag. It performs a hosted `link` and read-only history/dry-run; it applies nothing. Do not export secrets in your shell profile, do not put them in arguments and do not echo them. Keeping them in the gitignored `.env.production.local` (see `.env.example`) and sourcing that file only into the preflight commands is the supported local pattern; the token must never reach a committed file.

```sh
unset SUPABASE_PROJECT_ID PGHOST PGUSER PGPASSWORD PGDATABASE
read -rs SUPABASE_ACCESS_TOKEN && export SUPABASE_ACCESS_TOKEN
read -rs SUPABASE_DB_PASSWORD && export SUPABASE_DB_PASSWORD
WORK="$(mktemp -d)" && mkdir -p "$WORK/supabase/migrations"
cp supabase/migrations/*.sql "$WORK/supabase/migrations/"
printf '%s\n' 'project_id = "production-release"' '[db.migrations]' 'enabled = true' 'schema_paths = []' '[db.seed]' 'enabled = false' 'sql_paths = []' > "$WORK/supabase/config.toml"
pnpm exec supabase --version   # must print 3.7.0
pnpm exec supabase link --project-ref nojecmdknaebczpfnfwa --workdir "$WORK" --yes
pnpm exec supabase migration list --remote --workdir "$WORK"
pnpm exec supabase db push --remote --dry-run --skip-vault --workdir "$WORK"
rm -rf "$WORK"; unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD
```

A scoped token that is denied `link` is missing a read permission listed in INITIAL_SETUP §4; add the demonstrated one, do not replace it with a full-account token. Share only conclusions ("link ok, N pending, plan matches"), never output that contains metadata or keys.

## 6. Freshness, identity and the shared lock

The guard (`verify`) runs after checkout, again at the start of the migration step, and again immediately before `cf deploy`. Each run re-resolves remote refs and requires **all** of these to agree: the triggering CI head SHA, the recorded `release_sha`, the checked-out `HEAD`, the remote tag (peeled for annotated tags), and the **current remote `main`**. Inaccessible or malformed refs fail closed. Tag and SHA reach the scripts as environment data, never interpolated into shell source.

Consequences, all deliberate:

- **Strict current-main freshness.** Once `main` advances, every older candidate is rejected, even when the new commit is unrelated. That is an availability trade-off chosen for safety: an old release can never overwrite production after a newer one. Recover by releasing the latest `main` through the normal Release Please flow. There is no override.
- **Fixed noncancelling lock.** One production release job runs at a time; an active job is never cancelled by a newer one. GitHub keeps a single pending job per group; a newer pending job **replaces** an older pending one, which is cancelled and **not deployed**. GitHub does not guarantee FIFO dispatch. Correctness does not rely on ordering: whichever job runs, stale candidates fail the guard.
- **Duplicate same-SHA runs** keep the release body fixed. If the first attempt **applied migrations**, the approved `Approved-pending` marker is stale for the second run, which **fails closed** on the mismatch until the reviewer rechecks production history and updates the marker (§8); the retry is then a checked no-op. If the first attempt was a **no-op release** (marker already `none`), an unchanged duplicate passes the binding unchanged and proceeds as a checked no-op toward deploy. Older SHAs always fail.
- If `main` advances during migration, the final guard blocks the Worker; the schema may then be ahead (§8).
- The lock cannot coordinate manual dashboard edits, manual `cf`/Wrangler deploys or manual SQL. Do not run any manual production writer while a release is running or pending, and do not rerun historical workflows (they predate the lock and the guard).
- Rerunning only the failed deploy job reuses the recorded outputs (same tag/SHA). Rerunning the whole workflow makes Release Please return `created=false`; the deploy job then does not run. There is no fallback to "latest".
- Whether a rerun of the deploy job needs a fresh approval is GitHub behavior; verify it on first use rather than assuming inherited approval.

## 7. GitHub-enforced behavior (documented boundary)

Required review, rejection, cancellation, concurrency queueing and environment branch rules are enforced by GitHub, not by this repository's code. Tests prove the workflow structure (all mutating steps live in the one `production` job, no bypass branch), not GitHub's behavior. Verify the environment settings in the repository UI (see INITIAL_SETUP §4). A rejected or cancelled review means no deploy step started and nothing changed.

## 8. Failure and retry table

Always distinguish the **migration outcome** (look for `Production migrations verified` or a stage error) from the **Worker outcome** (Cloudflare deployment). The final step "Report incomplete production release" writes a fixed note to the job summary when the migration step failed, or migrations succeeded but the Worker did not. It also appears if the pre-migration guard inside the migration step failed (then no SQL ran: confirm with the stage line).

| State                                                                                    | Worker deployed? | Action / safe retry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approval missing, rejected or cancelled                                                  | No               | No mutation step started. Retry only through a fresh required review; do not assume inherited approval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Wrong target, missing credential or public variable, wrong CLI version, identity failure | No               | Fix the environment setting or release code. Re-run the failed job only if the same tag is still current.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Dry-run or history conflict (remote ahead, gap, out of order, unexpected plan)           | No               | Inspect drift privately, then ship a reviewed forward corrective release. No automatic repair, reset or `--include-all`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Migration failure after some files applied (`apply` / `post-check`)                      | No               | Inspect applied history and partial effects privately; repair forward. Retry only after SQL and compatibility review. Applied files are not repeated: update `Approved-pending` to the remaining versions before the approved retry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Migrations succeeded, Worker failed or cancelled                                         | Not assumed      | Schema is ahead; the old Worker and cron jobs must tolerate it. Check the Cloudflare deployment list before retry (`cf workers deployments list --worker padel-friend` with owner credentials, after `cf auth login`, or the dashboard). If migrations were applied, a same-SHA retry first **fails closed** on the stale approved marker; safe recovery: recheck production history (no pending), update `Approved-pending` in the release body to `none` (or the remaining set), then re-run the failed deploy job with the required approval — never assume inherited approval. The retry is then a checked no-op plus Worker deploy. A no-op release (marker already `none`) has no stale marker: the retry passes the binding unchanged and deploys the same Worker. |
| `main` or tag changed during approval or build                                           | No               | Rejected before SQL. Release the latest `main` normally.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `main` advanced during migration                                                         | No (old Worker)  | Final guard rejects. Schema may be ahead; the latest reviewed release must tolerate it and applies any remaining files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Overlap or queue replacement                                                             | One active job   | The replaced pending release was not deployed. Inspect the surviving run; never weaken the lock or drain via a historical workflow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Full-workflow rerun, `created=false`                                                     | No               | No deploy job. Use a failed-job rerun of an eligible run or a new release.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## 9. Recovery and rollback

- **Forward repair.** Applied migration history is preserved. Add a new migration; never edit applied SQL, never delete history.
- **Worker rollback** is an explicit incident decision, taken only after a schema compatibility review of the older Worker against the current schema. There is **no automated database rollback**. Roll the Worker back with a git revert of the offending change and a new release through the normal approval flow; the repository no longer contains a Wrangler config or dependency, so there is no in-repo Wrangler deploy path. In a severe incident the owner can re-point production to an earlier version from the Cloudflare dashboard (Deployments), under the exclusive-ownership rule below.
- **First `cf deploy` checklist (unverified behavior).** It is not yet verified that a `cf deploy` keeps the secrets already on the production Worker (`SUPABASE_SERVICE_ROLE_KEY`, VAPID private material, the alert webhook); the production config declares none, and a dry run cannot show a remote secret removal. Before the first release deployed with `cf`, the owner records the secret **names** with `cf workers secrets list --worker padel-friend` (after `cf auth login`; names only, never values). After that release deploys, the owner runs the same command and compares: every name must still be present. If one is missing, re-add it with `cf workers secrets update` (INITIAL_SETUP §8 step 1) before relying on the Worker.
- **A refused CI deploy.** `cf deploy` is run without `--force`, so it may refuse to deploy after remote changes the Build Output does not contain, for example a version created by `cf workers secrets update`, the dashboard or a manual deploy. The migrations of that release are then **already applied** (schema ahead, see the failure table above). The owner checks the Worker's current deployments and versions (`cf workers deployments list --worker padel-friend`), reads the refusal in the failed step's log, and decides: if the remote change is intended, reconcile it (re-apply it through the repository or accept it) and rerun the deploy through the recovery path in the failure table; never add `--force` blindly, because it overwrites remote state that is not in the repository.
- A manual emergency rollback or deploy outside the freshness path needs the owner's explicit authorization and exclusive production ownership (no workflow running, none pending).
- **Backups:** no automated production backups and no verified recovery exist. Alpha explicitly accepts possible data loss. See [production backup plan](production-backup-plan.md) and [PAF-177](https://linear.app/trystanworkspace2/issue/PAF-177/implement-automated-production-backups-and-recovery). PAF-177 is **not** a prerequisite for alpha; it is required before anyone relies on retained data. Nothing in this flow provides or claims a backup.

## 10. Credential rotation

Secret names are in INITIAL_SETUP §4. Rotation order: create the new credential, update the `production` environment secret, validate, then revoke the old one.

- **Supabase access token** (expiring, project-scoped; Project Settings Read, API Keys Read, API Key Secrets Read, Connection Pooling Read): replace, then validate with the owner preflight (`link`, `migration list`, dry-run) before the next release.
- **Preflight credentials** (`PREFLIGHT_SUPABASE_ACCESS_TOKEN`, `PREFLIGHT_SUPABASE_DB_PASSWORD`, secrets of the `release-preflight` environment): same order (create, update the environment secret, validate, revoke), validated by a manual run of the `Release preflight` workflow. They are separate from the production ones, so rotating one set never touches the other; a database password rotation updates both secrets. Revoke the preflight token when the workflow is disabled.
- **Cloudflare API token / account ID** and **`RELEASE_PLEASE_TOKEN`** (repository secret, used only by the `release` job): replace, then validate through the next normal run. `RELEASE_PLEASE_TOKEN` has not yet been exercised by a successful run.
- **Database password:** it also affects every other client of the database, and no overlap between old and new password is assumed. Pause releases (no run active; leave approvals pending or reject them), rotate in Supabase, update every client and `SUPABASE_DB_PASSWORD`, validate with a nonmutating `link` plus dry-run, then resume.

## 11. Production verification record

For each release, retain a redacted record (no secrets, tokens, endpoints, user data):

- Run ID and attempt, tag, `release_sha`, CLI version (3.7.0).
- Link to the `Release preflight` run and the pending set / marker it proposed (and the marker finally recorded, if different).
- Approval actor and time (from the environment review).
- Target project ref (`nojecmdknaebczpfnfwa`).
- Migration manifest (version + SHA-256 lines from the log) and the final `applied=<n> total=<m>` line; final no-pending status.
- Cloudflare Worker version/deployment ID and the production route it serves.
- Owner checks after deploy: schema and RLS spot check, Auth sign-in, app smoke flows, pg_cron inventory (§4: six jobs active), and confirmation that no local OAuth stub, config or seed content reached production.

Offline tests do not prove hosted credential validity, GitHub environment protection or a real approval; record those separately when observed.

## 12. First production release recovery (0.3.0)

Repository-side procedure only. Nothing here authorizes a remote write, a merge, a tag change or a production action; each step that mutates remote state needs the owner's separate, explicit authorization at that moment.

### Status and intent

- Release PR #66 (`chore(main): release 0.3.0`, generated by Release Please from branch `release-please--branches--main--components--padel-friend`) is **withheld**: keep it open, do not merge it as generated.
- 0.3.0 is the intended **first production deployment**, not the first repository tag. The historical component-prefixed releases `padel-friend-v0.1.0` and `padel-friend-v0.2.0` never deployed to production. They stay intact as historical, cumulative development history: never delete, rename, re-point, alias or fabricate tags or releases for them.
- Release Please must keep proposing 0.3.0. If the regenerated candidate proposes any other version, stop and escalate; do not force 0.2.0 and do not publish an alternative historical tag.

### The defect (evidenced on PR #66)

`release-please-config.json` has `include-component-in-tag: false` (version-only `vX.Y.Z` tags, matching the guard). Release Please did not recognize the component-prefixed `padel-friend-v0.2.0` tag (commit `7de183d`) as the previous release. Consequences in the generated candidate:

- The comparison link is `v0.2.0...v0.3.0`. Neither tag exists on origin (only `padel-friend-v0.2.0`), so the link is broken.
- The changelog body re-lists the full history (about 41 entries, including v0.1.0 and v0.2.0 content) although the real delta since `padel-friend-v0.2.0` is one commit (`f57c687 fix: align release tag format with production guard (#65)`).

### One-time correction target

On the final generated release branch, the tracked `CHANGELOG.md` 0.3.0 heading and the PR release-notes section (the same text that becomes the published release body) are corrected **together** so that:

- the 0.3.0 comparison link is exactly `https://github.com/trystan2k/padel-friend/compare/padel-friend-v0.2.0...v0.3.0` (real baseline tag);
- the historical sections (0.1.0, 0.2.0) are kept, and the duplicated history in the 0.3.0 notes is labeled **cumulative** (first production release; includes history from earlier non-deployed releases) rather than presented as newly introduced after 0.2.0, and is not destructively deduplicated;
- no tag aliases, history edits, permanent bootstrap SHA or automatic release-body writer are added.

Before correcting, verify read-only that `padel-friend-v0.2.0` exists on origin and still peels to `7de183d`, and record the candidate head SHA being corrected.

### Correction sequencing (final-generation correction and freeze)

1. Merge the approved remediation PR into `main` **only on the owner's explicit merge command**.
2. Let CI and Release Please finish for the resulting `main` head. Do not touch PR #66 yet.
3. Inspect the final regenerated release PR: version (0.3.0), head SHA, diff, body, comparison link, checks.
4. Impose a temporary maintainer freeze: no pushes or merges to `main` and no writers to the release branch until the release is merged or abandoned.
5. After separate remote-write authorization, correct the tracked 0.3.0 changelog and the PR release-notes section together on the generated release branch through a reviewed commit/process.
6. Verify the persisted correction on the current final head: re-read branch head, `CHANGELOG.md` and PR body after the write completes, and review the exact diff. Keep the freeze until the owner explicitly authorizes merging the release PR.

Release Please must not be able to overwrite the correction silently: the correction happens **after the last generation**, and the PR head and body are compared after it completes. Any additional `main` commit or generator update **invalidates the correction review**: let it regenerate, reapply the correction and re-review. A manual edit is never assumed to survive a later generation. The strict current-main freshness rule (§6) also makes a stale candidate unusable; do not weaken it.

### Production preflight ownership and pending-set binding

The owner (not the workflow, not a tag diff) owns the production preflight:

- Recompute the **true pending set** from production history per §2 and §5 (`link`, `migration list --remote`, `db push --remote --dry-run --skip-vault`, from a checkout of the tag). It can include older files the tag diff against `padel-friend-v0.2.0` does not show.
- Review the **full SQL of every truly pending file**, including the two new remediation migrations `20261116090000_onboarding_non_anonymous_actor.sql` and `20261116091000_statistics_activity_window.sql` if they are pending.
- Review compatibility with the currently running production Worker and the six active pg_cron jobs (§3, §4). Additive JSON alone does not prove semantic compatibility: assess how the old Worker UI presents the bounded statistics series, and document any mitigation before approval.
- Record exactly **one** line in the published release body **before** environment approval: `Approved-pending: <v1>,<v2>,…` (14-digit versions of the reviewed files) or `Approved-pending: none`. Never guess the set and never publish a placeholder marker; a missing or mismatching marker fails the job closed (§2).

### Worker/database compatibility assessment (`20261116091000_statistics_activity_window.sql`)

The migration is a body-only replacement of `get_player_statistics`: it adds an `activity.window` key and bounds `activity.days` (≤ 366), `weeks` (≤ 54) and `months` (≤ 13) to the latest 366 UTC days of the selection. Full-selection totals and records are unchanged. Assessed against the repository state; the migration is additive in shape but not in meaning for the series.

| Combination                                                                   | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Assessment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Old Worker + new database (after migrations apply, before `cf deploy`)        | The running Worker ignores the unknown `window` key and decodes the series as before. The activity chart and table show the bounded series (latest ≤ 366 days) **without** the truncation note, so a selection longer than 366 days looks complete when it is not.                                                                                                                                                                                                  | **Accepted with evidence.** Exposure is limited to the gap between migration apply and Worker deploy inside one approved release job (migrations, then `verify`, then `cf deploy`, §1), plus a "migrations succeeded, Worker failed" recovery (§8) until the retry deploys. Mitigations: the same-job ordering, the strict `Approved-pending` marker and freshness gates (§2, §6), and the retry procedure that redeploys the same Worker. Only selections longer than 366 days are affected; totals, records and all other statistics are unchanged. No gate is weakened. |
| New Worker + old database (rollback or Worker deployed without the migration) | The decoder **requires** a well-formed `window` and a gap-filled day series that exactly matches it. An old-shape response (no `window`, or an unbounded series) is rejected as an invalid statistics response, and the statistics screen shows the existing localized generic statistics error state.                                                                                                                                                              | **Fail-closed by design.** No wrong or silently clipped data is shown; the failure is visible and recoverable by applying the migration. Rolling the Worker back and keeping the new database is the supported direction (previous row).                                                                                                                                                                                                                                                                                                                                   |
| Old Worker + pg_cron / Worker scheduled sweeps                                | The six pg_cron jobs call `process_due_match_event_registration_cutoffs`, `process_due_match_event_results`, `process_due_leagues`, `process_due_result_amendments`, `claim_due_result_repairs` and `run_claimed_result_repairs`; the Worker scheduled handler runs only the player-add, push, diagnostics and alerts sweeps. None calls or consumes `get_player_statistics`; its only repository caller is the user-facing `readPlayerStatistics` server function. | **No impact.**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Result: compatible with one documented, time-bounded presentation exposure (old Worker + new database), accepted for approval on the evidence above; the reverse combination fails closed. The owner re-confirms this row during the full-SQL review before recording the `Approved-pending` line.

### Unchanged identity and approval gates

- Tag is version-only (`vX.Y.Z`); the peeled tag SHA equals current remote `main` and the successful push-CI head. A PR head is not final-tag evidence.
- Freshness checks (§6) stay strict; there is no override.
- Production environment approval happens only after explicit owner confirmation, and only after the marker above is recorded.
- After the run, verify and record the **migration outcome** and the **Worker outcome** separately (§8, §11). A published release is not proof of deployment.
