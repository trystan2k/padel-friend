import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, constants } from 'node:fs';
import * as nativeFS from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

// Preview deploy driver for `/deploy-preview` (PAF-265). Runs ONLY from the default-branch checkout;
// it reads the PR head's build output as untrusted data and never executes it. Subcommands:
//   preflight  public tuple and account ID shape, secret presence, no local env files in the PR root
//   check      validate the Build Output (.cloudflare/output/v1) against an exact allowlist; record its digest
//   deploy     re-check, compare digest, `cf deploy --prebuilt` of that exact directory with the runtime secret
//   verify     the live CSP names only the preview project
// Only fixed reasons escape this module; never attach command output, config bodies or values.

// A separate Worker, not a Preview of production: its token cannot reach `padel-friend`.
export const WORKER_NAME = 'padel-friend-preview';
// Duplicated from scripts/production-migrations.mjs on purpose (production code is not imported);
// test/preview-deploy-guard.test.ts pins the two values together.
export const PRODUCTION_PROJECT_REF = 'nojecmdknaebczpfnfwa';
const PRODUCTION_ORIGIN_HOST = 'app.padelfriend.es';
const ORIGIN = /^https:\/\/padel-friend-preview\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.workers\.dev$/;
const REF = /^[a-z]{20}$/;
const PUBLISHABLE_KEY = /^sb_publishable_[\w-]+$/;
const SHA256 = /^[a-f0-9]{64}$/;
const ACCOUNT_ID = /^[a-f0-9]{32}$/;
const SECRETS = [
  'PREVIEW_SUPABASE_ACCESS_TOKEN',
  'PREVIEW_SUPABASE_DB_PASSWORD',
  'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
  'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
  'PREVIEW_CLOUDFLARE_API_TOKEN',
  'PREVIEW_TEST_USER_PASSWORD'
];
// Routing and account-targeting keys, rejected at any depth of the Build Output configs.
const ROUTING_KEYS = new Set([
  'route',
  'routes',
  'domains',
  'custom_domain',
  'pattern',
  'zone_id',
  'zone_name',
  'account_id',
  'accountId',
  'settings',
  'dispatch_namespace'
]);
// Build Output v1 (the `cf` build contract, written by @cloudflare/vite-plugin 2.x for
// `vite build --mode preview`) is untrusted data, so it is validated against an allowlist of exactly
// what a real preview build emits: a layout, a root config.json and the default Worker's
// worker.config.json. Anything else (a new binding type, a second Worker, containers, settings with an
// accountId, ...) fails closed. A toolchain upgrade that changes the output must update this list
// through review.
export const OUTPUT_DIR = '.cloudflare/output/v1';
const PR_ROOT_ENTRIES = ['.cloudflare', 'supabase'];
const LAYOUT = [
  ['', ['config.json', 'workers']],
  ['workers', ['default']],
  ['workers/default', ['assets', 'bundle', 'worker.config.json']]
];
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
const textBinding = (value) => ({ type: 'text', value });
const allowedWorker = (origin) => ({
  compatibilityFlags: ['nodejs_compat'],
  // Reachable on workers.dev only, with no per-version URLs.
  workersDev: true,
  previewUrls: false,
  // Must equal the `base.observability` value in cloudflare.config.ts exactly.
  observability: {
    enabled: true,
    headSamplingRate: 1,
    redactQueryString: true,
    logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
    traces: { enabled: true, headSamplingRate: 1, persist: true },
    issues: { enabled: false }
  },
  env: {
    APP_ORIGIN: textBinding(origin),
    WEB_PUSH_ENABLED: textBinding('false'),
    WEB_PUSH_VAPID_PUBLIC_KEY: textBinding(''),
    WEB_PUSH_VAPID_KEY_ID: textBinding(''),
    WEB_PUSH_VAPID_SUBJECT: textBinding(''),
    // Declared so `--secrets-file` uploads it (undeclared keys are dropped); the value is never in the build.
    SUPABASE_SERVICE_ROLE_KEY: { type: 'secret' }
  },
  manifest: { type: 'partial', mainModule: 'index.js', modules: {} },
  name: WORKER_NAME
});
// Values that legitimately differ per build.
const ALLOWED_SHAPES = {
  compatibilityDate: (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
};
const REQUIRED_KEYS = ['name', 'compatibilityDate', 'workersDev', 'previewUrls', 'env', 'manifest'];
const SCRIPT_FILE = /\.(?:js|mjs|cjs)$/;
const TEXT_FILE = /\.(?:js|mjs|cjs|map|html|json|webmanifest|css|txt)$/;

class PreviewError extends Error {}
const fail = (reason) => {
  throw new PreviewError(reason);
};
const text = (bytes) => Buffer.from(bytes).toString('utf8');
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Public preview tuple. The origin carries the account subdomain, so only its shape is checked. */
export function validatePreviewTarget(env) {
  const origin = env.PREVIEW_APP_ORIGIN ?? '';
  const ref = env.PREVIEW_SUPABASE_PROJECT_REF ?? '';
  if (!ORIGIN.test(origin)) fail('preview origin invalid (PREVIEW_APP_ORIGIN)');
  if (!REF.test(ref) || ref === PRODUCTION_PROJECT_REF)
    fail('preview project ref invalid (PREVIEW_SUPABASE_PROJECT_REF)');
  if (env.PREVIEW_SUPABASE_URL !== 'https://' + ref + '.supabase.co')
    fail('preview project URL mismatch (PREVIEW_SUPABASE_URL)');
  if (!PUBLISHABLE_KEY.test(env.PREVIEW_SUPABASE_PUBLISHABLE_KEY ?? ''))
    fail('preview publishable key invalid (PREVIEW_SUPABASE_PUBLISHABLE_KEY)');
  return { origin, ref, url: env.PREVIEW_SUPABASE_URL };
}

export function assertPreviewSecrets(env, names = SECRETS) {
  for (const name of names)
    if (typeof env[name] !== 'string' || env[name].trim() === '') fail('missing secret: ' + name);
}

export function assertAccountId(env) {
  if (!ACCOUNT_ID.test(env.PREVIEW_CLOUDFLARE_ACCOUNT_ID ?? ''))
    fail('cloudflare account id invalid (PREVIEW_CLOUDFLARE_ACCOUNT_ID)');
}

function findKeys(value, keys, found = []) {
  if (Array.isArray(value)) value.forEach((item) => findKeys(item, keys, found));
  else if (isRecord(value))
    for (const [key, child] of Object.entries(value)) {
      if (keys.has(key)) found.push(key);
      findKeys(child, keys, found);
    }
  return found;
}

function assertAllowlisted(config, origin) {
  const expected = allowedWorker(origin);
  for (const [key, value] of Object.entries(config)) {
    // Key names come from the artifact: echo only plain identifiers.
    const label = /^\w{1,40}$/.test(key) ? key : 'unnamed';
    const shape = Object.hasOwn(ALLOWED_SHAPES, key) ? ALLOWED_SHAPES[key] : undefined;
    if (!shape && !Object.hasOwn(expected, key)) fail('config field not allowed (' + label + ')');
    if (shape ? !shape(value) : !isDeepStrictEqual(value, expected[key]))
      fail('config value not allowed (' + label + ')');
  }
  for (const key of REQUIRED_KEYS)
    if (!Object.hasOwn(config, key)) fail('config field missing (' + key + ')');
}

/** Root config.json: producer plus a plain build of the `preview` mode, nothing else. */
function assertBuildConfig(config) {
  for (const key of Object.keys(config)) {
    const label = /^\w{1,40}$/.test(key) ? key : 'unnamed';
    if (key !== 'producer' && key !== 'buildContext')
      fail('build config field not allowed (' + label + ')');
  }
  const { producer, buildContext } = config;
  if (
    !isRecord(producer) ||
    producer.name !== '@cloudflare/vite-plugin' ||
    typeof producer.version !== 'string' ||
    !SEMVER.test(producer.version) ||
    Object.keys(producer).length !== 2
  )
    fail('build producer unexpected');
  if (!isRecord(buildContext) || Object.keys(buildContext).length !== 2)
    fail('build context invalid');
  // `isPreview` marks a Worker Preview build, which is not what `cf deploy` publishes.
  if (buildContext.isPreview !== false) fail('build is a Worker Preview build');
  if (buildContext.mode !== 'preview') fail('build mode mismatch');
}

// Wrangler-style tooling joins a trailing sourceMappingURL onto the module's directory with no
// containment check and uploads whatever it reads. The build only ever references each script's own
// sibling map, so that exact final line is the one accepted form.
function assertOwnSourceMap(file, body, artifact) {
  const first = body.indexOf('sourceMappingURL');
  if (first === -1) return;
  const reference = '//# sourceMappingURL=' + path.basename(file) + '.map';
  const code = body.trimEnd();
  if (first !== body.lastIndexOf('sourceMappingURL') || !code.endsWith('\n' + reference))
    fail('source map reference not allowed');
  if (!artifact.has(file + '.map')) fail('source map missing');
}

// Missing and unreadable entries are the same failure as a wrong type.
const typeOf = (fs, file) => fs.type(file).catch(() => 'missing');

async function walk(dir, fs, out = []) {
  for (const name of (await fs.list(dir)).sort()) {
    const file = path.join(dir, name);
    const type = await typeOf(fs, file);
    if (type === 'directory') await walk(file, fs, out);
    else if (type === 'file') out.push(file);
    else fail('unexpected artifact entry');
  }
  return out;
}

const LOCAL_ENV = /^(?:\.env(?:\..+)?|\.dev\.vars(?:\..+)?)$/;
const isLocalEnvFile = (name) => LOCAL_ENV.test(name) && !name.endsWith('.example');

/** Local env and dev-vars files in the PR root would feed the build; checked-in examples are fine. */
export async function assertNoLocalEnvFiles(root, fs) {
  if ((await fs.list(root)).some(isLocalEnvFile)) fail('local env file present');
}

const sameNames = (names, expected) =>
  names.length === expected.length &&
  [...names].sort((a, b) => a.localeCompare(b)).every((name, i) => name === expected[i]);

async function assertDirectory(fs, dir, expected) {
  if ((await typeOf(fs, dir)) !== 'directory' || !sameNames(await fs.list(dir), expected))
    fail('build output layout unexpected');
}

/**
 * SHA-256 over the whole Build Output: sorted relative paths and bytes, length-prefixed so no two
 * different trees can serialize alike. Any changed, added, removed or renamed file changes it.
 */
function directoryDigest(output, files, contents) {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const relative = path.relative(output, file).split(path.sep).join('/');
    const bytes = contents.get(file);
    hash.update(relative.length + ':' + relative + '\0' + bytes.byteLength + '\0');
    hash.update(bytes);
  }
  return hash.digest('hex');
}

