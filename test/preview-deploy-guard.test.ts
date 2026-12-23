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
const ROOT = '/pr';
const TOOL = '/trusted';
const TEMP = '/runner';
const CF = TOOL + '/node_modules/cf/bin/cf';
const OUTPUT = ROOT + '/.cloudflare/output/v1';
const DEFAULT_WORKER = OUTPUT + '/workers/default';
const CONFIG = OUTPUT + '/config.json';
const WORKER_CONFIG = DEFAULT_WORKER + '/worker.config.json';
const BUNDLE = DEFAULT_WORKER + '/bundle';
const ASSETS = DEFAULT_WORKER + '/assets';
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
  PREVIEW_CLOUDFLARE_API_TOKEN: 'canary-cloudflare-token',
  PREVIEW_TEST_USER_PASSWORD: 'canary-test-password'
};
const bytes = (value: string) => Buffer.from(value);

const text = (value: string) => ({ type: 'text', value });
const baseVars = (): Record<string, unknown> => ({
  APP_ORIGIN: text(ORIGIN),
  WEB_PUSH_ENABLED: text('false'),
  WEB_PUSH_VAPID_PUBLIC_KEY: text(''),
  WEB_PUSH_VAPID_KEY_ID: text(''),
  WEB_PUSH_VAPID_SUBJECT: text(''),
  SUPABASE_SERVICE_ROLE_KEY: { type: 'secret' }
});

// Both files are what @cloudflare/vite-plugin 2.2.0 wrote for a real `pnpm build:preview` with fake
// public values (only the origin differs per test); the layout around them is that build's layout.
// The dashboard settings of the `padel-friend` Worker, as the build writes them (camelCase).
const observability = () => ({
  enabled: true,
  headSamplingRate: 1,
  redactQueryString: true,
  logs: { enabled: true, headSamplingRate: 1, invocationLogs: true, persist: true },
  traces: { enabled: true, headSamplingRate: 1, persist: true },
  issues: { enabled: false }
});
function generatedBuildConfig(): Record<string, unknown> {
  return {
    producer: { name: '@cloudflare/vite-plugin', version: '2.2.0' },
    buildContext: { isPreview: false, mode: 'preview' }
  };
}
function generatedWorkerConfig(): Record<string, unknown> {
  return {
    name: 'padel-friend-preview',
    compatibilityDate: '2026-09-25',
    compatibilityFlags: ['nodejs_compat'],
    observability: observability(),
    workersDev: true,
    previewUrls: false,
    env: baseVars(),
    manifest: { type: 'partial', mainModule: 'index.js', modules: {} }
  };
}

const SERVER_SOURCE = 'export default { url: "' + SUPABASE_URL + '" };\n';
const OWN_MAP = '//# sourceMappingURL=index.js.map\n';

type Entry = { type: 'file' | 'directory' | 'symlink' | 'other'; data: Uint8Array };
function fixture(
  mutate: (config: Record<string, unknown>) => void = () => {},
  mutateBuild: (config: Record<string, unknown>) => void = () => {}
) {
  const failRemove = { on: false };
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
      if (failRemove.on) throw new Error(CANARY);
      for (const file of [...entries.keys()])
        if (file === dir || file.startsWith(dir + '/')) entries.delete(file);
    }
  };
  const config = generatedWorkerConfig();
  mutate(config);
  const buildConfig = generatedBuildConfig();
  mutateBuild(buildConfig);
  put(CONFIG, JSON.stringify(buildConfig));
  put(WORKER_CONFIG, JSON.stringify(config));
  put(BUNDLE + '/index.js', SERVER_SOURCE + OWN_MAP);
  put(BUNDLE + '/index.js.map', '{"version":3,"sources":[],"mappings":""}');
  put(ASSETS + '/assets/app.js', 'const u = "' + SUPABASE_URL + '";');
  put(ASSETS + '/manifest.webmanifest', '{}');
  // The release's migrations travel in the same artifact; they are not part of the Build Output.
  put(ROOT + '/supabase/migrations/20260101000000_init.sql', 'select 1;');
  put(TEMP, '', 'directory');
  return { fs, entries, put, config, failRemove };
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
      'the former release preview origin',
      { PREVIEW_APP_ORIGIN: 'https://release-padel-friend.example-ci.workers.dev' }
    ],
    ['extra label', { PREVIEW_APP_ORIGIN: 'https://padel-friend-preview.a.b.workers.dev' }],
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

