import { spawnSync } from 'node:child_process';
import { appendFileSync, constants } from 'node:fs';
import * as nativeFS from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { assertPreviewSecrets, validatePreviewTarget } from './preview-deploy-guard.mjs';

// Rebuilds the PREVIEW Supabase database for `/deploy-preview` (PAF-265). Runs from the
// default-branch checkout (Supabase CLI and client come from there); the PR head contributes only
// supabase/migrations/*.sql and supabase/preview-seed.sql, as data. Order:
//   link, probe the database password and service key, wipe (remote reset with no migrations),
//   delete storage buckets, push the PR migrations, create the test users, push the sample seed.
// The wipe runs without migrations so that buckets can be deleted while no application trigger
// guards them; a remote reset itself leaves storage untouched.
// Only fixed reasons escape this module, plus a validated migration file name and an SQLSTATE; never
// attach other command output or values.

// supabase/preview-seed.sql looks these accounts up by email.
export const SAMPLE_EMAILS = [1, 2, 3, 4].map((n) => 'preview.player' + n + '@example.com');
export const SEED_FILE = 'preview-seed.sql';
const CONFIG =
  'project_id = "pr-preview"\n[db.migrations]\nenabled = true\nschema_paths = []\n[db.seed]\nenabled = true\nsql_paths = ["./' +
  SEED_FILE +
  '"]\n';
const MIGRATION = /^(\d{14})_([a-z0-9][a-z0-9_-]*)\.sql$/;
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
// Must satisfy src/features/auth/password-policy.ts, or testers cannot change it in the app.
const PASSWORD = [/.{10}/, /[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/];
const text = (bytes) => Buffer.from(bytes).toString('utf8');

class DatabaseError extends Error {}
const fail = (reason) => {
  throw new DatabaseError(reason);
};

function testerEmails(value = '') {
  const emails = [
    ...new Set(
      value
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    )
  ];
  if (emails.some((email) => !EMAIL.test(email) || SAMPLE_EMAILS.includes(email)))
    fail('tester email list invalid (PREVIEW_TESTER_EMAILS)');
  return emails;
}

/** The only parts of a failed command that are safe to repeat in a public run and PR comment. */
function failureDetail({ stdout, stderr }, known) {
  let message;
  try {
    message = JSON.parse(stdout).error.message;
  } catch {
    // No structured error: nothing to report.
  }
  // The server's head line ends with the code; later lines quote PR SQL.
  const state = /\(SQLSTATE ([0-9A-Z]{5})\)\)*$/.exec(String(message ?? '').split('\n')[0])?.[1];
  const applying = [...String(stderr).matchAll(/^Applying migration (.+)\.\.\.$/gm)].at(-1)?.[1];
  return (
    (known.includes(applying) ? ', migration ' + applying : '') +
    (state ? ', SQLSTATE ' + state : '')
  );
}

/** Reads the PR's migrations and sample seed, rejecting anything but regular, well named files. */
async function readSources(source, fs) {
  const dir = path.join(source, 'supabase', 'migrations');
  if ((await fs.type(dir)) !== 'directory') fail('migration directory invalid');
  const migrations = [];
  const versions = new Set();
  for (const name of (await fs.list(dir)).sort()) {
    const match = MIGRATION.exec(name);
    if (!match) fail('migration filename invalid');
    if (versions.has(match[1])) fail('duplicate migration version');
    versions.add(match[1]);
    const file = path.join(dir, name);
    if ((await fs.type(file)) !== 'file') fail('migration must be regular file');
    migrations.push({ name, bytes: await fs.read(file) });
  }
  if (migrations.length === 0) fail('no migrations found');
  const seedFile = path.join(source, 'supabase', SEED_FILE);
  if ((await fs.type(seedFile).catch(() => 'missing')) !== 'file')
    fail('sample seed missing: the PR branch must include supabase/' + SEED_FILE);
  return { migrations, seed: await fs.read(seedFile) };
}

function json(value) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    fail('malformed CLI result');
  }
  if (
    !parsed ||
    Array.isArray(parsed) ||
    typeof parsed !== 'object' ||
    parsed.error ||
    Object.hasOwn(parsed, '_tag')
  )
    fail('malformed CLI result');
  return parsed;
}

/** The CLI's own record of the link must name the preview project before anything destructive. */
async function assertLinked(root, ref, fs) {
  const temp = path.join(root, 'supabase', '.temp');
  const read = async (name) => {
    const file = path.join(temp, name);
    if ((await fs.type(file)) !== 'file') fail('linked metadata invalid');
    return text(await fs.read(file)).trim();
  };
  if ((await read('project-ref')) !== ref || json(await read('linked-project.json')).ref !== ref)
    fail('linked project mismatch');
  if ((await fs.list(temp)).includes('pooler-url')) {
    let url;
    try {
      url = new URL(await read('pooler-url'));
    } catch {
      fail('linked routing invalid');
    }
    if (
      !/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
      decodeURIComponent(url.username) !== 'postgres.' + ref ||
      url.password !== '' ||
      url.search !== ''
    )
      fail('linked routing invalid');
  }
}

