import { execFileSync, spawnSync } from 'node:child_process';
import * as nativeFS from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { SAMPLE_EMAILS, SEED_FILE } from './preview-database.mjs';
import { assertPreviewSecrets, validatePreviewTarget } from './preview-deploy-guard.mjs';
import { ENVIRONMENT } from './preview-report.mjs';
import { TEST_ENV_NAMES, TestStackEnvError, resolveTestStackEnv } from './test-stack-env.mjs';
import { StackLockError, acquireStackLocks } from './test-stack-lock.mjs';
import { sanitize } from './test-stack.mjs';
import { ReportError, startReport } from './verify-report.mjs';
import { runWithTestStack } from './with-test-stack.mjs';

// Deterministic half of `/verify-feature` (PAF-408). The only hosted database it may write to is the
// PREVIEW project: every check here runs before any client or process is created. Errors carry fixed
// reasons and variable names only, never a value, command output or an argument.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CREDENTIALS_FILE = path.join(repoRoot, '.env.operator.verify.local');
export const CA_FILE = path.join(repoRoot, 'scripts', 'supabase-root-2021-ca.crt');
// Every account on the local test stack gets this; it meets the stack's password policy.
export const LOCAL_PASSWORD = 'Verify-Local-Only-1!';
// Specs and SQL that need the preview, for example its scheduled jobs: `local` never sees them.
// playwright.verify.config.ts names the same folder.
const PREVIEW_ONLY = 'preview-only';
const BASE_SEED = path.join(repoRoot, 'supabase', SEED_FILE);
// Lower case, as Auth stores it. Cannot match a sample account or a real address.
const ACTOR_EMAIL = /^verify\.[a-z0-9._+-]+@example\.com$/;
const ERROR_CODE = /^[A-Z0-9_]{1,40}$/;
const USAGE = 'usage: pnpm verify:feature <local|preview> <ID> [--slow-mo=<ms>]';
const REPORT_USAGE = 'usage: pnpm verify:feature report <ID> [--local] [--port=<n>]';
const PORT = /^--port=(\d{1,5})$/;
const TARGETS = ['local', 'preview'];
// The ID becomes a path under .verify/.
const ISSUE_ID = /^[A-Z]+-\d+$/;
const SLOW_MO = /^--slow-mo=(\d{1,5})$/;
const DEFAULT_SLOW_MO = 500;
// Same rule as the linked routing check in preview-database.mjs.
const POOLER_HOST = /^[a-z0-9-]+\.pooler\.supabase\.com$/;
const SECRETS = [
  'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
  'PREVIEW_SUPABASE_DB_PASSWORD',
  'PREVIEW_TEST_USER_PASSWORD',
  'PREVIEW_SUPABASE_POOLER_HOST'
];
const GITHUB_VARIABLES = [
  'PREVIEW_APP_ORIGIN',
  'PREVIEW_SUPABASE_PROJECT_REF',
  'PREVIEW_SUPABASE_URL'
];

class VerifyError extends Error {}
const fail = (reason) => {
  throw new VerifyError(reason);
};

export function parseArgs(argv) {
  const [target, id, option, ...rest] = argv;
  const slowMo = option === undefined ? undefined : SLOW_MO.exec(option)?.[1];
  if (rest.length > 0 || (option !== undefined && slowMo === undefined)) fail(USAGE);
  if (!TARGETS.includes(target) || !ISSUE_ID.test(id ?? '')) fail(USAGE);
  return { target, id, slowMo: slowMo === undefined ? DEFAULT_SLOW_MO : Number(slowMo) };
}

/** Arguments after `report`, which only reads .verify/<ID>/. The network is served by default. */
export function parseReportArgs(argv) {
  const [id, ...options] = argv;
  let local = false;
  let port = 0;
  if (!ISSUE_ID.test(id ?? '')) fail(REPORT_USAGE);
  for (const option of options) {
    const requested = Number(PORT.exec(option)?.[1]);
    if (option === '--local') local = true;
    else if (requested > 0 && requested <= 65535) port = requested;
    else fail(REPORT_USAGE);
  }
  return { id, local, port };
}

