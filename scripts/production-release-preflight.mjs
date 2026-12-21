import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeFS, runPreflightInspection } from './production-migrations.mjs';
import { GuardError, resolveRelease } from './production-release-guard.mjs';

const TAG = '(v\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?)';
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const FILE = '\\d{14}_[a-z0-9][a-z0-9_-]*\\.sql';
const REPO_PATH = '[\\w.-]+/[\\w.-]+';

/** Only fixed text escapes this module; never attach command errors, CLI output or secrets. */
class PreflightError extends Error {}

// Reasons the shared inspection and ref helpers can produce. Anything else collapses to a generic one.
const REASONS = new Set([
  'required credential missing',
  'CLI version mismatch',
  'source directory invalid',
  'migration directory invalid',
  'migration filename invalid',
  'duplicate migration version',
  'deprecated init migration unsupported',
  'migration must be regular file',
  'copied migration manifest mismatch',
  'workspace path invalid',
  'project lookup failed',
  'project identity mismatch',
  'linked project mismatch',
  'linked metadata invalid',
  'linked routing invalid',
  'target mismatch',
  'migration history inconsistent',
  'migration history out of order',
  'unexpected migration plan',
  'unexpected seed plan',
  'unexpected role plan',
  'malformed CLI result',
  'CLI execution failed',
  'operation failed'
]);
const STAGES = ['preflight', 'workspace', 'project', 'link', 'history', 'dry-run'];
const REF_REASONS = new Set([
  'invalid release tag',
  'invalid release SHA',
  'ref lookup failed',
  'invalid ref response',
  'invalid remote ref response',
  'release tag inaccessible',
  'checkout identity mismatch',
  'remote main inaccessible'
]);

/** Stage-prefixed fixed reason, or a generic one when the error is not on the allowlist. */
function reasonOf(error) {
  if (error instanceof GuardError)
    return 'refs: ' + (REF_REASONS.has(error.message) ? error.message : 'operation failed');
  const match = /^([a-z-]+): (.+)$/.exec(error instanceof Error ? error.message : '');
  if (match && STAGES.includes(match[1])) {
    const reason = match[2];
    if (REASONS.has(reason) || /^CLI exit (?:\d{1,3}|unavailable)$/.test(reason))
      return match[1] === 'preflight' ? reason : match[1] + ': ' + reason;
  }
  if (error instanceof Error && error.message === 'cleanup: operation failed')
    return 'cleanup: operation failed';
  return 'operation failed';
}

const FIXED = new Set([
  '## Production release preflight',
  '## Production release preflight failed',
  '### Pending migration files',
  '### Proposed marker',
  '### Record command (after reviewing the SQL)',
  '### Deploy reference',
  '### Next steps (human)',
  'No pending migrations: this is a no-op release (it still needs the production approval).',
  '```',
  'Stale: the tag commit is not the current main tip. The deploy guard rejects this release.',
  'Release the latest main through the normal Release Please flow; there is no override.',
  '1. Review the full SQL of every pending file linked above, plus the compatibility checklist.',
  '2. After reading the SQL, approve the waiting Record marker job in this workflow run (or run the command above locally) to record exactly this one line.',
  '2. No automatic marker for this tag (the script accepts plain vX.Y.Z only): record exactly this one line by hand before approving.',
  '3. Grant a fresh `production` environment approval; this workflow never approves a deployment or applies SQL.',
  'This report is advisory: production history can change, and the deploy job re-derives and enforces the pending set.'
]);

const ALLOWED = [
  /^$/,
  /^Verdict: (?:FRESH|STALE|FAILED)$/,
  new RegExp('^Tag: ' + TAG + '$'),
  /^Release SHA: [a-f0-9]{40}$/,
  /^Supabase CLI: 3\.7\.0$/,
  /^Applied migrations: \d+ of \d+$/,
  /^Pending migrations: \d+$/,
  new RegExp(
    '^- (' +
      FILE +
      '): https://github\\.com/' +
      REPO_PATH +
      '/blob/[a-f0-9]{40}/supabase/migrations/' +
      FILE +
      '$'
  ),
  /^Approved-pending: (?:none|\d{14}(?:,\d{14})*)$/,
  /^scripts\/record-approved-pending\.sh v\d+\.\d+\.\d+ (?:none|\d{14}(?:,\d{14})*)$/,
  new RegExp('^Deploy job: Production ' + TAG + ' @ [a-f0-9]{40}$'),
  new RegExp(
    '^Deploy workflow: https://github\\.com/' + REPO_PATH + '/actions/workflows/release\\.yml$'
  ),
  new RegExp('^Preflight run: https://github\\.com/' + REPO_PATH + '/actions/runs/\\d{1,20}$')
];