async function assertProject(fetch, ref, token) {
  const response = await fetch('https://api.supabase.com/v1/projects/' + ref, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(30_000),
    redirect: 'error'
  });
  if (!response.ok) fail('project lookup failed');
  const project = await response.json();
  if (project?.ref !== ref || project.database?.host !== 'db.' + ref + '.supabase.co')
    fail('project identity mismatch');
  if (project.status === 'INACTIVE')
    fail('preview project is paused: restore it in the Supabase dashboard, then retry');
  if (project.status !== 'ACTIVE_HEALTHY') fail('preview project is not healthy yet');
}

/** Buckets and objects survive a database reset; the PR migrations recreate the buckets. */
async function deleteBuckets({ storage }, sleep) {
  const listed = await storage.listBuckets();
  if (listed.error) fail('bucket listing failed');
  for (const { id } of listed.data) {
    // Emptying a large bucket finishes in the background, so the delete may need a few tries.
    for (let attempt = 1; ; attempt += 1) {
      if (!(await storage.emptyBucket(id)).error && !(await storage.deleteBucket(id)).error) break;
      if (attempt === 5) fail('bucket removal failed');
      await sleep(5_000);
    }
  }
}

async function createUsers({ auth }, password, testers) {
  const accounts = [
    ...SAMPLE_EMAILS.map((email) => ({ email, password })),
    // No password and no profile: they sign in with Google, or set one with "Forgot password".
    ...testers.map((email) => ({ email }))
  ];
  for (const account of accounts) {
    const { error } = await auth.admin.createUser({ ...account, email_confirm: true });
    if (error) fail('user creation failed');
  }
}