function parseJson(bytes, reason) {
  try {
    const value = JSON.parse(text(bytes));
    if (!isRecord(value)) fail(reason);
    return value;
  } catch (error) {
    if (error instanceof PreviewError) throw error;
    return fail(reason);
  }
}

/**
 * Validates the exact Build Output the `cf` toolchain will deploy (.cloudflare/output/v1, written by
 * @cloudflare/vite-plugin 2.x for the preview-mode build). Returns the output path and a SHA-256 of
 * the whole directory so the deploy step can prove it deploys the same bytes.
 */
export async function checkPreviewArtifact({ root, env, fs }) {
  if (!path.isAbsolute(root)) fail('PR root invalid');
  const target = validatePreviewTarget(env);
  await assertNoLocalEnvFiles(root, fs);

  // The artifact is untrusted data and `cf` runs from this root: nothing but the Build Output and
  // the migrations may sit there (no package.json, cloudflare.config.ts or wrangler config to load).
  const rootEntries = await fs.list(root);
  if (!rootEntries.includes('.cloudflare') || rootEntries.some((n) => !PR_ROOT_ENTRIES.includes(n)))
    fail('PR root entry unexpected');
  await assertDirectory(fs, path.join(root, '.cloudflare'), ['output']);
  await assertDirectory(fs, path.join(root, '.cloudflare', 'output'), ['v1']);
  const output = path.join(root, OUTPUT_DIR);
  for (const [relative, names] of LAYOUT)
    await assertDirectory(fs, path.join(output, relative), names);
  const configFile = path.join(output, 'config.json');
  const workerFile = path.join(output, 'workers', 'default', 'worker.config.json');
  const bundleDir = path.join(output, 'workers', 'default', 'bundle');
  const assetsDir = path.join(output, 'workers', 'default', 'assets');
  for (const file of [configFile, workerFile])
    if ((await typeOf(fs, file)) !== 'file') fail('build output layout unexpected');
  if ((await typeOf(fs, bundleDir)) !== 'directory') fail('deploy entry invalid');
  if ((await typeOf(fs, assetsDir)) !== 'directory') fail('deploy assets invalid');

  assertBuildConfig(parseJson(await fs.read(configFile), 'build config malformed'));
  const config = parseJson(await fs.read(workerFile), 'deploy config malformed');
  // Named reasons for the failures an owner can act on; the allowlist below covers everything else.
  if (config.name !== WORKER_NAME) fail('worker name mismatch');
  if (findKeys(config, ROUTING_KEYS).length > 0) fail('routes or custom domains present');
  if (Object.hasOwn(config, 'triggers')) fail('cron triggers present');
  const vars = config.env;
  if (!isRecord(vars)) fail('preview vars missing');
  const value = (name) =>
    isRecord(vars[name]) && vars[name].type === 'text' ? vars[name].value : undefined;
  if (value('APP_ORIGIN') !== target.origin) fail('app origin mismatch');
  if (value('WEB_PUSH_ENABLED') !== 'false') fail('web push enabled');
  for (const name of [
    'WEB_PUSH_VAPID_PUBLIC_KEY',
    'WEB_PUSH_VAPID_KEY_ID',
    'WEB_PUSH_VAPID_SUBJECT'
  ])
    if (value(name) !== '') fail('vapid value present');
  assertAllowlisted(config, target.origin);
  if ((await typeOf(fs, path.join(bundleDir, 'index.js'))) !== 'file') fail('deploy entry invalid');

  const server = await walk(bundleDir, fs);
  const client = await walk(assetsDir, fs);
  const contents = new Map([
    [configFile, await fs.read(configFile)],
    [workerFile, await fs.read(workerFile)]
  ]);
  let serverHasProject = false;
  let clientHasProject = false;
  const artifact = new Set([...server, ...client]);
  for (const [files, side] of [
    [server, 'server'],
    [client, 'client']
  ]) {
    for (const file of files) {
      if (isLocalEnvFile(path.basename(file))) fail('local env file in build output');
      const bytes = await fs.read(file);
      contents.set(file, bytes);
      if (!TEXT_FILE.test(file)) continue;
      const body = text(bytes);
      if (SCRIPT_FILE.test(file)) assertOwnSourceMap(file, body, artifact);
      if (body.includes(PRODUCTION_PROJECT_REF) || body.includes(PRODUCTION_ORIGIN_HOST))
        fail('production target in build output');
      if (body.includes(target.url)) {
        if (side === 'server') serverHasProject = true;
        else clientHasProject = true;
      }
    }
  }
  if (!serverHasProject || !clientHasProject) fail('preview project missing from bundles');
  return {
    outputPath: output,
    outputSha256: directoryDigest(output, [...contents.keys()], contents),
    worker: WORKER_NAME,
    ...target
  };
}

