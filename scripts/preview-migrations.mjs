import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, constants } from 'node:fs';
import * as nativeFS from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPreviewSecrets, validatePreviewTarget } from './preview-deploy-guard.mjs';

// Applies pending migrations to the isolated PREVIEW Supabase project (PAF-180). Runs from the
// default-branch checkout (the Supabase CLI binary comes from there); the release head contributes
// only its supabase/migrations/*.sql files as data. Mirrors scripts/production-migrations.mjs
// conventions without importing its production target or its release-approval logic.

const CONFIG =
  'project_id = "preview-release"\n[db.migrations]\nenabled = true\nschema_paths = []\n[db.seed]\nenabled = false\nsql_paths = []\n';
const NAME = /^(\d{14})_([a-z0-9][a-z0-9_-]*)\.sql$/;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const text = (bytes) => Buffer.from(bytes).toString('utf8');

class MigrationError extends Error {}
const fail = (reason) => {
  throw new MigrationError(reason);
};

async function manifest(dir, fs) {
  if ((await fs.type(dir)) !== 'directory') fail('migration directory invalid');
  const files = [];
  const versions = new Set();
  for (const name of (await fs.list(dir)).sort()) {
    const match = NAME.exec(name);
    if (!match) fail('migration filename invalid');
    if (versions.has(match[1])) fail('duplicate migration version');
    versions.add(match[1]);
    const file = path.join(dir, name);
    if ((await fs.type(file)) !== 'file') fail('migration must be regular file');
    files.push({ name, version: match[1], hash: hash(await fs.read(file)) });
  }
  return files;
}

function same(actual, expected, reason) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) fail(reason);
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

// Applied history must be an exact prefix of local versions: remote-only versions, gaps and
// reordered rows fail closed. Returns the pending migration names.
// 3.x announces where a command ran in a top-level `target`; local is the default, so a result that
// is not the linked preview project fails closed.
function assertTarget(result, ref) {
  if (result.target?.kind !== 'linked' || result.target.project_ref !== ref)
    fail('target mismatch');
}

function pendingHistory(result, files, ref) {
  assertTarget(result, ref);
  if (!Array.isArray(result.migrations) || result.migrations.length !== files.length)
    fail('migration history inconsistent');
  let pending = false;
  const names = [];
  result.migrations.forEach((row, index) => {
    const file = files[index];
    if (
      !row ||
      row.local !== file.version ||
      !['', file.version].includes(row.remote) ||
      typeof row.time !== 'string'
    )
      fail('migration history inconsistent');
    if (row.remote === '') {
      pending = true;
      names.push(file.name);
    } else if (pending) fail('migration history out of order');
  });
  return names;
}

function checkPush(result, expected, dryRun, ref) {
  assertTarget(result, ref);
  if (result.dryRun !== dryRun || result.upToDate !== (expected.length === 0))
    fail('unexpected migration plan');
  same(result.migrations, expected, 'unexpected migration plan');
  same(result.seeds, [], 'unexpected seed plan');
  same(result.roles, [], 'unexpected role plan');
}

async function linkedIdentity(root, ref, fs) {
  const temp = path.join(root, 'supabase', '.temp');
  if ((await fs.type(temp)) !== 'directory') fail('linked metadata invalid');
  const read = async (name) => {
    const file = path.join(temp, name);
    if ((await fs.type(file)) !== 'file') fail('linked metadata invalid');
    return text(await fs.read(file)).trim();
  };
  if ((await read('project-ref')) !== ref || json(await read('linked-project.json')).ref !== ref)
    fail('linked project mismatch');
  const pooler = path.join(temp, 'pooler-url');
  if (await fs.exists(pooler)) {
    let url;
    try {
      url = new URL(await read('pooler-url'));
    } catch {
      fail('linked routing invalid');
    }
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      url.password !== '' ||
      !/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) ||
      url.port !== '5432' ||
      url.pathname !== '/postgres' ||
      url.hash !== '' ||
      decodeURIComponent(url.username) !== 'postgres.' + ref ||
      [...url.searchParams].length !== 0
    )
      fail('linked routing invalid');
  }
}