/** Preview credentials come from their own file only; the process environment is never consulted. */
export async function readCredentials(fs) {
  const name = path.basename(CREDENTIALS_FILE);
  let mode;
  try {
    ({ mode } = await fs.stat(CREDENTIALS_FILE));
  } catch {
    fail('credentials file missing: ' + name);
  }
  if ((mode & 0o077) !== 0) fail('credentials file readable by group or others: chmod 600 ' + name);
  try {
    return parseEnv(String(await fs.read(CREDENTIALS_FILE)));
  } catch {
    return fail('credentials file unreadable: ' + name);
  }
}

function assertPoolerHost(values) {
  if (!POOLER_HOST.test(values.PREVIEW_SUPABASE_POOLER_HOST ?? ''))
    fail('preview pooler host invalid (PREVIEW_SUPABASE_POOLER_HOST)');
}

/**
 * The guard refuses production but accepts any other hosted project, so ref, URL and origin must
 * also equal the GitHub `preview` environment. `gh(args)` resolves to stdout and rejects on failure.
 */
export async function assertPreviewTarget(values, gh) {
  let target;
  try {
    assertPreviewSecrets(values, SECRETS);
    target = validatePreviewTarget(values);
  } catch (error) {
    // Fixed reasons from the guard module, each naming the failing input.
    fail(error.message);
  }
  assertPoolerHost(values);
  let variables;
  try {
    const listed = JSON.parse(
      await gh(['variable', 'list', '--env', 'preview', '--json', 'name,value'])
    );
    variables = new Map(listed.map(({ name, value }) => [name, value]));
  } catch {
    fail('GitHub preview variables unavailable (gh variable list --env preview)');
  }
  for (const name of GITHUB_VARIABLES) {
    if (!variables.has(name)) fail('GitHub preview variable missing: ' + name);
    if (variables.get(name) !== values[name])
      fail('differs from the GitHub preview environment: ' + name);
  }
  return target;
}

/**
 * `pg` settings for the session pooler (the direct database host is IPv6 only). The project ref in
 * the user name selects the database, and the certificate must chain to Supabase's root CA.
 */
export async function previewConnection(values, fs) {
  assertPoolerHost(values);
  const host = values.PREVIEW_SUPABASE_POOLER_HOST;
  return {
    host,
    port: 5432,
    user: 'postgres.' + values.PREVIEW_SUPABASE_PROJECT_REF,
    password: values.PREVIEW_SUPABASE_DB_PASSWORD,
    database: 'postgres',
    ssl: { ca: String(await fs.read(CA_FILE)), servername: host, rejectUnauthorized: true }
  };
}

/** A scenario's optional inputs: `fallback` when absent, a fixed refusal on any other failure. */
async function optional(read, fallback, reason) {
  try {
    return await read();
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback;
    return fail(reason);
  }
}

/** Paths of `<dir>/<folder>/*<suffix>` in name order; an absent folder is empty. */
async function filesIn(fs, dir, folder, suffix) {
  const full = path.join(dir, folder);
  const names = await optional(() => fs.list(full), [], folder + ' directory unreadable');
  return names
    .filter((name) => name.endsWith(suffix))
    .sort()
    .map((name) => path.join(full, name));
}

/** Extra accounts listed in `<dir>/actors.json`. */
export async function readActors(fs, dir) {
  const emails = await optional(
    async () => JSON.parse(String(await fs.read(path.join(dir, 'actors.json')))),
    [],
    'actors.json unreadable or not JSON'
  );
  if (
    !Array.isArray(emails) ||
    !emails.every((email) => typeof email === 'string' && ACTOR_EMAIL.test(email))
  )
    fail('actors.json must list only verify.*@example.com addresses');
  if (new Set(emails).size !== emails.length) fail('actors.json lists an address twice');
  return emails;
}

