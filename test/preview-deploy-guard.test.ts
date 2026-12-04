import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PRODUCTION_PROJECT_REF,
  checkPreviewArtifact,
  deployPreview,
  main,
  validatePreviewTarget,
  verifyPreview,
  type PreviewEnv,
  type PreviewExec,
  type PreviewFS,
  type PreviewFetch,
  type PreviewIO
} from '../scripts/preview-deploy-guard.mjs';

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn<() => never>(() => {
    throw new Error('Real executor forbidden');
  })
}));

const REF = 'abcdefghijklmnopqrst';
const SUPABASE_URL = 'https://' + REF + '.supabase.co';
const ORIGIN = 'https://padel-friend-preview.example-ci.workers.dev';
const ROOT = '/release';
const TOOL = '/trusted';
const TEMP = '/runner';
const SERVER = ROOT + '/dist/server';
const CLIENT = ROOT + '/dist/client';
const RECEIPT = TEMP + '/preview-wrangler-receipt.ndjson';
const VERSION = '023e105f-2a42-4f8b-a1c1-73f6a2a30c0f';
const ACCOUNT = 'a'.repeat(32);
const CANARY = 'canary-service-role-secret';
const PUBLIC_ENV: PreviewEnv = {
  PREVIEW_APP_ORIGIN: ORIGIN,
  PREVIEW_SUPABASE_PROJECT_REF: REF,
  PREVIEW_SUPABASE_URL: SUPABASE_URL,
  PREVIEW_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake_preview_key'
};
const SECRET_ENV: PreviewEnv = {
  PREVIEW_SUPABASE_ACCESS_TOKEN: 'canary-access-token',
  PREVIEW_SUPABASE_DB_PASSWORD: 'canary-db-password',
  PREVIEW_SUPABASE_SERVICE_ROLE_KEY: CANARY,
  PREVIEW_CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
  PREVIEW_CLOUDFLARE_API_TOKEN: 'canary-cloudflare-token'
};
const bytes = (value: string) => Buffer.from(value);

const baseVars = () => ({
  APP_ORIGIN: ORIGIN,
  WEB_PUSH_ENABLED: 'false',
  WEB_PUSH_VAPID_PUBLIC_KEY: '',
  WEB_PUSH_VAPID_KEY_ID: '',
  WEB_PUSH_VAPID_SUBJECT: ''
});
const byName = (a: string, b: string) => a.localeCompare(b);

// The full flattened file @cloudflare/vite-plugin 1.64.0 writes for CLOUDFLARE_ENV=preview, taken
// from a real fake-values build.
const EMPTY_LISTS = [
  'agent_memory',
  'ai_search',
  'ai_search_namespaces',
  'analytics_engine_datasets',
  'artifacts',
  'connect',
  'd1_databases',
  'dispatch_namespaces',
  'flagship',
  'hyperdrive',
  'k2',
  'kv_namespaces',
  'migrations',
  'mtls_certificates',
  'pipelines',
  'r2_buckets',
  'ratelimits',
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
function generatedConfig(): Record<string, unknown> {
  return {
    ...Object.fromEntries(EMPTY_LISTS.map((key) => [key, []])),
    configPath: '/build/release/wrangler.jsonc',
    userConfigPath: '/build/release/wrangler.jsonc',
    topLevelName: 'padel-friend',
    definedEnvironments: ['preview'],
    targetEnvironment: 'preview',
    compatibility_date: '2026-09-25',
    compatibility_flags: ['nodejs_compat'],
    jsx_factory: 'React.createElement',
    jsx_fragment: 'React.Fragment',
    rules: [{ type: 'ESModule', globs: ['**/*.js', '**/*.mjs'] }],
    name: 'padel-friend-preview',
    main: 'index.js',
    triggers: { crons: [] },
    assets: { directory: '../client' },
    workers_dev: true,
    preview_urls: false,
    vars: baseVars(),
    durable_objects: { bindings: [] },
    exports: {},
    cloudchamber: {},
    queues: { producers: [], consumers: [] },
    logfwdr: { bindings: [] },
    upload_source_maps: true,
    observability: { enabled: true },
    python_modules: { exclude: ['**/*.pyc'] },
    dev: {
      ip: 'localhost',
      local_protocol: 'http',
      upstream_protocol: 'http',
      enable_containers: true,
      generate_types: false
    },
    no_bundle: true
  };
}

const SERVER_SOURCE = 'export default { url: "' + SUPABASE_URL + '" };\n';
const OWN_MAP = '//# sourceMappingURL=index.js.map\n';

type Entry = { type: 'file' | 'directory' | 'symlink' | 'other'; data: Uint8Array };
function fixture(mutate: (config: Record<string, unknown>) => void = () => {}) {
  const entries = new Map<string, Entry>();
  const put = (file: string, value: string | Uint8Array, type: Entry['type'] = 'file') => {
    for (let dir = path.dirname(file); dir !== path.dirname(dir); dir = path.dirname(dir))
      if (!entries.has(dir)) entries.set(dir, { type: 'directory', data: bytes('') });
    entries.set(file, { type, data: typeof value === 'string' ? bytes(value) : value });
  };
  const fs: PreviewFS = {
    type: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error('ENOENT');
      return entry.type;
    },
    list: async (dir) =>
      [...entries.keys()]
        .filter((file) => file !== dir && path.dirname(file) === dir)
        .map((file) => path.basename(file)),
    read: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error('ENOENT');
      return entry.data;
    },
    write: async (file, value) => {
      put(file, value);
    },
    mkdtemp: async (prefix) => {
      put(prefix + 'x', '', 'directory');
      return prefix + 'x';
    },
    remove: async (dir) => {
      for (const file of [...entries.keys()])
        if (file === dir || file.startsWith(dir + '/')) entries.delete(file);
    }
  };
  const config = generatedConfig();
  mutate(config);
  put(
    ROOT + '/.wrangler/deploy/config.json',
    JSON.stringify({ configPath: '../../dist/server/wrangler.json', auxiliaryWorkers: [] })
  );
  put(SERVER + '/wrangler.json', JSON.stringify(config));
  put(SERVER + '/index.js', SERVER_SOURCE + OWN_MAP);
  put(SERVER + '/index.js.map', '{"version":3,"sources":[],"mappings":""}');
  put(CLIENT + '/assets/app.js', 'const u = "' + SUPABASE_URL + '";');
  put(TEMP, '', 'directory');
  return { fs, entries, put, config };
}