const KNOWN_REASONS = new Set([
  ...REASONS,
  ...REF_REASONS,
  'stale release: main advanced',
  'release context invalid',
  'cleanup: operation failed'
]);

// A reason is a known fixed sentence, optionally behind one known stage prefix.
function isFixedReason(value) {
  const stage = /^(?:refs|workspace|project|link|history|dry-run): /.exec(value);
  const reason = stage ? value.slice(stage[0].length) : value;
  return KNOWN_REASONS.has(reason) || /^CLI exit (?:\d{1,3}|unavailable)$/.test(reason);
}

/**
 * Allowlist output filter: every report line must be a fixed sentence or match a strict field
 * pattern. Anything else is dropped, so unexpected content can never reach logs or summaries.
 */
export function sanitizeReport(text) {
  return String(text)
    .split('\n')
    .filter(
      (line) =>
        FIXED.has(line) ||
        ALLOWED.some((pattern) => pattern.test(line)) ||
        (line.startsWith('Reason: ') && isFixedReason(line.slice('Reason: '.length)))
    )
    .join('\n');
}

function references(env, repository, sha, tag) {
  const base = 'https://github.com/' + repository;
  const lines = [
    '### Deploy reference',
    'Deploy job: Production ' + tag + ' @ ' + sha,
    'Deploy workflow: ' + base + '/actions/workflows/release.yml'
  ];
  if (/^\d{1,20}$/.test(env.GITHUB_RUN_ID ?? ''))
    lines.push('Preflight run: ' + base + '/actions/runs/' + env.GITHUB_RUN_ID);
  return lines;
}

function failure(reason, tag, env) {
  const lines = ['## Production release preflight failed', '', 'Verdict: FAILED'];
  if (tag) lines.push('Tag: ' + tag);
  lines.push('Reason: ' + reason);
  if (/^\d{1,20}$/.test(env.GITHUB_RUN_ID ?? '') && REPOSITORY.test(env.GITHUB_REPOSITORY ?? ''))
    lines.push(
      '',
      'Preflight run: https://github.com/' +
        env.GITHUB_REPOSITORY +
        '/actions/runs/' +
        env.GITHUB_RUN_ID
    );
  return {
    ok: false,
    status: 'failed',
    pending: '',
    value: '',
    line: 'preflight: ' + reason,
    markdown: sanitizeReport(lines.join('\n'))
  };
}

/**
 * Builds the sanitized report. All external boundaries are injected. Order is fixed: tag and refs
 * first, stale stops before any Supabase call, then the shared read-only inspection.
 */
