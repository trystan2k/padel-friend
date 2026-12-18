import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, constants } from 'node:fs';
import * as nativeFS from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

// Release-preview deploy driver (PAF-180). Runs ONLY from the default-branch checkout; it reads the
// release head's build output as untrusted data and never executes it. Subcommands:
//   preflight  public tuple and account ID shape, secret presence, no local env files in the release root
//   check      validate the generated flattened Wrangler config + bundles; record its digest
//   deploy     re-check, compare digest, deploy that exact file with the runtime secret
//   verify     Cloudflare active version == deploy receipt, live CSP names only the preview project
// Only fixed reasons escape this module; never attach command output, config bodies or values.

export const PREVIEW_WORKER = 'padel-friend-preview';
// Duplicated from scripts/production-migrations.mjs on purpose (production code is not imported);
// test/preview-deploy-guard.test.ts pins the two values together.
export const PRODUCTION_PROJECT_REF = 'nojecmdknaebczpfnfwa';
const PRODUCTION_ORIGIN_HOST = 'app.padelfriend.es';
const ORIGIN = /^https:\/\/padel-friend-preview\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.workers\.dev$/;
const REF = /^[a-z]{20}$/;
const PUBLISHABLE_KEY = /^sb_publishable_[\w-]+$/;
const SHA256 = /^[a-f0-9]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ACCOUNT_ID = /^[a-f0-9]{32}$/;
const SECRETS = [
  'PREVIEW_SUPABASE_ACCESS_TOKEN',
  'PREVIEW_SUPABASE_DB_PASSWORD',
  'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
  'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
  'PREVIEW_CLOUDFLARE_API_TOKEN'
];
// Routing and account-targeting keys, rejected at any depth of the generated config.
const ROUTING_KEYS = new Set([
  'route',
  'routes',
  'custom_domain',
  'pattern',
  'zone_id',
  'zone_name',
  'account_id',
  'dispatch_namespace'
]);
// The generated config is untrusted data, so it is validated against an allowlist of exactly what the
// pinned toolchain (@cloudflare/vite-plugin 1.64.0, wrangler 4.175.0) emits for the preview build.
// Anything else (a new binding type, build.command, base_dir, ...) fails closed. A toolchain upgrade
// that changes the output must update this list through review.
const EMPTY_LISTS = [
  'agent_memory',
  'ai_search',
  'ai_search_namespaces',
  'analytics_engine_datasets',
  'artifacts',
  'connect',
  'd1_databases',
  'dispatch_namespaces',
  'federated_credentials',
  'flagship',
  'hyperdrive',
  'k2',
  'kv_namespaces',
  'migrations',
  'oidc_tokens',
  'mtls_certificates',
  'pipelines',
  'r2_buckets',
  'ratelimits',
  'realtimekit',
  'secrets_store_secrets',
  'send_email',
  'services',
  'unsafe_hello_world',
  'vectorize',
  'vpc_networks',
  'vpc_services',
  'worker_loaders',
  'workflows'
];
const allowedValues = (origin) => ({
  ...Object.fromEntries(EMPTY_LISTS.map((key) => [key, []])),
  assets: { directory: '../client' },
  cloudchamber: {},
  compatibility_flags: ['nodejs_compat'],
  definedEnvironments: ['preview'],
  dev: {
    ip: 'localhost',
    local_protocol: 'http',
    upstream_protocol: 'http',
    enable_containers: true,
    generate_types: false
  },
  durable_objects: { bindings: [] },
  exports: {},
  jsx_factory: 'React.createElement',
  jsx_fragment: 'React.Fragment',
  logfwdr: { bindings: [] },
  main: 'index.js',
  name: PREVIEW_WORKER,
  no_bundle: true,
  observability: { enabled: true },
  preview_urls: false,
  python_modules: { exclude: ['**/*.pyc'] },
  queues: { producers: [], consumers: [] },
  rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] }],
  targetEnvironment: 'preview',
  topLevelName: 'padel-friend',
  triggers: { crons: [] },
  upload_source_maps: true,
  vars: {
    APP_ORIGIN: origin,
    WEB_PUSH_ENABLED: 'false',
    WEB_PUSH_VAPID_PUBLIC_KEY: '',
    WEB_PUSH_VAPID_KEY_ID: '',
    WEB_PUSH_VAPID_SUBJECT: ''
  },
  workers_dev: true
});
// Values that legitimately differ per build. Wrangler replaces both paths with its own when the
// file is passed with --config.
const ALLOWED_SHAPES = {
  compatibility_date: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value),
  configPath: (value) => typeof value === 'string',
  userConfigPath: (value) => typeof value === 'string'
};
const REQUIRED_KEYS = [
  'assets',
  'main',
  'name',
  'no_bundle',
  'preview_urls',
  'rules',
  'triggers',
  'vars',
  'workers_dev'
];
const SCRIPT_FILE = /\.(?:js|mjs|cjs)$/;
const TEXT_FILE = /\.(?:js|mjs|cjs|map|html|json|webmanifest|css|txt)$/;

