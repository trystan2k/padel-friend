import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  PRODUCTION_BEFORE_FILE,
  PRODUCTION_CHANGED,
  PRODUCTION_PROJECT_REF,
  RECEIPT_FILE,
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
const ORIGIN = 'https://release-padel-friend.example-ci.workers.dev';
// The new deployment's own URL: one label under the same account subdomain (pattern unverified).
const DEPLOY_URL = 'https://a1b2c3d4-release-padel-friend.example-ci.workers.dev';
const ROOT = '/release';
const TOOL = '/trusted';
const TEMP = '/runner';
const CF = TOOL + '/node_modules/cf/bin/cf';
const OUTPUT = ROOT + '/.cloudflare/output/v1';
const DEFAULT_WORKER = OUTPUT + '/workers/default';
const CONFIG = OUTPUT + '/config.json';
const WORKER_CONFIG = DEFAULT_WORKER + '/worker.config.json';
const BUNDLE = DEFAULT_WORKER + '/bundle';
const ASSETS = DEFAULT_WORKER + '/assets';
const BEFORE = TEMP + '/' + PRODUCTION_BEFORE_FILE;
const RECEIPT = TEMP + '/' + RECEIPT_FILE;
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

const text = (value: string) => ({ type: 'text', value });
const baseVars = (): Record<string, unknown> => ({
  APP_ORIGIN: text(ORIGIN),
  WEB_PUSH_ENABLED: text('false'),
  WEB_PUSH_VAPID_PUBLIC_KEY: text(''),
  WEB_PUSH_VAPID_KEY_ID: text(''),
  WEB_PUSH_VAPID_SUBJECT: text(''),
  SUPABASE_SERVICE_ROLE_KEY: { type: 'secret' }
});
const byName = (a: string, b: string) => a.localeCompare(b);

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
    buildContext: { isPreview: true, mode: 'preview' }
  };
}
function generatedWorkerConfig(): Record<string, unknown> {
  return {
    name: 'padel-friend',
    compatibilityDate: '2026-09-25',
    compatibilityFlags: ['nodejs_compat'],
    observability: observability(),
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
    ['http origin', { PREVIEW_APP_ORIGIN: 'http://release-padel-friend.example-ci.workers.dev' }],
    ['trailing slash', { PREVIEW_APP_ORIGIN: ORIGIN + '/' }],
    ['path', { PREVIEW_APP_ORIGIN: ORIGIN + '/login' }],
    ['port', { PREVIEW_APP_ORIGIN: ORIGIN + ':8443' }],
    [
      'credentials',
      { PREVIEW_APP_ORIGIN: 'https://user@release-padel-friend.example-ci.workers.dev' }
    ],
    [
      'the former preview Worker origin',
      { PREVIEW_APP_ORIGIN: 'https://padel-friend-preview.example-ci.workers.dev' }
    ],
    [
      'wrong preview name',
      { PREVIEW_APP_ORIGIN: 'https://staging-padel-friend.example-ci.workers.dev' }
    ],
    ['extra label', { PREVIEW_APP_ORIGIN: 'https://release-padel-friend.a.b.workers.dev' }],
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
      worker: 'padel-friend',
      ref: REF,
      origin: ORIGIN,
      outputPath: OUTPUT,
      outputSha256: expectedDigest(f)
    });
  });

  it('keeps checked-in env examples out of the preflight failure but not in the release root', async () => {
    const f = fixture();
    f.put(ROOT + '/.env.example', 'X=');
    // The preflight ignores examples; the artifact check only accepts the Build Output and migrations.
    await expect(check(f)).rejects.toThrow(/release root entry unexpected/);
  });

  it.each(['package.json', 'cloudflare.config.ts', 'node_modules', 'src', '.npmrc'])(
    'rejects an unexpected release root entry (%s) that `cf` could load',
    async (name) => {
      const f = fixture();
      f.put(ROOT + '/' + name, 'x');
      await expect(check(f)).rejects.toThrow(/release root entry unexpected/);
    }
  );

  it('requires the .cloudflare directory and rejects anything beside output/v1', async () => {
    const missing = fixture();
    for (const file of [...missing.entries.keys()])
      if (file.startsWith(ROOT + '/.cloudflare')) missing.entries.delete(file);
    await expect(check(missing)).rejects.toThrow(/release root entry unexpected/);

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
        (c) => (c.buildContext = { isPreview: true, mode: 'production' }),
        /build mode mismatch/
      ],
      [
        'the e2e mode',
        (c) => (c.buildContext = { isPreview: true, mode: 'e2e' }),
        /build mode mismatch/
      ],
      [
        'a plain (production-shaped) build of the preview mode',
        (c) => (c.buildContext = { isPreview: false, mode: 'preview' }),
        /build is not a Worker Preview build/
      ],
      [
        'a missing isPreview flag',
        (c) => (c.buildContext = { mode: 'preview', other: 1 }),
        /not a Worker Preview build/
      ],
      ['a missing mode', (c) => (c.buildContext = { isPreview: true }), /build context invalid/],
      [
        'an extra build context field',
        (c) => (c.buildContext = { isPreview: true, mode: 'preview', extra: 1 }),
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
          c.workersDev = true;
        },
        (c) => (c.buildContext = { isPreview: false, mode: 'production' })
      );
      await expect(check(f)).rejects.toThrow(/build is not a Worker Preview build/);
      const nameOnly = fixture((c) => (c.name = 'padel-friend-preview'));
      await expect(check(nameOnly)).rejects.toThrow(/worker name mismatch/);
      const modeOnly = fixture(
        undefined,
        (c) => (c.buildContext = { isPreview: false, mode: 'production' })
      );
      await expect(check(modeOnly)).rejects.toThrow(/build is not a Worker Preview build/);
    });
  });

  it.each<[string, (config: Record<string, unknown>) => void, RegExp]>([
    [
      'the former preview Worker name',
      (c) => (c.name = 'padel-friend-preview'),
      /worker name mismatch/
    ],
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
    // Production-only settings have no place in a Preview config.
    ['a workers.dev flag', (c) => (c.workersDev = true), /config field not allowed \(workersDev\)/],
    [
      'a preview URLs flag',
      (c) => (c.previewUrls = false),
      /config field not allowed \(previewUrls\)/
    ],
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
          APP_ORIGIN: text('https://release-padel-friend.other.workers.dev')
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

  it('rejects local env files in the release root and in the build output', async () => {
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

type Spawn = {
  file: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  stdio: readonly string[];
};
const PROD_VERSION = '11111111-1111-1111-1111-111111111111';
const prodDeployment = (
  id = 'prod-dep-1',
  versions: unknown = [{ version_id: PROD_VERSION, percentage: 100 }]
) => ({
  id,
  created_on: '2026-12-01T10:00:00Z',
  source: 'api',
  versions
});
const deploymentsList = (deployments: unknown) => JSON.stringify({ deployments });
// The documented JSON a successful `cf previews deploy` prints; its real shape is unverified (PAF-255).
const previewReceiptJson = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'preview_deploy',
    version: 'v-7',
    preview_id: 'prev-1',
    preview_name: 'release',
    preview_slug: 'release',
    preview_urls: [ORIGIN],
    deployment_id: 'dep-9',
    deployment_urls: [DEPLOY_URL],
    ...overrides
  }) + '\n';
// Independent form of the stored production snapshot: ids and version splits, sorted by id.
const snapshotOf = (deployments: Array<ReturnType<typeof prodDeployment>>) =>
  JSON.stringify(
    deployments
      .map(({ id, versions }) => ({ id, versions }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  );

type DeployOptions = {
  status?: number | null;
  stdout?: string;
  cfThrows?: boolean;
  before?: { status?: number; stdout?: string; throws?: boolean };
  after?: { status?: number; stdout?: string; throws?: boolean };
};

function deployHarness(options: DeployOptions = {}) {
  const f = fixture();
  const spawns: Spawn[] = [];
  const order: string[] = [];
  const seen: { secrets?: string } = {};
  let lists = 0;
  const exec = vi.fn<PreviewExec>((file, args, opts) => {
    spawns.push({ file, args, cwd: opts.cwd, env: opts.env, stdio: opts.stdio });
    if (args[1] === 'workers') {
      const list = lists++ === 0 ? options.before : options.after;
      order.push('list');
      if (list?.throws) throw new Error(CANARY);
      return {
        status: list?.status ?? 0,
        stdout: list?.stdout ?? deploymentsList([prodDeployment()])
      };
    }
    order.push('deploy');
    if (options.cfThrows) throw new Error(CANARY);
    const secretsFile = args[args.indexOf('--secrets-file') + 1]!;
    seen.secrets = Buffer.from(f.entries.get(secretsFile)!.data).toString();
    return {
      status: 'status' in options ? options.status! : 0,
      stdout: options.stdout ?? previewReceiptJson()
    };
  });
  const out: string[] = [];
  const summary: string[] = [];
  const io = async (env: PreviewEnv = {}): Promise<PreviewIO> => ({
    env: {
      ...PUBLIC_ENV,
      ...SECRET_ENV,
      PATH: '/bin',
      HOME: '/home/runner',
      GUARDED_OUTPUT_SHA256: (await check(f)).outputSha256,
      GITHUB_STEP_SUMMARY: '/summary',
      ...env
    },
    root: ROOT,
    tool: TOOL,
    runnerTemp: TEMP,
    fs: f.fs,
    exec,
    fetch: vi.fn<PreviewFetch>(() => Promise.reject(new Error('fetch forbidden'))),
    append: (_file, line) => void summary.push(line),
    out: { write: (line) => void out.push(line) }
  });
  return { f, exec, spawns, order, seen, out, summary, io };
}

const secretFiles = (f: ReturnType<typeof fixture>) =>
  [...f.entries.keys()].filter((file) => file.includes('preview-secrets-'));
const stored = (f: ReturnType<typeof fixture>): unknown =>
  JSON.parse(Buffer.from(f.entries.get(RECEIPT)!.data).toString());

describe('guarded deploy', () => {
  it('deploys the validated Build Output as the release Worker Preview with only the service key as a secret', async () => {
    const h = deployHarness();
    const receipt = await deployPreview(await h.io());
    expect(receipt).toEqual({
      deploymentId: 'dep-9',
      version: 'v-7',
      deploymentUrl: DEPLOY_URL,
      ref: REF
    });
    // Production deployments are read before and after the deploy, in that order.
    expect(h.order).toEqual(['list', 'deploy', 'list']);
    const [before, deploy, after] = h.spawns;
    for (const list of [before!, after!])
      expect(list.args).toEqual([CF, 'workers', 'deployments', 'list', '--worker', 'padel-friend']);
    expect(deploy!.file).toBe('node');
    expect(deploy!.args.slice(0, 6)).toEqual([
      CF,
      'previews',
      'deploy',
      '--prebuilt',
      '--preview-name',
      'release'
    ]);
    expect(deploy!.args[6]).toBe('--secrets-file');
    expect(deploy!.args).toHaveLength(8);
    // The recorded mode and the single default Worker decide the target; nothing may override them.
    expect(deploy!.args.join(' ')).not.toMatch(
      /--mode|--worker|--force|--env|--name|--dry-run|--no-provision|canary/
    );
    for (const spawn of h.spawns) {
      expect(spawn.cwd).toBe(ROOT);
      expect(spawn.stdio).toEqual(['ignore', 'pipe', 'ignore']);
      expect(Object.keys(spawn.env).sort(byName)).toEqual(
        [
          'CF_SEND_TELEMETRY',
          'CI',
          'CLOUDFLARE_ACCOUNT_ID',
          'CLOUDFLARE_API_TOKEN',
          'HOME',
          'NO_COLOR',
          'PATH'
        ].sort(byName)
      );
      expect(spawn.env).toMatchObject({
        CF_SEND_TELEMETRY: 'false',
        CI: 'true',
        CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
        CLOUDFLARE_API_TOKEN: 'canary-cloudflare-token'
      });
      expect(JSON.stringify(spawn.env)).not.toContain(CANARY);
      expect(JSON.stringify(spawn.env)).not.toContain('canary-access-token');
    }
    // Exactly one secret, the runtime service key, in a file that is gone afterwards.
    expect(JSON.parse(h.seen.secrets!)).toEqual({ SUPABASE_SERVICE_ROLE_KEY: CANARY });
    expect(secretFiles(h.f)).toEqual([]);
    expect(stored(h.f)).toEqual({
      preview_name: 'release',
      preview_urls: [ORIGIN],
      deployment_id: 'dep-9',
      version: 'v-7',
      deployment_urls: [DEPLOY_URL]
    });
    expect(Buffer.from(h.f.entries.get(BEFORE)!.data).toString()).toBe(
      snapshotOf([prodDeployment()])
    );
    const written = h.summary.join('');
    expect(written).toContain('worker=padel-friend preview=release');
    expect(written).toContain('production deployments unchanged');
  });

  it('accepts a numeric version in the receipt', async () => {
    const h = deployHarness({ stdout: previewReceiptJson({ version: 3 }) });
    await expect(deployPreview(await h.io())).resolves.toMatchObject({ version: '3' });
  });

  it.each<[string, Partial<Record<string, string | undefined>>]>([
    ['missing service role secret', { PREVIEW_SUPABASE_SERVICE_ROLE_KEY: '' }],
    ['missing Cloudflare token', { PREVIEW_CLOUDFLARE_API_TOKEN: undefined }],
    ['malformed account id', { PREVIEW_CLOUDFLARE_ACCOUNT_ID: 'present' }],
    ['missing guard digest', { GUARDED_OUTPUT_SHA256: '' }],
    ['digest of another output', { GUARDED_OUTPUT_SHA256: 'f'.repeat(64) }]
  ])('never spawns cf on %s', async (_label, env) => {
    const h = deployHarness();
    await expect(deployPreview(await h.io(env as PreviewEnv))).rejects.toThrow(
      /missing secret|account id invalid|digest missing|changed since guard/
    );
    expect(h.exec).not.toHaveBeenCalled();
  });

  it('never spawns cf when any Build Output byte changed after the guard or the output is no longer valid', async () => {
    for (const change of [
      (h: ReturnType<typeof deployHarness>) =>
        h.f.put(BUNDLE + '/index.js', SERVER_SOURCE + '//x\n' + OWN_MAP),
      (h: ReturnType<typeof deployHarness>) => h.f.put(ASSETS + '/extra.txt', 'x'),
      (h: ReturnType<typeof deployHarness>) =>
        h.f.put(WORKER_CONFIG, JSON.stringify(h.f.config) + ' ')
    ]) {
      const h = deployHarness();
      const io = await h.io();
      change(h);
      await expect(deployPreview(io)).rejects.toThrow(/changed since guard/);
      expect(h.exec).not.toHaveBeenCalled();
    }

    const renamed = deployHarness();
    const renamedIo = await renamed.io();
    renamed.f.put(
      WORKER_CONFIG,
      JSON.stringify({ ...renamed.f.config, name: 'padel-friend-preview' })
    );
    await expect(deployPreview(renamedIo)).rejects.toThrow(/worker name mismatch/);
    expect(renamed.exec).not.toHaveBeenCalled();

    const mode = deployHarness();
    const modeIo = await mode.io();
    mode.f.put(
      CONFIG,
      JSON.stringify({
        ...generatedBuildConfig(),
        buildContext: { isPreview: true, mode: 'production' }
      })
    );
    await expect(deployPreview(modeIo)).rejects.toThrow(/build mode mismatch/);
    expect(mode.exec).not.toHaveBeenCalled();

    // A production-shaped (not Worker Preview) Build Output must never reach `cf previews deploy`.
    const plain = deployHarness();
    const plainIo = await plain.io();
    plain.f.put(
      CONFIG,
      JSON.stringify({
        ...generatedBuildConfig(),
        buildContext: { isPreview: false, mode: 'production' }
      })
    );
    await expect(deployPreview(plainIo)).rejects.toThrow(/build is not a Worker Preview build/);
    expect(plain.exec).not.toHaveBeenCalled();
  });

  it('fails on a cf failure without leaking output and still removes the secrets file', async () => {
    const h = deployHarness({ status: 1 });
    await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', 'cf exit 1');
    expect(secretFiles(h.f)).toEqual([]);
    expect(h.f.entries.has(RECEIPT)).toBe(false);

    const spawnFails = deployHarness({ cfThrows: true });
    await expect(deployPreview(await spawnFails.io())).rejects.toHaveProperty(
      'message',
      'cf execution failed'
    );
    expect(secretFiles(spawnFails.f)).toEqual([]);
    // The production check still ran after the failed spawn.
    expect(spawnFails.order).toEqual(['list', 'deploy', 'list']);

    // A spawn that threw may still have started the deploy: a moved production outranks it.
    const spawnFailsProduction = deployHarness({
      cfThrows: true,
      after: { stdout: deploymentsList([prodDeployment('prod-dep-2')]) }
    });
    await expect(deployPreview(await spawnFailsProduction.io())).rejects.toHaveProperty(
      'message',
      PRODUCTION_CHANGED
    );
    expect(secretFiles(spawnFailsProduction.f)).toEqual([]);

    const unavailable = deployHarness({ status: null });
    await expect(deployPreview(await unavailable.io())).rejects.toHaveProperty(
      'message',
      'cf exit unavailable'
    );
  });

  describe('cleanup of the secrets directory', () => {
    it('fails by itself when nothing else is pending', async () => {
      const h = deployHarness();
      h.f.failRemove.on = true;
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        'cleanup: operation failed'
      );
    });

    it.each<[string, DeployOptions, string]>([
      ['a cf failure', { status: 1 }, 'cf exit 1'],
      ['a spawn failure', { cfThrows: true }, 'cf execution failed'],
      [
        'a moved production',
        { after: { stdout: deploymentsList([prodDeployment('prod-dep-2')]) } },
        PRODUCTION_CHANGED
      ],
      [
        'a foreign receipt',
        { stdout: previewReceiptJson({ preview_name: 'staging' }) },
        'deploy receipt mismatch'
      ]
    ])(
      'keeps the real reason when cleanup also fails after %s',
      async (_label, options, reason) => {
        const h = deployHarness(options);
        h.f.failRemove.on = true;
        await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', reason);
        // The leftover secrets directory is recorded, not silent.
        expect(h.summary.join('')).toContain('cleanup: secrets directory not removed:');
      }
    );
  });

  it('names a concurrent production release as the likely cause of a moved production', () => {
    expect(PRODUCTION_CHANGED).toMatch(
      /^production deployment changed \(.*concurrent production release.*runbook\)$/
    );
  });

  describe('receipt', () => {
    const OTHER_ACCOUNT = 'https://release-padel-friend.other-account.workers.dev';
    it.each<[string, Record<string, unknown>, string]>([
      ['the wrong preview name', { preview_name: 'staging' }, 'deploy receipt mismatch'],
      ['a missing preview name', { preview_name: undefined }, 'deploy receipt mismatch'],
      ['no preview URLs field', { preview_urls: undefined }, 'deploy target missing'],
      ['empty preview URLs', { preview_urls: [] }, 'deploy target missing'],
      [
        'an extra preview URL',
        { preview_urls: [ORIGIN, OTHER_ACCOUNT] },
        'deploy target count invalid'
      ],
      ['another account', { preview_urls: [OTHER_ACCOUNT] }, 'deploy target mismatch'],
      ['a non-canonical form', { preview_urls: [ORIGIN + '/'] }, 'deploy target mismatch'],
      [
        'the production origin',
        { preview_urls: ['https://app.padelfriend.es'] },
        'deploy target mismatch'
      ],
      ['no deployment URLs field', { deployment_urls: undefined }, 'deploy deployment url missing'],
      ['empty deployment URLs', { deployment_urls: [] }, 'deploy deployment url missing'],
      [
        'an extra deployment URL',
        { deployment_urls: [DEPLOY_URL, ORIGIN] },
        'deploy deployment url count invalid'
      ],
      [
        'a foreign-account deployment URL',
        { deployment_urls: ['https://a1b2c3d4-release-padel-friend.other-account.workers.dev'] },
        'deploy deployment url mismatch'
      ],
      [
        'a non-workers.dev deployment URL',
        { deployment_urls: ['https://a1b2c3d4.example-ci.example.com'] },
        'deploy deployment url mismatch'
      ],
      [
        'an http deployment URL',
        { deployment_urls: ['http://a1b2c3d4-release-padel-friend.example-ci.workers.dev'] },
        'deploy deployment url mismatch'
      ],
      [
        'a nested-label deployment URL',
        { deployment_urls: ['https://a.b.example-ci.workers.dev'] },
        'deploy deployment url mismatch'
      ],
      [
        'a deployment URL with a path',
        { deployment_urls: [DEPLOY_URL + '/login'] },
        'deploy deployment url mismatch'
      ],
      ['a non-string deployment URL', { deployment_urls: [42] }, 'deploy deployment url mismatch'],
      ['a missing deployment', { deployment_id: undefined }, 'deploy deployment missing'],
      ['an empty deployment id', { deployment_id: ' ' }, 'deploy deployment missing'],
      ['a missing version', { version: undefined }, 'deploy version missing'],
      ['a null version', { version: null }, 'deploy version missing']
    ])('fails closed on a receipt with %s', async (_label, override, reason) => {
      const h = deployHarness({ stdout: previewReceiptJson(override) });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', reason);
      expect(h.f.entries.has(RECEIPT)).toBe(false);
      expect(secretFiles(h.f)).toEqual([]);

      const v = verifyHarness();
      v.f.put(
        RECEIPT,
        JSON.stringify({
          preview_name: 'release',
          preview_urls: [ORIGIN],
          deployment_id: 'dep-9',
          version: 'v-7',
          deployment_urls: [DEPLOY_URL],
          ...override
        })
      );
      await expect(v.run()).rejects.toHaveProperty('message', reason);
      expect(v.fetch).not.toHaveBeenCalled();
    });

    it.each([
      ['empty output', ''],
      ['non-JSON output', 'Deployed!\n'],
      ['a JSON array', '[]'],
      ['a JSON string', '"x"'],
      ['two records', previewReceiptJson() + previewReceiptJson()]
    ])('rejects %s as malformed', async (_label, stdout) => {
      const h = deployHarness({ stdout });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        'deploy receipt malformed'
      );
      expect(h.f.entries.has(RECEIPT)).toBe(false);
    });
  });

  describe('production Worker is untouched', () => {
    const changed = deploymentsList([prodDeployment('prod-dep-2')]);
    it.each<[string, Partial<DeployOptions>]>([
      ['another deployment id', { after: { stdout: changed } }],
      [
        'another active version',
        {
          after: {
            stdout: deploymentsList([
              prodDeployment('prod-dep-1', [{ version_id: 'v-new', percentage: 100 }])
            ])
          }
        }
      ],
      [
        'a split rollout',
        {
          after: {
            stdout: deploymentsList([
              prodDeployment('prod-dep-1', [
                { version_id: PROD_VERSION, percentage: 50 },
                { version_id: 'v-new', percentage: 50 }
              ])
            ])
          }
        }
      ],
      [
        'an added deployment',
        { after: { stdout: deploymentsList([prodDeployment('prod-dep-2'), prodDeployment()]) } }
      ]
    ])('fails on %s, even when the deploy itself succeeded', async (_label, options) => {
      const h = deployHarness(options);
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        PRODUCTION_CHANGED
      );
      expect(h.f.entries.has(RECEIPT)).toBe(false);
      expect(secretFiles(h.f)).toEqual([]);
    });

    it('reports a changed production over a failed deploy', async () => {
      const h = deployHarness({ status: 1, after: { stdout: changed } });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        PRODUCTION_CHANGED
      );
    });

    it('is order independent', async () => {
      const h = deployHarness({
        before: { stdout: deploymentsList([prodDeployment('a'), prodDeployment('b')]) },
        after: { stdout: deploymentsList([prodDeployment('b'), prodDeployment('a')]) }
      });
      await expect(deployPreview(await h.io())).resolves.toBeDefined();
    });

    it.each<[string, { status?: number; stdout?: string; throws?: boolean }]>([
      ['a failing list command', { status: 1 }],
      ['a throwing list command', { throws: true }],
      ['malformed JSON', { stdout: 'not json' }],
      ['no deployments key', { stdout: '{}' }],
      ['no deployments', { stdout: deploymentsList([]) }],
      ['a deployment without an id', { stdout: deploymentsList([{ versions: [{}] }]) }],
      ['a deployment without versions', { stdout: deploymentsList([{ id: 'x', versions: [] }]) }]
    ])('fails closed before deploying on %s', async (_label, before) => {
      const h = deployHarness({ before });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        'production deployment lookup failed'
      );
      expect(h.order).toEqual(['list']);
      expect(h.seen.secrets).toBeUndefined();
      expect(secretFiles(h.f)).toEqual([]);
    });

    it('fails closed when the list cannot be read after the deploy', async () => {
      const h = deployHarness({ after: { status: 1 } });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        'production deployment lookup failed'
      );
      expect(h.f.entries.has(RECEIPT)).toBe(false);
      expect(secretFiles(h.f)).toEqual([]);
    });
  });
});

