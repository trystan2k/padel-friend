# Release preview setup and runbook

Owner guide for the isolated release preview: provisioning, costs, security, failures and teardown. Every remote action here is performed by the repository owner. Related: [INITIAL_SETUP.md](../INITIAL_SETUP.md), [production release runbook](production-release-runbook.md).

Use placeholders as written (`<preview-ref>`, `<account-subdomain>`). Never paste a secret value, token or tester address into a file, issue, chat or screenshot. Console labels change; where a label is not found, look for the described setting.

## 1. Purpose and scope fence

A green CI run on the Release Please pull request starts the GitHub Actions workflow **Preview** (`.github/workflows/preview.yml`). It builds the release branch, applies pending SQL migrations to a **dedicated preview Supabase project**, deploys the Cloudflare Worker `padel-friend-preview`, then checks the live version and Supabase project.

The preview never contains:

- the production database, a copy or restore of it, or any production data or real player records;
- the production service-role key, database password, access token or Cloudflare token;
- the production Google OAuth client or SMTP credentials;
- routes or custom domains, Worker cron triggers, Web Push or Turnstile captcha.

Use synthetic test content and controlled tester accounts only.

## 2. Decisions to make first

| Decision                          | Recommended default                                                                                                              | Record your choice   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Required reviewers on `preview`   | Add yourself and expect **two** approvals per run (see below). Leave **Prevent self-review** off if you are the only maintainer. | Your choice: `_____` |
| Administrator bypass on `preview` | Turn **Allow administrators to bypass configured protection rules** off.                                                         | Your choice: `_____` |
| Testers                           | A short list of people you control or trust, each with a mailbox they own. No public signup.                                     | Your choice: `_____` |
| Mail provider                     | Built-in Supabase mail for team members only; otherwise a preview-only SMTP sandbox with restricted recipients.                  | Your choice: `_____` |
| Budget                            | Start on free plans; approve any paid plan before enabling it (section 4).                                                       | Your choice: `_____` |