class PreviewError extends Error {}
const fail = (reason) => {
  throw new PreviewError(reason);
};
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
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
  const expected = allowedValues(origin);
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

// Wrangler joins a trailing sourceMappingURL onto the module's directory with no containment check and
// uploads whatever it reads. The build only ever references each script's own sibling map, so that
// exact final line is the one accepted form.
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

/** Local env and dev-vars files in the release root would feed the build; checked-in examples are fine. */
export async function assertNoLocalEnvFiles(root, fs) {
  if ((await fs.list(root)).some(isLocalEnvFile)) fail('local env file present');
}

/**
 * Validates the exact generated config Wrangler will deploy (@cloudflare/vite-plugin 1.64.0 writes
 * .wrangler/deploy/config.json -> dist/server/wrangler.json, flattened for CLOUDFLARE_ENV).
 * Returns the config path and SHA-256 so the deploy step can prove it deploys the same bytes.
 */
export async function checkPreviewArtifact({ root, env, fs }) {
  if (!path.isAbsolute(root)) fail('release root invalid');
  const target = validatePreviewTarget(env);
  await assertNoLocalEnvFiles(root, fs);

  const pointer = path.join(root, '.wrangler', 'deploy', 'config.json');
  if ((await typeOf(fs, pointer)) !== 'file') fail('deploy pointer missing');
  let pointed;
  try {
    pointed = JSON.parse(text(await fs.read(pointer)));
  } catch {
    fail('deploy pointer malformed');
  }
  if (
    !isRecord(pointed) ||
    typeof pointed.configPath !== 'string' ||
    !Array.isArray(pointed.auxiliaryWorkers) ||
    pointed.auxiliaryWorkers.length !== 0
  )
    fail('deploy pointer malformed');
  const configPath = path.resolve(path.dirname(pointer), pointed.configPath);
  const serverDir = path.join(root, 'dist', 'server');
  const clientDir = path.join(root, 'dist', 'client');
  if (configPath !== path.join(serverDir, 'wrangler.json')) fail('deploy config path unexpected');
  if ((await typeOf(fs, configPath)) !== 'file') fail('deploy config missing');

  const bytes = await fs.read(configPath);
  let config;
  try {
    config = JSON.parse(text(bytes));
  } catch {
    fail('deploy config malformed');
  }
  if (!isRecord(config)) fail('deploy config malformed');
  // Named reasons for the failures an owner can act on; the allowlist below covers everything else.
  if (config.name !== PREVIEW_WORKER) fail('worker name mismatch');
  if (findKeys(config, ROUTING_KEYS).length > 0) fail('routes or custom domains present');
  if (config.workers_dev !== true || config.preview_urls !== false)
    fail('workers.dev flags invalid');
  if (!isDeepStrictEqual(config.triggers, { crons: [] })) fail('cron triggers present');
  const vars = config.vars;
  if (!isRecord(vars)) fail('preview vars missing');
  if (vars.APP_ORIGIN !== target.origin) fail('app origin mismatch');
  if (vars.WEB_PUSH_ENABLED !== 'false') fail('web push enabled');
  for (const name of [
    'WEB_PUSH_VAPID_PUBLIC_KEY',
    'WEB_PUSH_VAPID_KEY_ID',
    'WEB_PUSH_VAPID_SUBJECT'
  ])
    if (vars[name] !== '') fail('vapid value present');
  assertAllowlisted(config, target.origin);

  const entry = path.join(serverDir, config.main);
  if ((await typeOf(fs, entry)) !== 'file') fail('deploy entry invalid');
  if ((await typeOf(fs, clientDir)) !== 'directory') fail('deploy assets invalid');

  const server = await walk(serverDir, fs);
  const client = await walk(clientDir, fs);
  let serverHasProject = false;
  let clientHasProject = false;
  const artifact = new Set([...server, ...client]);
  for (const [files, side] of [
    [server, 'server'],
    [client, 'client']
  ]) {
    for (const file of files) {
      if (isLocalEnvFile(path.basename(file))) fail('local env file in build output');
      if (!TEXT_FILE.test(file)) continue;
      const body = text(await fs.read(file));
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
  return { configPath, configSha256: digest(bytes), worker: PREVIEW_WORKER, ...target };
}

// The receipt's single workers.dev target must be the configured origin: a same-named Worker in
// another account would otherwise be verified here while a different app answers at that origin.
function wranglerReceipt(raw, { origin, ref }) {
  const deploys = raw
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return fail('deploy receipt malformed');
      }
    })
    .filter((entry) => isRecord(entry) && entry.type === 'deploy');
  if (deploys.length !== 1) fail('deploy receipt count invalid');
  const [entry] = deploys;
  if (
    entry.worker_name !== PREVIEW_WORKER ||
    entry.worker_name_overridden !== false ||
    entry.wrangler_environment !== undefined ||
    typeof entry.version_id !== 'string' ||
    !UUID.test(entry.version_id)
  )
    fail('deploy receipt mismatch');
  if (!Array.isArray(entry.targets) || entry.targets.length === 0) fail('deploy target missing');
  if (entry.targets.length !== 1) fail('deploy target count invalid');
  if (entry.targets[0] !== origin) fail('deploy target mismatch');
  return { versionId: entry.version_id, ref };
}