/** `admin` is the Supabase Auth admin API. Only the address and a short code are ever reported. */
export async function createActors(admin, emails, password) {
  for (const email of emails) {
    let error;
    try {
      ({ error } = await admin.createUser({ email, password, email_confirm: true }));
    } catch {
      fail('user creation failed: ' + email);
    }
    // Its data is left over from an earlier run.
    if (error?.code === 'email_exists')
      fail('account already exists, redeploy the preview first: ' + email);
    if (error) fail('user creation failed: ' + email + codeOf(error));
  }
}

const codeOf = ({ code }) => {
  const value = String(code ?? '').toUpperCase();
  return ERROR_CODE.test(value) ? ' (' + value + ')' : '';
};

/**
 * Sends each file as one simple query, so a file applies completely or not at all. `connect(config)`
 * returns an unconnected `pg` Client. Connection errors can quote the connection settings, so only
 * their code is reported.
 */
export async function applySql(connection, files, { fs, connect }) {
  if (files.length === 0) return;
  const scripts = [];
  for (const file of files) {
    const name = path.basename(file);
    try {
      scripts.push({ name, sql: String(await fs.read(file)) });
    } catch {
      fail('SQL file unreadable: ' + name);
    }
  }
  let client;
  try {
    client = connect(connection);
    // A dropped connection also rejects the pending query; unhandled, the event would end the run.
    client.on('error', () => {});
    await client.connect();
    for (const { name, sql } of scripts) {
      try {
        await client.query(sql);
      } catch (error) {
        // Only an error sent by the server has a severity.
        if (!error?.severity) throw error;
        fail(name + ': SQLSTATE ' + error.code + ': ' + sanitize(error.message));
      }
    }
  } catch (error) {
    if (error instanceof VerifyError) throw error;
    fail('database connection failed' + codeOf(error ?? {}));
  } finally {
    // Never replaces the real outcome.
    await client?.end().catch(() => {});
  }
}

/**
 * Base accounts and base seed (local only: the preview deploy already applied them), then the
 * scenario's actors and `<dir>/seed/*.sql` in name order. Inputs are read before the first write.
 */
export async function seed({ target, dir, password, admin, connection }, { fs, connect }) {
  const actors = await readActors(fs, dir);
  const files = await filesIn(fs, dir, 'seed', '.sql');
  if (target === 'preview') files.push(...(await filesIn(fs, dir, PREVIEW_ONLY, '.sql')));
  if (target === 'local') {
    await createActors(admin, SAMPLE_EMAILS, password);
    await applySql(connection, [BASE_SEED], { fs, connect });
  }
  await createActors(admin, actors, password);
  await applySql(connection, files, { fs, connect });
}

/**
 * The shared preview's current owner (the latest `pr-preview` deployment) and the deploy runs that
 * can replace it. Ordinary PR comments start skipped runs, which change nothing.
 */
async function previewState(gh) {
  try {
    const api = async (route) => JSON.parse(await gh(['api', 'repos/{owner}/{repo}/' + route]));
    const [latest] = await api('deployments?environment=' + ENVIRONMENT + '&per_page=1');
    let deployment;
    if (latest) {
      const [status] = await api('deployments/' + latest.id + '/statuses?per_page=1');
      deployment = { id: latest.id, sha: latest.sha, status: status?.state };
    }
    const runs = JSON.parse(
      await gh([
        ...['run', 'list', '--workflow', 'preview.yml', '--limit', '100'],
        ...['--json', 'databaseId,status,conclusion']
      ])
    ).filter((run) => run.conclusion !== 'skipped');
    return {
      deployment,
      newestRun: runs[0]?.databaseId,
      active: runs.some((run) => run.status !== 'completed')
    };
  } catch {
    return fail('preview deploy state unavailable (gh)');
  }
}