function verifyHarness(
  options: {
    deployments?: unknown;
    success?: boolean;
    csp?: string | null;
    // CSP served only by the new deployment's own URL (the alias keeps the good one).
    deploymentCsp?: string | null;
    cspHeader?: string;
    apiOk?: boolean;
    pageOk?: boolean;
  } = {}
) {
  const f = fixture();
  f.put(
    RECEIPT,
    JSON.stringify({
      preview_name: 'release',
      preview_urls: [ORIGIN],
      deployment_id: 'dep-9',
      version: 'v-7',
      deployment_urls: [DEPLOY_URL]
    })
  );
  f.put(BEFORE, snapshotOf([prodDeployment()]));
  const urls: string[] = [];
  const inits: Array<{ redirect: string; headers: Record<string, string> }> = [];
  const goodCsp =
    "default-src 'self'; connect-src 'self' https://" +
    REF +
    '.supabase.co wss://' +
    REF +
    '.supabase.co; img-src data:';
  const fetch = vi.fn<PreviewFetch>(async (url, init) => {
    urls.push(url);
    inits.push(init);
    if (url.endsWith('/deployments'))
      return {
        ok: options.apiOk ?? true,
        headers: { get: () => null },
        json: async () => ({
          success: options.success ?? true,
          result: { deployments: options.deployments ?? [prodDeployment()] }
        })
      };
    const own = url.startsWith(DEPLOY_URL) ? options.deploymentCsp : undefined;
    const chosen = own !== undefined ? own : options.csp;
    return {
      ok: options.pageOk ?? true,
      headers: {
        get: (name) =>
          name === (options.cspHeader ?? 'content-security-policy')
            ? chosen === undefined
              ? goodCsp
              : chosen
            : null
      },
      json: async () => ({})
    };
  });
  const run = () =>
    verifyPreview({
      env: { ...PUBLIC_ENV, ...SECRET_ENV },
      fs: f.fs,
      fetch,
      runnerTemp: TEMP
    });
  return { f, urls, inits, fetch, run };
}