function summary(io, lines) {
  if (io.env.GITHUB_STEP_SUMMARY) io.append(io.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  io.out.write(lines.join('\n') + '\n');
}

/** Guard + deploy of the exact validated file; every boundary is injected. */
export async function deployPreview(io) {
  const { env, fs, exec, root, tool, runnerTemp } = io;
  assertPreviewSecrets(env, [
    'PREVIEW_SUPABASE_SERVICE_ROLE_KEY',
    'PREVIEW_CLOUDFLARE_ACCOUNT_ID',
    'PREVIEW_CLOUDFLARE_API_TOKEN'
  ]);
  assertAccountId(env);
  if (!SHA256.test(env.GUARDED_CONFIG_SHA256 ?? '')) fail('guarded digest missing');
  if (!path.isAbsolute(tool) || !path.isAbsolute(runnerTemp)) fail('workspace path invalid');
  const checked = await checkPreviewArtifact({ root, env, fs });
  if (checked.configSha256 !== env.GUARDED_CONFIG_SHA256) fail('config changed since guard');
  const receiptFile = path.join(runnerTemp, 'preview-wrangler-receipt.ndjson');
  const dir = await fs.mkdtemp(path.join(runnerTemp, 'preview-secrets-'));
  try {
    const secretsFile = path.join(dir, 'secrets.json');
    await fs.write(
      secretsFile,
      JSON.stringify({ SUPABASE_SERVICE_ROLE_KEY: env.PREVIEW_SUPABASE_SERVICE_ROLE_KEY })
    );
    await fs.write(receiptFile, '');
    // Never --env or --name: the validated flattened file alone decides the target. Minimal child
    // env; the Wrangler binary comes from the default-branch checkout (cwd = tool), not the release.
    let result;
    try {
      result = exec(
        'pnpm',
        [
          'exec',
          'wrangler',
          'deploy',
          '--config',
          checked.configPath,
          '--secrets-file',
          secretsFile
        ],
        {
          cwd: tool,
          env: {
            PATH: env.PATH ?? '',
            HOME: env.HOME ?? '',
            CI: 'true',
            NO_COLOR: '1',
            WRANGLER_SEND_METRICS: 'false',
            WRANGLER_OUTPUT_FILE_PATH: receiptFile,
            CLOUDFLARE_ACCOUNT_ID: env.PREVIEW_CLOUDFLARE_ACCOUNT_ID,
            CLOUDFLARE_API_TOKEN: env.PREVIEW_CLOUDFLARE_API_TOKEN
          },
          encoding: 'utf8',
          stdio: ['ignore', 'ignore', 'ignore'],
          timeout: 1_800_000
        }
      );
    } catch {
      fail('wrangler execution failed');
    }
    if (result.status !== 0)
      fail('wrangler exit ' + (Number.isInteger(result.status) ? result.status : 'unavailable'));
    const receipt = wranglerReceipt(text(await fs.read(receiptFile)), checked);
    summary(io, [
      'Preview deploy: worker=' + PREVIEW_WORKER + ' version=' + receipt.versionId,
      'Preview deploy: config sha256=' + checked.configSha256
    ]);
    return receipt;
  } finally {
    try {
      await fs.remove(dir);
    } catch {
      fail('cleanup: operation failed');
    }
  }
}

async function request(fetch, url, init) {
  let response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(30_000),
      redirect: 'error'
    });
  } catch {
    fail('request failed');
  }
  return response;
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