/** All external boundaries required, not defaulted: tests cannot accidentally reach real IO. */
export async function preparePreviewDatabase({
  env,
  source,
  tool,
  runnerTemp,
  fs,
  exec,
  fetch,
  connect,
  sleep,
  append,
  out
}) {
  let stage = 'preflight';
  let root;
  // Validated migration file names: the only ones a failure may name.
  let names = [];
  try {
    let target;
    try {
      // Refuses the production project ref, and a URL that does not belong to the ref.
      target = validatePreviewTarget(env);
      assertPreviewSecrets(env, [
        'PREVIEW_SUPABASE_ACCESS_TOKEN',
        'PREVIEW_SUPABASE_DB_PASSWORD',
        'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
        'PREVIEW_TEST_USER_PASSWORD'
      ]);
    } catch (error) {
      // Fixed reasons from the guard module, each naming the failing input.
      fail(error.message);
    }
    const { ref, url } = target;
    const password = env.PREVIEW_TEST_USER_PASSWORD;
    // Checked now: a password Auth rejects would otherwise surface after the wipe.
    if (!PASSWORD.every((rule) => rule.test(password)))
      fail('test user password too weak (PREVIEW_TEST_USER_PASSWORD)');
    const testers = testerEmails(env.PREVIEW_TESTER_EMAILS);
    if (![source, tool, runnerTemp].every((value) => path.isAbsolute(value)))
      fail('workspace path invalid');
    // Never inherit PG*, SUPABASE_PROJECT_ID/profile/host overrides, Cloudflare or PR values.
    const childEnv = { PATH: env.PATH ?? '', CI: 'true', NO_COLOR: '1' };
    const command = (args, timeout = 120_000) => {
      let result;
      try {
        result = exec('pnpm', ['exec', 'supabase', ...args], {
          cwd: tool,
          env: { ...childEnv },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout,
          maxBuffer: 16 * 1024 * 1024
        });
      } catch {
        fail('CLI execution failed');
      }
      if (result.status !== 0)
        fail(
          'CLI exit ' +
            (Number.isInteger(result.status) ? result.status : 'unavailable') +
            failureDetail(result, names)
        );
      return result.stdout;
    };
    if (command(['--version'], 60_000).trim() !== '3.7.0') fail('CLI version mismatch');

    stage = 'workspace';
    const { migrations, seed } = await readSources(source, fs);
    names = migrations.map((migration) => migration.name);
    root = await fs.mkdtemp(path.join(runnerTemp, 'preview-database-'));
    const supabase = path.join(root, 'supabase');
    await fs.mkdir(path.join(supabase, 'migrations'));
    await fs.mkdir(path.join(root, 'home'));
    await fs.write(path.join(supabase, 'config.toml'), CONFIG);
    await fs.write(path.join(supabase, SEED_FILE), seed);
    childEnv.HOME = path.join(root, 'home');
    childEnv.XDG_CONFIG_HOME = path.join(root, 'home', '.config');
    childEnv.SUPABASE_ACCESS_TOKEN = env.PREVIEW_SUPABASE_ACCESS_TOKEN;
    childEnv.SUPABASE_DB_PASSWORD = env.PREVIEW_SUPABASE_DB_PASSWORD;

    stage = 'project';
    await assertProject(fetch, ref, env.PREVIEW_SUPABASE_ACCESS_TOKEN);

    const cli = (args, timeout) =>
      json(command([...args, '--workdir', root, '--output-format', 'json', '--yes'], timeout));
    stage = 'link';
    const link = cli(['link', '--project-ref', ref]);
    if (link.project_ref !== ref || link.branch || link.parent_project_ref)
      fail('linked project mismatch');
    await assertLinked(root, ref, fs);

    // `--remote` (bare) selects the linked project; 3.x targets the local stack by default.
    const push = (args, expected) => {
      const result = cli(['db', 'push', '--remote', '--skip-vault', ...args], 1_800_000);
      if (result.target?.kind !== 'linked' || result.target.project_ref !== ref)
        fail('target mismatch');
      if (JSON.stringify(result.migrations) !== JSON.stringify(expected))
        fail('unexpected migration plan');
      return result;
    };

    // A wrong password or key must stop here, while the previous preview is still intact.
    stage = 'probe';
    cli(['migration', 'list', '--remote']);
    const client = connect(url, env.PREVIEW_SUPABASE_SERVICE_ROLE_KEY);
    if ((await client.storage.listBuckets()).error) fail('bucket listing failed');

    stage = 'reset';
    // The report job warns that the live preview may be broken once this is set.
    if (env.GITHUB_OUTPUT) append(env.GITHUB_OUTPUT, 'reset_started=true\n');
    cli(['db', 'reset', '--remote', '--no-seed'], 600_000);

    stage = 'storage';
    await deleteBuckets(client, sleep);

    stage = 'migrate';
    for (const { name, bytes } of migrations)
      await fs.write(path.join(supabase, 'migrations', name), bytes);
    push([], names);

    stage = 'users';
    await createUsers(client, password, testers);

    stage = 'seed';
    if (push(['--include-seed'], []).seeds?.length !== 1) fail('sample seed not applied');

    out.write(
      'Preview database ready: migrations=' +
        names.length +
        ' sample users=' +
        SAMPLE_EMAILS.length +
        ' testers=' +
        testers.length +
        '\n'
    );
    return { migrations: names.length, testers: testers.length };
  } catch (error) {
    throw new DatabaseError(
      stage + ': ' + (error instanceof DatabaseError ? error.message : 'operation failed')
    );
  } finally {
    if (root) {
      try {
        await fs.remove(root);
      } catch {
        // Never changes the outcome: the runner is ephemeral.
        out.write('Warning: temporary preview workspace not removed\n');
      }
    }
  }
}

export async function main(argv, io) {
  try {
    if (argv.length !== 0) fail('preflight: unexpected arguments');
    await preparePreviewDatabase(io);
  } catch (error) {
    if (io.env.GITHUB_OUTPUT && error instanceof DatabaseError)
      io.append(io.env.GITHUB_OUTPUT, 'reason=database ' + error.message + '\n');
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fs = {
    type: async (file) => {
      const stat = await nativeFS.lstat(file);
      return stat.isSymbolicLink()
        ? 'symlink'
        : stat.isFile()
          ? 'file'
          : stat.isDirectory()
            ? 'directory'
            : 'other';
    },
    list: (dir) => nativeFS.readdir(dir),
    read: (file) => nativeFS.readFile(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW }),
    write: (file, bytes) => nativeFS.writeFile(file, bytes, { mode: 0o600 }),
    mkdir: async (dir) => {
      await nativeFS.mkdir(dir, { recursive: true, mode: 0o700 });
    },
    mkdtemp: (prefix) => nativeFS.mkdtemp(prefix),
    remove: (dir) => nativeFS.rm(dir, { recursive: true, force: true })
  };
  main(process.argv.slice(2), {
    env: process.env,
    source: process.env.PR_ROOT ?? '',
    tool: process.cwd(),
    runnerTemp: process.env.RUNNER_TEMP ?? '',
    fs,
    exec: spawnSync,
    fetch: globalThis.fetch,
    connect: (url, key) =>
      createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    append: appendFileSync,
    out: process.stdout
  }).catch((error) => {
    process.stderr.write(
      '[preview-database] ' +
        (error instanceof DatabaseError ? error.message : 'operation failed') +
        '\n'
    );
    process.exitCode = 1;
  });
}