/** A seeded deployment holds that run's data, so it cannot be seeded again. */
async function assertUnused(fs, runsDir, deployment) {
  const reason = 'earlier run record unreadable';
  const listed = await optional(() => fs.list(runsDir), [], reason);
  // Only preview run folders hold a deployment; anything else in here is not a record.
  for (const name of listed.filter((entry) => /^preview-\d+$/.test(entry))) {
    const record = await optional(
      async () => JSON.parse(String(await fs.read(path.join(runsDir, name, 'run.json')))),
      {},
      reason
    );
    if (record.deployment === deployment)
      fail('this preview deploy already holds data from an earlier run: redeploy');
  }
}

/** Creates `runs/<target>-<n>` and records what it runs against, before the first write. */
async function startRun({ fs, head, now, out }, dir, record) {
  const runsDir = path.join(dir, 'runs');
  const prefix = record.target + '-';
  const taken = (await optional(() => fs.list(runsDir), [], 'runs directory unreadable'))
    .filter((name) => name.startsWith(prefix))
    .map((name) => Number(name.slice(prefix.length)) || 0);
  const runDir = path.join(runsDir, prefix + (Math.max(0, ...taken) + 1));
  await fs.mkdir(runDir);
  await fs.write(
    path.join(runDir, 'run.json'),
    JSON.stringify({ sha: head(), startedAt: now().toISOString(), ...record }, null, 2) + '\n'
  );
  out.write('Run: ' + path.relative(repoRoot, runDir) + '\n');
  return runDir;
}

/** The Playwright child never sees the database password, a service key or preview settings. */
function playwrightEnv(env, verify) {
  const inherited = Object.entries(env).filter(
    ([name]) => !/^(?:PREVIEW|VERIFY)_/.test(name) && !TEST_ENV_NAMES.includes(name)
  );
  return { ...Object.fromEntries(inherited), ...verify };
}

const verifyEnv = ({ dir, slowMo }, target, runDir, password, baseUrl) => ({
  VERIFY_TARGET: target,
  VERIFY_DIR: dir,
  VERIFY_RUN_DIR: runDir,
  VERIFY_SLOW_MO: String(slowMo),
  VERIFY_BASE_URL: baseUrl,
  VERIFY_PASSWORD: password
});

function* specsIn(suites = []) {
  for (const suite of suites) {
    yield* suite.specs ?? [];
    yield* specsIn(suite.suites);
  }
}

/**
 * Why the run cannot count as passed, or undefined. `specs` are the files under `dir` that this
 * target had to run. The totals alone hide a `test.fail` and a file without tests.
 */
export function checkResults(results, { dir, specs }) {
  const { expected, unexpected, skipped, flaky } = results?.stats ?? {};
  if (skipped > 0) return skipped + ' scenario(s) skipped';
  if (unexpected > 0 || flaky > 0) return 'scenario(s) failed';
  if (results?.errors?.length > 0) return 'Playwright reported errors';
  if (!(expected > 0)) return 'no scenario ran';
  const ran = new Set();
  for (const spec of specsIn(results.suites))
    for (const test of spec.tests) {
      if (test.expectedStatus !== 'passed') return 'scenario(s) expected to fail (test.fail)';
      if (test.results.length > 0)
        ran.add(path.relative(dir, path.resolve(results.config.rootDir, spec.file)));
    }
  const missing = specs.filter((file) => !ran.has(file));
  return missing.length > 0 ? 'no result for ' + missing.join(', ') : undefined;
}

async function conclude({ fs, out }, options, runDir, status) {
  let results;
  try {
    results = JSON.parse(String(await fs.read(path.join(runDir, 'results.json'))));
  } catch {
    fail('no results.json: Playwright did not complete, see its output above');
  }
  const reason = checkResults(results, options) ?? (status === 0 ? undefined : 'Playwright failed');
  out.write('Result: ' + (reason ? 'FAILED, ' + reason : 'passed') + '\n');
  return reason ? 1 : 0;
}