function summary(io, lines) {
  if (io.env.GITHUB_STEP_SUMMARY) io.append(io.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  io.out.write(lines.join('\n') + '\n');
}

/** Guard + deploy of the exact validated Build Output; every boundary is injected. */
export async function deployPreview(io) {
  const { env, fs, exec, root, tool, runnerTemp } = io;
  assertPreviewSecrets(env, [
    'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
    'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
    'PREVIEW_CLOUDFLARE_API_TOKEN'
  ]);
  assertAccountId(env);
  if (!SHA256.test(env.GUARDED_OUTPUT_SHA256 ?? '')) fail('guarded digest missing');
  if (!path.isAbsolute(tool) || !path.isAbsolute(runnerTemp)) fail('workspace path invalid');
  const checked = await checkPreviewArtifact({ root, env, fs });
  if (checked.outputSha256 !== env.GUARDED_OUTPUT_SHA256) fail('build output changed since guard');
  // `cf` itself comes from the default-branch checkout (an absolute path, never `pnpm exec` from the
  // PR); it runs with the validated PR root as cwd because that is where Build Output is read. The
  // single default Worker in the guarded output decides the target. Minimal child env.
  const cf = path.join(tool, 'node_modules', 'cf', 'bin', 'cf');
  const dir = await fs.mkdtemp(path.join(runnerTemp, 'preview-secrets-'));
  let pending = false;
  try {
    const secretsFile = path.join(dir, 'secrets.json');
    await fs.write(
      secretsFile,
      JSON.stringify({ SUPABASE_SERVICE_ROLE_KEY: env.PREVIEW_SUPABASE_SERVICE_ROLE_KEY })
    );
    let deployed;
    try {
      // `--force`: this Worker holds nothing worth protecting, so dashboard drift (for example the
      // empty Worker the owner created) must not abort a non-interactive deploy.
      deployed = exec(
        'node',
        [cf, 'deploy', '--prebuilt', '--force', '--secrets-file', secretsFile],
        {
          cwd: root,
          env: {
            PATH: env.PATH ?? '',
            HOME: env.HOME ?? '',
            CI: 'true',
            NO_COLOR: '1',
            CF_SEND_TELEMETRY: 'false',
            CLOUDFLARE_ACCOUNT_ID: env.PREVIEW_CLOUDFLARE_ACCOUNT_ID,
            CLOUDFLARE_API_TOKEN: env.PREVIEW_CLOUDFLARE_API_TOKEN
          },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: 1_800_000
        }
      );
    } catch {
      return fail('cf execution failed');
    }
    if (deployed.status !== 0)
      fail('cf exit ' + (Number.isInteger(deployed.status) ? deployed.status : 'unavailable'));
    summary(io, [
      'Preview deploy: worker=' + WORKER_NAME,
      'Preview deploy: build output sha256=' + checked.outputSha256
    ]);
    return checked;
  } catch (error) {
    pending = true;
    throw error;
  } finally {
    // A cleanup failure never masks the real error; it surfaces only when nothing else is pending.
    try {
      await fs.remove(dir);
    } catch {
      // Never leave a silent secret behind: record the leftover directory in the run record.
      if (pending) summary(io, ['cleanup: secrets directory not removed: ' + dir]);
      else fail('cleanup: operation failed');
    }
  }
}

// Every token naming a Supabase host (wildcards included) must be exactly the preview project's pair.
function cspNamesOnlyProject(connect, ref) {
  const named = new Set(connect.split(/\s+/).filter((token) => /supabase/i.test(token)));
  return (
    named.size === 2 &&
    named.has('https://' + ref + '.supabase.co') &&
    named.has('wss://' + ref + '.supabase.co')
  );
}

async function assertLiveProject(fetch, { origin, ref }) {
  let page;
  try {
    page = await fetch(origin + '/login', {
      headers: { Accept: 'text/html' },
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
      redirect: 'error'
    });
  } catch {
    fail('request failed');
  }
  if (!page.ok) fail('preview app unavailable');
  const csp =
    page.headers.get('content-security-policy') ??
    page.headers.get('content-security-policy-report-only');
  const connect = /(?:^|;)\s*connect-src\s+([^;]*)/i.exec(csp ?? '')?.[1];
  if (!connect) fail('preview CSP missing');
  if (!cspNamesOnlyProject(connect, ref)) fail('preview CSP project mismatch');
}

const VERIFY_ATTEMPTS = 6;

/** The live app answers and its CSP names only the preview project. A new deploy takes a moment. */
export async function verifyPreview({ env, fetch, sleep }) {
  const target = validatePreviewTarget(env);
  for (let attempt = 1; ; attempt += 1) {
    try {
      await assertLiveProject(fetch, target);
      return target;
    } catch (error) {
      if (attempt === VERIFY_ATTEMPTS) throw error;
      await sleep(10_000);
    }
  }
}

export async function main(argv, io) {
  if (argv.length !== 1 || !['preflight', 'check', 'deploy', 'verify'].includes(argv[0]))
    fail('invalid command');
  const [command] = argv;
  try {
    if (command === 'preflight') {
      validatePreviewTarget(io.env);
      assertPreviewSecrets(io.env);
      assertAccountId(io.env);
      await assertNoLocalEnvFiles(io.root, io.fs);
      io.out.write('Preview preflight passed\n');
    } else if (command === 'check') {
      const checked = await checkPreviewArtifact(io);
      if (io.env.GITHUB_OUTPUT)
        io.append(io.env.GITHUB_OUTPUT, 'output_sha256=' + checked.outputSha256 + '\n');
      summary(io, [
        '## Preview build guard',
        'Worker: ' + checked.worker,
        'Supabase project ref: ' + checked.ref,
        'Build Output sha256: ' + checked.outputSha256,
        'PR SHA: ' + (io.env.PR_SHA ?? 'unknown'),
        'Routes, custom domains, cron triggers, web push: none'
      ]);
    } else if (command === 'deploy') await deployPreview(io);
    else {
      const verified = await verifyPreview(io);
      summary(io, [
        '## Preview deployment verified',
        'URL: ' + verified.origin,
        'Live CSP project: ' + verified.ref
      ]);
    }
  } catch (error) {
    const reason =
      command + ': ' + (error instanceof PreviewError ? error.message : 'operation failed');
    // The report job repeats this fixed reason on the PR.
    if (io.env.GITHUB_OUTPUT) io.append(io.env.GITHUB_OUTPUT, 'reason=' + reason + '\n');
    throw new PreviewError(reason);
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
    write: (file, bytes) => nativeFS.writeFile(file, bytes, { mode: 0o600, flag: 'wx' }),
    mkdtemp: (prefix) => nativeFS.mkdtemp(prefix),
    remove: (dir) => nativeFS.rm(dir, { recursive: true, force: true })
  };
  main(process.argv.slice(2), {
    env: process.env,
    root: process.env.PR_ROOT ?? '',
    tool: process.cwd(),
    runnerTemp: process.env.RUNNER_TEMP ?? '',
    fs,
    exec: spawnSync,
    fetch: globalThis.fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    append: appendFileSync,
    out: process.stdout
  }).catch((error) => {
    process.stderr.write(
      '[preview-deploy-guard] ' +
        (error instanceof PreviewError ? error.message : 'operation failed') +
        '\n'
    );
    process.exitCode = 1;
  });
}