/** Receipt version is the active Cloudflare version AND the live app's CSP names only the preview project. */
export async function verifyPreview({ env, fs, fetch, runnerTemp, sleep }) {
  assertPreviewSecrets(env, ['PREVIEW_CLOUDFLARE_ACCOUNT_ID', 'PREVIEW_CLOUDFLARE_API_TOKEN']);
  assertAccountId(env);
  const target = validatePreviewTarget(env);
  const receipt = wranglerReceipt(
    text(await fs.read(path.join(runnerTemp, 'preview-wrangler-receipt.ndjson'))),
    target
  );
  const api =
    'https://api.cloudflare.com/client/v4/accounts/' +
    env.PREVIEW_CLOUDFLARE_ACCOUNT_ID +
    '/workers/scripts/' +
    PREVIEW_WORKER +
    '/deployments';
  let active = false;
  // Bounded eventual-consistency retries; only a "not yet active" answer is retried.
  for (let attempt = 0; attempt < 5 && !active; attempt += 1) {
    if (attempt > 0) await sleep(3000);
    const response = await request(fetch, api, {
      headers: { Authorization: 'Bearer ' + env.PREVIEW_CLOUDFLARE_API_TOKEN }
    });
    if (!response.ok) fail('deployment lookup failed');
    let body;
    try {
      body = await response.json();
    } catch {
      fail('deployment response malformed');
    }
    const latest = body?.success === true ? body.result?.deployments?.[0] : undefined;
    if (!isRecord(latest) || !Array.isArray(latest.versions) || latest.versions.length === 0)
      fail('deployment response malformed');
    active =
      latest.versions.length === 1 &&
      latest.versions[0]?.percentage === 100 &&
      latest.versions[0]?.version_id === receipt.versionId;
  }
  if (!active) fail('active version mismatch');

  const page = await request(fetch, target.origin + '/login', {
    headers: { Accept: 'text/html' },
    cache: 'no-store'
  });
  if (!page.ok) fail('preview app unavailable');
  const csp =
    page.headers.get('content-security-policy') ??
    page.headers.get('content-security-policy-report-only');
  if (!csp) fail('preview CSP missing');
  const connect = /(?:^|;)\s*connect-src\s+([^;]*)/i.exec(csp)?.[1];
  if (!connect) fail('preview CSP missing');
  if (!cspNamesOnlyProject(connect, target.ref)) fail('preview CSP project mismatch');
  return { versionId: receipt.versionId, ref: target.ref };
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
        io.append(io.env.GITHUB_OUTPUT, 'config_sha256=' + checked.configSha256 + '\n');
      summary(io, [
        '## Preview build guard',
        'Worker: ' + checked.worker,
        'Supabase project ref: ' + checked.ref,
        'Generated config sha256: ' + checked.configSha256,
        'Release SHA: ' + (io.env.RELEASE_SHA ?? 'unknown'),
        'Routes, custom domains, cron triggers, web push: none'
      ]);
    } else if (command === 'deploy') await deployPreview(io);
    else {
      const verified = await verifyPreview(io);
      summary(io, [
        '## Preview deployment verified',
        'Worker: ' + PREVIEW_WORKER,
        'Active version: ' + verified.versionId,
        'Supabase project ref: ' + verified.ref,
        'Live CSP project: matches'
      ]);
    }
  } catch (error) {
    throw new PreviewError(
      command + ': ' + (error instanceof PreviewError ? error.message : 'operation failed')
    );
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
    root: process.env.RELEASE_ROOT ?? '',
    tool: process.cwd(),
    runnerTemp: process.env.RUNNER_TEMP ?? '',
    fs,
    exec: spawnSync,
    fetch: globalThis.fetch,
    sleep: (ms) => new Promise((resolve) => globalThis.setTimeout(resolve, ms)),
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