export async function buildPreflightReport(options) {
  const { env, git } = options;
  const tag = new RegExp('^' + TAG + '$').test(env.RELEASE_TAG ?? '') ? env.RELEASE_TAG : undefined;
  const repository = env.GITHUB_REPOSITORY;
  if (!tag || !REPOSITORY.test(repository ?? ''))
    return failure('release context invalid', tag, env);
  let release;
  try {
    release = resolveRelease(tag, git);
  } catch (error) {
    return failure(reasonOf(error), tag, env);
  }
  if (!release.fresh) {
    const lines = [
      '## Production release preflight',
      '',
      'Verdict: STALE',
      'Tag: ' + tag,
      'Release SHA: ' + release.sha,
      '',
      'Stale: the tag commit is not the current main tip. The deploy guard rejects this release.',
      'Release the latest main through the normal Release Please flow; there is no override.',
      '',
      ...references(env, repository, release.sha, tag)
    ];
    return {
      ok: false,
      status: 'stale',
      pending: '',
      value: '',
      line: 'preflight: refs: stale release: main advanced',
      markdown: sanitizeReport(lines.join('\n'))
    };
  }
  let inspection;
  try {
    inspection = await runPreflightInspection({
      env,
      checkout: options.checkout,
      runnerTemp: options.runnerTemp,
      fs: options.fs,
      exec: options.exec,
      fetch: options.fetch
    });
  } catch (error) {
    return failure(reasonOf(error), tag, env);
  }
  const versions = inspection.pending.map((file) => file.version).sort();
  const value = versions.join(',') || 'none';
  const recordable = /^v\d+\.\d+\.\d+$/.test(tag);
  const base =
    'https://github.com/' + repository + '/blob/' + release.sha + '/supabase/migrations/';
  const lines = [
    '## Production release preflight',
    '',
    'Verdict: FRESH',
    'Tag: ' + tag,
    'Release SHA: ' + release.sha,
    'Supabase CLI: 3.7.0',
    'Applied migrations: ' + inspection.applied + ' of ' + inspection.total,
    'Pending migrations: ' + inspection.pending.length,
    '',
    '### Pending migration files',
    ...(inspection.pending.length === 0
      ? ['No pending migrations: this is a no-op release (it still needs the production approval).']
      : inspection.pending.map((file) => '- ' + file.name + ': ' + base + file.name)),
    '',
    '### Proposed marker',
    '```',
    'Approved-pending: ' + value,
    '```',
    '',
    // The record script accepts plain vX.Y.Z tags only.
    ...(recordable
      ? [
          '### Record command (after reviewing the SQL)',
          '```',
          'scripts/record-approved-pending.sh ' + tag + ' ' + value,
          '```',
          ''
        ]
      : []),
    '### Next steps (human)',
    '1. Review the full SQL of every pending file linked above, plus the compatibility checklist.',
    ...(recordable
      ? [
          '2. After reading the SQL, approve the waiting Record marker job in this workflow run (or run the command above locally) to record exactly this one line.'
        ]
      : [
          '2. No automatic marker for this tag (the script accepts plain vX.Y.Z only): record exactly this one line by hand before approving.'
        ]),
    '3. Grant a fresh `production` environment approval; this workflow never approves a deployment or applies SQL.',
    'This report is advisory: production history can change, and the deploy job re-derives and enforces the pending set.',
    '',
    ...references(env, repository, release.sha, tag)
  ];
  return {
    ok: true,
    status: 'fresh',
    pending: inspection.pending.map((file) => file.name).join(',') || 'none',
    value: recordable ? value : '',
    line: '',
    markdown: sanitizeReport(lines.join('\n'))
  };
}

export async function main(argv, options) {
  if (argv.length !== 0) throw new PreflightError('preflight: unexpected arguments');
  const { env, out, append } = options;
  const result = await buildPreflightReport(options);
  out.write(result.markdown + '\n');
  if (env.GITHUB_STEP_SUMMARY) {
    try {
      append(env.GITHUB_STEP_SUMMARY, result.markdown + '\n');
    } catch {
      throw new PreflightError('preflight: summary output inaccessible');
    }
  }
  if (env.GITHUB_OUTPUT) {
    try {
      append(
        env.GITHUB_OUTPUT,
        'status=' + result.status + '\npending=' + result.pending + '\nvalue=' + result.value + '\n'
      );
    } catch {
      throw new PreflightError('preflight: job output inaccessible');
    }
  }
  if (!result.ok) throw new PreflightError(result.line);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2), {
    env: process.env,
    checkout: process.cwd(),
    runnerTemp: process.env.RUNNER_TEMP ?? '',
    fs: nodeFS,
    exec: spawnSync,
    fetch: globalThis.fetch,
    git: execFileSync,
    out: process.stdout,
    append: appendFileSync
  }).catch((error) => {
    process.stderr.write(
      '[production-release-preflight] ' +
        (error instanceof PreflightError ? error.message : 'preflight: operation failed') +
        '\n'
    );
    process.exitCode = 1;
  });
}