/** All external boundaries required, not defaulted: tests cannot accidentally reach real IO. */
export async function runPreviewMigrations({
  env,
  source,
  tool,
  runnerTemp,
  fs,
  exec,
  fetch,
  out
}) {
  let stage = 'preflight';
  let root;
  try {
    let ref;
    try {
      ({ ref } = validatePreviewTarget(env));
      assertPreviewSecrets(env, ['PREVIEW_SUPABASE_ACCESS_TOKEN', 'PREVIEW_SUPABASE_DB_PASSWORD']);
    } catch (error) {
      // Fixed reasons from the guard module, each naming the failing input.
      fail(error.message);
    }
    if (![source, tool, runnerTemp].every((value) => path.isAbsolute(value)))
      fail('workspace path invalid');
    // Never inherit PG*, SUPABASE_PROJECT_ID/profile/host overrides, Cloudflare or release values.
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
          maxBuffer: 4 * 1024 * 1024
        });
      } catch {
        fail('CLI execution failed');
      }
      if (result.status !== 0)
        fail(
          'CLI exit ' +
            (Number.isInteger(result.status) && result.status > 0 && result.status < 256
              ? result.status
              : 'unavailable')
        );
      if (typeof result.stdout !== 'string' || typeof result.stderr !== 'string')
        fail('malformed CLI result');
      return result.stdout;
    };
    if (command(['--version'], 60_000).trim() !== '3.7.0') fail('CLI version mismatch');

    stage = 'workspace';
    const files = await manifest(path.join(source, 'supabase', 'migrations'), fs);
    root = await fs.mkdtemp(path.join(runnerTemp, 'preview-migrations-'));
    if (path.dirname(root) !== runnerTemp || !path.basename(root).startsWith('preview-migrations-'))
      fail('workspace path invalid');
    const supabase = path.join(root, 'supabase');
    const copied = path.join(supabase, 'migrations');
    await fs.mkdir(copied);
    await fs.mkdir(path.join(root, 'home'));
    await fs.write(path.join(supabase, 'config.toml'), CONFIG);
    for (const file of files)
      await fs.write(
        path.join(copied, file.name),
        await fs.read(path.join(source, 'supabase', 'migrations', file.name))
      );
    same(await manifest(copied, fs), files, 'copied migration manifest mismatch');
    childEnv.HOME = path.join(root, 'home');
    childEnv.XDG_CONFIG_HOME = path.join(root, 'home', '.config');
    childEnv.SUPABASE_ACCESS_TOKEN = env.PREVIEW_SUPABASE_ACCESS_TOKEN;
    childEnv.SUPABASE_DB_PASSWORD = env.PREVIEW_SUPABASE_DB_PASSWORD;

    stage = 'project';
    const response = await fetch('https://api.supabase.com/v1/projects/' + ref, {
      headers: { Authorization: 'Bearer ' + env.PREVIEW_SUPABASE_ACCESS_TOKEN },
      signal: AbortSignal.timeout(30_000),
      redirect: 'error'
    });
    if (!response.ok) fail('project lookup failed');
    const project = await response.json();
    if (
      !project ||
      project.ref !== ref ||
      project.status !== 'ACTIVE_HEALTHY' ||
      project.database?.host !== 'db.' + ref + '.supabase.co'
    )
      fail('project identity mismatch');

    const cli = (args) => [...args, '--workdir', root, '--output-format', 'json', '--yes'];
    stage = 'link';
    const link = json(command(cli(['link', '--project-ref', ref])));
    if (link.project_ref !== ref || link.branch || link.parent_project_ref)
      fail('linked project mismatch');
    await linkedIdentity(root, ref, fs);
    // 3.x targets the local stack by default; `--remote` (bare) selects the linked project.
    const history = () => json(command(cli(['migration', 'list', '--remote'])));
    const push = (dryRun) =>
      json(
        command(
          cli(['db', 'push', '--remote', '--skip-vault', ...(dryRun ? ['--dry-run'] : [])]),
          dryRun ? 120_000 : 1_800_000
        )
      );

    stage = 'history';
    const pending = pendingHistory(history(), files, ref);
    stage = 'dry-run';
    checkPush(push(true), pending, true, ref);
    stage = 'verify-manifest';
    same(await manifest(copied, fs), files, 'copied migration manifest mismatch');
    same(
      text(await fs.read(path.join(supabase, 'config.toml'))),
      CONFIG,
      'deployment config changed'
    );
    same(
      (await fs.list(supabase)).sort(),
      ['.temp', 'config.toml', 'migrations'],
      'unexpected deployment input'
    );
    same((await fs.list(root)).sort(), ['home', 'supabase'], 'unexpected deployment input');
    await linkedIdentity(root, ref, fs);
    const versions = files
      .filter((file) => pending.includes(file.name))
      .map((file) => file.version);
    for (const version of versions) out.write('Preview migration pending: ' + version + '\n');
    if (pending.length > 0) {
      stage = 'apply';
      checkPush(push(false), pending, false, ref);
    }
    stage = 'post-check';
    checkPush(push(true), [], true, ref);
    same(pendingHistory(history(), files, ref), [], 'post-apply history inconsistent');
    out.write(
      'Preview migrations verified: applied=' + pending.length + ' total=' + files.length + '\n'
    );
    return { applied: pending.length, total: files.length, versions };
  } catch (error) {
    throw new MigrationError(
      stage + ': ' + (error instanceof MigrationError ? error.message : 'operation failed')
    );
  } finally {
    if (root) {
      try {
        await fs.remove(root);
      } catch {
        fail('cleanup: operation failed');
      }
    }
  }
}

export async function main(argv, options) {
  if (argv.length !== 0) throw new MigrationError('preflight: unexpected arguments');
  const result = await runPreviewMigrations(options);
  if (options.env.GITHUB_STEP_SUMMARY)
    options.append(
      options.env.GITHUB_STEP_SUMMARY,
      '## Preview migrations\nApplied: ' +
        result.applied +
        ' of ' +
        result.total +
        ' (' +
        (result.versions.join(', ') || 'no-op') +
        ')\n'
    );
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
    exists: async (file) => {
      try {
        await nativeFS.lstat(file);
        return true;
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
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
    source: process.env.RELEASE_ROOT ?? '',
    tool: process.cwd(),
    runnerTemp: process.env.RUNNER_TEMP ?? '',
    fs,
    exec: spawnSync,
    fetch: globalThis.fetch,
    append: appendFileSync,
    out: process.stdout
  }).catch((error) => {
    process.stderr.write(
      '[preview-migrations] ' +
        (error instanceof MigrationError ? error.message : 'operation failed') +
        '\n'
    );
    process.exitCode = 1;
  });
}
