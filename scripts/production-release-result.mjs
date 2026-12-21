import { pathToFileURL } from 'node:url';

// Writes the preflight outcome into the release body. Runs in a job without Supabase secrets.
// No line it writes may start with `Approved-pending:`: the deploy parser reads that line.
const START = '<!-- release-preflight-result:start -->';
const END = '<!-- release-preflight-result:end -->';
const NOTICE_MARKER = '<!-- release-preflight-notice -->';
// Same shape and length limit as production-release-guard.mjs; no shell or Markdown metacharacters.
const TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
// scripts/record-approved-pending.sh accepts plain tags only.
const PLAIN_TAG = /^v\d+\.\d+\.\d+$/;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const FILE = /^\d{14}_[a-z0-9][a-z0-9_-]*\.sql$/;
const NOTICE_ATTEMPTS = 30;
const NOTICE_DELAY_MS = 10_000;
const WRITE_ATTEMPTS = 3;

// Pending file names, `[]` for `none`, or null when the job output cannot be trusted.
function pendingFiles(pending) {
  if (pending === 'none') return [];
  const files = String(pending ?? '').split(',');
  if (!files.every((file) => FILE.test(file)) || new Set(files).size !== files.length) return null;
  return files.sort();
}

export function buildResultBlock({ status, pending, result, tag, repository, runId }) {
  if (
    !TAG.test(tag ?? '') ||
    tag.length > 128 ||
    !REPOSITORY.test(repository ?? '') ||
    !/^\d{1,20}$/.test(runId ?? '')
  )
    throw new Error('release result: context invalid');
  const repo = 'https://github.com/' + repository;
  const run = 'Preflight run: ' + repo + '/actions/runs/' + runId;
  const wrap = (lines) => [START, '### Release preflight result', '', ...lines, END].join('\n');
  const files = status === 'fresh' && result === 'success' ? pendingFiles(pending) : null;

  if (!files)
    return wrap([
      status === 'stale'
        ? '**Stale:** the tag commit is not the current `main` tip. The deploy guard rejects this release.'
        : '**Failed:** the preflight did not produce a usable result.',
      '',
      '**Do not record a marker or approve this release.**',
      '',
      run
    ]);

  const versions = files.map((file) => file.slice(0, 14)).join(',') || 'none';
  const review = files.length
    ? [
        '**Migrations to review: ' + files.length + '**',
        '',
        ...files.map(
          (file) =>
            '- [' + file + '](' + repo + '/blob/' + tag + '/supabase/migrations/' + file + ')'
        ),
        '',
        'View the full SQL locally:',
        '',
        '```sh',
        'git fetch origin tag ' + tag,
        ...files.map((file) => 'git show ' + tag + ':supabase/migrations/' + file),
        '```'
      ]
    : ['**No pending migrations** (no-op release; it still needs the marker and the approval).'];
  const record = PLAIN_TAG.test(tag)
    ? [
        '```sh',
        'scripts/record-approved-pending.sh ' + tag + ' ' + versions,
        '```',
        '',
        'Or dispatch the **Record approved pending** workflow from `main` with `tag` `' +
          tag +
          '` and `value` `' +
          versions +
          '`.'
      ]
    : [
        'No record command for this tag (the script accepts plain `vX.Y.Z` only). Record it by hand:',
        'add exactly one line `Approved-pending: ' +
          versions +
          '` to this release body, or use the',
        'OpenCode command `/release-preflight ' + tag + '`.'
      ];
  return wrap([
    ...review,
    '',
    'Review against the [runbook §2 checklist](' +
      repo +
      '/blob/' +
      tag +
      '/docs/production-release-runbook.md), then record the marker:',
    '',
    ...record,
    '',
    run
  ]);
}

// Replaces this module's own block (or appends it). Everything else is kept as it is, including a
// marker line someone typed inside the old block. A start line without its end line is left alone.
export function buildResultBody(body, block) {
  const base = typeof body === 'string' ? body : '';
  const lines = base.split('\n');
  const at = lines.map((line) => line.trim());
  const end = at.indexOf(END);
  const start = end === -1 ? -1 : at.lastIndexOf(START, end);
  let next;
  if (start === -1) {
    next = base + (base.trim().length === 0 ? '' : '\n\n') + block + '\n';
  } else {
    const eol = lines[end].endsWith('\r') ? '\r' : '';
    const markers = lines.slice(start, end).filter((line) => line.startsWith('Approved-pending:'));
    const replacement = [...block.split('\n').map((line) => line + eol), ...markers];
    next = [...lines.slice(0, start), ...replacement, ...lines.slice(end + 1)].join('\n');
  }
  const normalize = (text) => text.replaceAll('\r\n', '\n');
  const changed = normalize(next) !== normalize(base);
  return { body: changed ? next : base, changed };
}

export async function publishResult({ env, fetch, sleep, out }) {
  const block = buildResultBlock({
    status: env.PREFLIGHT_STATUS,
    pending: env.PREFLIGHT_PENDING,
    result: env.PREFLIGHT_RESULT,
    tag: env.RELEASE_TAG,
    repository: env.GITHUB_REPOSITORY,
    runId: env.GITHUB_RUN_ID
  });
  if (!env.GITHUB_TOKEN) throw new Error('release result: GITHUB_TOKEN missing');
  const releases = 'https://api.github.com/repos/' + env.GITHUB_REPOSITORY + '/releases/';
  const request = async (url, options) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + env.GITHUB_TOKEN,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok)
      throw new Error(
        'release result: ' +
          (options?.method === 'PATCH' ? 'body update' : 'release lookup') +
          ' failed (' +
          response.status +
          ')'
      );
    return response.json();
  };
  const read = () => request(releases + 'tags/' + encodeURIComponent(env.RELEASE_TAG));

  let release = await read();
  // On publication, release.yml appends its notice to the same body. The API has no conditional
  // write, so wait for that single write before making ours.
  if (env.GITHUB_EVENT_NAME === 'release')
    for (
      let attempt = 0;
      attempt < NOTICE_ATTEMPTS && !String(release.body).includes(NOTICE_MARKER);
      attempt += 1
    ) {
      await sleep(NOTICE_DELAY_MS);
      release = await read();
    }

  for (let attempt = 0; ; attempt += 1) {
    const { body, changed } = buildResultBody(release.body, block);
    if (!changed) break;
    if (attempt === WRITE_ATTEMPTS) throw new Error('release result: body update did not persist');
    await request(releases + release.id, { method: 'PATCH', body: JSON.stringify({ body }) });
    release = await read();
  }
  out.write('release result: written to ' + env.RELEASE_TAG + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await publishResult({
      env: process.env,
      fetch: globalThis.fetch,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      out: process.stdout
    });
  } catch (error) {
    process.stdout.write(
      (error instanceof Error && error.message.startsWith('release result: ')
        ? error.message
        : 'release result: failed') + '\n'
    );
    process.exitCode = 1;
  }
}
