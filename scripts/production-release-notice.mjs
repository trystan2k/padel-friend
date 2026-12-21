import { pathToFileURL } from 'node:url';

// Marker comment used for idempotency; never rendered.
const NOTICE_MARKER = '<!-- release-preflight-notice -->';

// scripts/record-approved-pending.sh accepts plain tags only.
const PLAIN_TAG = /^v\d+\.\d+\.\d+$/;

// Reviewer notice appended to freshly created releases. It must never contain a line starting
// with `Approved-pending:` — scripts/production-migrations.mjs parses that line out of the body,
// and an extra occurrence would fail the approval stage as ambiguous.
function noticeBlock(tag, { runUrl, runId }) {
  const command = (...lines) => ['> ```sh', ...lines.map((line) => '> ' + line), '> ```'];
  return [
    NOTICE_MARKER,
    '> [!WARNING]',
    '> **Production approver: do these steps before approving this release.** Approving without',
    '> the marker fails the deploy closed at the `approval` stage.',
    '>',
    '> 1. Wait for the **Release preflight result** block below (a few minutes). If it reports',
    '>    stale or failed, stop.',
    '> 2. Update your checkout:',
    ...command('git switch main && git pull'),
    '> 3. Read the full SQL of every pending file listed in the result block.',
    ...(PLAIN_TAG.test(tag)
      ? [
          '> 4. Record the reviewed set: approve the waiting **Record marker ' + tag + '** job in',
          '>    the Release preflight run, or run the command from the result block locally:',
          ...command('scripts/record-approved-pending.sh ' + tag + ' <value from the result block>')
        ]
      : [
          '> 4. Record the reviewed set by hand in this release body, as the result block describes',
          '>    (the record script accepts plain `vX.Y.Z` tags only).'
        ]),
    '> 5. Verify that exactly one marker line is recorded:',
    ...command('gh release view ' + tag + " --json body --jq .body | grep '^Approved-pending:'"),
    '> 6. Grant the `production` approval in the deploy run: ' + runUrl,
    '> 7. Only if the deploy job already failed, re-run that job alone, then approve again:',
    ...command('gh run rerun ' + runId + ' --failed'),
    '>',
    '> Fallback: the OpenCode command `/release-preflight ' + tag + '` (runbook',
    '> `docs/production-release-runbook.md` §2 and §5).'
  ].join('\n');
}

// Pure body transform: returns the body with exactly one notice block appended.
export function buildNoticeBody(body, tag, deploy = {}) {
  const base = typeof body === 'string' ? body : '';
  if (base.includes(NOTICE_MARKER)) return { body: base, changed: false };
  const separator = base.trim().length === 0 ? '' : '\n\n';
  const target = { runUrl: 'the Release workflow run', runId: '<run-id>', ...deploy };
  return { body: base + separator + noticeBlock(tag, target) + '\n', changed: true };
}

// The notice runs inside the Release workflow run that holds the deploy job.
function deployRun(env) {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: runId } = env;
  if (!/^https:\/\/[\w.-]+$/.test(server ?? '') || !/^\d{1,20}$/.test(runId ?? '')) return {};
  return { runUrl: server + '/' + repository + '/actions/runs/' + runId, runId };
}

// Summary block for the GitHub Actions run page.
export function buildNoticeSummary(tag) {
  return [
    '## Release reviewer checklist',
    '',
    'Release `' + tag + '` was created. Before approving the `production` environment:',
    '',
    '1. Wait for the **Release preflight result** block in the release body; stop if it reports',
    '   stale or failed.',
    '2. Read the full SQL of every pending file it lists.',
    ...(PLAIN_TAG.test(tag)
      ? [
          '3. Record the set: approve the **Record marker ' +
            tag +
            '** job in the Release preflight run, or from an',
          '   up-to-date `main` run `scripts/record-approved-pending.sh ' +
            tag +
            ' <value from the result block>`.'
        ]
      : ['3. Record the set by hand in the release body, as the result block describes.']),
    '4. Verify exactly one marker line, then grant the `production` approval in this run.',
    '5. Only if the deploy job already failed: re-run that job alone and grant a **fresh** approval.',
    '',
    'Fallback: the OpenCode command `/release-preflight ' + tag + '`.',
    'Checklist: `docs/production-release-runbook.md` §2.'
  ].join('\n');
}

export async function postNotice({ env, fetch, out, summary }) {
  const tag = env.RELEASE_TAG;
  if (!tag) throw new Error('release notice: RELEASE_TAG missing');
  const repository = env.GITHUB_REPOSITORY;
  if (!repository) throw new Error('release notice: GITHUB_REPOSITORY missing');
  const token = env.GITHUB_TOKEN;
  if (!token) throw new Error('release notice: GITHUB_TOKEN missing');

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
  const request = (path, options) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    return fetch('https://api.github.com' + path, {
      ...options,
      headers,
      signal: controller.signal
    }).finally(() => clearTimeout(timer));
  };

  const response = await request(
    '/repos/' + repository + '/releases/tags/' + encodeURIComponent(tag)
  );
  if (!response.ok)
    throw new Error('release notice: release lookup failed (' + response.status + ')');
  const release = await response.json();
  const { body, changed } = buildNoticeBody(release.body, tag, deployRun(env));
  if (!changed) {
    out.write('release notice: already present; body unchanged\n');
  } else {
    const patch = await request('/repos/' + repository + '/releases/' + release.id, {
      method: 'PATCH',
      body: JSON.stringify({ body })
    });
    if (!patch.ok) throw new Error('release notice: body update failed (' + patch.status + ')');
    out.write('release notice: appended to ' + tag + '\n');
  }
  if (summary) summary.write(buildNoticeSummary(tag) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.stdout;
  const summary = process.env.GITHUB_STEP_SUMMARY
    ? (await import('node:fs')).createWriteStream(process.env.GITHUB_STEP_SUMMARY)
    : null;
  try {
    await postNotice({ env: process.env, fetch: globalThis.fetch, out, summary });
  } catch (error) {
    out.write((error && error.message ? error.message : 'release notice failed') + '\n');
    process.exitCode = 1;
  } finally {
    if (summary) summary.end();
  }
}
