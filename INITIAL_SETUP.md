# Initial setup and deployment

Follow this checklist for **each project created from this template**. Replace every example name, URL and project reference with values belonging to that project. The Google OAuth credentials are configured in **Supabase**, not in the Worker or the browser.

**Production backups:** Alpha currently has no automated production backups; the owner accepts possible data loss temporarily. See [production backup plan](docs/production-backup-plan.md) and [PAF-177](https://linear.app/trystanworkspace2/issue/PAF-177/implement-automated-production-backups-and-recovery) before users depend on retained data.

## 1. Accounts, tools and repository

- Create accounts/workspaces in [GitHub](https://github.com), [Cloudflare](https://dash.cloudflare.com), [Supabase](https://supabase.com/dashboard), [Google Cloud](https://console.cloud.google.com) and [Linear](https://linear.app). Install Node 26+, pnpm 12+, Docker and (for local E2E) Playwright Chromium.
- Create a GitHub repository from this template. Rename `package.json` (`name`), `cloudflare.config.ts` (the Worker `name`; the PR preview uses a separate `padel-friend-preview` Worker, so rename that too), `supabase/config.toml` (`project_id`), the app's title, PWA manifest/icon, and release package/version as appropriate. Worker names must be unique in the Cloudflare account. Push to `main`.
- **Update the release pipeline's production policy constants**: `scripts/production-migrations.mjs` hardcodes the production Supabase project reference (`PROJECT`) and requires the exact `https://<project-ref>.supabase.co` URL. Replace `nojecmdknaebczpfnfwa` with your project's reference, or release preflight fails closed.
- Copy `.linear.toml.example` to `.linear.toml`, fill in your Linear workspace/team, create the Linear project, and replace the example team/issue prefix in `AGENTS.md`. Track work as Linear issues and use the issue ID in feature branches/PRs.
- In GitHub, enable Actions and protect `main` with the **CI / checks** required status check. The workflows use `main` and the `release-please--branches--main--components--padel-friend` release PR branch. Configure the GitHub `production` environment as described in section 4.5 (it gates every release) and the `preview` environment as described in the [PR preview guide](docs/preview-runbook.md).

## 2. Supabase project and database

1. Create a [Supabase project](https://supabase.com/dashboard/projects). Record its **Project URL** (`https://<project-ref>.supabase.co`), **project reference**, and **publishable key** (`sb_publishable_...`) from the dashboard's Connect/API Keys view. The publishable key is safe to expose in client code; **never use a secret/service-role key** in any `VITE_` variable.
2. Production migrations are applied **only** by the approval-controlled release workflow (section 4 and the [production release runbook](docs/production-release-runbook.md)): after you approve a release, the pending `supabase/migrations/*.sql` of that exact release tag are applied to project `nojecmdknaebczpfnfwa` before the Worker deploys. Do not push migrations to production by hand as a normal path. A manual `pnpm exec supabase login` / `link` / `db push` is an **owner-authorized exception** (initial bootstrap of a brand-new project, or incident recovery with exclusive production ownership and no release running or pending); always pass `--skip-vault`, never pass `--include-all`, `--include-seed` or `--include-roles`, and prefer the dry-run first. Local and preview databases are separate projects and are not touched by the release workflow. Inspect player profile/rating tables, their RLS policies, the private avatar bucket and Auth users in the dashboard. Private server functions call `getClaims()` before every query; do not replace those checks with `getSession()`.
3. In **Authentication → URL Configuration**, set the Site URL to the canonical production origin, e.g. `https://app.example.com`. Add **Redirect URLs** for the app's callback route (exact URLs):

   ```text
   https://app.example.com/auth/callback
   https://<production-worker>.<your-subdomain>.workers.dev/auth/callback   # if using workers.dev
   http://127.0.0.1:3000/auth/callback                                     # if using hosted Supabase from local dev
   http://127.0.0.1:4173/auth/callback                                     # if testing the production build locally
   ```

   Use only actual origins you intend to allow. Hosted entries are exactly `/auth/callback` on each explicitly configured HTTPS origin above: never `/**`, `/*`, wildcard subdomains, or wildcard preview deployments. Examples are not deployed hostnames; replace them with the approved deployment origins before configuring Auth. Keep local HTTP entries only in the local project, not hosted production.

   **Invitation `next` query:** set each environment's Supabase **Site URL** to the same exact origin as that environment's `APP_ORIGIN`. GoTrue accepts return URLs on its Site URL origin, including `/auth/callback?next=%2Fmatches%2F<event-uuid>`; the callback normalizes `next` to an app-local path. An exact callback allowlist entry alone does not cover arbitrary query strings on a _different_ origin. The PR preview uses a separate Supabase project with its own matching Site URL (see the [PR preview guide](docs/preview-runbook.md)); never add preview origins to production allowlists. APP_ORIGIN must be HTTPS, origin-only (optional trailing slash), without credentials, path, query or fragment. Only explicit loopback origins may use HTTP locally.

4. Review **Authentication → Providers → Email** and confirmation behavior for production. Local `supabase/config.toml` disables email confirmation for quick testing; that local setting does **not** configure hosted Supabase.

5. **Sign-up confirmation email (hosted, per environment).** New accounts confirm their address through `/auth/callback?next=<path>&token_hash=…&type=signup`, a link that also works on another device. Set up, in this order:

   | When                              | Where in Supabase                           | What                                                                                                                                                      |
   | --------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Before the release                | Auth → Providers → Email                    | **Confirm email** on. **Email OTP expiration** 3600 s (the app says "1 hour"). Applies to **all** emailed links.                                          |
   | Before the release                | Auth → URL Configuration                    | Site URL exactly `https://app.padelfriend.es`; `/auth/callback` in Redirect URLs.                                                                         |
   | Before the release                | Auth → Emails → SMTP                        | Custom SMTP on, and **link tracking off** at the mail provider (tracking rewrites links and breaks them).                                                 |
   | Before the release                | Auth → Rate Limits / SMTP                   | Minimum interval per user 60 s, to match the resend countdown.                                                                                            |
   | **After the release is deployed** | Auth → Emails → Templates → Confirm sign up | Subject: the line below the table. Body: the whole of [`supabase/templates/confirmation.html`](supabase/templates/confirmation.html). Save both together. |
   | After pasting                     | A real inbox                                | Sign up with the app in Spanish or Portuguese: subject and body arrive in that language only. Open the link on another device.                            |

   Subject (paste as one line):

   ```text
   {{ $lang := printf "%v" .Data.padel_lang }}{{ if and (ne $lang "en") (ne $lang "es") (ne $lang "pt-BR") }}{{ $lang = printf "%v" .Data.padel_invite_lang }}{{ end }}{{ if eq $lang "es" }}Confirma tu correo{{ else if eq $lang "pt-BR" }}Confirme seu e-mail{{ else }}Confirm your email{{ end }}
   ```

   The email is written in the language the player used to sign up (`padel_lang` in the sign-up metadata; `en`, `es`, `pt-BR`). Without a valid one, an invited account falls back to `padel_invite_lang`, and anything else (including accounts created before this change) gets English. Resending keeps the language. Limits: Auth discards the data of a sign-up for an existing unconfirmed account, so an invited player who signs up gets the **organizer's** invitation language, and a repeated sign-up keeps the language of the first one.

   **Email OTP expiration** is one global setting, not a sign-up one: it also sets the lifetime of invitation, password recovery and email change links.

   The template must come **last**: an earlier build rejects `type=signup`, so pasting it early breaks every sign-up. Pasting it late is safe (the previous template keeps working), while pasting it before the release would send everyone English. To roll back, paste the previous template and subject back. Sign-up metadata comes from the public API, so this template and subject may only **compare** `.Data.padel_lang` and `.Data.padel_invite_lang`, never print any `.Data` value. Keep the `printf` calls: comparing a missing or non-string value directly makes `eq` fail. Locally, `[auth.email.template.confirmation]` in `supabase/config.toml` loads the same file (restart with `pnpm db:stop && pnpm db:start` after editing) and the same subject.

## 3. Google OAuth (hosted Supabase)

1. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), select/create a Google Cloud project. Set up **Branding** (app name, support email, authorized domain, and, if required, privacy policy/terms), **Audience** (Internal or External; while External is in Testing, add test users), and **Data Access** scopes `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile`. Publish the app/complete verification when required for the intended audience.

   **Publishing and branding verification (production):**
   - With only the non-sensitive scopes above, **Data Access** needs no Google verification. In **Audience**, switch the app from Testing to **In production** (External); the test-user list then no longer limits sign-in.
   - In **Branding**, set the home page (`https://<app domain>/`, a real public page linking to the privacy policy), the privacy policy link and the authorized domain. Branding verification then asks for proof of ownership: in [Search Console](https://search.google.com/search-console) add a **Domain** property for the registrable domain (e.g. `padelfriend.es`), using the **same Google account that owns the Cloud project**, and add the `google-site-verification=...` TXT record at your DNS provider. **Keep that TXT record**: removing it drops the verification.
   - After ownership is verified, run **Verify branding** in **Branding** (Google may ask to wait up to 24 hours after verifying; "not registered to you" means ownership is not yet recognized), then click **Publish branding** within 7 days. Status must read "Your branding has been verified and is being shown to users".

2. Under **Clients → Create client**, create an OAuth client of type **Web application**. In **Authorized JavaScript origins**, add only the relevant app origins, e.g. `https://app.example.com` and `http://127.0.0.1:3000` for local use. The PR preview uses its own OAuth client (see the [PR preview guide](docs/preview-runbook.md)). Origins contain no path or trailing slash.
3. In that same Google client, add **Authorized redirect URIs** for **Supabase Auth**, **not** `/auth/callback` on the app:

   ```text
   https://<project-ref>.supabase.co/auth/v1/callback
   http://127.0.0.1:55321/auth/v1/callback  # only if using the local Supabase Google provider
   ```

   Copy the exact hosted callback URL shown under **Supabase → Authentication → Providers → Google**. Do not add the preview project's callback here. Google redirects to Supabase; Supabase then redirects to the application's `/auth/callback` allowlisted in step 2.

4. Copy the Google **Client ID** and **Client Secret** into **Supabase → Authentication → Providers → Google**, enable the provider, and save. Keep the Client Secret only in Google/Supabase secret stores. Google Client ID/Secret are **not** GitHub Actions secrets for this app and are **not** Worker variables. No Google API access/refresh token is required for basic sign-in. Do not enable `skip_nonce_check` for this web flow.
5. To test Google login against **local Supabase**, set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET` in the shell that starts Supabase; then uncomment `[auth.external.google]` in `supabase/config.toml` and run `pnpm db:start`. Ensure the Google OAuth client includes the local Supabase callback URI above. The commented block keeps default local setup working without Google credentials. Do not commit the secret or paste it into `supabase/config.toml`.

## 4. Cloudflare Workers and GitHub Actions

1. Set up a Cloudflare account and a `workers.dev` subdomain or custom domain. Note the **Account ID** in Cloudflare. Make a scoped **API token** for the production deploy with permission to deploy Workers (Workers Scripts: Edit, and other account permissions your configuration requires). Ensure the Worker name in `cloudflare.config.ts` is valid in that account. Configure production domains/DNS as needed before entering URLs in Supabase and Google. The PR preview is a separate Worker, `padel-friend-preview`, with a token scoped only to it (see the [PR preview guide](docs/preview-runbook.md)).
2. In GitHub, set the following **production** secrets (see step 5 for how the release workflow reads them). Preview credentials are separate `PREVIEW_*` values and are never shared with production; see the [PR preview guide](docs/preview-runbook.md).

   | Secret                  | Used by                       | Source                                                                                                  |
   | ----------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- |
   | `CLOUDFLARE_API_TOKEN`  | Production deploy             | Scoped Cloudflare API token (`production` environment)                                                  |
   | `CLOUDFLARE_ACCOUNT_ID` | Production deploy             | Cloudflare dashboard Account ID (`production` environment)                                              |
   | `RELEASE_PLEASE_TOKEN`  | Release Please PR and release | GitHub PAT with repository Contents and Pull requests read/write access; classic PAT needs `repo` scope |

3. Set these **Actions variables** in the `production` environment. The release workflow passes them to `pnpm build`; `VITE_` variables are compiled into the browser bundle and must contain only public values:

   | Variable                        | Value                                         |
   | ------------------------------- | --------------------------------------------- |
   | `VITE_SUPABASE_URL`             | Production Supabase Project URL               |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key for the same Supabase project |

4. Verify the `preview` workflow deploys only on a `/deploy-preview` PR comment ([guide](docs/preview-runbook.md)). A successful push to `main` runs CI, then Release Please creates/updates its release PR. After the release PR is merged, successful main CI publishes a release and tag, and `.github/workflows/release.yml` then waits for **one manual approval** in the `production` environment. After approval it checks out that exact tag, validates identity and freshness, builds, applies the pending Supabase migrations (or a checked no-op) and only then deploys the Worker. Publication can precede approval; production changes cannot. CI checks alone never deploy a PR. Operations, reviewer checklist, failure handling and rotation: [production release runbook](docs/production-release-runbook.md).
5. **Production environment secrets and variables.** Besides the table above, the release workflow reads these from the GitHub `production` **environment** (not job-wide; each secret is exposed to a single step):

   | Name                              | Kind     | Scope in workflow                                                          | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
   | --------------------------------- | -------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `SUPABASE_ACCESS_TOKEN`           | secret   | migration step only                                                        | Scoped personal access token limited to project `nojecmdknaebczpfnfwa`; permissions Project Settings Read, API Keys Read, API Key Secrets Read, Connection Pooling Read (what `supabase link` needs; CLI 3.7.0 lists only Project Settings Read as required for `link` and the rest as optional or "may be required", but without Connection Pooling Read the CLI skips the IPv4 pooler route and hosted migration commands fail on IPv4-only networks, so keep all four; not yet proven live on 3.7.0); give it an expiry |
   | `SUPABASE_DB_PASSWORD`            | secret   | migration step only                                                        | Database password of that project. `db push` uses it with full database authority; the token scopes do **not** limit SQL                                                                                                                                                                                                                                                                                                                                                                                                   |
   | `CLOUDFLARE_API_TOKEN`            | secret   | Worker deploy step only                                                    | Workers deploy permission as in step 1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
   | `CLOUDFLARE_ACCOUNT_ID`           | secret   | Worker deploy step only                                                    | Cloudflare account ID                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
   | `VITE_SUPABASE_URL`               | variable | build and migration steps                                                  | Must equal exactly `https://nojecmdknaebczpfnfwa.supabase.co` or the release fails before any remote call                                                                                                                                                                                                                                                                                                                                                                                                                  |
   | `VITE_SUPABASE_PUBLISHABLE_KEY`   | variable | build and migration steps                                                  | Public `sb_publishable_…` key of the same project; never a secret/service key                                                                                                                                                                                                                                                                                                                                                                                                                                              |
   | `RELEASE_PLEASE_TOKEN`            | secret   | `release` job only (repository secret)                                     | Not available to the deploy job. Not yet exercised by a successful run                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
   | `PREFLIGHT_SUPABASE_ACCESS_TOKEN` | secret   | `release-preflight.yml` report step only (environment `release-preflight`) | Dedicated, **separate** from the production token: scoped to project `nojecmdknaebczpfnfwa` with the same four read permissions as `SUPABASE_ACCESS_TOKEN`; give it an expiry. Never the `production` environment secret, and not a repository secret. Missing means the report fails closed with `required credential missing`                                                                                                                                                                                            |
   | `PREFLIGHT_SUPABASE_DB_PASSWORD`  | secret   | `release-preflight.yml` report step only (environment `release-preflight`) | Database password the read-only `link`, `migration list` and `db push --dry-run` need. It carries full database authority, so it lives only in the `release-preflight` environment (rules below) and the workflow has no PR or untrusted triggers (runbook §5); a security review is required before enabling it                                                                                                                                                                                                           |

   Preview deployments read only `PREVIEW_*` values from the `preview` environment (see the [PR preview guide](docs/preview-runbook.md)). A presence check in the workflow only proves a secret is non-empty, not that it is valid or correctly scoped: the owner must verify values and scopes (never paste them anywhere).

6. **Required GitHub settings (outside the repository, owner-verified).**
   - Environment `release-preflight` (for the read-only preflight report, runbook §5): create it, add the two `PREFLIGHT_SUPABASE_*` secrets to it (not as repository secrets), set deployment branches and tags to **selected** with exactly `main` (branch) and `v*` (tag), and add **no** required reviewers (it must never block or approve; `production` remains the gate). Add a tag ruleset for `v*` restricting creation, updates and deletion to maintainers: anyone who can create such a tag can run the workflow with these secrets.
   - Environment `release-marker` (the human approval gate before the `Release preflight` workflow's `record` job writes the `Approved-pending:` marker, runbook §5): create it **before merging or enabling the integrated preflight/record workflow**, with required reviewer `trystan2k`, **prevent self-review disabled** so the sole maintainer can approve their own marker recording, deployment branches and tags **selected** to exactly `main` (branch) and `v*` (tag), and **no secrets**. If the environment is missing or has no required reviewer, GitHub may auto-create it unprotected and the record job would run without the human gate. It is separate from `production`, whose approval remains the deploy gate.
   - Environment `production`: required reviewer `trystan2k`; deployment branch rule that allows the workflow ref `main` (the job runs from `main` and checks out a tag, so do not restrict deployments to tags only); no unintended bypass. **Prevent self-review is intentionally left disabled** so the sole maintainer can approve their own deployments. This is weaker separation of duties; the reviewer checklist in the runbook is the compensating control.
   - Branch protection or ruleset on `main`: require **CI / checks**, forbid force pushes and deletion. Release tags (`v*`) must be immutable: forbid tag update and deletion. The freshness guard assumes `main` is never rewritten and tags are never moved.
   - Do not run manual Dashboard, `cf`/Wrangler or SQL changes against production while a release is pending or running; the workflow lock cannot coordinate them.
   - Environment protection checklist (owner, manual): [ ] `release-preflight` exists, allows `main` and `v*` only, holds only `PREFLIGHT_SUPABASE_*` secrets and has no required reviewers; [ ] `release-marker` exists, allows `main` and `v*` only, has required reviewer(s) and no secrets; [ ] `production` has required reviewers and a deployment branch rule; [ ] `preview` exists, allows deployment from `main` only and holds only preview `PREVIEW_*` values ([guide](docs/preview-runbook.md)); [ ] production secrets are environment-scoped, not repository-wide, except `RELEASE_PLEASE_TOKEN`.
   - `RELEASE_PLEASE_TOKEN` must be a **fine-grained** PAT limited to this single repository with only Contents and Pull requests read/write, with an expiry; do not use a classic `repo`-scope token. Rotate it on expiry and re-verify its scope after any rotation.
   - Workflow actions are pinned to full commit SHAs (version kept in a trailing comment); `.github/dependabot.yml` proposes weekly bumps. Review the diff of the SHA bump, not just the comment.
   - The first real approved release is the live proof of these settings; until observed, environment protection is unverified. Alpha has no automated production backups (see the backup note at the top).

## 5. Local setup and validation

1. **Dev stack (your own data).** Run `pnpm install` and `pnpm db:start` (CLI project `padel-friend`, API `http://127.0.0.1:55321`). Read its **local** publishable key from the root project's `pnpm exec supabase status`, copy `.env.example` to `.env.local` and `.dev.vars.example` to `.dev.vars`, and replace the placeholders. Both files are gitignored. Run `pnpm dev` at `http://127.0.0.1:3000`. `pnpm db:reset:dev` wipes and re-seeds the dev database; run it only when you intend to lose your dev data. `pnpm db:stop` stops dev (data kept).
2. **Test stack (disposable data, independent of dev).** Run `pnpm exec playwright install chromium`, then `pnpm test:stack:up`, `pnpm db:reset` (bare `db:reset` resets the **test** stack) and `pnpm db:types:check` (types are generated from the test stack; after editing a migration run `pnpm db:reset` before the check). Run `pnpm test`, `pnpm test:e2e` or the full gate `pnpm complete-check`; they read the test stack's own `supabase status` and never use `.env`, `.env.local` or exported dev credentials, so do not export any for tests. A missing test stack fails the command with an instruction to run `pnpm test:stack:up`. Run `pnpm test:stack:down` when finished (volumes, so test data, are kept). Optionally run `pnpm test:stack:up --stack=b` once to add the second, lean test stack **B**: `pnpm test:integration`, `pnpm test` and `pnpm complete-check` then run integration as two concurrent shards (see the Local stacks reference). Check SSR, login, onboarding, locale/theme persistence, and the callback error path.
3. For hosted Google end-to-end validation, deploy, click **Continue with Google**, confirm the consent screen redirects through Supabase back to `/auth/callback`, and check that `/onboarding` blocks a new player until profile completion, then `/dashboard` loads the profile. Also test a cancelled/denied consent flow: it should return to `/login` with a translated error. This last step requires real Google credentials and cannot be automated from this template alone.

### Local stacks reference

The opt-in isolation proof cleanup takes a short exclusive lock on affected history tables; concurrent dev reads and writes stall briefly (trigger DDL takes ACCESS EXCLUSIVE) until cleanup commits or rolls back. The proof (`node scripts/verify-test-stack-isolation.mjs <command>`) also covers stack B when it is set up and running: three distinct database clusters, dev fixtures absent from B before and after, users and invite mail confined to their own stack; B not set up or not running is recorded (`stack-b-covered`), a drifted generated B config or a B on an unpinned port is refused.

Independent Supabase CLI projects run side by side: **dev** (`supabase/`, project `padel-friend`), **test stack A** (`test/stack/supabase/`, project `padel-friend-test`) and the optional **test stack B** (`test/stack-b/supabase/`, project `padel-friend-test-b`). Each has its own containers, network and data volumes (`supabase_db_<project>`, `supabase_storage_<project>`, ...), so test runs and resets never touch dev data. Test tooling never falls back to dev. Stack A is the default test stack (CI, E2E, `db:types`, release rehearsals); stack B only adds a second integration shard locally. Both identities (project id, ports, container, controlled OAuth port) derive from one index, `scripts/test-stacks.mjs`.

| Script                                            | Target | Effect                                                                                                                          |
| ------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm db:start` / `pnpm db:stop`                  | dev    | Start / stop the dev stack (data kept)                                                                                          |
| `pnpm db:reset:dev`                               | dev    | **Wipes** the dev database, re-applies migrations and seed                                                                      |
| `pnpm test:stack:up` / `down`                     | A      | Start / stop stack A (`down` keeps volumes); `--stack=b` or `--stack=all` selects B or both (`up --stack=all` starts A, then B) |
| `pnpm test:stack:reset`, `pnpm db:reset`          | A (+B) | Wipe and re-apply migrations and seed on A, and on B too when B is set up and running (concurrently, ~34-38s for both)          |
| `pnpm db:types` / `pnpm db:types:check`           | A      | Generate / verify `database.types.ts` from the stack A schema                                                                   |
| `pnpm test`, `test:integration`, `complete-check` | A (+B) | Resolve the test tuple from the stacks' own status; integration uses B as well when it is available (below)                     |
| `pnpm test:e2e`, `test:e2e:fast`                  | A      | E2E always runs on stack A only                                                                                                 |

| Service                                 | Dev                      | Test A                             | Test B                             |
| --------------------------------------- | ------------------------ | ---------------------------------- | ---------------------------------- |
| API (Auth, REST, Storage)               | `http://127.0.0.1:55321` | `http://127.0.0.1:55421`           | `http://127.0.0.1:55521`           |
| Database                                | `127.0.0.1:55322`        | `127.0.0.1:55422` (shadow `55420`) | `127.0.0.1:55522` (shadow `55520`) |
| Studio                                  | `http://127.0.0.1:55323` | `http://127.0.0.1:55423`           | not started (lean profile)         |
| Mailpit (web + API)                     | `http://127.0.0.1:55324` | `http://127.0.0.1:55424`           | `http://127.0.0.1:55524`           |
| Analytics / edge inspector              | `55327` / CLI default    | `55427` / `55483`                  | `55527` / `55583`                  |
| Controlled OAuth stub (host, test only) | n/a                      | `55499`                            | `55599`                            |

- `test/stack/supabase/migrations` and `seed.sql` are relative symlinks to the canonical `supabase/` files, so both stacks apply the same schema. `test/stack/supabase/templates` is a tracked **copy** (the CLI rejects symlinked template paths); `test/test-stack.test.ts` keeps it identical to `supabase/templates`.
- **Stack B (optional, local only).** `test/stack-b/` is **generated** (gitignored) from stack A's config by `scripts/test-stacks.mjs`: only the identity keys (project id, host ports, controlled OAuth URL) differ, and the symlinks and template copy are recreated before every CLI call on B. B always starts with the lean profile (no Studio, postgres-meta, Logflare, Vector). Set it up with `pnpm test:stack:up --stack=b`; stop it with `pnpm test:stack:down --stack=b`; remove it entirely (containers and volumes) with `pnpm exec supabase --workdir test/stack-b stop --no-backup`. Without B everything keeps working on A alone. `pnpm db:reset` never fails because of B being down: it resets B only when B is set up, running and not locked, and prints one `stack B skipped` line otherwise (silent when B was never set up).
- **Two-stack integration.** With B up, `pnpm test:integration` (no arguments, outside CI) runs the whole suite as two Vitest shards at once: shard 1/2 on A, shard 2/2 on B, each with the same phase order (audited parallel files, then serial) and the deterministic path-hash split CI uses. Output lines are prefixed `[A]`/`[B]`; both shards always run to completion; the run ends with a per-shard PASS/FAIL line and a proof that every discovered file ran exactly once. Measured on a 7.75 GB Docker VM (6 CPUs): integration took about 300-375s on two stacks against about 607s on one (`INTEGRATION_STACKS=1`), with `db:reset` of both stacks at ~34-38s. `INTEGRATION_STACKS` overrides the choice: unset = auto (two stacks when B is available, else one run on A with a notice naming the reason and `pnpm test:stack:up --stack=b`), `1` = force one stack, `2` = require two (exit 2 when B is unavailable). Any argument (file filters, `--shard`, reporters), `INTEGRATION_PHASE`, an explicit `TEST_STACK` or `CI` keeps the single-stack run on the active stack, and `INTEGRATION_STACKS=2` refuses them. `TEST_STACK=a|b` selects the active stack of a single-stack run; E2E, `db:types` and `complete-check`'s E2E stages always pin A.
- The shared seed removes the pg_cron jobs, so unattended jobs cannot make tests flaky; it applies to dev too after `pnpm db:reset:dev`. Fixtures remove their own `storage.objects` rows on cleanup, and `pnpm db:reset` clears whatever remains in the test stack.
- **One run per stack at a time.** Each stack has a fixed identity and fixed ports, and every DB-touching command (`test:stack:*`, `db:reset`, `test`, `test:integration`, `test:e2e[:fast]`, `test:changed`, `db:types[:check]`, `complete-check`) takes a per-stack lock for its whole run. A busy stack fails fast (exit 2) with the holder's pid, command, start time and the lock file (`test-stack-lock-<project>.lock` in `~/.cache/padel-friend/locks/`, one fixed per-user directory independent of `TMPDIR`, machine-wide, so parallel worktrees and sessions with different `TMPDIR`s are covered; the file is published atomically with its content, and `TEST_STACK_LOCK_DIR` redirects it for tests only). A lock whose holder is gone is removed automatically; delete the file by hand only if a pid was reused. Never run two commands against the same stack; A and B may run concurrently. The release rehearsal scripts and a direct `vitest --config vitest.integration.config.ts` take no lock: do not run them against a busy stack.
- **Port collision.** If `pnpm test:stack:up` reports a port in use, inspect the owner (`lsof -nP -iTCP:<port> -sTCP:LISTEN`, `docker ps`) and stop that service yourself; the scripts never kill other processes and never pick another port.
- **Memory.** Upstream recommends at least 7 GB RAM per full stack. Budget about 14 GB of Docker memory for both, with a host of 16 GB or more preferred (24 GB or more is comfortable once the app, browsers and Playwright run). That is a recommendation, not a measured minimum. Observed on a developer machine (`docker stats --no-stream`, Docker VM of 7.75 GB, with all three stacks up): dev about 1994 MiB, stack A about 2195 MiB, stack B (lean) about 716 MiB, roughly 4.9 GB in total. Images are shared; data volumes are separate and disk use grows with database and Storage content. There is no automatic memory gate: if B cannot start or turns unhealthy, `pnpm complete-check` and `pnpm test:integration` fall back to one run on A with a notice. On a constrained VM (under about 7 GB) stop dev (`pnpm db:stop`) while tests run, or skip B; never point tests at dev.
- **CI** starts only the test stack (`pnpm test:stack:up` through `.github/actions/supabase-start`) on each disposable runner; no dev stack exists there. The static job stays service-free and bakes the public pair from `test/stack/public-build.json`; each E2E lane verifies its live test stack reports exactly that pair.

See [Supabase Google OAuth](https://supabase.com/docs/guides/auth/social-login/auth-google), [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), and [Supabase SSR Auth](https://supabase.com/docs/guides/auth/server-side/creating-a-client) for current provider configuration guidance.

## 6. Match registration cutoff scheduler (pg_cron)

PAF-5.4 processes the match registration cutoff unattended. The job expires still-pending requests, flips only the residual Reserve to Reserve Not Playing (complete quartets stay playable), and writes the cutoff alerts and marker in one transaction. It is the only producer of the two cutoff notification kinds (`match_registration_expired`, `match_registration_not_playing`).

- **Enablement.** `supabase/migrations/20261017220000_match_registration_cutoff_scheduler.sql` provisions the job when pg_cron is available, and is guarded so the rest of the schema still applies when it is not. It creates the extension (`create extension if not exists pg_cron`) and schedules one named job, so re-applying the migration updates that job instead of duplicating it:
  - Job name: `padel-friend-match-registration-cutoff` (singleton identity)
  - Schedule: `* * * * *` (every minute)
  - Command: `select public.process_due_match_event_registration_cutoffs(25)`
- **Availability.** pg_cron (1.6.4) ships preloaded on the local stack (`shared_preload_libraries` includes `pg_cron`, `cron.database_name = postgres`) and is a supported extension on hosted Supabase, so `pnpm db:reset` creates the job. When pg_cron cannot be created or scheduled, the migration only raises a notice and leaves the internal processors callable for controlled operation; verify with:
  ```sql
  select jobid, jobname, schedule, active from cron.job where jobname = 'padel-friend-match-registration-cutoff';
  ```
- **Local determinism.** `supabase/seed.sql` (local-only; never run by `supabase db push`) removes the job so an unattended mutation cannot make the integration/E2E gates flaky. Re-create it on demand for local smoke runs:
  ```sql
  select cron.schedule('padel-friend-match-registration-cutoff', '* * * * *',
    'select public.process_due_match_event_registration_cutoffs(25)');
  ```
- **Latency.** Hard closure is exact at the cutoff instant because joins/approvals evaluate the DB clock under the event lock. The unattended job only persists the transition and alerts, so the worst-case alert delay is about one interval plus processing time (~2 minutes). Overdue events that became due during downtime are caught up by the same unprocessed-marker predicate on the next tick; there is no lateness cutoff.
- **Monitoring.** `cron.job_run_details` records every run's status, but for a `select` command pg_cron only stores the row count (`return_message = '1 row'`), so the batch's per-event errors are NOT visible there. Failures are instead retained durably on the per-event state row: the batch stamps `cutoff_failure_count`, `cutoff_last_failure_at`, `cutoff_last_failure_sqlstate` and `cutoff_last_failure_message`, cleared as soon as the event processes cleanly. An operator queries:
  ```sql
  select s.match_event_id, s.cutoff_failure_count, s.cutoff_last_failure_at,
         s.cutoff_last_failure_sqlstate, s.cutoff_last_failure_message
    from public.match_event_registration_state s
   where s.cutoff_failure_count > 0
   order by s.cutoff_last_failure_at desc;
  ```
  Run-level health is still available from cron:
  ```sql
  select start_time, status, return_message from cron.job_run_details
   where jobid = (select jobid from cron.job where jobname = 'padel-friend-match-registration-cutoff')
   order by start_time desc limit 20;
  ```
  The batch also returns `{"processed","skipped","failed","selected","errors"}` when invoked directly; a non-zero `failed` or non-empty `errors` means an event failed and will be retried next tick.
- **Recovery.** Each event runs in its own exception subtransaction, so a failing event's effects and marker roll back while the rest of the batch completes. Pause the scheduler, repair forward (never reopen the cutoff or erase accepted order), then re-schedule with the same singleton name:
  ```sql
  select cron.unschedule('padel-friend-match-registration-cutoff');
  ```
  Events the batch could not lock immediately are skipped, not blocked, and are retried on the next tick. The internal processors are revoked from `public`, `anon` and `authenticated`; no browser role can run them or control the effective clock.

## 7. Match result auto-confirm scheduler (pg_cron)

T08.3 confirms each still-Pending result proposal at its database deadline (`submitted_at + 48 hours`). The confirmation keeps that exact deadline as `effective_at`; a disputed proposal is excluded. Late runs catch up on the next tick. The browser cannot execute or supply a clock to the processor.

- **Enablement.** `supabase/migrations/20261028194235_match_result_auto_confirm_scheduler.sql` creates or updates the singleton job when pg_cron is available:
  - Job name: `padel-friend-match-result-auto-confirm`
  - Schedule: `* * * * *` (every minute)
  - Command: `select public.process_due_match_event_results(25)`
- **Local smoke proof.** Local `supabase db reset` runs `supabase/seed.sql`, which removes scheduler jobs to keep integration/E2E fixtures deterministic. After tests, re-create the result job and verify both enabled state and successful execution (wait for a new minute tick):
  ```sql
  select cron.schedule('padel-friend-match-result-auto-confirm', '* * * * *',
    'select public.process_due_match_event_results(25)');

  select jobid, jobname, schedule, active
    from cron.job
   where jobname = 'padel-friend-match-result-auto-confirm';

  select start_time, status, return_message
    from cron.job_run_details
   where jobid = (select jobid from cron.job
                   where jobname = 'padel-friend-match-result-auto-confirm')
   order by start_time desc limit 20;
  ```
  Require exactly one `cron.job` row with `active = true` and a `succeeded` row in `cron.job_run_details`; migration notices do not prove provisioning or execution. Remove the local job before running tests with `select cron.unschedule('padel-friend-match-result-auto-confirm');`.
- **Monitoring.** pg_cron records command-level status, not per-proposal outcomes. Inspect version-scoped attempts, sanitized failure code/detail and retry time:
  ```sql
  select proposal_id, proposal_version, attempt_count, failure_count,
         last_failure_at, last_failure_code, last_failure_message, next_attempt_at
    from public.match_event_result_processing_state
   where last_failure_code is not null
   order by last_failure_at desc;
  ```
  The processor returns `attempted`, `skipped`, `failed`, and `confirmed`; each exception subtransaction rolls back that proposal's confirmation/audit effects before recording failure metadata. Exponential retry delay is capped at five minutes; the least-attempted, oldest due versions run first.
- **Recovery.** Pause with `select cron.unschedule('padel-friend-match-result-auto-confirm');`, repair forward, then re-schedule with the same name. Corrections start a fresh 48-hour deadline and version-scoped retry state; no confirmed identity is deleted or replayed.

## 8. Added-player invitations (service-role secret, SMTP, templates)

Organizers and admins can add a not-yet-registered player by name and email. The server creates the Auth identity with Supabase Admin Invite, so this needs a server-only secret, working Auth email delivery and the localized invite template. Apply the migrations first (they reach production through the approved release, see section 2).

1. **Service-role secret (server only).** The server reads `SUPABASE_SERVICE_ROLE_KEY` (`src/lib/supabase/admin.server.ts`). Copy the **secret/service-role key** from **Supabase → Project Settings → API Keys** and store it as a Workers **secret**, never as a `VITE_` variable, GitHub variable, `cloudflare.config.ts` value or committed file:

   ```sh
   pnpm exec cf auth login   # once per machine; cf does not reuse a Wrangler login
   printf %s "$VALUE" | pnpm exec cf workers secrets update SUPABASE_SERVICE_ROLE_KEY --worker padel-friend --type secret_text   # production
   ```

   The PR preview receives its own key from the Preview workflow; do not set it by hand (see the [PR preview guide](docs/preview-runbook.md)).

   `cf` needs Node 22.19 or newer (the project requires 26). The command creates a new Worker version carrying the secret; the piped (stdin) form is unverified against a live account, and `--text <value>` is the alternative (it exposes the value in the process list). For local `pnpm dev`/preview put it in the git-ignored `.dev.vars` (`.dev.vars.e2e` is the E2E build's file). `scripts/check-client-secrets.mjs` (run by `pnpm build`) fails the build if the key reaches a client asset. Adding a player fails before any write while the secret is missing.

2. **Custom SMTP (production).** Supabase's built-in mailer is rate limited and only for testing. In **Authentication → Emails → SMTP Settings** enable custom SMTP and set host, port, username, password, and a sender name/address on a domain you control (SPF, DKIM and DMARC records configured with your provider). The SMTP credentials live only in Supabase. Raise **Authentication → Rate Limits → emails sent** above the expected invite volume. This is applied in the hosted dashboard (or `supabase config push`), so it is **not** deployed by this repository: record that it was applied for each environment before enabling the add-player entry point. Locally, Auth sends to Mailpit at `http://127.0.0.1:55324` (`[local_smtp]` in `supabase/config.toml`); no credentials are needed.

3. **Invite template and localization.** One template serves every language. For each send the server renders the subject, heading, body, button and footer in the **adder's locale** (en, pt-BR, es; unknown locales fall back to en) from `auth.invitationEmail.*` in `src/locales/*/translation.json`, naming the inviter and the event, and passes them as invite metadata (`padel_invite_*`, built by `src/features/matches/invitation-email.ts`). The template prints them; Auth HTML-escapes every value. Local Auth loads `supabase/templates/invite.html` and the subject `{{ .Data.padel_invite_subject }}` from `[auth.email.template.invite]` in `supabase/config.toml` (restart with `pnpm db:stop && pnpm db:start` after editing). For hosted Supabase, paste the **same** values in **Authentication → Emails → Templates → Invite user**: subject `{{ .Data.padel_invite_subject }}` and the body of `supabase/templates/invite.html` (or `supabase config push` with the same `[auth.email.template.invite]` block). Keep subject copy free of `'`, `&`, `<`, `>`, `"` because Auth escapes subjects. Auth renders a resent invite from stored metadata, so the server refreshes it right before every send.

4. **Link and redirect allowlist.** The button opens `<app origin>/auth/callback?next=/matches/<event id>&token_hash=…&type=invite`. The app origin is the request origin of the add call and must be in **Authentication → URL Configuration → Redirect URLs** (section 2.3), otherwise Auth rejects the invite. The callback consumes `token_hash` and sends the player to onboarding, then the event. Invitations expire with the Auth OTP lifetime (**Authentication → Providers → Email → Email OTP expiration**), which is global: the 3600 s set for sign-up confirmation (section 2.5) means invitation links last 1 hour too, as do password recovery and email change links; after that, adding the same email again (outside the 15 minute per-recipient throttle) sends a fresh invite to the same identity without creating a second account.

5. **Verified claims.** Email confirmation must be **required** in hosted Supabase (Providers → Email → Confirm email). Local `enable_confirmations = false` only simplifies normal signup tests; an invited player proves the email by opening the invite link.

6. **How a player claims the identity.** The permanent Auth UUID never changes; claiming only clears the provisional marker after the database has verified mailbox ownership. A provisional session can call exactly two RPCs (`get_provisional_claim_context`, `claim_provisional_player`); everything else stays blocked until the claim. Ownership is proven by the session's own authentication method (JWT `amr`, signed by Auth), never by `auth.users.email_confirmed_at` alone, the invited address, or anything the client sends:
   - **Invite link** (primary). `/auth/callback?token_hash=…&type=invite` verifies the single-use hash with Auth (method `otp`), then onboarding shows the form prefilled with the name and level the organizer entered. Mail scanners that open links can spend the hash; the player then uses the recovery path below.
   - **Sign-up confirmation link.** If the player creates an account with the invited address while Confirm email is on, opening that emailed link (`type=signup`, section 2.5) also proves mailbox ownership (method `otp`), and onboarding offers the claim.
   - **Google** (same email). Auth links a Google sign-in whose email matches the invited address to the **same** user, so no duplicate account appears. The claim accepts it only when every provider identity on the account reports `email_verified = true` for that address (the Auth token names neither the provider nor the identity behind an OAuth session, so an unverified identity can never borrow another identity's verification); the claim also removes any provider identity that does not, and every other session of the identity. Configure Google as in section 3 and keep it the only external provider in hosted environments. Real Google consent still needs your credentials (section 5, step 3); the repository tests drive Auth's real linking code with a controlled stub provider (`[auth.external.keycloak]` in `supabase/config.toml`, local only), which proves linking behavior, not Google itself. Never `supabase config push` that block to a hosted project: keep the stub provider disabled there (it points at `host.docker.internal`), or push only the sections you intend to change. The OAuth integration suite skips itself when Auth cannot reach the stub (for example Docker on Linux without a `host.docker.internal` alias).
   - **Email and password** (documented fallback). Signing up with the invited address never claims it and never creates a second user. The player verifies the address with **Forgot password**: the recovery email (method `otp`) opens the reset page, they choose a password, and onboarding then offers the claim on that same session. The claim resets the identity's password (it cannot tell a password set by a verified session from one an unverified signup session planted), so the player sets the password they want again on that same session after claiming (or through **Forgot password** later). A password sign-in alone is not proof, so a player who only has a password session sees a "confirm your email first" step that signs out and starts that recovery flow.
   - **Local-only caveat.** With `enable_confirmations = false`, Auth hands a session to a plain signup against an invited address and stamps `email_confirmed_at` without any mailbox proof, which is exactly why the claim does not trust that column. Production must keep **Confirm email** required (step 5); do not enable add-player in an environment where it is off.
   - **What claiming does.** One transaction: validates the profile fields, locks and, only when the player has no rated history, applies the edited starting level to the initial rating (a level change is rejected once rated games or rating movement exist), keeps the same memberships and registrations, clears the marker, drops unverified identities, other sessions, the stored password and any pending email change, and writes one `player_claimed` audit row on the originating event. The creator-estimated provenance stays on the profile.

7. **Scheduled invitation retries (Worker cron).** An invitation that Auth could not send is kept in the service-only ledger (`match_player_add_operations`) and re-driven with exponential backoff and a bounded attempt count; a spent budget retires it as `exhausted` (recipient slot released, never shown in any audit). The deadline-driven trigger is a Cloudflare **Cron Trigger** (`triggers` in `cloudflare.config.ts`, every 5 minutes, production only; the PR preview has none), handled by the Worker's `scheduled` export in the custom entry `src/server.ts` (`entrypoint` in `cloudflare.config.ts`). It runs the same sweep as the traffic-driven path (`claim_match_player_add_redrives` → dispatch → Auth → settle), so an idle installation still recovers. Deploy requirements:
   - **`APP_ORIGIN`** (a text binding fixed per build mode in `cloudflare.config.ts`: production `https://app.padelfriend.es`, development `http://127.0.0.1:3000`, the PR preview from `PREVIEW_APP_ORIGIN`; `.dev.vars` does **not** set it): the public origin of the app, for example `https://padel.example`. All invitation links (requests and cron) take their origin from this trusted configuration, never Host/X-Forwarded-Host. Set Auth Site URL to this exact origin and configure the exact `/auth/callback` redirect entry (section 2). APP_ORIGIN is required before add-player writes; invalid/missing values fail closed. The E2E build pins `http://127.0.0.1:4173` via `scripts/e2e-build-env.mjs`. Without a valid value every scheduled run fails with `APP_ORIGIN_UNAVAILABLE` (visible under the Worker's **Cron Triggers → Past events** and in observability logs) instead of mailing bad links. Change it in `cloudflare.config.ts` and release (a dashboard variable would be overwritten by the next deploy); local development already uses the development value.
   - **`SUPABASE_SERVICE_ROLE_KEY`**: the same server-only secret as step 1; the cron reads it from the Worker environment like request handlers do. Nothing about the schedule is exposed over HTTP.
   - **Local check.** The repository tests call the sweep directly (`test/matches.add-player.reconcile.integration.test.ts`); to exercise the handler itself run `pnpm exec cf dev` (or `pnpm dev`) and `curl "http://localhost:<port>/cdn-cgi/local/scheduled?cron=*+*+*+*+*"` (the plugin v2 endpoint; the old `/cdn-cgi/handler/scheduled` is gone), or use the Cron Triggers panel at `/cdn-cgi/local/explorer`.
   - **Limits.** Cloudflare may start a cron run a little late, so retries are at least one backoff interval apart, never exact. Each run drives up to three rounds of five due operations; a larger backlog drains over the following runs.

## 9. Web Push delivery operations

Apply subscription, producer and outbox migrations before enabling dispatch. In-app notifications remain authoritative, independent of all Push settings/provider failures. No historical backfill occurs. New devices receive only notifications created after enrollment. Push subscriptions are deleted with the account; delivered copies and provider handling are covered by the [privacy request runbook](docs/privacy-request-runbook.md#4-per-provider-manual-handling).

Public values (`WEB_PUSH_ENABLED`, `WEB_PUSH_VAPID_KEY_ID`, `WEB_PUSH_VAPID_PUBLIC_KEY`, `WEB_PUSH_VAPID_SUBJECT`) are text bindings in `cloudflare.config.ts` per build mode; private material and `OPS_ALERT_WEBHOOK_URL` are Workers **secrets** set with `cf workers secrets update`. The ignored `.dev.vars` only feeds secrets that the `development` mode declares, which is just `SUPABASE_SERVICE_ROLE_KEY`: local development runs with Web Push off, so the VAPID private keys and the alert webhook are not declared there (declaring them makes `vite dev` warn about every absent one). To try push or alerts locally, add the matching `bindings.secret()` lines to the `development` branch temporarily; the Worker-level push behavior is covered by `test/push.worker-adapter.test.ts`. Web Push is disabled in the PR preview:

| Binding                       | Purpose                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `WEB_PUSH_ENABLED`            | Literal `true` enables dispatch/enrollment; anything else disables it.                                              |
| `WEB_PUSH_VAPID_KEY_ID`       | Stable current enrollment key identifier (1–64 characters).                                                         |
| `WEB_PUSH_VAPID_PUBLIC_KEY`   | Base64url uncompressed P-256 public key; returned only by authenticated config read.                                |
| `WEB_PUSH_VAPID_PRIVATE_KEY`  | Current base64url private key, Workers **secret**.                                                                  |
| `WEB_PUSH_VAPID_PRIVATE_KEYS` | Optional Workers **secret**, JSON object mapping retained key IDs to private keys. Public keys derived server-side. |
| `WEB_PUSH_VAPID_SUBJECT`      | Operator contact, `mailto:operator@example.com` or HTTPS URL.                                                       |
| `WEB_PUSH_REVOKED_KEY_IDS`    | Emergency comma-separated revoked IDs; matching devices retired on next enabled sweep.                              |
| `SUPABASE_SERVICE_ROLE_KEY`   | Same server-only service key used by existing scheduled invitation recovery.                                        |

Generate keys once in a trusted operator environment (`pnpm exec web-push generate-vapid-keys`), never on builds/deploys. Store private material using `cf workers secrets update <BINDING> --worker padel-friend --type secret_text` (value on stdin, as in §8 step 1). Never prefix any VAPID binding with `VITE_`; never commit values. Browser build guard checks private binding names, configured private values, and `PUSH_PRIVATE_KEY_CANARY` in JS/maps/SW.

**Delivery semantics.** Existing five-minute Cron Trigger runs both invitation recovery and Push independently. Healthy due work normally reaches provider within five minutes; backlog/retry/provider/device conditions can increase latency. HTTP 2xx means **provider accepted**, never proof of OS display or user receipt. External delivery is **at least once**: a worker crash after provider acceptance but before DB acknowledgement can resend. DB event/device identities, fenced leases, and stable browser `notification:<uuid>` tags with `renotify: false` reduce duplicates; never claim exactly once. Lock-screen messages are generic, subscription-locale translated, with no player/community/venue/scores/tokens.

**Health/retry.** Observe `notification_push_sweep` sanitized counters (`pending`, `accepted`, `retried`, `expired`, `failed`, `skipped`, `unavailable`) and queue health (`oldestDue`, `exhausted`). No endpoint, private payload or key appears in logs. 404/410 retires only affected device; other devices and in-app history/read state survive. 429 respects bounded Retry-After; 5xx/network/timeouts use exponential backoff+jitter. Six attempts/24-hour event TTL terminate as durable exhausted. HTTP 400/redirects fail terminally. 401/403 or missing signing keys report configuration faults, never mass-expire endpoints or silently succeed; restore attempts. Fix config/provider issue, then next cron retries pending jobs. Terminal/exhausted rows remain evidence: do not reset/delete them to replay old private alerts. New business transitions produce new notifications normally.

**Kill switch.** Set `WEB_PUSH_ENABLED=false` to stop claiming/sending without deleting queue/subscriptions/in-app rows. Disabled cron reports `PUSH_DISABLED` rather than false success; invitation sweep still runs. Re-enable only after key/config checks pass; event TTL still bounds delayed sends.

**Rotation.** Put old key ID/private pairs in `WEB_PUSH_VAPID_PRIVATE_KEYS`, then deploy new current ID/public/private pair. Keep old keys until devices reconcile and explicitly re-enable with current key. Never sign old subscriptions with a new unrelated key. Emergency: add compromised IDs to `WEB_PUSH_REVOKED_KEY_IDS`; an enabled scheduled sweep retires only those IDs, or an authorized operator calls service-only `revoke_notification_push_keys(text[])` immediately while kill switch remains off. Remove revoked signing material; affected devices must explicitly re-enable. Never retire notifications.

**Verification.** `test/push.worker-adapter.test.ts` starts isolated Miniflare/workerd with production compatibility date/`nodejs_compat`, sends encrypted HTTP to local fake provider, independently decrypts RFC8291 payload and verifies RFC8292 signature/audience. Test provider injection is fixture-only, never deployed. Outbound production URLs require supported HTTPS FCM/Firefox/Apple hosts/default port and never follow redirects. Outbox/matrix integration claimant suites run in serial partition; no live OS credentials required for CI. Physical-device receipt/tap verification remains release acceptance work, not implied by mock-provider success.

### Web Push physical-device acceptance (pending operator execution)

CI mocks certify protocol/UI behavior, not OS delivery. Record date, origin/build, OS/browser version,
install state, permission, notification IDs, device outcomes and screenshots for every row below.
Use HTTPS staging with dispatcher enabled and provisioned VAPID secrets. Never record endpoint URLs,
auth keys, private VAPID keys or session tokens. Provider acceptance is not proof of OS display.

- [ ] Chromium desktop: installed app, explicit permission, enabled account/category and device.
- [ ] Chromium Android: installed app and authorized device; verify foreground/background display.
- [ ] Firefox desktop: supported enrollment, delivery and tap; install guidance remains honest.
- [ ] Safari macOS: supported enrollment, delivery and tap; denied permission gives actionable guidance.
- [ ] iOS/iPadOS Home Screen: installed standalone app, explicit permission, delivery and tap.
- [ ] iOS/iPadOS browser tab: install-required guidance; no permission prompt on entry or preference save.
- [ ] Denied/unsupported device: no false enabled state; critical in-app alerts remain available.
- [ ] Same recipient on two devices: enable one, deny the other. Trigger actual match invitation and
      Reserve promotion. Compare exact recipient/event IDs in in-app history, enabled-device display,
      denied-device absence, and authorized tap destinations. Verify stable tag collapses retries.
- [ ] Global off and each of five category toggles: no OS send; same authoritative in-app history.
- [ ] Sign out before tapping private alert: login preserves safe detail; another account sees no target.
- [ ] Retire one endpoint/key: that device stops receiving; second device and read history survive.
      Routine key rotation shows re-enable guidance without silently requesting permission.
- [ ] Deploy SW update with unsent result draft: defer update, preserve fields, explicitly retry later;
      clean page applies update once, without reload loop. Offline reconnect never submits a mutation.

**Evidence status:** all physical-device rows pending operator execution. Browser emulation and mocked
provider sends do not check these boxes. Final complete-check and delivery review remain separate gates.

## 10. Security response headers and Secure auth cookies

The Worker entry (`src/server.ts`) finalizes **every** response (pages, assets, redirects, server
functions, caught errors) with the headers from `src/lib/security-headers.server.ts`:
`Content-Security-Policy-Report-Only`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security` (only when the request
arrived over HTTPS, so local http dev/preview is unaffected; no `includeSubDomains`/`preload`).

- **Nonce:** one random nonce per request is minted in the Worker, held in request-scoped
  `AsyncLocalStorage`, and read by `getRouter()` (`router.options.ssr.nonce`). TanStack Start then
  stamps it on hydration/stream scripts and emits the `csp-nonce` meta tag the client reads back.
- **Supabase origins:** `connect-src`/`img-src` allow only the exact origin of `VITE_SUPABASE_URL`
  (`https://` + `wss://` hosted; `http://`/`ws://` only for a loopback URL such as the local stack).
- **Report-Only → enforce:** the policy ships as Report-Only. Review the browser console / violation
  reports on a preview deployment (watch `securitypolicyviolation`), then set
  `ENFORCE_CSP = true` in `src/lib/security-headers.server.ts`. Only one of the two CSP headers is
  ever sent. Rollback = set it back to `false`; the other headers are unaffected.
- **Adding a third-party origin** means extending `buildCsp` in the same file. Cloudflare Turnstile
  (`https://challenges.cloudflare.com` for script, frame and connect) is already wired and only
  added when `VITE_TURNSTILE_SITE_KEY` is set (see section 11).
- **Auth cookies:** `src/lib/supabase/cookie-options.ts` sets `secure` on the Supabase server,
  callback and browser clients whenever the page is served over HTTPS; local http keeps working.
  `httpOnly` stays off by design (required by the `@supabase/ssr` cookie contract).

## 11. Auth hardening: password policy, captcha, hosted checklist

**Password policy (one source of truth per layer).** Minimum 10 characters with lower case, upper
case, digit and symbol. Enforced by Supabase Auth (`minimum_password_length` +
`password_requirements = "lower_upper_letters_digits_symbols"` in `supabase/config.toml` and
`test/stack/supabase/config.toml`) and mirrored client-side by
`src/features/auth/password-policy.ts`, used by signup, reset and claim-invite (blocking) and by
login (non-blocking hint only, so legacy weak-password accounts can still sign in and then change
it). Existing passwords stay valid after tightening the setting. Hosted projects do **not** read
`config.toml`: set the same values under Auth → Sign In / Providers → Email (see checklist).

**Captcha (Cloudflare Turnstile), opt-in.**

- Public site key: `VITE_TURNSTILE_SITE_KEY` (build-time `VITE_` value; public by design). Unset =
  no widget, no token sent, no Turnstile origin in the CSP.
- Secret key: only in the Supabase Auth settings (hosted dashboard: Auth → Attack Protection →
  Enable CAPTCHA protection → Turnstile → secret). Locally, `[auth.captcha]` reads
  `env(SUPABASE_AUTH_CAPTCHA_SECRET)`. Never put the secret in a `VITE_` variable.
- **TEST stack bypass:** `test/stack/supabase/config.toml` keeps `[auth.captcha] enabled = false`
  and no test env file sets `VITE_TURNSTILE_SITE_KEY`, so suites sign up/in without Cloudflare
  credentials. Production never accepts a fixed bypass token. To try the widget locally, set
  `enabled = true` in `supabase/config.toml`, export Cloudflare's dummy secret as
  `SUPABASE_AUTH_CAPTCHA_SECRET` and use a Cloudflare test site key.
- **Widget mode: Managed** (Cloudflare → Turnstile → the widget). The app renders it with
  `appearance: 'interaction-only'` and `execution: 'execute'`: it runs when the email field first gets
  focus (or at submit) and stays invisible unless Cloudflare requires interaction, which then appears
  in a dialog. Do not use Invisible mode: it can never show a challenge, so a suspicious visitor could
  not sign in. To try both paths locally, the Cloudflare test site keys `1x00000000000000000000AA`
  (always passes) and `3x00000000000000000000FF` (forces interaction) work on any hostname.
- **Hostname allowlist:** in Cloudflare → Turnstile → the widget → **Hostname Management**, list every
  hostname that serves the build (e.g. `app.padelfriend.es`; the parent `padelfriend.es` also covers
  subdomains). A missing hostname makes the widget show "Unable to connect to website" (error 110200)
  and blocks sign-in. The fix is on Cloudflare's side; no redeploy is needed.
- Deployment order: enable captcha in Supabase **after** the build with the site key is live
  (otherwise sign-in requests without a token are rejected).

**Hosted Supabase settings checklist (operator, per environment; local config does not apply):**

- [ ] Sign-up confirmation email: SMTP, OTP expiration, rate limit and template, in the order given in section 2.5.

- [ ] Auth → Password: minimum length 10, required characters lower + upper + digits + symbols.
- [ ] Leaked-password protection (HaveIBeenPwned) ON. Requires Supabase Pro plan or above; there is
      no local `config.toml` key, so it is a hosted-only control. Record the plan/verification.
- [ ] Auth → Rate Limits: review sign-in/sign-up/OTP/password-recovery limits for the expected load.
- [ ] Attack Protection → CAPTCHA ON with the Turnstile **secret** (after the site-key build ships).
- [ ] Sign In / Providers → "Allow anonymous sign-ins" OFF (the app also rejects `is_anonymous`
      sessions in `requireAuthenticatedClient`).
- [ ] Email → "Confirm email" ON (local `enable_confirmations = false` is a fixture convenience only).
- [ ] URL Configuration: Site URL = the exact deployed origin; Redirect URLs = exactly
      `<origin>/auth/callback` for that project's own origin (no wildcards beyond need). The PR preview differs (captcha off, signups disabled): follow its [guide](docs/preview-runbook.md).

## 12. Push endpoints and REST schema discovery

Push registration and delivery share `push-endpoint.ts`. Registration RPC mirrors its strict
ASCII URL grammar, so direct REST calls cannot store arbitrary hosts. Supported hosts:
`fcm.googleapis.com`, one label under `push.services.mozilla.com` (including
`updates.push.services.mozilla.com`), `web.push.apple.com`, and one label under
`web.push.apple.com`. HTTPS only; optional explicit `:443`; no credentials, fragments,
backslashes, whitespace, encoded/unicode hosts, trailing-dot hosts, or URLs over 2048 bytes.
**WNS (`*.notify.windows.com`) deliberately unsupported** at both boundaries, preserving
existing delivery behavior. Supporting WNS requires a reviewed constrained provider allowance
and parity tests, never a wildcard Windows-domain exception.

Migration `20261115130000_push_endpoint_and_openapi_hardening.sql` sets
`authenticator.pgrst.openapi_mode = 'disabled'` and reloads PostgREST configuration. The REST
root `/rest/v1/` returns 404, including with the anon key; ordinary REST/RPC remains available.
Tradeoff: interactive OpenAPI/Swagger schema docs disappear, including privileged root discovery.
This only reduces reconnaissance; grants, RLS and RPC authorization remain mandatory.
`pnpm db:types` and `pnpm db:types:check` use CLI PostgreSQL introspection, not the REST root,
and were verified against the migrated TEST stack. Hosted rollout uses the reviewed migration
through the normal release process; local verification does not claim production settings changed.