function runNode({ run, execPath }, args, env, reason) {
  const result = run(execPath, args, { cwd: repoRoot, env, stdio: 'inherit' });
  if (result.status !== 0) fail(reason);
}

const PLAYWRIGHT = [
  ...['pnpm', 'exec', 'playwright', 'test'],
  ...['--config', 'playwright.verify.config.ts']
];
const LOCAL_URL = 'http://127.0.0.1:4173';

async function runLocal(options, io) {
  const command = 'verify:feature local ' + options.id;
  // Held for the whole run; the children reuse it through childEnv.
  const locks = io.acquireLocks(['a'], { env: io.env, command });
  try {
    const env = { ...io.env, ...locks.childEnv };
    const reset = ['scripts/test-stack.mjs', 'reset', '--stack=a'];
    runNode(io, reset, env, 'test stack reset failed');
    // The guard for this target: loopback hosts and stack A's fixed ports only.
    const tuple = io.resolveEnv();
    const skippedHere = options.previewOnly;
    // Local builds the working tree, so `sha` alone would not identify the code verified.
    const dirty = io.dirty();
    if (dirty) io.out.write('Working tree has uncommitted changes: run.json records dirty\n');
    const runDir = await startRun(io, options.dir, {
      target: 'local',
      ...(dirty ? { dirty } : {}),
      ...(skippedHere.length > 0 ? { notRunLocally: skippedHere } : {})
    });
    await seed(
      {
        target: 'local',
        dir: options.dir,
        password: LOCAL_PASSWORD,
        admin: io.admin(tuple.VITE_SUPABASE_URL, tuple.SUPABASE_SERVICE_ROLE_KEY),
        connection: { connectionString: tuple.DATABASE_URL }
      },
      io
    );
    runNode(io, ['scripts/free-port.mjs', '4173'], env, 'port 4173 could not be freed');
    const status = runWithTestStack({
      argv: PLAYWRIGHT,
      env: playwrightEnv(env, verifyEnv(options, 'local', runDir, LOCAL_PASSWORD, LOCAL_URL)),
      resolveEnv: () => tuple,
      run: (file, args, spawnOptions) => io.run(file, args, { ...spawnOptions, cwd: repoRoot }),
      acquireLocks: io.acquireLocks
    });
    if (skippedHere.length > 0)
      io.out.write('Not run locally (preview only): ' + skippedHere.join(', ') + '\n');
    return await conclude(io, options, runDir, status);
  } finally {
    locks.release();
  }
}

/**
 * The deploy gave the sample accounts its own copy of the test password. A different one here would
 * otherwise surface only after the run record, which spends the deployment.
 */
async function assertTestPassword(signIn, target, values) {
  let error;
  try {
    ({ error } = await signIn(
      target.url,
      values.PREVIEW_SUPABASE_PUBLISHABLE_KEY,
      SAMPLE_EMAILS[0],
      values.PREVIEW_TEST_USER_PASSWORD
    ));
  } catch {
    error = {};
  }
  if (error)
    fail(
      'sample account sign-in failed' +
        codeOf(error) +
        ': PREVIEW_TEST_USER_PASSWORD must equal the GitHub secret the deploy used; ' +
        'also check PREVIEW_SUPABASE_PUBLISHABLE_KEY. Nothing was written'
    );
}

