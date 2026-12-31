# PR preview environment

Comment `/deploy-preview` on a pull request to deploy its head to `https://padel-friend-preview.<account-subdomain>.workers.dev`. One preview, shared by all PRs, on its own Cloudflare Worker and its own Supabase project. Every deploy **wipes the preview database** and fills it with sample data.

Do the steps below once, in order. Never paste a secret or a tester address into a file, issue or chat.

## 1. Cloudflare

1. **Create the empty Worker.** [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **Create application** → the Hello World template → name it exactly `padel-friend-preview` → **Deploy**.
   Verify: the list shows `padel-friend-preview` next to `padel-friend`.
2. **Note the URL.** It is `https://padel-friend-preview.<account-subdomain>.workers.dev`; the subdomain is shown on the same page. This is `PREVIEW_APP_ORIGIN` (no path, no trailing slash).
3. **Create the token.** [Account API Tokens](https://dash.cloudflare.com/?to=/:account/api-tokens) → **Create Token** → scope **Specified Workers** → `padel-friend-preview` only → role **Editor**, with an expiry. This is `PREVIEW_CLOUDFLARE_API_TOKEN`.
   Verify: the summary lists one Worker, `padel-friend-preview`, and no zone or account grants. Never widen it ([Workers roles](https://developers.cloudflare.com/workers/authorization/workers/)).
4. **Copy the account ID** (dashboard search, Cmd/Ctrl + K → **Copy account ID**): `PREVIEW_CLOUDFLARE_ACCOUNT_ID`, 32 characters.

## 2. Supabase

1. [New project](https://supabase.com/dashboard), Free plan, empty (not a copy or branch of production). Generate a unique database password: `PREVIEW_SUPABASE_DB_PASSWORD`.
   Verify: status is healthy.
2. **Project Settings → General**: project ID is `PREVIEW_SUPABASE_PROJECT_REF`; `PREVIEW_SUPABASE_URL` is `https://<ref>.supabase.co`.
   Verify: the ref is **not** the production one.
3. **Project Settings → API Keys**: the publishable key (`sb_publishable_…`) is `PREVIEW_SUPABASE_PUBLISHABLE_KEY`, a secret key is `PREVIEW_SUPABASE_SERVICE_ROLE_KEY`.
4. [Access tokens](https://supabase.com/dashboard/account/tokens): a token scoped to **this project only**, with an expiry, and **Read only** on **Project settings**, **API keys**, **API key secrets** and **Connection pooling** ([permissions](https://supabase.com/docs/guides/platform/personal-access-tokens)). This is `PREVIEW_SUPABASE_ACCESS_TOKEN`.
   Verify: the list shows one project and no **Legacy** badge.
5. **Authentication → URL Configuration**: **Site URL** = `PREVIEW_APP_ORIGIN`; one **Redirect URL**, `<PREVIEW_APP_ORIGIN>/auth/callback`.
6. **Authentication → Sign In / Providers**: **Allow new users to sign up** off, **Allow anonymous sign-ins** off. **Email** on, **Confirm email** on, minimum password length 10 with lower case, upper case, digit and symbol.
7. **Authentication → Attack Protection**: CAPTCHA **off**. The preview has no Turnstile key, so CAPTCHA blocks every sign-in.
8. Optional, to test invitation emails: **Authentication → Emails → Templates → Invite user**, subject `{{ .Data.padel_invite_subject }}`, body from [invite.html](../supabase/templates/invite.html).

Do not add users, tables or buckets by hand: the next deploy removes them.

## 3. Google sign-in

1. In a Google Cloud project separate from production, open [Google Auth Platform](https://console.cloud.google.com/auth/overview): **Audience** External, in Testing, with your testers as test users; scopes `openid`, email, profile.
2. **Clients → Create client → Web application**:
   - Authorized JavaScript origin: `PREVIEW_APP_ORIGIN`
   - Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`
3. Supabase → **Authentication → Sign In / Providers → Google**: paste the client ID and secret, enable.
   Verify: the callback URL Supabase shows equals the redirect URI above.

Signups are off, so a Google account signs in only if its address is in `PREVIEW_TESTER_EMAILS`. Those accounts start without a profile and go through onboarding.

## 4. GitHub

1. Repository **Settings → Environments** → `preview` (create it if missing). **Deployment branches and tags** → **Selected branches and tags** → only branch `main`. No required reviewers (they would be asked twice per deploy).
2. Add these to that environment, and nowhere else:

<!-- preview-github-inputs:start -->

| Name                                | Kind     | Value                                                                                        |
| ----------------------------------- | -------- | -------------------------------------------------------------------------------------------- |
| `PREVIEW_APP_ORIGIN`                | variable | step 1.2                                                                                     |
| `PREVIEW_SUPABASE_PROJECT_REF`      | variable | step 2.2                                                                                     |
| `PREVIEW_SUPABASE_URL`              | variable | step 2.2                                                                                     |
| `PREVIEW_SUPABASE_PUBLISHABLE_KEY`  | variable | step 2.3                                                                                     |
| `PREVIEW_SUPABASE_ACCESS_TOKEN`     | secret   | step 2.4                                                                                     |
| `PREVIEW_SUPABASE_DB_PASSWORD`      | secret   | step 2.1                                                                                     |
| `PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | secret   | step 2.3                                                                                     |
| `PREVIEW_CLOUDFLARE_ACCOUNT_ID`     | secret   | step 1.4                                                                                     |
| `PREVIEW_CLOUDFLARE_API_TOKEN`      | secret   | step 1.3                                                                                     |
| `PREVIEW_TEST_USER_PASSWORD`        | secret   | invent one: 10+ characters with lower case, upper case, digit and symbol                     |
| `PREVIEW_TESTER_EMAILS`             | secret   | optional, comma separated (not the `preview.playerN@example.com` addresses used for samples) |

<!-- preview-github-inputs:end -->

Verify names only:

```sh
gh variable list --env preview
gh secret list --env preview
```

3. After this change is on `main`, enable the workflow (it is disabled): `gh workflow enable preview.yml`, or **Actions → Preview → Enable workflow**.
   Verify: `gh workflow list --all` shows **Preview** as active.

If you created a Cloudflare token or an environment entry for the former release preview, delete it.

## 5. First deploy

1. Comment exactly `/deploy-preview` on an open PR. The bot reacts with 👀.
2. Wait for the comment with the URL and commit SHA.
3. Sign in as `preview.player1@example.com` (community admin) … `preview.player4@example.com` with `PREVIEW_TEST_USER_PASSWORD`. Verify: the **Preview Padel Club** community and two upcoming matches.
4. Sign in with Google using a tester address.
5. Deploy a second PR. Verify: the first PR gets a comment saying it was replaced.

## Using it

- Only users with write access, only branches of this repository (no forks). Nothing deploys automatically, release PRs included: comment on them too.
- The comment deploys the head at that moment. Push again, comment again.
- The newest comment wins, across all PRs. Deploys queue one at a time; a running one finishes, and a queued one stops if a newer accepted `/deploy-preview` exists, even if that newer one later fails (comment again).
- All data, users and uploads are removed on every deploy.
- The PR's SQL migrations and [sample seed](../supabase/preview-seed.sql) run on the preview database; its code runs on the preview Worker with the preview service key. Read a PR before deploying it.
- No Web Push, cron triggers, Turnstile or custom domain. Sample matches have no photo.
- Sign-ups are off, so the sign-up confirmation flow cannot be tested here.
- Emails (password reset, invitations) use the built-in Supabase mail: only organization team members receive them, at a low rate.
- A Free project pauses after about a week without use: **Restore project** in the dashboard, wait until healthy, comment again.

## Feature verification

`/verify-feature <Linear ID>` runs a feature's scenarios on the local test stack, then on the preview. For the preview half, the owner creates this file once, in the repository root:

1. Create `.env.operator.verify.local` (git-ignored), then `chmod 600 .env.operator.verify.local`: the command refuses a file that group or others can read.
2. Add these eight lines, as `NAME='value'`:

   | Name                                | Value                                                                                                  |
   | ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
   | `PREVIEW_APP_ORIGIN`                | step 1.2; must equal the GitHub variable                                                               |
   | `PREVIEW_SUPABASE_PROJECT_REF`      | step 2.2; must equal the GitHub variable                                                               |
   | `PREVIEW_SUPABASE_URL`              | step 2.2; must equal the GitHub variable                                                               |
   | `PREVIEW_SUPABASE_PUBLISHABLE_KEY`  | step 2.3                                                                                               |
   | `PREVIEW_SUPABASE_SERVICE_ROLE_KEY` | step 2.3                                                                                               |
   | `PREVIEW_SUPABASE_DB_PASSWORD`      | step 2.1                                                                                               |
   | `PREVIEW_TEST_USER_PASSWORD`        | the same value as the GitHub secret: the sample accounts use it                                        |
   | `PREVIEW_SUPABASE_POOLER_HOST`      | Supabase dashboard → **Connect** → **Session pooler**: the host only, ending in `.pooler.supabase.com` |

3. Sign in to the GitHub CLI (`gh auth status`): the command compares the target with the `preview` environment and reads the deploy state.

GitHub does not show a secret again: copy the values from where you keep them, or rotate them in Supabase and update GitHub too. Never paste the file or a value into a chat, issue or report.

`sample account sign-in failed` means `PREVIEW_TEST_USER_PASSWORD` differs from the GitHub secret the deploy used, or the publishable key is wrong. The command stops before writing anything: fix the file and run it again. After changing the GitHub secret, deploy again.

The command writes only to the project that matches the GitHub `preview` variables, never to production. Recordings, traces (which can hold sessions) and the report stay git-ignored under `verify/<ID>/`; the scenarios, seed and accounts there are committed, so a feature can be verified again. Every preview run needs its own `/deploy-preview` first.

To view a run, `/verify-report <ID>` (or `pnpm verify:feature report <ID>`) serves the report, videos, screenshots and traces until you stop it, and needs no credentials. It listens on the **local network** and prints both URLs; `--local` restricts it to this machine, `--port=<n>` fixes the port. Each start has a new secret path, but the connection is plain HTTP and traces hold the test password and sessions: use `--local` on a network you do not trust. The trace viewer needs the `127.0.0.1` URL; on a network URL, download the trace.

## Troubleshooting

An action on the preview answers "unavailable": find the cause in the Worker logs, see [Fallback lines](security/release-integrity.md#fallback-lines-why-an-action-answered-unavailable). The rest of this section is about failed deploys.

The failure comment carries the reason and links the run. The run log shows only that line, never the CLI or SQL output (it could hold private values). For a migration or seed failure, reproduce it locally: `pnpm db:reset` on the PR branch, and `pnpm test:integration test/preview-seed.integration.test.ts` for the seed. If the comment says the database was already reset, the live preview may be broken: fix the cause and deploy again.

| Reason                                                                               | Fix                                                                             |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Build failed, or `check: …`, on an old branch                                        | Merge `main` into the branch                                                    |
| `preflight: missing secret: …`, `… invalid (…)`                                      | Fix the named entry (section 4)                                                 |
| `order: GitHub request failed: …`                                                    | Comment again                                                                   |
| `database project: preview project is paused`                                        | Restore the project                                                             |
| `database project: project lookup failed`                                            | Token expired or wrong scope (2.4), or wrong ref                                |
| `database link: CLI exit …`                                                          | Token permissions (2.4) or database password (2.1)                              |
| `database probe: CLI exit …, SQLSTATE 28P01`                                         | Wrong database password (2.1). Nothing was changed                              |
| `database probe: bucket listing failed`                                              | Wrong or revoked service key (2.3). Nothing was changed                         |
| `database probe: CLI exit …` (other than 28P01)                                      | Token permissions (2.4) or project health. Nothing was changed                  |
| `database reset: CLI exit …`                                                         | Wiping failed, before any PR SQL ran: token permissions (2.4) or project health |
| `database storage: bucket listing failed`, `database storage: bucket removal failed` | The key already passed the probe: a Storage error. Deploy again                 |
| `database migrate: …, migration <file>, SQLSTATE …`                                  | That migration of the PR fails: fix it in the PR                                |
| `database users: user creation failed`                                               | Test password against the policy (2.6)                                          |
| `database seed: …`                                                                   | The PR's schema change broke `supabase/preview-seed.sql`: update it in the PR   |
| `deploy: cf exit …`                                                                  | Token (1.3, expiry), account ID, and that the Worker exists (1.1)               |
| `verify: preview app unavailable`                                                    | Worker → **Settings → Domains & Routes**: `workers.dev` on; check Worker logs   |
| `verify: preview CSP project mismatch`                                               | The three Supabase variables must name the same project                         |

To stop everything: `gh workflow disable preview.yml`, then revoke the two tokens.

## Not yet proven against real accounts

Check these on the first deploy:

- `cf deploy` with a per-Worker **Editor** token. If it is refused, report it; do not widen the token.
- The four Read only token permissions are enough for `supabase link`. If `database probe` or `database reset` is refused for permissions, add **Database** (Read and write) to the token.
- Database reset and push may also need a `projects_read`-type permission (dashboard: **Projects (account-wide)**, Read only) alongside **Database**.
- The `queue: max` deploy queue and the newer-request check (its job token has read access only).
- The remote database reset may drop and recreate the `pg_cron` extension and clear the `auth` tables on a hosted project as it does locally.