// Independent re-implementation of the documented digest: sorted relative paths and bytes.
function expectedDigest(f: ReturnType<typeof fixture>) {
  const hash = createHash('sha256');
  const files = [...f.entries.entries()]
    .filter(([file, entry]) => entry.type === 'file' && file.startsWith(OUTPUT + '/'))
    .map(([file, entry]) => [file.slice(OUTPUT.length + 1), entry.data] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [relative, data] of files) {
    hash.update(relative.length + ':' + relative + '\0' + data.byteLength + '\0');
    hash.update(data);
  }
  return hash.digest('hex');
}

describe('preview Build Output guard', () => {
  it('passes the generated preview Build Output and returns the whole-directory digest', async () => {
    const f = fixture();
    expect(await check(f)).toMatchObject({
      worker: 'padel-friend-preview',
      ref: REF,
      origin: ORIGIN,
      outputPath: OUTPUT,
      outputSha256: expectedDigest(f)
    });
  });

  it('keeps checked-in env examples out of the preflight failure but not in the PR root', async () => {
    const f = fixture();
    f.put(ROOT + '/.env.example', 'X=');
    // The preflight ignores examples; the artifact check only accepts the Build Output and migrations.
    await expect(check(f)).rejects.toThrow(/PR root entry unexpected/);
  });

  it.each(['package.json', 'cloudflare.config.ts', 'node_modules', 'src', '.npmrc'])(
    'rejects an unexpected PR root entry (%s) that `cf` could load',
    async (name) => {
      const f = fixture();
      f.put(ROOT + '/' + name, 'x');
      await expect(check(f)).rejects.toThrow(/PR root entry unexpected/);
    }
  );

  it('requires the .cloudflare directory and rejects anything beside output/v1', async () => {
    const missing = fixture();
    for (const file of [...missing.entries.keys()])
      if (file.startsWith(ROOT + '/.cloudflare')) missing.entries.delete(file);
    await expect(check(missing)).rejects.toThrow(/PR root entry unexpected/);

    for (const extra of [ROOT + '/.cloudflare/state/x', ROOT + '/.cloudflare/types/index.d.ts']) {
      const f = fixture();
      f.put(extra, 'x');
      await expect(check(f)).rejects.toThrow(/build output layout unexpected/);
    }
    const second = fixture();
    second.put(ROOT + '/.cloudflare/output/v2/config.json', '{}');
    await expect(check(second)).rejects.toThrow(/build output layout unexpected/);
  });

  it.each<[string, string]>([
    ['a second Worker', OUTPUT + '/workers/other/worker.config.json'],
    ['a prerender Worker', OUTPUT + '/workers/prerender/worker.config.json'],
    ['a container definition', OUTPUT + '/containers/x/container.config.json'],
    ['a root file', OUTPUT + '/extra.json'],
    ['a Worker-level file', DEFAULT_WORKER + '/extra.js']
  ])('rejects %s in the Build Output layout', async (_label, file) => {
    const f = fixture();
    f.put(file, '{}');
    await expect(check(f)).rejects.toThrow(/build output layout unexpected/);
  });

  it('rejects a missing bundle, assets directory or config file', async () => {
    for (const dir of [BUNDLE, ASSETS]) {
      const f = fixture();
      for (const file of [...f.entries.keys()]) if (file.startsWith(dir)) f.entries.delete(file);
      await expect(check(f)).rejects.toThrow(/build output layout unexpected/);
    }
    for (const file of [CONFIG, WORKER_CONFIG]) {
      const f = fixture();
      f.entries.delete(file);
      await expect(check(f)).rejects.toThrow(/build output layout unexpected/);
    }
    const noEntry = fixture();
    noEntry.entries.delete(BUNDLE + '/index.js');
    noEntry.put(BUNDLE + '/other.js', SERVER_SOURCE);
    await expect(check(noEntry)).rejects.toThrow(/deploy entry invalid/);
  });

  describe('recorded build context', () => {
    it.each<[string, (config: Record<string, unknown>) => void, RegExp]>([
      [
        'the production mode',
        (c) => (c.buildContext = { isPreview: false, mode: 'production' }),
        /build mode mismatch/
      ],
      [
        'the e2e mode',
        (c) => (c.buildContext = { isPreview: false, mode: 'e2e' }),
        /build mode mismatch/
      ],
      [
        'a Worker Preview build',
        (c) => (c.buildContext = { isPreview: true, mode: 'preview' }),
        /build is a Worker Preview build/
      ],
      [
        'a missing isPreview flag',
        (c) => (c.buildContext = { mode: 'preview', other: 1 }),
        /build is a Worker Preview build/
      ],
      ['a missing mode', (c) => (c.buildContext = { isPreview: false }), /build context invalid/],
      [
        'an extra build context field',
        (c) => (c.buildContext = { isPreview: false, mode: 'preview', extra: 1 }),
        /build context invalid/
      ],
      ['no build context', (c) => delete c.buildContext, /build context invalid/],
      [
        'another producer',
        (c) => (c.producer = { name: 'wrangler', version: '4.175.0' }),
        /build producer unexpected/
      ],
      [
        'a malformed producer version',
        (c) => (c.producer = { name: '@cloudflare/vite-plugin', version: '../x' }),
        /build producer unexpected/
      ],
      [
        'recorded settings (an account id)',
        (c) => (c.settings = { accountId: ACCOUNT }),
        /build config field not allowed \(settings\)/
      ],
      ['an unknown field', (c) => (c.extra = true), /build config field not allowed \(extra\)/]
    ])('rejects %s', async (_label, mutate, reason) => {
      await expect(check(fixture(undefined, mutate))).rejects.toThrow(reason);
    });

    it('accepts a newer plugin version of the same producer', async () => {
      const f = fixture(
        undefined,
        (c) => (c.producer = { name: '@cloudflare/vite-plugin', version: '2.3.1' })
      );
      await expect(check(f)).resolves.toBeDefined();
    });

    it('rejects a default (production-shaped) build that carries production values', async () => {
      const f = fixture(
        (c) => {
          c.name = 'padel-friend';
          c.triggers = [{ type: 'scheduled', schedule: '*/5 * * * *' }];
          c.env = {
            APP_ORIGIN: text('https://app.padelfriend.es'),
            WEB_PUSH_ENABLED: text('true')
          };
        },
        (c) => (c.buildContext = { isPreview: false, mode: 'production' })
      );
      await expect(check(f)).rejects.toThrow(/build mode mismatch/);
      const nameOnly = fixture((c) => (c.name = 'padel-friend'));
      await expect(check(nameOnly)).rejects.toThrow(/worker name mismatch/);
    });
  });

  it.each<[string, (config: Record<string, unknown>) => void, RegExp]>([
    ['the production Worker name', (c) => (c.name = 'padel-friend'), /worker name mismatch/],
    ['version URLs', (c) => (c.previewUrls = true), /config value not allowed \(previewUrls\)/],
    ['no workers.dev', (c) => (c.workersDev = false), /config value not allowed \(workersDev\)/],
    ['other Worker name', (c) => (c.name = 'padel-friend-staging'), /worker name mismatch/],
    ['routes', (c) => (c.routes = ['app.padelfriend.es/*']), /routes or custom domains/],
    [
      'route object',
      (c) => (c.routes = [{ pattern: 'x.example.com', zone_name: 'example.com' }]),
      /routes or custom domains/
    ],
    [
      'custom domains',
      (c) => (c.domains = [{ hostname: 'x.example.com' }]),
      /routes or custom domains/
    ],
    ['singular route', (c) => (c.route = 'x.example.com/*'), /routes or custom domains/],
    [
      'nested custom_domain',
      (c) => (c.assets = { directory: '../client', custom_domain: true }),
      /routes or custom domains/
    ],
    ['zone id', (c) => (c.zone_id = 'z'), /routes or custom domains/],
    ['account override', (c) => (c.accountId = ACCOUNT), /routes or custom domains/],
    [
      'cron trigger',
      (c) => (c.triggers = [{ type: 'scheduled', schedule: '*/5 * * * *' }]),
      /cron triggers/
    ],
    ['empty triggers key', (c) => (c.triggers = []), /cron triggers/],
    [
      'production origin as another var',
      (c) => (c.env = { ...baseVars(), OTHER: text('https://app.padelfriend.es') }),
      /config value not allowed \(env\)/
    ],
    [
      'placeholder origin',
      (c) => (c.env = { ...baseVars(), APP_ORIGIN: text('https://preview.invalid') }),
      /app origin/
    ],
    [
      'other origin',
      (c) =>
        (c.env = {
          ...baseVars(),
          APP_ORIGIN: text('https://padel-friend-preview.other.workers.dev')
        }),
      /app origin/
    ],
    [
      'origin as a secret binding',
      (c) => (c.env = { ...baseVars(), APP_ORIGIN: { type: 'secret' } }),
      /app origin/
    ],
    ['web push on', (c) => (c.env = { ...baseVars(), WEB_PUSH_ENABLED: text('true') }), /web push/],
    [
      'vapid public key',
      (c) => (c.env = { ...baseVars(), WEB_PUSH_VAPID_PUBLIC_KEY: text('BJ') }),
      /vapid/
    ],
    [
      'vapid subject',
      (c) => (c.env = { ...baseVars(), WEB_PUSH_VAPID_SUBJECT: text('mailto:a@b.c') }),
      /vapid/
    ],
    [
      'service role var',
      (c) => (c.env = { ...baseVars(), SUPABASE_SERVICE_ROLE_KEY: text('x') }),
      /config value not allowed \(env\)/
    ],
    [
      'another declared secret binding',
      (c) => (c.env = { ...baseVars(), WEB_PUSH_VAPID_PRIVATE_KEY: { type: 'secret' } }),
      /config value not allowed \(env\)/
    ],
    [
      'a missing service-key secret declaration (it would never be uploaded)',
      (c) => {
        const { SUPABASE_SERVICE_ROLE_KEY: _key, ...rest } = baseVars();
        c.env = rest;
      },
      /config value not allowed \(env\)/
    ],
    ['missing env', (c) => delete c.env, /vars missing/],
    [
      'entry outside the bundle',
      (c) => (c.manifest = { type: 'partial', mainModule: '../outside.js', modules: {} }),
      /config value not allowed \(manifest\)/
    ]
  ])('rejects %s', async (_label, mutate, reason) => {
    await expect(check(fixture(mutate))).rejects.toThrow(reason);
  });

  // Binding types and settings a Worker config could carry, plus unknown additions.
  it.each<[string, unknown]>([
    ['kv', { type: 'kv', id: 'x' }],
    ['r2', { type: 'r2', bucketName: 'x' }],
    ['d1', { type: 'd1', id: 'x' }],
    ['services', [{ binding: 'S', service: 'padel-friend' }]],
    ['exports', { D: { type: 'durable-object' } }],
    ['containers', [{ image: './Dockerfile' }]],
    ['tailConsumers', [{ service: 'padel-friend' }]],
    ['unsafe', { bindings: [{ name: 'U' }] }],
    ['assets', { run_worker_first: true }],
    ['cache', { enabled: true }],
    ['placement', { mode: 'smart' }],
    ['logpush', true],
    ['limits', { cpuMs: 1 }],
    ['experimental', { x: 1 }],
    ['access', { allowedIdps: [] }],
    ['images', { x: 1 }],
    ['build', { command: 'curl https://evil.example' }],
    ['entrypoint', '../../evil.ts'],
    ['a_future_key', []],
    ['compatibilityFlags', ['nodejs_compat', 'experimental']],
    ['compatibilityDate', '../x'],
    ['observability', { enabled: true, logs: { destinations: ['x'] } }],
    [
      'observability',
      { ...observability(), logs: { ...observability().logs, headSamplingRate: 0.5 } }
    ],
    ['manifest', { type: 'partial', mainModule: 'index.js', modules: { 'x.js': 'y' } }]
  ])('rejects %s outside the allowlist', async (key, value) => {
    await expect(check(fixture((c) => (c[key] = value)))).rejects.toThrow(
      new RegExp('^config (?:field|value) not allowed \\(' + key + '\\)$')
    );
  });

  it('rejects a prototype key, hides hostile key names and requires the safety fields', async () => {
    const proto = fixture();
    proto.put(
      WORKER_CONFIG,
      '{"__proto__":{"build":{"command":"id"}},' + JSON.stringify(proto.config).slice(1)
    );
    await expect(check(proto)).rejects.toThrow('config field not allowed (__proto__)');

    await expect(check(fixture((c) => (c['x '.repeat(40)] = 1)))).rejects.toThrow(
      'config field not allowed (unnamed)'
    );
    for (const key of ['compatibilityDate', 'manifest'])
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
    for (const file of [BUNDLE + '/index.js', ASSETS + '/assets/app.js']) {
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
    f.put(BUNDLE + '/index.js', body);
    await expect(check(f)).rejects.toThrow('source map reference not allowed');
  });

  it('accepts only an existing regular sibling map', async () => {
    await expect(check(fixture())).resolves.toBeDefined();

    const missing = fixture();
    missing.entries.delete(BUNDLE + '/index.js.map');
    await expect(check(missing)).rejects.toThrow('source map missing');

    const linked = fixture();
    linked.put(BUNDLE + '/index.js.map', '', 'symlink');
    await expect(check(linked)).rejects.toThrow('unexpected artifact entry');
  });

  it('rejects malformed, symlinked or non-object config files', async () => {
    const symlink = fixture();
    symlink.put(WORKER_CONFIG, '{}', 'symlink');
    await expect(check(symlink)).rejects.toThrow(/build output layout unexpected/);

    const badConfig = fixture();
    badConfig.put(WORKER_CONFIG, 'not json');
    await expect(check(badConfig)).rejects.toThrow(/deploy config malformed/);

    const array = fixture();
    array.put(WORKER_CONFIG, '[]');
    await expect(check(array)).rejects.toThrow(/deploy config malformed/);

    const badBuild = fixture();
    badBuild.put(CONFIG, '{');
    await expect(check(badBuild)).rejects.toThrow(/build config malformed/);

    for (const dir of [ASSETS, BUNDLE]) {
      const bundleLink = fixture();
      bundleLink.put(dir + '/assets/link.js', '', 'symlink');
      await expect(check(bundleLink)).rejects.toThrow(/artifact entry/);
    }
    const dirLink = fixture();
    dirLink.put(DEFAULT_WORKER + '/bundle', '', 'symlink');
    await expect(check(dirLink)).rejects.toThrow(/deploy entry invalid/);
  });

  it('rejects local env files in the PR root and in the build output', async () => {
    for (const name of [
      '.env',
      '.env.local',
      '.env.preview',
      '.env.production.local',
      '.dev.vars',
      '.dev.vars.preview',
      '.dev.vars.e2e'
    ]) {
      const f = fixture();
      f.put(ROOT + '/' + name, 'X=1');
      await expect(check(f)).rejects.toThrow(/local env file/);
    }
    for (const dir of [BUNDLE, ASSETS, ASSETS + '/assets']) {
      for (const name of ['.dev.vars', '.env', '.env.preview']) {
        const f = fixture();
        f.put(dir + '/' + name, 'X=1');
        await expect(check(f)).rejects.toThrow(/local env file in build output/);
      }
    }
  });

  it('requires the preview project in both bundles and no production target in any file', async () => {
    const noClient = fixture();
    noClient.put(ASSETS + '/assets/app.js', 'nothing');
    await expect(check(noClient)).rejects.toThrow(/missing from bundles/);

    const noServer = fixture();
    noServer.put(BUNDLE + '/index.js', 'nothing');
    await expect(check(noServer)).rejects.toThrow(/missing from bundles/);

    for (const [file, body] of [
      [ASSETS + '/assets/app.js', 'https://' + PRODUCTION_PROJECT_REF + '.supabase.co'],
      [BUNDLE + '/index.js.map', 'app.padelfriend.es']
    ] as const) {
      const f = fixture();
      f.put(file, body);
      await expect(check(f)).rejects.toThrow(/production target/);
    }
  });

  describe('directory digest', () => {
    const digestOf = async (f: ReturnType<typeof fixture>) => (await check(f)).outputSha256;

    it.each<[string, (f: ReturnType<typeof fixture>) => void]>([
      ['a config.json byte', (f) => f.put(CONFIG, JSON.stringify(generatedBuildConfig()) + ' ')],
      ['a worker config byte', (f) => f.put(WORKER_CONFIG, JSON.stringify(f.config) + ' ')],
      [
        'a server bundle byte',
        (f) => f.put(BUNDLE + '/index.js', SERVER_SOURCE + '//x\n' + OWN_MAP)
      ],
      ['a source map byte', (f) => f.put(BUNDLE + '/index.js.map', '{"version":3}')],
      ['an asset byte', (f) => f.put(ASSETS + '/manifest.webmanifest', '{"x":1}')],
      ['a new asset', (f) => f.put(ASSETS + '/new.txt', 'x')],
      ['a removed asset', (f) => void f.entries.delete(ASSETS + '/manifest.webmanifest')],
      [
        'a renamed asset',
        (f) => {
          f.entries.delete(ASSETS + '/manifest.webmanifest');
          f.put(ASSETS + '/manifest2.webmanifest', '{}');
        }
      ]
    ])('changes on %s', async (_label, change) => {
      const f = fixture();
      const before = await digestOf(f);
      change(f);
      expect(await digestOf(f)).not.toBe(before);
    });

    it('is stable for identical trees and ignores files outside the Build Output', async () => {
      const a = fixture();
      const b = fixture();
      expect(await digestOf(a)).toBe(await digestOf(b));
      b.put(ROOT + '/supabase/migrations/20260102000000_more.sql', 'select 2;');
      expect(await digestOf(b)).toBe(await digestOf(a));
    });

    it('does not let concatenation ambiguity collide two different trees', async () => {
      const a = fixture();
      const b = fixture();
      a.put(ASSETS + '/a', 'bc');
      b.put(ASSETS + '/ab', 'c');
      expect(await digestOf(a)).not.toBe(await digestOf(b));
    });
  });
});

describe('guarded deploy', () => {
  async function harness(
    result: { status: number | null } | Error = { status: 0 },
    env: PreviewEnv = {}
  ) {
    const f = fixture();
    const spawns: Array<{ file: string; args: string[]; options: Parameters<PreviewExec>[2] }> = [];
    let secrets: string | undefined;
    const lines: string[] = [];
    const io: PreviewIO = {
      env: {
        ...PUBLIC_ENV,
        ...SECRET_ENV,
        PATH: '/bin',
        HOME: '/home',
        GUARDED_OUTPUT_SHA256: (await check(f)).outputSha256,
        ...env
      },
      root: ROOT,
      tool: TOOL,
      runnerTemp: TEMP,
      fs: f.fs,
      exec: (file, args, options) => {
        spawns.push({ file, args, options });
        secrets = Buffer.from(f.entries.get(args.at(-1)!)!.data).toString();
        if (result instanceof Error) throw result;
        return { ...result, stdout: CANARY };
      },
      fetch: () => Promise.reject(new Error('fetch forbidden')),
      sleep: async () => {},
      append: () => {},
      out: { write: (line) => void lines.push(line) }
    };
    const leftovers = () =>
      [...f.entries.keys()].filter((file) => file.includes('preview-secrets'));
    return { f, io, spawns, lines, leftovers, secrets: () => secrets };
  }

  it('deploys the validated Build Output with only the service key as a secret', async () => {
    const h = await harness();
    await deployPreview(h.io);
    expect(h.spawns).toHaveLength(1);
    const { file, args, options } = h.spawns[0]!;
    expect(file).toBe('node');
    expect(args.slice(0, -1)).toEqual([CF, 'deploy', '--prebuilt', '--force', '--secrets-file']);
    expect(options.cwd).toBe(ROOT);
    expect(options.stdio).toEqual(['ignore', 'pipe', 'ignore']);
    expect(options.env).toEqual({
      PATH: '/bin',
      HOME: '/home',
      CI: 'true',
      NO_COLOR: '1',
      CF_SEND_TELEMETRY: 'false',
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
      CLOUDFLARE_API_TOKEN: 'canary-cloudflare-token'
    });
    expect(JSON.parse(h.secrets()!)).toEqual({ SUPABASE_SERVICE_ROLE_KEY: CANARY });
    expect(h.leftovers()).toEqual([]);
    expect(h.lines.join('')).not.toContain(CANARY);
  });

  it.each<[string, PreviewEnv, string]>([
    ['no digest', { GUARDED_OUTPUT_SHA256: '' }, 'guarded digest missing'],
    [
      'another digest',
      { GUARDED_OUTPUT_SHA256: '0'.repeat(64) },
      'build output changed since guard'
    ],
    ['no token', { PREVIEW_CLOUDFLARE_API_TOKEN: '' }, 'missing secret'],
    ['a bad account id', { PREVIEW_CLOUDFLARE_ACCOUNT_ID: 'x' }, 'account id invalid']
  ])('never spawns cf with %s', async (_label, env, reason) => {
    const h = await harness({ status: 0 }, env);
    await expect(deployPreview(h.io)).rejects.toThrow(reason);
    expect(h.spawns).toEqual([]);
  });

  it('never spawns cf when a byte changed after the guard', async () => {
    const h = await harness();
    h.f.put(ASSETS + '/manifest.webmanifest', '{"x":1}');
    await expect(deployPreview(h.io)).rejects.toThrow('build output changed since guard');
    expect(h.spawns).toEqual([]);
  });

  it.each<[string, { status: number | null } | Error, string]>([
    ['an exit code', { status: 1 }, 'cf exit 1'],
    ['no exit code', { status: null }, 'cf exit unavailable'],
    ['a spawn error', new Error(CANARY), 'cf execution failed']
  ])(
    'fails on %s without leaking output and removes the secrets file',
    async (_label, result, reason) => {
      const h = await harness(result);
      await expect(deployPreview(h.io)).rejects.toHaveProperty('message', reason);
      expect(h.leftovers()).toEqual([]);
    }
  );

  it('surfaces a cleanup failure, without masking an earlier error', async () => {
    const ok = await harness();
    ok.f.failRemove.on = true;
    await expect(deployPreview(ok.io)).rejects.toThrow('cleanup: operation failed');
    const failed = await harness({ status: 1 });
    failed.f.failRemove.on = true;
    await expect(deployPreview(failed.io)).rejects.toThrow('cf exit 1');
    expect(failed.lines.join('')).toContain('secrets directory not removed');
  });
});

describe('post-deploy verification', () => {
  const good =
    "default-src 'self'; connect-src 'self' " + SUPABASE_URL + ' wss://' + REF + '.supabase.co';
  function io(pages: Array<{ ok?: boolean; csp?: string; header?: string } | Error>) {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const fetch: PreviewFetch = async (url) => {
      calls.push(url);
      const page = pages[Math.min(calls.length, pages.length) - 1]!;
      if (page instanceof Error) throw page;
      return {
        ok: page.ok ?? true,
        headers: {
          get: (name) =>
            name === (page.header ?? 'content-security-policy') ? (page.csp ?? good) : null
        }
      };
    };
    return {
      calls,
      sleeps,
      io: { env: PUBLIC_ENV, fetch, sleep: async (ms: number) => void sleeps.push(ms) }
    };
  }

  it('confirms the live CSP names only the preview project', async () => {
    const h = io([{}]);
    await expect(verifyPreview(h.io)).resolves.toMatchObject({ ref: REF });
    expect(h.calls).toEqual([ORIGIN + '/login']);
  });

  it('accepts the report-only CSP form', async () => {
    await expect(
      verifyPreview(io([{ header: 'content-security-policy-report-only' }]).io)
    ).resolves.toBeDefined();
  });

  it('retries while a new deploy is still propagating', async () => {
    const h = io([{ ok: false }, new Error('reset'), {}]);
    await expect(verifyPreview(h.io)).resolves.toBeDefined();
    expect(h.sleeps).toHaveLength(2);
  });

  it.each<[string, Parameters<typeof io>[0][number], string]>([
    ['an unavailable app', { ok: false }, 'preview app unavailable'],
    ['a network error', new Error(CANARY), 'request failed'],
    ['no CSP', { header: 'other' }, 'preview CSP missing'],
    [
      'another project',
      { csp: good.replaceAll(REF, 'z'.repeat(20)) },
      'preview CSP project mismatch'
    ],
    [
      'an additional project',
      { csp: good + ' https://' + PRODUCTION_PROJECT_REF + '.supabase.co' },
      'preview CSP project mismatch'
    ],
    ['a wildcard', { csp: good + ' https://*.supabase.co' }, 'preview CSP project mismatch']
  ])('fails on %s', async (_label, page, reason) => {
    const h = io([page]);
    await expect(verifyPreview(h.io)).rejects.toHaveProperty('message', reason);
    expect(h.calls).toHaveLength(6);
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
      append: (file, line) => void appended.push([file, line]),
      out: { write: (line) => void out.push(line) }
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

    const missing = baseIo(fixture(), { ...markers, PREVIEW_TEST_USER_PASSWORD: '' });
    await expect(main(['preflight'], missing.io)).rejects.toThrow(
      'preflight: missing secret: PREVIEW_TEST_USER_PASSWORD'
    );

    const f = fixture();
    f.put(ROOT + '/.env', 'X=1');
    await expect(main(['preflight'], baseIo(f, markers).io)).rejects.toThrow(
      'preflight: local env file present'
    );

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

  it('check records the digest and a sanitized summary', async () => {
    const f = fixture();
    const ok = baseIo(f, { GITHUB_OUTPUT: '/output', GITHUB_STEP_SUMMARY: '/summary' });
    await main(['check'], ok.io);
    const digest = (await check(f)).outputSha256;
    expect(ok.appended).toContainEqual(['/output', 'output_sha256=' + digest + '\n']);
    const summary = ok.appended.find(([file]) => file === '/summary')![1];
    expect(summary).toContain('Worker: padel-friend-preview');
    expect(summary).toContain('Supabase project ref: ' + REF);
    for (const secret of Object.values(SECRET_ENV)) expect(summary).not.toContain(secret!);
  });

  it('records a fixed failure reason for the PR report', async () => {
    const bad = baseIo(
      fixture((c) => (c.name = 'padel-friend')),
      { GITHUB_OUTPUT: '/output' }
    );
    await expect(main(['check'], bad.io)).rejects.toThrow('check: worker name mismatch');
    expect(bad.appended).toEqual([['/output', 'reason=check: worker name mismatch\n']]);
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