async function runPreview(options, io) {
  const values = await readCredentials(io.fs);
  // Nothing below this line runs for any other target.
  const target = await assertPreviewTarget(values, io.gh);
  const before = await previewState(io.gh);
  if (before.active) fail('a preview deploy is running: wait for it to finish');
  if (before.deployment?.status !== 'success')
    fail('the latest preview deploy did not succeed: redeploy');
  if (before.deployment.sha !== io.head())
    fail('the preview is not at the local HEAD: push and redeploy');
  const deployment = before.deployment.id;
  await assertUnused(io.fs, path.join(options.dir, 'runs'), deployment);
  await assertTestPassword(io.signIn, target, values);
  const connection = await previewConnection(values, io.fs);
  const password = values.PREVIEW_TEST_USER_PASSWORD;
  const runDir = await startRun(io, options.dir, { target: 'preview', deployment });
  await seed(
    {
      target: 'preview',
      dir: options.dir,
      password,
      admin: io.admin(target.url, values.PREVIEW_SUPABASE_SERVICE_ROLE_KEY),
      connection
    },
    io
  );
  const [file, ...args] = PLAYWRIGHT;
  const { status } = io.run(file, args, {
    cwd: repoRoot,
    env: playwrightEnv(io.env, verifyEnv(options, 'preview', runDir, password, target.origin)),
    stdio: 'inherit'
  });
  const after = await previewState(io.gh);
  if (
    after.active ||
    after.newestRun !== before.newestRun ||
    after.deployment?.id !== deployment ||
    after.deployment.status !== 'success'
  ) {
    io.err.write('[verify-feature] preview replaced during the run: result invalid\n');
    return 3;
  }
  return conclude(io, options, runDir, status);
}

/** Exit codes: 0 passed, 1 failed or skipped, 2 refused or setup error, 3 preview replaced. */
export async function main(argv, io) {
  try {
    // Viewing needs no target, credentials, database or lock. The server keeps the process alive.
    if (argv[0] === 'report') {
      const options = parseReportArgs(argv.slice(1));
      const dir = path.join(repoRoot, '.verify', options.id);
      await startReport({ ...options, dir }, { out: io.out, interfaces: networkInterfaces });
      return 0;
    }
    const { target, id, slowMo } = parseArgs(argv);
    const dir = path.join(repoRoot, '.verify', id);
    const specs = async (folder) =>
      (await filesIn(io.fs, dir, folder, '.spec.ts')).map((file) => path.relative(dir, file));
    const common = await specs('scenarios');
    const previewOnly = await specs(PREVIEW_ONLY);
    if (common.length === 0 && (target === 'local' || previewOnly.length === 0))
      fail('no *.spec.ts to run in .verify/' + id + '/scenarios');
    const collected = target === 'local' ? common : [...common, ...previewOnly];
    const options = { id, dir, slowMo, previewOnly, specs: collected };
    return await (target === 'local' ? runLocal : runPreview)(options, io);
  } catch (error) {
    // These carry fixed or sanitized reasons; anything else could quote a secret.
    const safe = [VerifyError, ReportError, StackLockError, TestStackEnvError].some(
      (type) => error instanceof type
    );
    io.err.write('[verify-feature] ' + (safe ? error.message : 'operation failed') + '\n');
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = (command, args) =>
    execFileSync(command, args, {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 60_000,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  process.exitCode = await main(process.argv.slice(2), {
    env: process.env,
    execPath: process.execPath,
    fs: {
      stat: (file) => nativeFS.stat(file),
      read: (file) => nativeFS.readFile(file, 'utf8'),
      list: (dir) => nativeFS.readdir(dir),
      mkdir: (dir) => nativeFS.mkdir(dir, { recursive: true }),
      write: (file, content) => nativeFS.writeFile(file, content)
    },
    gh: (args) => read('gh', args),
    head: () => read('git', ['rev-parse', 'HEAD']).trim(),
    dirty: () => read('git', ['status', '--porcelain']).trim() !== '',
    now: () => new Date(),
    run: spawnSync,
    acquireLocks: acquireStackLocks,
    resolveEnv: () => resolveTestStackEnv(undefined, 'a'),
    admin: (url, key) =>
      createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth
        .admin,
    signIn: (url, key, email, password) =>
      createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      }).auth.signInWithPassword({ email, password }),
    connect: (config) => new pg.Client({ ...config, connectionTimeoutMillis: 30_000 }),
    out: process.stdout,
    err: process.stderr
  });
}