describe('post-deploy verification', () => {
  it('confirms production is unchanged and the live CSP names only the preview project', async () => {
    const h = verifyHarness();
    await expect(h.run()).resolves.toEqual({ deploymentId: 'dep-9', version: 'v-7', ref: REF });
    expect(h.urls).toEqual([
      'https://api.cloudflare.com/client/v4/accounts/' +
        ACCOUNT +
        '/workers/scripts/padel-friend/deployments',
      ORIGIN + '/login',
      DEPLOY_URL + '/login'
    ]);
    expect(h.inits.every((init) => init.redirect === 'error')).toBe(true);
    expect(h.inits[1]!.headers).toEqual({ Accept: 'text/html' });
    expect(h.inits[2]!.headers).toEqual({ Accept: 'text/html' });
  });

  it('accepts the report-only CSP form', async () => {
    const h = verifyHarness({ cspHeader: 'content-security-policy-report-only' });
    await expect(h.run()).resolves.toBeDefined();
  });

  it.each<[string, Parameters<typeof verifyHarness>[0], RegExp]>([
    [
      'another production deployment',
      { deployments: [prodDeployment('prod-dep-2')] },
      /production deployment changed/
    ],
    [
      'another production version',
      { deployments: [prodDeployment('prod-dep-1', [{ version_id: 'v-new', percentage: 100 }])] },
      /production deployment changed/
    ],
    [
      'an added production deployment',
      { deployments: [prodDeployment(), prodDeployment('prod-dep-2')] },
      /production deployment changed/
    ],
    ['no deployments', { deployments: [] }, /production deployment lookup failed/],
    ['an unsuccessful API answer', { success: false }, /deployment response malformed/],
    ['API failure', { apiOk: false }, /production deployment lookup failed/],
    ['app failure', { pageOk: false }, /app unavailable/],
    ['a missing CSP on the new deployment URL only', { deploymentCsp: null }, /CSP missing/],
    [
      'a production project in the CSP of the new deployment URL only',
      {
        deploymentCsp:
          "connect-src 'self' https://" +
          PRODUCTION_PROJECT_REF +
          '.supabase.co wss://' +
          PRODUCTION_PROJECT_REF +
          '.supabase.co'
      },
      /project mismatch/
    ],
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

  it('fails when the deploy receipt or the production snapshot is missing', async () => {
    const noReceipt = verifyHarness();
    noReceipt.f.entries.delete(RECEIPT);
    await expect(noReceipt.run()).rejects.toThrow('ENOENT');
    const noSnapshot = verifyHarness();
    noSnapshot.f.entries.delete(BEFORE);
    await expect(noSnapshot.run()).rejects.toThrow('ENOENT');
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
    const digest = (await check(f)).outputSha256;
    expect(ok.appended).toContainEqual(['/output', 'output_sha256=' + digest + '\n']);
    const summary = ok.appended.find(([file]) => file === '/summary')![1];
    expect(summary).toContain('Worker: padel-friend (Worker Preview release)');
    expect(summary).toContain('Supabase project ref: ' + REF);
    expect(summary).toContain('Build Output sha256: ' + digest);
    for (const secret of Object.values(SECRET_ENV)) expect(summary).not.toContain(secret!);

    const bad = fixture((c) => (c.name = 'padel-friend-preview'));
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