A run has two jobs, **Build preview** and **Deploy preview**, and both reference the `preview` environment. Required reviewers apply to [each job that references the environment](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#required-reviewers), so a run can wait for approval twice: before the build, and again before the deploy. GitHub documents [approval per waiting job](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) but not whether the first approval also covers the later job; this is unverified until your first run.

GitHub offers required reviewers on private repositories only on some plans. If the option is missing, record that and rely on branch protection. The `main`-only deployment rule (3C) also depends on your plan for private repositories; if you cannot set it, do not enable the preview.

## 3. Step-by-step provisioning

Do A to C **before** merging the workflow change or letting it run. If a run happens first, GitHub can create an unprotected `preview` environment and the run fails, normally at preflight.

A run is named `Preview @ <sha>` after the release commit and has two jobs: **Build preview** builds the release code with public values and uploads the Build Output (`.cloudflare/output`, made by `pnpm build:preview` in `--mode preview`) as the artifact `preview-build-<sha>` (kept 3 days); **Deploy preview** then runs only `main` code against that output and deploys it with `cf deploy --prebuilt`. The preview stays the separate `padel-friend-preview` Worker (not a Workers Preview).

### A. Cloudflare

| Step | What and where                                                                                                                                                                                                                    | Exact name or value                                                                         | Verify                                                                         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A1   | Dashboard → **Workers & Pages** → **Create application**. Choose the simplest "Hello World" starter and deploy the placeholder unchanged. Use your own login; the CI token cannot create Workers.                                 | Worker name `padel-friend-preview`                                                          | The Worker is listed and its page opens the placeholder                        |
| A2   | Worker → **Settings** → **Domains & Routes**: enable `workers.dev`, disable **Version URLs** (preview URLs), add nothing else. Copy the `workers.dev` URL. Your subdomain is also shown on the **Workers & Pages** overview.      | `https://padel-friend-preview.<account-subdomain>.workers.dev` (no path, no trailing slash) | No route or custom domain is listed                                            |
| A3   | Worker → **Settings** → **Triggers** → **Cron Triggers**.                                                                                                                                                                         | none                                                                                        | The list is empty                                                              |
| A4   | **Manage Account** → **Account API Tokens** → **Create Token** (needs Super Administrator or token provisioning rights). Scope **Specified Workers** → `padel-friend-preview` → role **Editor**. Set an expiry. Add nothing else. | Store later as `PREVIEW_CLOUDFLARE_API_TOKEN`                                               | Token summary lists exactly one Worker, role Editor, no zone or account grants |
| A5   | Dashboard search (Cmd/Ctrl + K) → **Copy account ID**.                                                                                                                                                                            | Store later as `PREVIEW_CLOUDFLARE_ACCOUNT_ID` (32 lowercase hexadecimal characters)        | Count the characters: 32, only `0-9a-f`                                        |

Token rule: **per-Worker Editor only**, for `padel-friend-preview`. Never use a global API key, **Workers Scripts: Edit**, a product-wide Workers role, or **Workers Routes Write**. If the scoped option is unavailable or the deploy is refused, keep the preview paused; do not widen the token. Reference: [Cloudflare changelog, 2026-09-15](https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/), [Workers roles](https://developers.cloudflare.com/workers/authorization/workers/).

Preflight rejects a malformed account ID before any migration. It checks the shape only, not that the ID is yours.

### B. Supabase

All steps are in the [Supabase dashboard](https://supabase.com/dashboard), inside the **new preview project** unless stated. Check the project name at the top before each change.

| Step | What and where                                                                                                                                                                                                                                                                                                | Exact name or value                                                                                                 | Verify                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| B1   | **New project**. Empty project: no clone, restore or branch of production. Generate a unique database password and keep it in your password manager.                                                                                                                                                          | Password: `PREVIEW_SUPABASE_DB_PASSWORD`                                                                            | Project status is healthy                                       |
| B2   | **Project Settings** → **General**: copy the project ID (reference). **Connect** (top bar): copy the project URL.                                                                                                                                                                                             | `PREVIEW_SUPABASE_PROJECT_REF` (20 lowercase letters), `PREVIEW_SUPABASE_URL` = `https://<preview-ref>.supabase.co` | The ref differs from the production ref and the URL contains it |
| B3   | **Project Settings** → **API Keys**: copy the publishable key and a secret (service-role) key.                                                                                                                                                                                                                | `PREVIEW_SUPABASE_PUBLISHABLE_KEY` (starts `sb_publishable_`), `PREVIEW_SUPABASE_SERVICE_ROLE_KEY`                  | Both are from the preview project                               |
| B4   | [Account → Access Tokens](https://supabase.com/dashboard/account/tokens): generate a token **scoped to the preview project only**, with an expiry. Grant **Project settings**, **API keys**, **API key secrets** and **Database → Connection pooling**, each **Read only**. Not a full-access (Legacy) token. | `PREVIEW_SUPABASE_ACCESS_TOKEN`                                                                                     | Token list shows one project and those four permissions         |
| B5   | **Authentication** → **URL Configuration**: set **Site URL** to the preview origin and add one **Redirect URL**. No wildcards, no production hosts.                                                                                                                                                           | Site URL = `PREVIEW_APP_ORIGIN`; Redirect URL = `<PREVIEW_APP_ORIGIN>/auth/callback`                                | Exactly these two values are saved                              |
| B6   | **Authentication** → **Sign In / Providers**: turn **Allow new users to sign up** off and **Allow anonymous sign-ins** off. Under **Email**: enabled, **Confirm email** on, minimum password length 10 with lower case, upper case, digit and symbol.                                                         | signups disabled                                                                                                    | Reload the page: settings persisted                             |
| B7   | **Authentication** → **Attack Protection**: leave CAPTCHA off. The preview build has no Turnstile key, so enabling it blocks every sign-in.                                                                                                                                                                   | CAPTCHA off                                                                                                         | Toggle is off                                                   |
| B8   | **Authentication** → **Users** → **Add user** → **Create new user** for each approved tester, with auto-confirm and a strong temporary password. Share it privately; the tester changes it with **Forgot password**.                                                                                          | invited testers only                                                                                                | Each tester is listed; nobody else                              |
| B9   | Only if testers are not Supabase team members: **Authentication** → **Emails** → **SMTP Settings**: enter a preview-only SMTP sandbox, then check **Authentication** → **Rate Limits**.                                                                                                                       | SMTP credentials stay in Supabase only                                                                              | A password reset to a tester arrives                            |
| B10  | **Authentication** → **Emails** → **Templates** → **Invite user**: subject as shown; body copied unchanged from [invite.html](../supabase/templates/invite.html). Leave the other templates at their defaults.                                                                                                | Subject `{{ .Data.padel_invite_subject }}`                                                                          | Saved template matches the file                                 |

Notes:

- Why B8 does not use **Send invitation**: the app's invite template needs data that only the app supplies, so a dashboard invitation would arrive broken. Invitations sent from the app (add a player to a match) work and are the way to test B10.
- Built-in Supabase mail delivers only to organization team members and is heavily rate limited ([custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)).
- With signups disabled, the signup form fails for everyone and a Google account that matches no existing user cannot sign in. That is intended.
- `supabase link` needs those four token permissions (Supabase documents three; CLI 3.7.0 `link --help` lists Project settings Read as the only required permission and the others as optional, but Connection pooling Read is still needed for the IPv4 pooler route on IPv4-only networks, so keep all four) ([personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)). The database password, not the token, authorizes SQL. The pinned CLI 3.7.0 has not yet been proven live with this token; if it is refused, keep the preview paused and report it.
- Never run `supabase config push` against this project, and never push the local seed.

#### Google sign-in for the preview

| Step | What and where                                                                                                                                                                                                                                                      | Exact name or value                                  | Verify                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------- |
| B11  | [Google Auth Platform](https://console.cloud.google.com/auth/overview): in a project separate from production, set **Branding**, **Audience** External in Testing with your tester addresses as test users, and **Data Access** scopes `openid`, email and profile. | testers only                                         | Test users list matches your decision          |
| B12  | **Clients** → **Create client** → **Web application**.                                                                                                                                                                                                              | Authorized JavaScript origin = `PREVIEW_APP_ORIGIN`  | Origin has no path or trailing slash           |
| B13  | In the same client add the **Authorized redirect URI** of the preview Supabase project (also shown in Supabase → **Authentication** → **Sign In / Providers** → **Google**). It is not the app's `/auth/callback`.                                                  | `https://<preview-ref>.supabase.co/auth/v1/callback` | Value matches the one Supabase shows           |
| B14  | Paste Client ID and Client Secret into that Supabase **Google** provider and enable it. Do not add them to GitHub or the Worker.                                                                                                                                    | Supabase only                                        | Provider shows enabled; sign-in is tested in D |

### C. GitHub `preview` environment

Repository → **Settings** → **Environments** → **New environment** (or open the existing one) named `preview`.

1. **Deployment branches and tags** → **Selected branches and tags** → add one rule: branch `main`. The environment is restricted to `main` only: no tags and not the release branch. The workflow runs from the default branch even though it builds the release branch. Verify: the rule list shows only `main`.
2. Apply your reviewer and bypass decisions from section 2; reviewers will be asked per job (up to twice per run). Verify after saving.
3. Remove any older entry in this environment that is not in the table below (for example `CLOUDFLARE_API_TOKEN` or `VITE_SUPABASE_URL`); the workflow no longer reads them.
4. Add the four **Environment variables** and five **Environment secrets** below.

<!-- preview-github-inputs:start -->

| Name                                | Kind     | Value                                                          | From step |
| ----------------------------------- | -------- | -------------------------------------------------------------- | --------- |
| `PREVIEW_APP_ORIGIN`                | variable | `https://padel-friend-preview.<account-subdomain>.workers.dev` | A2        |
| `PREVIEW_SUPABASE_PROJECT_REF`      | variable | 20 lowercase letters                                           | B2        |
| `PREVIEW_SUPABASE_URL`              | variable | `https://<preview-ref>.supabase.co`                            | B2        |
| `PREVIEW_SUPABASE_PUBLISHABLE_KEY`  | variable | public publishable key                                         | B3        |
| `PREVIEW_SUPABASE_ACCESS_TOKEN`     | secret   | scoped access token                                            | B4        |
| `PREVIEW_SUPABASE_DB_PASSWORD`      | secret   | preview database password                                      | B1        |
| `PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | secret   | secret/service-role key                                        | B3        |
| `PREVIEW_CLOUDFLARE_ACCOUNT_ID`     | secret   | 32 hexadecimal characters                                      | A5        |
| `PREVIEW_CLOUDFLARE_API_TOKEN`      | secret   | per-Worker Editor token                                        | A4        |

<!-- preview-github-inputs:end -->

The workflow installs the service-role key as the Worker secret `SUPABASE_SERVICE_ROLE_KEY` on each deploy. Do not set that secret, `APP_ORIGIN` or any VAPID key on the preview Worker by hand.

5. Audit: no `PREVIEW_*` name may exist outside this environment. Check repository **Settings** → **Secrets and variables** → **Actions** (both tabs) and, if the repository belongs to an organization, the organization's equivalent page. A broader value would silently fill a missing environment value.
6. Check branch protection or rulesets: `main` stays protected, and limit who can push to `release-please--branches--main--components--padel-friend` to yourself and the release token (section 5).

Verify names only (values are never printed), with the [GitHub CLI](https://cli.github.com) logged in as yourself:

```sh
gh variable list --env preview   # four PREVIEW_ variables
gh secret list --env preview     # five PREVIEW_ secrets
gh variable list                 # no PREVIEW_ name
gh secret list                   # no PREVIEW_ name
gh api repos/{owner}/{repo}/environments/preview/deployment-branch-policies --jq '.branch_policies[].name'   # main
```

### D. First run

| Step | What and where                                                                                                                                                                                           | Verify                                                                                                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1   | Merge the workflow change into `main`. Wait for Release Please to open or update its pull request with green **CI**. Do not re-run old Preview runs or create a release branch by hand.                  | The release PR is open, its branch is `release-please--branches--main--components--padel-friend`, CI is green                                                                           |
| D2   | **Actions** → **Preview** → the new run `Preview @ <sha>`. Confirm the SHA is the release PR's current head. If reviewers are required, approve **Build preview**, then **Deploy preview** when it asks. | All steps in both jobs are green                                                                                                                                                        |
| D3   | Read the run **Summary**.                                                                                                                                                                                | `## Preview build guard`, `## Preview migrations` (`Applied: N of M`, or `no-op`) and `## Preview deployment verified` are present with `padel-friend-preview` and your `<preview-ref>` |
| D4   | Preview Supabase → **SQL Editor**: run the read-only queries below.                                                                                                                                      | Migration count equals `M`; six `padel-friend-` jobs are active                                                                                                                         |
| D5   | Open the preview origin. Test: tester email sign-in, password reset, onboarding, dashboard, one flow with synthetic data, Google sign-in, cancelled Google consent, signup refused.                      | Browser network requests go only to `<preview-ref>.supabase.co`                                                                                                                         |
| D6   | Cloudflare Worker `padel-friend-preview`: repeat checks A2 and A3 after the deploy.                                                                                                                      | No routes, no cron triggers, Version URLs disabled                                                                                                                                      |

```sql
select count(*), max(version) from supabase_migrations.schema_migrations;
select jobname, schedule, active from cron.job where jobname like 'padel-friend-%' order by jobname;
```

If `cron.job` does not exist, the migrations could not enable pg_cron; check **Database** → **Extensions** and record it.

A **skipped** Preview run is normal for any CI run other than a successful pull request from `release-please--branches--main--components--padel-friend` in this repository. If the release PR's run is skipped, compare its branch name with that exact value and confirm CI succeeded.

### E. Confirm production is untouched

Pick a window with no production release. With your own access and read-only views, record **before** the first run and **after** it:

- Cloudflare → Worker `padel-friend` → **Deployments**: active version ID is unchanged.
- Production Supabase → **SQL Editor**: the `schema_migrations` query from D4 returns the same count and maximum.

Do not use any preview credential against production, and do not copy rows or logs.

### F. Record evidence

Add the checklist in section 9 as a comment on the Linear issue PAF-180.

## 4. Costs

List prices accessed **2026-12-04**. Confirm current prices, your account's quotas and taxes before spending.

| Item                                                                              | List price and limits                                                                                                                                           |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) | Free: 100,000 requests/day, 10 ms CPU per invocation. Paid: from US$5/month per account, plus usage over allowances. No extra subscription for a second Worker. |
| [Supabase Free](https://supabase.com/pricing)                                     | US$0. Two active projects, 500 MB database, paused after one week of inactivity.                                                                                |
| [Supabase Pro](https://supabase.com/pricing)                                      | From US$25/month per organization with US$10 compute credit. A second Micro project adds about US$10 (two Micro projects: about US$35 before other usage).      |
| Mail provider, GitHub Actions minutes, GitHub plan features                       | Depends on your provider and plan; check before enabling.                                                                                                       |

Server rendering may exceed the free CPU limit; watch the Worker's metrics before paying.

## 5. Access and security

- **Public:** the `workers.dev` URL, landing and sign-in pages, static assets, the Supabase API URL and publishable key. An unlisted URL is not access control.
- **Protection:** separate database, row-level security, signups disabled, only invited testers. Environment rules control who can deploy, not who can send HTTP requests.
- **Who can deploy:** a run needs a green release PR and your environment rules. Whoever can change `main`, the `release-please--branches--main--components--padel-friend` branch or the environment controls what is deployed. The workflow does not compare the release branch with `main`.
- **Who can sign in:** users you created, and players an existing tester invites from the app.

| Secret                                 | Lives in                                        | Used by                                          |
| -------------------------------------- | ----------------------------------------------- | ------------------------------------------------ |
| Access token, database password        | GitHub `preview` environment                    | migration step only                              |
| Service-role key                       | GitHub `preview`; Worker secret after deploy    | deploy step; the running app                     |
| Cloudflare account ID and token        | GitHub `preview`                                | deploy and verify steps (preflight reads the ID) |
| SMTP credentials, Google client secret | preview Supabase (Google also holds the secret) | Supabase Auth                                    |

Residual risks:

- A compromised Editor token can change the preview Worker's code and secrets and so expose preview data. It cannot reach production when scoped as in A4.
- Anyone who can push to `release-please--branches--main--components--padel-friend` gets that code built and deployed: the workflow does not compare the release branch with `main`. The deployed code receives the preview service-role key, and its SQL runs on the preview database with full database authority. Limit writers on that branch to yourself and the release token (section 3C, step 6) and review the release PR before approving.
- Release code is installed and run only in the **Build preview** job, which references no secret. **Deploy preview** runs on a separate runner with `main` code and treats the build output as data that the guard validates. This isolates the two runners only. Review the release PR before approving.
- The release build also relies on GitHub giving `workflow_run` runs [read-only access to default-branch caches](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching#cache-access-for-low-trust-workflow-triggers), so never add a write-capable `cache-mode` to the Preview workflow.
- The build artifact (bundles and migration files, no secrets) can be downloaded by anyone with access to the repository's Actions runs until it expires.
- The workflow does not check that the run's commit is still the release PR head. Re-running or approving an old run deploys old code.
- Preflight checks the account ID shape before migrations, but a well-formed wrong ID is only detected at deploy, after migrations have been applied.
- The access token can read the preview project's API keys, including secret keys.
- A tester who can add players can invite new email addresses, even with signups disabled.
- No repository check can detect a token you scoped too broadly.

Rotate a credential at its provider, replace the GitHub environment value, then re-check scope. Review scopes after every rotation and before each expiry.

## 6. Lifecycle

- **Deploys:** a successful release PR CI run starts a Preview run, but **not every run deploys**. All runs share the same single Worker and database. [GitHub concurrency](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency) lets one **Deploy preview** job run and one wait; a running job is not cancelled, but a newer waiting job cancels and replaces the older waiting one.
- **Cancelled pending run:** a run whose **Build preview** is green and **Deploy preview** shows cancelled without any step having run was replaced in the queue. It migrated and deployed nothing; check the run that replaced it.
- **Order:** GitHub does not guarantee the order in which waiting deploy jobs are admitted, so an older commit can deploy after a newer one. Compare `Release SHA` on the latest successful run's summary with the release PR head to see what is live.
- **After merge or close:** the preview stays online with its data until you remove it. Nothing is cleaned up automatically.
- **Stale preview:** it shows the last successful run. Compare the summary's `Release SHA` with the release PR head. Wait for a new run; do not re-run an old one.
- **Pause:** cancel in-flight runs, then **Actions** → **Preview** → **…** → **Disable workflow** (`gh workflow disable preview.yml`). Verify with `gh workflow list --all`. Pausing does not take the site offline: also disable `workers.dev` (Worker → **Settings** → **Domains & Routes**). Re-enable with `gh workflow enable preview.yml` after rechecking sections 3A–3C; a later deploy turns `workers.dev` on again.
- **Worker jobs:** cron triggers and Web Push are off on purpose, so scheduled invitation retries and push delivery do not run.
- **Database jobs:** the six `pg_cron` jobs run inside the preview database. To stop one: `select cron.unschedule('<jobname>');` (a later run does not recreate it unless a new migration does).
- **Free plan pause:** restore a paused Supabase project in its dashboard before the next run.
- **Retention:** set a review date, and delete test users and data you no longer need. Your date: `_____`

## 7. Failure runbook

Open the failed step's log. In **Build preview**, `[preview-build] local env file present` means a `.env` or `.dev.vars` file is in the release commit: remove it through a reviewed change. If **Download preview artifact** fails, the 3-day artifact has probably expired: let a new release PR CI run trigger Preview. Guard messages read `[preview-deploy-guard] <command>: <reason>`; migration messages read `[preview-migrations] <stage>: <reason>`. Provider output is deliberately hidden. Never widen a token, edit the guard or skip a step to get past a failure. Fix the cause, then let a new release PR CI run trigger Preview.

The last step also writes one of these to the summary:

- "Preview migration failed. The preview schema may be partially changed and no Worker was deployed. Inspect the preview migration history before retrying; do not retry blindly."
- "Preview release incomplete after migration. The preview Worker may already be live. Review the preview migration history and Worker version before retrying."

### Guard messages

`<command>` is `preflight`, `check`, `deploy` or `verify`.

| Reason                                                                                                                                                   | Likely cause                                                                                                                                                                                               | What to do                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing secret: <NAME>`                                                                                                                                 | Secret absent, empty or created as a variable                                                                                                                                                              | Check name, kind and that it is in the `preview` environment (C4)                                                                            |
| `preview origin invalid (PREVIEW_APP_ORIGIN)`                                                                                                            | Wrong shape, trailing slash or other Worker name                                                                                                                                                           | Re-copy per A2                                                                                                                               |
| `preview project ref invalid (PREVIEW_SUPABASE_PROJECT_REF)`                                                                                             | Not 20 lowercase letters, or the production ref                                                                                                                                                            | Re-copy from the preview project (B2)                                                                                                        |
| `preview project URL mismatch (PREVIEW_SUPABASE_URL)`                                                                                                    | URL does not equal `https://<preview-ref>.supabase.co`                                                                                                                                                     | Fix the URL or the ref                                                                                                                       |
| `preview publishable key invalid (PREVIEW_SUPABASE_PUBLISHABLE_KEY)`                                                                                     | Key does not start with `sb_publishable_`                                                                                                                                                                  | Copy the publishable key, never a secret or legacy key                                                                                       |
| `cloudflare account id invalid (PREVIEW_CLOUDFLARE_ACCOUNT_ID)`                                                                                          | Not 32 lowercase hexadecimal characters                                                                                                                                                                    | Fix per A5. At `preflight` nothing has been migrated; at `deploy` or `verify`, check the history                                             |
| `local env file present`, `local env file in build output`                                                                                               | A `.env` or `.dev.vars` file is in the downloaded build output                                                                                                                                             | Remove its source through a reviewed change                                                                                                  |
| `build output layout unexpected`, `release root entry unexpected`, `build config malformed`                                                              | Build Output (`.cloudflare/output/v1`) not as expected, or something besides it and `supabase` is in the release root                                                                                      | Check the build step (`pnpm build:preview`) and recent build tooling changes; report as a defect                                             |
| `build mode mismatch`, `build is a Worker Preview build`, `build context invalid`, `build producer unexpected`, `build config field not allowed (<key>)` | The Build Output was not made by `pnpm build:preview` (it records its mode, `isPreview` and producer)                                                                                                      | Check the build step still runs `pnpm build:preview`; after an intended plugin upgrade, update the guard through a reviewed change on `main` |
| `deploy config malformed`, `deploy entry invalid`, `deploy assets invalid`                                                                               | Generated Worker config or files are wrong                                                                                                                                                                 | Same as above                                                                                                                                |
| `unexpected artifact entry`, `release root invalid`, `workspace path invalid`                                                                            | Symlink or unexpected path in the runner workspace                                                                                                                                                         | Stop; inspect the release PR for unexpected files                                                                                            |
| `worker name mismatch`, `routes or custom domains present`, `workers.dev flags invalid`, `cron triggers present`                                         | `cloudflare.config.ts` preview settings changed                                                                                                                                                            | Treat as a safety stop; restore through a reviewed change on `main`                                                                          |
| `preview vars missing`, `web push enabled`, `vapid value present`                                                                                        | Preview configuration changed a protected value                                                                                                                                                            | Same as above; if a secret was committed, rotate it                                                                                          |
| `config field not allowed (<key>)`, `config value not allowed (<key>)`, `config field missing (<key>)`                                                   | Generated configuration differs from the reviewed allowlist: a new binding or setting, or a toolchain upgrade                                                                                              | Safety stop: inspect the release diff. After an intended upgrade, update the allowlist through a reviewed change on `main`                   |
| `source map reference not allowed`, `source map missing`                                                                                                 | A built script points somewhere other than its own `.map` file                                                                                                                                             | Safety stop: pause the workflow and inspect the release diff                                                                                 |
| `app origin mismatch`                                                                                                                                    | Built `APP_ORIGIN` differs from `PREVIEW_APP_ORIGIN`                                                                                                                                                       | Check the variable and that it did not change during the run                                                                                 |
| `production target in build output`                                                                                                                      | Production address or project is in the preview build                                                                                                                                                      | Stop and pause the workflow; inspect values and the release diff                                                                             |
| `preview project missing from bundles`                                                                                                                   | Build did not receive the preview URL                                                                                                                                                                      | Check the two public Supabase variables                                                                                                      |
| `guarded digest missing`, `build output changed since guard`                                                                                             | Build Output changed between check and deploy (the digest covers every file)                                                                                                                               | Stop and pause; investigate the release diff                                                                                                 |
| `cf exit <n>`, `cf execution failed`                                                                                                                     | Cloudflare refused or deploy failed (`cf deploy --prebuilt`)                                                                                                                                               | Check the Worker exists (A1), token expiry and scope (A4), account ID. Never broaden the token                                               |
| `deploy receipt malformed`, `deploy receipt count invalid`, `deploy receipt mismatch`                                                                    | Deploy result could not be proven. `cf` writes the receipt to a file; when it leaves that file empty, the guard reads the newest deployment of `padel-friend-preview` instead (one active version at 100%) | The Worker may be live: check its **Deployments** before anything else                                                                       |
| `deploy target missing`, `deploy target count invalid`, `deploy target mismatch`                                                                         | The Worker was deployed to an address other than `PREVIEW_APP_ORIGIN`, for example under another account                                                                                                   | The Worker may be live in the account of `PREVIEW_CLOUDFLARE_ACCOUNT_ID`. Check that account, A2 and A5 before retrying                      |
| `deployment lookup failed`, `deployment response malformed`, `request failed`                                                                            | Cloudflare API, the deployment list fallback or the preview URL did not answer properly (or the newest deployment is not this run's single 100% version)                                                   | Check token, account ID, `workers.dev` enabled and provider status; if the Worker may be live, check **Deployments**                         |
| `active version mismatch`                                                                                                                                | Another deployment is active                                                                                                                                                                               | Pause; check **Deployments** for a manual or concurrent change                                                                               |
| `preview app unavailable`                                                                                                                                | `/login` did not return success                                                                                                                                                                            | Check Worker logs and `workers.dev`; a redirect also fails                                                                                   |
| `preview CSP missing`, `preview CSP project mismatch`                                                                                                    | Live app headers do not name only the preview project                                                                                                                                                      | Disable `workers.dev`, pause, revoke preview credentials if misuse is possible, confirm production with section 3E                           |
| `cleanup: operation failed`, `operation failed`, `invalid command`                                                                                       | Unexpected runner or tooling error                                                                                                                                                                         | Check GitHub status and the previous steps; report if it repeats                                                                             |

### Migration messages

| Stage and reason                                                                                                                                    | Likely cause                                                             | What to do                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `preflight: preview ... invalid (<NAME>)`, `preflight: preview project URL mismatch (PREVIEW_SUPABASE_URL)`, `preflight: missing secret: <NAME>`    | The named public value or secret is bad or missing. Nothing was migrated | Fix that entry (section 3C)                                                                     |
| `preflight: CLI version mismatch`, `preflight: CLI execution failed`                                                                                | Installed Supabase CLI is not the pinned 3.7.0                           | Check recent dependency changes on `main`                                                       |
| `workspace: migration filename invalid`, `workspace: duplicate migration version`, `workspace: migration must be regular file`                      | Bad file in `supabase/migrations`                                        | Fix through a reviewed change                                                                   |
| `project: project lookup failed`                                                                                                                    | Token expired, wrong scope or wrong ref                                  | Check B4 and B2                                                                                 |
| `project: project identity mismatch`                                                                                                                | Project paused, unhealthy or not the expected one                        | Restore or wait until healthy; recheck the ref                                                  |
| `link: CLI exit <n>`                                                                                                                                | Token permission or database password rejected                           | Check B4 permissions and B1 password                                                            |
| `link: linked project mismatch`, `link: linked metadata invalid`, `link: linked routing invalid`, `link: malformed CLI result`                      | CLI did not link as expected                                             | Do not retry blindly; check the ref and report                                                  |
| `history: migration history inconsistent`, `history: migration history out of order`                                                                | Preview database has migrations the release lacks, or gaps               | Inspect the history (D4). For disposable data, delete and recreate the preview project (3B, 3C) |
| `dry-run: unexpected migration plan`, `dry-run: unexpected seed plan`, `dry-run: unexpected role plan`                                              | CLI plan differs from pending files                                      | Nothing applied; inspect history and report                                                     |
| `verify-manifest: copied migration manifest mismatch`, `verify-manifest: deployment config changed`, `verify-manifest: unexpected deployment input` | Working files changed before apply                                       | Stop and investigate the run                                                                    |
| `apply: CLI exit <n>`, `apply: unexpected migration plan`                                                                                           | A migration failed; earlier ones may remain applied                      | Pause, inspect the history, fix forward with a new migration or recreate the preview project    |
| `post-check: unexpected migration plan`, `post-check: post-apply history inconsistent`                                                              | Database does not show every migration applied                           | Same as above                                                                                   |
| `cleanup: operation failed`, `<stage>: operation failed`                                                                                            | Runner or network error                                                  | Inspect history before any retry                                                                |

`<stage>: malformed CLI result` and `<stage>: CLI exit <n>` can appear at other stages: treat them like the row for that stage, and check the history whenever the stage is `apply` or later.

### Sign-in and mail problems

| Symptom                                   | What to check                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| Redirect lands on the wrong page or fails | Site URL and exact redirect URL (B5)                                                |
| No email arrives                          | Team-member restriction, SMTP settings, rate limits, spam folder (B9)               |
| Google error before returning to the app  | JavaScript origin, redirect URI, test users (B11–B13)                               |
| Every sign-in rejected                    | CAPTCHA must be off (B7); user exists and is confirmed (B8)                         |
| Adding a player fails                     | Service-role key belongs to the preview project; invite template and mail (B3, B10) |

## 8. Cleanup and teardown

Collect any evidence you still need first. Deleting the project and Worker is irreversible; read the name or ref before each deletion.

| Order | Action                                                                                                     | Verify                                                              |
| ----- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1     | Cancel in-flight runs and disable the **Preview** workflow (section 6)                                     | `gh workflow list --all` shows it disabled                          |
| 2     | Disable `workers.dev` for `padel-friend-preview`                                                           | The preview URL no longer serves the app                            |
| 3     | Delete the Cloudflare account API token and the Supabase access token                                      | Neither is listed                                                   |
| 4     | Delete the Worker `padel-friend-preview` only (Worker → **Settings**, delete option)                       | It is gone; `padel-friend` is still listed and serving              |
| 5     | Delete the preview Google OAuth client                                                                     | Only production clients remain                                      |
| 6     | Revoke the preview SMTP credentials at the mail provider                                                   | Credential is not listed                                            |
| 7     | Delete the preview Supabase project (**Project Settings** → **General** → delete); confirm `<preview-ref>` | Project list no longer shows it; production is healthy              |
| 8     | Delete the GitHub `preview` environment. Keep the workflow disabled, or a run could recreate it            | **Environments** lists `production`, not `preview`                  |
| 9     | Check Cloudflare, Supabase and mail billing pages, now and after the next invoice                          | No preview resource is billed; cancel paid plans you no longer need |

## 9. Sanitized evidence checklist

Never include secret values, tokens, authorization headers, session or invite links, personal email addresses, raw logs or production data.

- [ ] Preview run URL, release PR number, release SHA and date
- [ ] Worker name `padel-friend-preview`, active version ID, Build Output sha256
- [ ] Preview project ref (different from production)
- [ ] Migration outcome: applied and total counts, or `no-op`
- [ ] Production Worker version before and after
- [ ] Production migration count and maximum version before and after
- [ ] Cloudflare token scope by permission name (Specified Workers, Editor) and expiry
- [ ] Supabase token permission names, project scope and expiry
- [ ] Environment policy: `main` only, reviewers, administrator bypass
- [ ] Signups disabled, tester count, sign-in, reset and Google results as pass or fail
- [ ] No route, custom domain or cron trigger on the preview Worker