const check = (f: ReturnType<typeof fixture>, env: PreviewEnv = PUBLIC_ENV) =>
  checkPreviewArtifact({ root: ROOT, env, fs: f.fs });

describe('preview target validation', () => {
  it('accepts the canonical preview tuple', () => {
    expect(validatePreviewTarget(PUBLIC_ENV)).toEqual({
      origin: ORIGIN,
      ref: REF,
      url: SUPABASE_URL
    });
  });

  it('pins the production ref to the production migration runner', () => {
    expect(readFileSync('scripts/production-migrations.mjs', 'utf8')).toContain(
      "const PROJECT = '" + PRODUCTION_PROJECT_REF + "'"
    );
  });

  it.each([
    ['placeholder origin', { PREVIEW_APP_ORIGIN: 'https://preview.invalid' }],
    ['http origin', { PREVIEW_APP_ORIGIN: 'http://padel-friend-preview.example-ci.workers.dev' }],
    ['trailing slash', { PREVIEW_APP_ORIGIN: ORIGIN + '/' }],
    ['path', { PREVIEW_APP_ORIGIN: ORIGIN + '/login' }],
    ['port', { PREVIEW_APP_ORIGIN: ORIGIN + ':8443' }],
    [
      'credentials',
      { PREVIEW_APP_ORIGIN: 'https://user@padel-friend-preview.example-ci.workers.dev' }
    ],
    [
      'production Worker origin',
      { PREVIEW_APP_ORIGIN: 'https://padel-friend.example-ci.workers.dev' }
    ],
    ['production custom domain', { PREVIEW_APP_ORIGIN: 'https://app.padelfriend.es' }],
    ['missing origin', { PREVIEW_APP_ORIGIN: undefined }],
    [
      'production ref',
      {
        PREVIEW_SUPABASE_PROJECT_REF: PRODUCTION_PROJECT_REF,
        PREVIEW_SUPABASE_URL: 'https://' + PRODUCTION_PROJECT_REF + '.supabase.co'
      }
    ],
    [
      'local ref',
      { PREVIEW_SUPABASE_PROJECT_REF: '127.0.0.1', PREVIEW_SUPABASE_URL: 'http://127.0.0.1:54321' }
    ],
    ['uppercase ref', { PREVIEW_SUPABASE_PROJECT_REF: REF.toUpperCase() }],
    [
      'URL of another project',
      { PREVIEW_SUPABASE_URL: 'https://' + 'z'.repeat(20) + '.supabase.co' }
    ],
    ['URL with path', { PREVIEW_SUPABASE_URL: SUPABASE_URL + '/' }],
    [
      'secret key as publishable',
      { PREVIEW_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abcdefghijklmnop' }
    ],
    ['missing key', { PREVIEW_SUPABASE_PUBLISHABLE_KEY: undefined }]
  ])('rejects %s', (_label, override) => {
    expect(() => validatePreviewTarget({ ...PUBLIC_ENV, ...override })).toThrow(
      /preview (?:origin|project ref|project URL|publishable key)/
    );
  });
});

describe('generated preview artifact guard', () => {
  it('passes the generated preview artifact and returns the config digest', async () => {
    const f = fixture();
    const result = await check(f);
    expect(result).toMatchObject({
      worker: 'padel-friend-preview',
      ref: REF,
      origin: ORIGIN,
      configPath: SERVER + '/wrangler.json',
      configSha256: createHash('sha256')
        .update(await f.fs.read(SERVER + '/wrangler.json'))
        .digest('hex')
    });
  });

  it('allows checked-in env examples', async () => {
    const f = fixture();
    f.put(ROOT + '/.env.example', 'X=');
    f.put(ROOT + '/.dev.vars.example', 'X=');
    await expect(check(f)).resolves.toBeDefined();
  });

  it.each<[string, (config: Record<string, unknown>) => void, RegExp]>([
    ['production Worker name', (c) => (c.name = 'padel-friend'), /worker name mismatch/],
    ['other Worker name', (c) => (c.name = 'padel-friend-staging'), /worker name mismatch/],
    ['unflattened env block', (c) => (c.env = { preview: {} }), /config field not allowed \(env\)/],
    ['string route', (c) => (c.routes = ['app.padelfriend.es/*']), /routes or custom domains/],
    [
      'route object',
      (c) => (c.routes = [{ pattern: 'x.example.com', zone_name: 'example.com' }]),
      /routes or custom domains/
    ],
    [
      'custom domain route',
      (c) => (c.routes = [{ pattern: 'x.example.com', custom_domain: true }]),
      /routes or custom domains/
    ],
    ['singular route', (c) => (c.route = 'x.example.com/*'), /routes or custom domains/],
    [
      'nested custom_domain',
      (c) => (c.assets = { directory: '../client', custom_domain: true }),
      /routes or custom domains/
    ],
    ['zone id', (c) => (c.zone_id = 'z'), /routes or custom domains/],
    ['account override', (c) => (c.account_id = ACCOUNT), /routes or custom domains/],
    [
      'production origin string',
      (c) => (c.vars = { ...baseVars(), OTHER: 'https://app.padelfriend.es' }),
      /config value not allowed \(vars\)/
    ],
    ['workers.dev off', (c) => (c.workers_dev = false), /workers.dev flags/],
    ['version preview URLs on', (c) => (c.preview_urls = true), /workers.dev flags/],
    ['cron trigger', (c) => (c.triggers = { crons: ['*/5 * * * *'] }), /cron triggers/],
    ['missing triggers', (c) => delete c.triggers, /cron triggers/],
    [
      'kv binding',
      (c) => (c.kv_namespaces = [{ binding: 'KV', id: 'x' }]),
      /config value not allowed \(kv_namespaces\)/
    ],
    [
      'durable object binding',
      (c) => (c.durable_objects = { bindings: [{ name: 'D', class_name: 'D' }] }),
      /config value not allowed \(durable_objects\)/
    ],
    [
      'service binding',
      (c) => (c.services = [{ binding: 'S', service: 'padel-friend' }]),
      /config value not allowed \(services\)/
    ],
    [
      'placeholder origin',
      (c) => (c.vars = { ...baseVars(), APP_ORIGIN: 'https://preview.invalid' }),
      /app origin/
    ],
    [
      'other origin',
      (c) =>
        (c.vars = {
          ...baseVars(),
          APP_ORIGIN: 'https://padel-friend-preview.other.workers.dev'
        }),
      /app origin/
    ],
    ['web push on', (c) => (c.vars = { ...baseVars(), WEB_PUSH_ENABLED: 'true' }), /web push/],
    [
      'vapid public key',
      (c) => (c.vars = { ...baseVars(), WEB_PUSH_VAPID_PUBLIC_KEY: 'BJ' }),
      /vapid/
    ],
    [
      'vapid subject',
      (c) => (c.vars = { ...baseVars(), WEB_PUSH_VAPID_SUBJECT: 'mailto:a@b.c' }),
      /vapid/
    ],
    [
      'service role var',
      (c) => (c.vars = { ...baseVars(), SUPABASE_SERVICE_ROLE_KEY: 'x' }),
      /config value not allowed \(vars\)/
    ],
    ['missing vars', (c) => delete c.vars, /vars missing/],
    [
      'entry outside output',
      (c) => (c.main = '../outside.js'),
      /config value not allowed \(main\)/
    ],
    [
      'assets outside client',
      (c) => (c.assets = { directory: '../server' }),
      /config value not allowed \(assets\)/
    ]
  ])('rejects %s', async (_label, mutate, reason) => {
    await expect(check(fixture(mutate))).rejects.toThrow(reason);
  });

  // Every key the former denylist named, the logfwdr binding it missed, and unknown additions.
  it.each<[string, unknown]>([
    ['logfwdr', { bindings: [{ name: 'LOG', destination: 'x' }] }],
    ['kv_namespaces', [{ binding: 'KV', id: 'x' }]],
    ['r2_buckets', [{ binding: 'R2', bucket_name: 'x' }]],
    ['d1_databases', [{ binding: 'DB', database_id: 'x' }]],
    ['vectorize', [{ binding: 'V', index_name: 'x' }]],
    ['services', [{ binding: 'S', service: 'padel-friend' }]],
    ['queues', { producers: [{ binding: 'Q', queue: 'x' }], consumers: [] }],
    ['durable_objects', { bindings: [{ name: 'D', class_name: 'D' }] }],
    ['workflows', [{ binding: 'W' }]],
    ['hyperdrive', [{ binding: 'H', id: 'x' }]],
    ['dispatch_namespaces', [{ binding: 'N', namespace: 'x' }]],
    ['mtls_certificates', [{ binding: 'C', certificate_id: 'x' }]],
    ['analytics_engine_datasets', [{ binding: 'A' }]],
    ['send_email', [{ name: 'E' }]],
    ['pipelines', [{ binding: 'P', pipeline: 'x' }]],
    ['secrets_store_secrets', [{ binding: 'S', store_id: 'x' }]],
    ['ai', { binding: 'AI' }],
    ['browser', { binding: 'B' }],
    ['images', { binding: 'I' }],
    ['containers', [{ class_name: 'C', image: './Dockerfile' }]],
    ['migrations', [{ tag: 'v1' }]],
    ['tail_consumers', [{ service: 'padel-friend' }]],
    ['unsafe', { bindings: [{ name: 'U' }] }],
    ['build', { command: 'curl https://evil.example' }],
    ['base_dir', '../../..'],
    ['find_additional_modules', true],
    ['preserve_file_names', true],
    ['site', { bucket: '../..' }],
    ['wasm_modules', { W: '../x' }],
    ['text_blobs', { T: '../secret' }],
    ['data_blobs', { D: '../secret' }],
    ['tsconfig', '../tsconfig.json'],
    ['alias', { a: '../b' }],
    ['define', { A: '1' }],
    ['a_future_key', []],
    ['no_bundle', false],
    ['upload_source_maps', 'yes'],
    ['rules', [{ type: 'Text', globs: ['../**/*'] }]],
    ['compatibility_flags', ['nodejs_compat', 'experimental']],
    ['compatibility_date', '../x'],
    ['configPath', 7],
    ['observability', { enabled: true, logs: { destinations: ['x'] } }],
    ['assets', { directory: '../client', run_worker_first: true }],
    ['dev', { ip: 'localhost', host: 'evil.example' }],
    ['python_modules', { exclude: ['**/*.pyc'], include: ['../x'] }],
    ['durable_objects', { bindings: [], extra: 1 }],
    ['logfwdr', { bindings: [], extra: 1 }],
    ['cloudchamber', { vcpu: 1 }],
    ['exports', { D: { type: 'durable-object' } }]
  ])('rejects %s outside the allowlist', async (key, value) => {
    await expect(check(fixture((c) => (c[key] = value)))).rejects.toThrow(
      new RegExp('^config (?:field|value) not allowed \\(' + key + '\\)$')
    );
  });

  it('rejects a prototype key, hides hostile key names and requires the safety fields', async () => {
    const proto = fixture();
    proto.put(
      SERVER + '/wrangler.json',
      '{"__proto__":{"build":{"command":"id"}},' + JSON.stringify(proto.config).slice(1)
    );
    await expect(check(proto)).rejects.toThrow('config field not allowed (__proto__)');

    await expect(check(fixture((c) => (c['x '.repeat(40)] = 1)))).rejects.toThrow(
      'config field not allowed (unnamed)'
    );
    for (const key of ['assets', 'main', 'no_bundle', 'rules'])
      await expect(check(fixture((c) => delete c[key]))).rejects.toThrow(
        'config field missing (' + key + ')'
      );
  });

  it.each([
    ['parent traversal', '../../../etc/passwd'],
    ['nested traversal', 'assets/../../x.map'],
    ['absolute path', '/etc/passwd'],
    ['file URL', 'file:///etc/passwd'],
    ['URL scheme', 'https://evil.example/index.js.map'],
    ['data URL', 'data:application/json;base64,e30='],
    ['encoded traversal', '%2e%2e%2f%2e%2e%2fsecret.map'],
    ['another map', 'other.js.map'],
    ['dot-relative form', './index.js.map']
  ])('rejects a source map reference with %s', async (_label, target) => {
    for (const file of [SERVER + '/index.js', CLIENT + '/assets/app.js']) {
      const f = fixture();
      f.put(file, SERVER_SOURCE + '//# sourceMappingURL=' + target + '\n');
      await expect(check(f)).rejects.toThrow('source map reference not allowed');
    }
  });

  it.each([
    ['a second reference', '//# sourceMappingURL=../x\n' + SERVER_SOURCE + OWN_MAP],
    ['a reference that is not the last line', SERVER_SOURCE + OWN_MAP + '//# other=1\n'],
    ['the legacy comment form', SERVER_SOURCE + '//@ sourceMappingURL=index.js.map\n']
  ])('rejects %s', async (_label, body) => {
    const f = fixture();
    f.put(SERVER + '/index.js', body);
    await expect(check(f)).rejects.toThrow('source map reference not allowed');
  });

  it('accepts only an existing regular sibling map', async () => {
    await expect(check(fixture())).resolves.toBeDefined();

    const missing = fixture();
    missing.entries.delete(SERVER + '/index.js.map');
    await expect(check(missing)).rejects.toThrow('source map missing');

    const linked = fixture();
    linked.put(SERVER + '/index.js.map', '', 'symlink');
    await expect(check(linked)).rejects.toThrow('unexpected artifact entry');
  });

  it('rejects a default (production-shaped) build that carries production values', async () => {
    const f = fixture((c) => {
      c.name = 'padel-friend';
      c.triggers = { crons: ['*/5 * * * *'] };
      c.vars = { APP_ORIGIN: 'https://app.padelfriend.es', WEB_PUSH_ENABLED: 'true' };
      delete c.workers_dev;
      delete c.preview_urls;
    });
    await expect(check(f)).rejects.toThrow(/worker name mismatch/);
  });

  it('rejects missing, malformed, redirected or symlinked deploy files', async () => {
    const missing = fixture();
    missing.entries.delete(ROOT + '/.wrangler/deploy/config.json');
    await expect(check(missing)).rejects.toThrow(/pointer missing/);

    const malformed = fixture();
    malformed.put(ROOT + '/.wrangler/deploy/config.json', '{');
    await expect(check(malformed)).rejects.toThrow(/pointer malformed/);

    const redirected = fixture();
    redirected.put(
      ROOT + '/.wrangler/deploy/config.json',
      JSON.stringify({ configPath: '../../other/wrangler.json', auxiliaryWorkers: [] })
    );
    await expect(check(redirected)).rejects.toThrow(/path unexpected/);

    const traversal = fixture();
    traversal.put(
      ROOT + '/.wrangler/deploy/config.json',
      JSON.stringify({
        configPath: '../../dist/server/../../../etc/wrangler.json',
        auxiliaryWorkers: []
      })
    );
    await expect(check(traversal)).rejects.toThrow(/path unexpected/);

    const auxiliary = fixture();
    auxiliary.put(
      ROOT + '/.wrangler/deploy/config.json',
      JSON.stringify({ configPath: '../../dist/server/wrangler.json', auxiliaryWorkers: [{}] })
    );
    await expect(check(auxiliary)).rejects.toThrow(/pointer malformed/);

    const symlink = fixture();
    symlink.put(SERVER + '/wrangler.json', '{}', 'symlink');
    await expect(check(symlink)).rejects.toThrow(/config missing/);

    const badConfig = fixture();
    badConfig.put(SERVER + '/wrangler.json', 'not json');
    await expect(check(badConfig)).rejects.toThrow(/config malformed/);

    const bundleLink = fixture();
    bundleLink.put(CLIENT + '/assets/link.js', '', 'symlink');
    await expect(check(bundleLink)).rejects.toThrow(/artifact entry/);
  });

  it('rejects local env files in the release root and in the build output', async () => {
    for (const name of [
      '.env',
      '.env.local',
      '.env.production.local',
      '.dev.vars',
      '.dev.vars.preview'
    ]) {
      const f = fixture();
      f.put(ROOT + '/' + name, 'X=1');
      await expect(check(f)).rejects.toThrow(/local env file/);
    }
    for (const dir of [SERVER, CLIENT]) {
      const f = fixture();
      f.put(dir + '/.dev.vars', 'X=1');
      await expect(check(f)).rejects.toThrow(/local env file in build output/);
    }
  });

  it('requires the preview project in both bundles and no production target in any file', async () => {
    const noClient = fixture();
    noClient.put(CLIENT + '/assets/app.js', 'nothing');
    await expect(check(noClient)).rejects.toThrow(/missing from bundles/);

    const noServer = fixture();
    noServer.put(SERVER + '/index.js', 'nothing');
    await expect(check(noServer)).rejects.toThrow(/missing from bundles/);

    for (const [dir, body] of [
      [CLIENT + '/assets/app.js', 'https://' + PRODUCTION_PROJECT_REF + '.supabase.co'],
      [SERVER + '/index.js.map', 'app.padelfriend.es']
    ] as const) {
      const f = fixture();
      f.put(dir, body);
      await expect(check(f)).rejects.toThrow(/production target/);
    }
  });

  it('digest changes when a single config byte changes', async () => {
    const f = fixture();
    const before = (await check(f)).configSha256;
    f.put(SERVER + '/wrangler.json', JSON.stringify(f.config) + ' ');
    expect((await check(f)).configSha256).not.toBe(before);
  });
});

type Spawn = { args: string[]; cwd: string; env: Record<string, string> };
function deployHarness(
  options: { status?: number | null; receipt?: string; digest?: boolean } = {}
) {
  const f = fixture();
  const spawns: Spawn[] = [];
  const seen: { secrets?: string } = {};
  const exec = vi.fn<PreviewExec>((file, args, opts) => {
    expect(file).toBe('pnpm');
    spawns.push({ args, cwd: opts.cwd, env: opts.env });
    const secretsFile = args[args.indexOf('--secrets-file') + 1]!;
    seen.secrets = Buffer.from(f.entries.get(secretsFile)!.data).toString();
    const receiptFile = opts.env.WRANGLER_OUTPUT_FILE_PATH!;
    f.entries.set(receiptFile, {
      type: 'file',
      data: bytes(
        options.receipt ??
          '{"type":"wrangler-session","version":1}\n' +
            JSON.stringify({
              type: 'deploy',
              version: 1,
              worker_name: 'padel-friend-preview',
              version_id: VERSION,
              targets: [ORIGIN],
              worker_name_overridden: false
            }) +
            '\n'
      )
    });
    return { status: options.status ?? 0 };
  });
  const out: string[] = [];
  const summary: string[] = [];
  const io = async (env: PreviewEnv = {}): Promise<PreviewIO> => ({
    env: {
      ...PUBLIC_ENV,
      ...SECRET_ENV,
      PATH: '/bin',
      HOME: '/home/runner',
      GUARDED_CONFIG_SHA256: (await check(f)).configSha256,
      GITHUB_STEP_SUMMARY: '/summary',
      ...env
    },
    root: ROOT,
    tool: TOOL,
    runnerTemp: TEMP,
    fs: f.fs,
    exec,
    fetch: vi.fn<PreviewFetch>(() => Promise.reject(new Error('fetch forbidden'))),
    sleep: async () => {},
    append: (_file, text) => void summary.push(text),
    out: { write: (text) => void out.push(text) }
  });
  return { f, exec, spawns, seen, out, summary, io };
}

describe('guarded deploy', () => {
  it('deploys exactly the validated file with the runtime secret in a temporary secrets file', async () => {
    const h = deployHarness();
    const receipt = await deployPreview(await h.io());
    expect(receipt).toMatchObject({ versionId: VERSION, ref: REF });
    expect(h.exec).toHaveBeenCalledTimes(1);
    const [spawn] = h.spawns;
    expect(spawn!.args.slice(0, 5)).toEqual([
      'exec',
      'wrangler',
      'deploy',
      '--config',
      SERVER + '/wrangler.json'
    ]);
    expect(spawn!.args).toHaveLength(7);
    expect(spawn!.args.join(' ')).not.toMatch(/--env|--name|-e |CANARY|canary/);
    expect(spawn!.cwd).toBe(TOOL);
    expect(JSON.parse(h.seen.secrets!)).toEqual({ SUPABASE_SERVICE_ROLE_KEY: CANARY });
    expect(Object.keys(spawn!.env).sort(byName)).toEqual(
      [
        'CI',
        'CLOUDFLARE_ACCOUNT_ID',
        'CLOUDFLARE_API_TOKEN',
        'HOME',
        'NO_COLOR',
        'PATH',
        'WRANGLER_OUTPUT_FILE_PATH',
        'WRANGLER_SEND_METRICS'
      ].sort(byName)
    );
    expect(spawn!.env.WRANGLER_OUTPUT_FILE_PATH).toBe(RECEIPT);
    expect(JSON.stringify(spawn!.env)).not.toContain(CANARY);
    expect(JSON.stringify(spawn!.env)).not.toContain('canary-access-token');
    expect([...h.f.entries.keys()].filter((file) => file.includes('preview-secrets-'))).toEqual([]);
    expect(h.summary.join('')).toContain('worker=padel-friend-preview version=' + VERSION);
  });

  it.each<[string, Partial<Record<string, string | undefined>>]>([
    ['missing service role secret', { PREVIEW_SUPABASE_SERVICE_ROLE_KEY: '' }],
    ['missing Cloudflare token', { PREVIEW_CLOUDFLARE_API_TOKEN: undefined }],
    ['malformed account id', { PREVIEW_CLOUDFLARE_ACCOUNT_ID: 'present' }],
    ['missing guard digest', { GUARDED_CONFIG_SHA256: '' }],
    ['digest of another config', { GUARDED_CONFIG_SHA256: 'f'.repeat(64) }]
  ])('never spawns Wrangler on %s', async (_label, env) => {
    const h = deployHarness();
    await expect(deployPreview(await h.io(env as PreviewEnv))).rejects.toThrow(
      /missing secret|account id invalid|digest missing|changed since guard/
    );
    expect(h.exec).not.toHaveBeenCalled();
  });

  it('never spawns Wrangler when the config changed after the guard or names another Worker', async () => {
    const changed = deployHarness();
    const io = await changed.io();
    changed.f.put(SERVER + '/wrangler.json', JSON.stringify(changed.f.config) + ' ');
    await expect(deployPreview(io)).rejects.toThrow(/changed since guard/);
    expect(changed.exec).not.toHaveBeenCalled();

    const wrong = deployHarness();
    const wrongIo = await wrong.io();
    wrong.f.put(
      SERVER + '/wrangler.json',
      JSON.stringify({ ...wrong.f.config, name: 'padel-friend' })
    );
    await expect(deployPreview(wrongIo)).rejects.toThrow(/worker name mismatch/);
    expect(wrong.exec).not.toHaveBeenCalled();
  });

  it('fails on a Wrangler failure without leaking output and still removes the secrets file', async () => {
    const h = deployHarness({ status: 1 });
    await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', 'wrangler exit 1');
    expect([...h.f.entries.keys()].filter((file) => file.includes('preview-secrets-'))).toEqual([]);
  });

  it.each([
    [
      'wrong Worker',
      {
        type: 'deploy',
        worker_name: 'padel-friend',
        version_id: VERSION,
        worker_name_overridden: false
      }
    ],
    [
      'name override',
      {
        type: 'deploy',
        worker_name: 'padel-friend-preview',
        version_id: VERSION,
        worker_name_overridden: true
      }
    ],
    [
      'environment selected at deploy',
      {
        type: 'deploy',
        worker_name: 'padel-friend-preview',
        version_id: VERSION,
        worker_name_overridden: false,
        wrangler_environment: 'preview'
      }
    ],
    [
      'null version (dry run)',
      {
        type: 'deploy',
        worker_name: 'padel-friend-preview',
        version_id: null,
        worker_name_overridden: false
      }
    ],
    [
      'malformed version',
      {
        type: 'deploy',
        worker_name: 'padel-friend-preview',
        version_id: 'abc',
        worker_name_overridden: false
      }
    ]
  ])('rejects a deploy receipt with %s', async (_label, entry) => {
    const h = deployHarness({ receipt: JSON.stringify(entry) + '\n' });
    await expect(deployPreview(await h.io())).rejects.toThrow(/receipt mismatch/);
  });

  const OTHER_ACCOUNT = 'https://padel-friend-preview.other-account.workers.dev';
  const TARGET_CASES: Array<[string, unknown, string]> = [
    ['no targets field', undefined, 'deploy target missing'],
    ['empty targets', [], 'deploy target missing'],
    ['an extra target', [ORIGIN, 'schedule: * * * * *'], 'deploy target count invalid'],
    ['another account', [OTHER_ACCOUNT], 'deploy target mismatch'],
    ['a non-canonical form', [ORIGIN + '/'], 'deploy target mismatch']
  ];
  const receiptWith = (targets: unknown) =>
    JSON.stringify({
      type: 'deploy',
      worker_name: 'padel-friend-preview',
      version_id: VERSION,
      worker_name_overridden: false,
      targets
    }) + '\n';

  it.each(TARGET_CASES)(
    'fails deploy and verify on a receipt with %s',
    async (_label, targets, reason) => {
      const h = deployHarness({ receipt: receiptWith(targets) });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', reason);

      const v = verifyHarness();
      v.f.put(RECEIPT, receiptWith(targets));
      await expect(v.run()).rejects.toHaveProperty('message', reason);
      expect(v.fetch).not.toHaveBeenCalled();
    }
  );

  it('accepts the receipt whose only target is the configured origin', async () => {
    const h = deployHarness({ receipt: receiptWith([ORIGIN]) });
    await expect(deployPreview(await h.io())).resolves.toEqual({ versionId: VERSION, ref: REF });
  });

  it('rejects missing, duplicate and malformed receipts', async () => {
    const deploy = JSON.stringify({
      type: 'deploy',
      worker_name: 'padel-friend-preview',
      version_id: VERSION,
      worker_name_overridden: false
    });
    for (const [receipt, reason] of [
      ['{"type":"wrangler-session"}\n', /count invalid/],
      [deploy + '\n' + deploy + '\n', /count invalid/],
      ['{', /malformed/]
    ] as const) {
      const h = deployHarness({ receipt });
      await expect(deployPreview(await h.io())).rejects.toThrow(reason);
    }
  });
});

function verifyHarness(
  options: {
    versions?: unknown;
    csp?: string | null;
    cspHeader?: string;
    apiOk?: boolean;
    pageOk?: boolean;
    stale?: number;
  } = {}
) {
  const f = fixture();
  f.put(
    RECEIPT,
    JSON.stringify({
      type: 'deploy',
      worker_name: 'padel-friend-preview',
      version_id: VERSION,
      worker_name_overridden: false,
      targets: [ORIGIN]
    }) + '\n'
  );
  const urls: string[] = [];
  const inits: Array<{ redirect: string; headers: Record<string, string> }> = [];
  let stale = options.stale ?? 0;
  const goodCsp =
    "default-src 'self'; connect-src 'self' https://" +
    REF +
    '.supabase.co wss://' +
    REF +
    '.supabase.co; img-src data:';
  const fetch = vi.fn<PreviewFetch>(async (url, init) => {
    urls.push(url);
    inits.push(init);
    if (url.endsWith('/deployments')) {
      const versions =
        stale-- > 0
          ? [{ version_id: 'old', percentage: 100 }]
          : (options.versions ?? [{ version_id: VERSION, percentage: 100 }]);
      return {
        ok: options.apiOk ?? true,
        headers: { get: () => null },
        json: async () => ({ success: true, result: { deployments: [{ id: 'd', versions }] } })
      };
    }
    return {
      ok: options.pageOk ?? true,
      headers: {
        get: (name) =>
          name === (options.cspHeader ?? 'content-security-policy')
            ? options.csp === undefined
              ? goodCsp
              : options.csp
            : null
      },
      json: async () => ({})
    };
  });
  const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
  const run = () =>
    verifyPreview({
      env: { ...PUBLIC_ENV, ...SECRET_ENV },
      fs: f.fs,
      fetch,
      runnerTemp: TEMP,
      sleep
    });
  return { f, urls, inits, fetch, sleep, run };
}

describe('post-deploy verification', () => {
  it('confirms the receipt version is active and the live CSP names only the preview project', async () => {
    const h = verifyHarness();
    await expect(h.run()).resolves.toEqual({ versionId: VERSION, ref: REF });
    expect(h.urls).toEqual([
      'https://api.cloudflare.com/client/v4/accounts/' +
        ACCOUNT +
        '/workers/scripts/padel-friend-preview/deployments',
      ORIGIN + '/login'
    ]);
    expect(h.inits.every((init) => init.redirect === 'error')).toBe(true);
    expect(h.inits[1]!.headers).toEqual({ Accept: 'text/html' });
  });

  it('accepts the report-only CSP form', async () => {
    const h = verifyHarness({ cspHeader: 'content-security-policy-report-only' });
    await expect(h.run()).resolves.toBeDefined();
  });

  it('retries a not-yet-active version a bounded number of times', async () => {
    const eventual = verifyHarness({ stale: 2 });
    await expect(eventual.run()).resolves.toBeDefined();
    expect(eventual.sleep).toHaveBeenCalledTimes(2);

    const never = verifyHarness({ stale: 99 });
    await expect(never.run()).rejects.toThrow(/active version mismatch/);
    expect(never.sleep).toHaveBeenCalledTimes(4);
  });

  it.each([
    [
      'another version',
      { versions: [{ version_id: '11111111-1111-1111-1111-111111111111', percentage: 100 }] },
      /active version mismatch/
    ],
    [
      'split traffic',
      {
        versions: [
          { version_id: VERSION, percentage: 50 },
          { version_id: '11111111-1111-1111-1111-111111111111', percentage: 50 }
        ]
      },
      /active version mismatch/
    ],
    [
      'partial traffic',
      { versions: [{ version_id: VERSION, percentage: 90 }] },
      /active version mismatch/
    ],
    ['no versions', { versions: [] }, /deployment response malformed/],
    ['API failure', { apiOk: false }, /deployment lookup failed/],
    ['app failure', { pageOk: false }, /app unavailable/],
    ['missing CSP', { csp: null }, /CSP missing/],
    ['CSP without connect-src', { csp: "default-src 'self'" }, /CSP missing/],
    [
      'production project in CSP',
      {
        csp:
          "connect-src 'self' https://" +
          PRODUCTION_PROJECT_REF +
          '.supabase.co wss://' +
          PRODUCTION_PROJECT_REF +
          '.supabase.co'
      },
      /project mismatch/
    ],
    [
      'extra project in CSP',
      {
        csp:
          "connect-src 'self' https://" +
          REF +
          '.supabase.co wss://' +
          REF +
          '.supabase.co https://' +
          'z'.repeat(20) +
          '.supabase.co'
      },
      /project mismatch/
    ],
    [
      'wildcard Supabase host',
      { csp: "connect-src 'self' https://*.supabase.co" },
      /project mismatch/
    ],
    [
      'only the https origin',
      { csp: "connect-src 'self' https://" + REF + '.supabase.co' },
      /project mismatch/
    ]
  ])('fails on %s', async (_label, options, reason) => {
    await expect(verifyHarness(options).run()).rejects.toThrow(reason);
  });

  it('fails on a redirect or network error with a fixed reason', async () => {
    const h = verifyHarness();
    h.fetch.mockRejectedValue(new Error('redirect to https://evil.example ' + CANARY));
    await expect(h.run()).rejects.toHaveProperty('message', 'request failed');
  });

  it('fails when the deploy receipt is missing', async () => {
    const h = verifyHarness();
    h.f.entries.delete(RECEIPT);
    await expect(h.run()).rejects.toThrow('ENOENT');
  });
});

describe('command line', () => {
  const baseIo = (f: ReturnType<typeof fixture>, env: PreviewEnv) => {
    const out: string[] = [];
    const appended: Array<[string, string]> = [];
    const io: PreviewIO = {
      env: { ...PUBLIC_ENV, ...SECRET_ENV, ...env },
      root: ROOT,
      tool: TOOL,
      runnerTemp: TEMP,
      fs: f.fs,
      exec: vi.fn<PreviewExec>(() => {
        throw new Error('exec forbidden');
      }),
      fetch: vi.fn<PreviewFetch>(() => Promise.reject(new Error('fetch forbidden'))),
      sleep: async () => {},
      append: (file, text) => void appended.push([file, text]),
      out: { write: (text) => void out.push(text) }
    };
    return { io, out, appended };
  };

  it('rejects unknown commands', async () => {
    const { io } = baseIo(fixture(), {});
    await expect(main(['deploy', '--env', 'preview'], io)).rejects.toThrow(/invalid command/);
    await expect(main(['other'], io)).rejects.toThrow(/invalid command/);
  });

  it('preflight passes with presence markers and fails on missing secrets or local env files', async () => {
    // Presence markers, except the account ID whose shape preflight validates.
    const markers = {
      ...Object.fromEntries(Object.keys(SECRET_ENV).map((name) => [name, 'present'])),
      PREVIEW_CLOUDFLARE_ACCOUNT_ID: ACCOUNT
    };
    const ok = baseIo(fixture(), markers);
    await main(['preflight'], ok.io);
    expect(ok.out.join('')).toBe('Preview preflight passed\n');

    const missing = baseIo(fixture(), { ...markers, PREVIEW_CLOUDFLARE_API_TOKEN: '' });
    await expect(main(['preflight'], missing.io)).rejects.toThrow(
      'preflight: missing secret: PREVIEW_CLOUDFLARE_API_TOKEN'
    );

    const f = fixture();
    f.put(ROOT + '/.env', 'X=1');
    await expect(main(['preflight'], baseIo(f, markers).io)).rejects.toThrow(
      'preflight: local env file present'
    );

    await expect(
      main(['preflight'], baseIo(fixture(), { PREVIEW_APP_ORIGIN: 'https://preview.invalid' }).io)
    ).rejects.toThrow('preflight: preview origin invalid (PREVIEW_APP_ORIGIN)');

    for (const id of ['present', ACCOUNT.toUpperCase(), ACCOUNT.slice(1)])
      await expect(
        main(['preflight'], baseIo(fixture(), { ...markers, PREVIEW_CLOUDFLARE_ACCOUNT_ID: id }).io)
      ).rejects.toThrow('preflight: cloudflare account id invalid (PREVIEW_CLOUDFLARE_ACCOUNT_ID)');
  });

  it.each([
    ['PREVIEW_APP_ORIGIN', 'preview origin invalid'],
    ['PREVIEW_SUPABASE_PROJECT_REF', 'preview project ref invalid'],
    ['PREVIEW_SUPABASE_URL', 'preview project URL mismatch'],
    ['PREVIEW_SUPABASE_PUBLISHABLE_KEY', 'preview publishable key invalid']
  ])('names %s when it is the failing input', async (name, reason) => {
    await expect(
      main(['preflight'], baseIo(fixture(), { [name]: 'bad' }).io)
    ).rejects.toHaveProperty('message', 'preflight: ' + reason + ' (' + name + ')');
  });

  it('check records the digest and a sanitized summary, and prefixes failures with the command', async () => {
    const f = fixture();
    const ok = baseIo(f, {
      GITHUB_OUTPUT: '/output',
      GITHUB_STEP_SUMMARY: '/summary',
      RELEASE_SHA: 'b'.repeat(40)
    });
    await main(['check'], ok.io);
    const digest = (await check(f)).configSha256;
    expect(ok.appended).toContainEqual(['/output', 'config_sha256=' + digest + '\n']);
    const summary = ok.appended.find(([file]) => file === '/summary')![1];
    expect(summary).toContain('Worker: padel-friend-preview');
    expect(summary).toContain('Supabase project ref: ' + REF);
    expect(summary).toContain('Generated config sha256: ' + digest);
    for (const secret of Object.values(SECRET_ENV)) expect(summary).not.toContain(secret!);

    const bad = fixture((c) => (c.name = 'padel-friend'));
    await expect(main(['check'], baseIo(bad, {}).io)).rejects.toThrow(
      'check: worker name mismatch'
    );
  });

  it('replaces unexpected exceptions with a fixed reason', async () => {
    const f = fixture();
    f.fs.list = async () => {
      throw new Error(CANARY);
    };
    await expect(main(['check'], baseIo(f, {}).io)).rejects.toHaveProperty(
      'message',
      'check: operation failed'
    );
  });
});
