import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CF_OUTPUT_FILE,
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
const ORIGIN = 'https://padel-friend-preview.example-ci.workers.dev';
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
const CF_OUTPUT = TEMP + '/' + CF_OUTPUT_FILE;
const RECEIPT = TEMP + '/' + RECEIPT_FILE;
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

const text = (value: string) => ({ type: 'text', value });
const baseVars = (): Record<string, unknown> => ({
  APP_ORIGIN: text(ORIGIN),
  WEB_PUSH_ENABLED: text('false'),
  WEB_PUSH_VAPID_PUBLIC_KEY: text(''),
  WEB_PUSH_VAPID_KEY_ID: text(''),
  WEB_PUSH_VAPID_SUBJECT: text('')
});
const byName = (a: string, b: string) => a.localeCompare(b);

// Both files are what @cloudflare/vite-plugin 2.2.0 wrote for a real `pnpm build:preview` with fake
// public values (only the origin differs per test); the layout around them is that build's layout.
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
    observability: { enabled: true },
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

  it('keeps checked-in env examples out of the preflight failure but not in the release root', async () => {
    const f = fixture();
    f.put(ROOT + '/.env.example', 'X=');
    // The preflight ignores examples; the artifact check only accepts the Build Output and migrations.
    await expect(check(f)).rejects.toThrow(/release root entry unexpected/);
  });

  it.each([
    'package.json',
    'cloudflare.config.ts',
    'wrangler.jsonc',
    'node_modules',
    'src',
    '.npmrc'
  ])('rejects an unexpected release root entry (%s) that `cf` could load', async (name) => {
    const f = fixture();
    f.put(ROOT + '/' + name, 'x');
    await expect(check(f)).rejects.toThrow(/release root entry unexpected/);
  });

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
        /Worker Preview build/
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
          delete c.workersDev;
          delete c.previewUrls;
        },
        (c) => (c.buildContext = { isPreview: false, mode: 'production' })
      );
      await expect(check(f)).rejects.toThrow(/build mode mismatch/);
      const nameOnly = fixture((c) => (c.name = 'padel-friend'));
      await expect(check(nameOnly)).rejects.toThrow(/worker name mismatch/);
      const modeOnly = fixture(
        undefined,
        (c) => (c.buildContext = { isPreview: false, mode: 'production' })
      );
      await expect(check(modeOnly)).rejects.toThrow(/build mode mismatch/);
    });
  });

  it.each<[string, (config: Record<string, unknown>) => void, RegExp]>([
    ['production Worker name', (c) => (c.name = 'padel-friend'), /worker name mismatch/],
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
    ['workers.dev off', (c) => (c.workersDev = false), /workers.dev flags/],
    ['missing workers.dev', (c) => delete c.workersDev, /workers.dev flags/],
    ['version preview URLs on', (c) => (c.previewUrls = true), /workers.dev flags/],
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
      'declared secret binding',
      (c) => (c.env = { ...baseVars(), SUPABASE_SERVICE_ROLE_KEY: { type: 'secret' } }),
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
const NOW = Date.parse('2026-12-20T18:00:00Z');
const outputRecord = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'deploy',
    version: 1,
    worker_name: 'padel-friend-preview',
    worker_tag: 'tag1',
    version_id: VERSION,
    targets: [ORIGIN],
    worker_name_overridden: false,
    bundle_size: { raw_bytes: 1, gzip_bytes: 1 },
    timestamp: '2026-12-20T18:00:00.000Z',
    ...overrides
  }) + '\n';
const deploymentsList = (deployments: unknown) => JSON.stringify({ deployments });
const freshDeployment = (versions: unknown = [{ version_id: VERSION, percentage: 100 }]) => ({
  id: 'dep-1',
  created_on: new Date(NOW + 5_000).toISOString(),
  versions
});

function deployHarness(
  options: {
    status?: number | null;
    receipt?: string;
    list?: { status?: number; stdout?: string; throws?: boolean };
    cfThrows?: boolean;
  } = {}
) {
  const f = fixture();
  const spawns: Spawn[] = [];
  const seen: { secrets?: string } = {};
  const exec = vi.fn<PreviewExec>((file, args, opts) => {
    spawns.push({ file, args, cwd: opts.cwd, env: opts.env, stdio: opts.stdio });
    if (args[1] === 'workers') {
      if (options.list?.throws) throw new Error(CANARY);
      return { status: options.list?.status ?? 0, stdout: options.list?.stdout ?? '' };
    }
    if (options.cfThrows) throw new Error(CANARY);
    const secretsFile = args[args.indexOf('--secrets-file') + 1]!;
    seen.secrets = Buffer.from(f.entries.get(secretsFile)!.data).toString();
    // `cf deploy` appends its own output record to the pre-created file named in the env.
    const outputFile = opts.env.WRANGLER_OUTPUT_FILE_PATH!;
    f.entries.set(outputFile, {
      type: 'file',
      data: bytes(options.receipt ?? '{"type":"wrangler-session","version":1}\n' + outputRecord())
    });
    return { status: 'status' in options ? options.status! : 0 };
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
    sleep: async () => {},
    now: () => NOW,
    append: (_file, line) => void summary.push(line),
    out: { write: (line) => void out.push(line) }
  });
  return { f, exec, spawns, seen, out, summary, io };
}

const secretFiles = (f: ReturnType<typeof fixture>) =>
  [...f.entries.keys()].filter((file) => file.includes('preview-secrets-'));

describe('guarded deploy', () => {
  it('deploys the validated Build Output with cf and only the service key as a secret', async () => {
    const h = deployHarness();
    const receipt = await deployPreview(await h.io());
    expect(receipt).toMatchObject({ versionId: VERSION, ref: REF });
    expect(h.exec).toHaveBeenCalledTimes(1);
    const [spawn] = h.spawns;
    expect(spawn!.file).toBe('node');
    expect(spawn!.args.slice(0, 5)).toEqual([
      CF,
      'deploy',
      '--prebuilt',
      '--no-provision',
      '--secrets-file'
    ]);
    expect(spawn!.args).toHaveLength(6);
    // The recorded mode and the single default Worker decide the target; nothing may override them.
    expect(spawn!.args.join(' ')).not.toMatch(
      /--mode|--worker|--force|--env|--name|--dry-run|canary/
    );
    expect(spawn!.cwd).toBe(ROOT);
    expect(spawn!.stdio).toEqual(['ignore', 'ignore', 'ignore']);
    // Exactly one secret, the runtime service key, in a file that is gone afterwards.
    expect(JSON.parse(h.seen.secrets!)).toEqual({ SUPABASE_SERVICE_ROLE_KEY: CANARY });
    expect(Object.keys(JSON.parse(h.seen.secrets!))).toHaveLength(1);
    expect(Object.keys(spawn!.env).sort(byName)).toEqual(
      [
        'CF_SEND_TELEMETRY',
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
    expect(spawn!.env).toMatchObject({
      CF_SEND_TELEMETRY: 'false',
      CI: 'true',
      WRANGLER_OUTPUT_FILE_PATH: CF_OUTPUT,
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
      CLOUDFLARE_API_TOKEN: 'canary-cloudflare-token'
    });
    expect(JSON.stringify(spawn!.env)).not.toContain(CANARY);
    expect(JSON.stringify(spawn!.env)).not.toContain('canary-access-token');
    expect(secretFiles(h.f)).toEqual([]);
    const written = JSON.parse(Buffer.from(h.f.entries.get(RECEIPT)!.data).toString());
    expect(written).toEqual({
      type: 'deploy',
      worker_name: 'padel-friend-preview',
      worker_name_overridden: false,
      version_id: VERSION,
      targets: [ORIGIN]
    });
    expect(h.summary.join('')).toContain('worker=padel-friend-preview version=' + VERSION);
    expect(h.summary.join('')).toContain('receipt via output file');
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

    const wrong = deployHarness();
    const wrongIo = await wrong.io();
    wrong.f.put(WORKER_CONFIG, JSON.stringify({ ...wrong.f.config, name: 'padel-friend' }));
    await expect(deployPreview(wrongIo)).rejects.toThrow(/worker name mismatch/);
    expect(wrong.exec).not.toHaveBeenCalled();

    const mode = deployHarness();
    const modeIo = await mode.io();
    mode.f.put(
      CONFIG,
      JSON.stringify({
        ...generatedBuildConfig(),
        buildContext: { isPreview: false, mode: 'production' }
      })
    );
    await expect(deployPreview(modeIo)).rejects.toThrow(/build mode mismatch/);
    expect(mode.exec).not.toHaveBeenCalled();
  });

  it('fails on a cf failure without leaking output and still removes the secrets file', async () => {
    const h = deployHarness({ status: 1 });
    await expect(deployPreview(await h.io())).rejects.toHaveProperty('message', 'cf exit 1');
    expect(secretFiles(h.f)).toEqual([]);

    const spawnFails = deployHarness({ cfThrows: true });
    await expect(deployPreview(await spawnFails.io())).rejects.toHaveProperty(
      'message',
      'cf execution failed'
    );
    expect(secretFiles(spawnFails.f)).toEqual([]);

    const unavailable = deployHarness({ status: null });
    await expect(deployPreview(await unavailable.io())).rejects.toHaveProperty(
      'message',
      'cf exit unavailable'
    );
  });

  it.each([
    ['wrong Worker', { worker_name: 'padel-friend' }],
    ['name override', { worker_name_overridden: true }],
    ['environment selected at deploy', { wrangler_environment: 'preview' }],
    ['null version (dry run)', { version_id: null }],
    ['malformed version', { version_id: 'abc' }]
  ])('rejects a deploy receipt with %s', async (_label, entry) => {
    const h = deployHarness({ receipt: outputRecord(entry) });
    await expect(deployPreview(await h.io())).rejects.toThrow(/receipt mismatch/);
    expect(h.f.entries.has(RECEIPT)).toBe(false);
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

  it('rejects duplicate and malformed receipts but not a session-only one while the file is non-empty', async () => {
    for (const [receipt, reason] of [
      ['{"type":"wrangler-session"}\n', /count invalid/],
      [outputRecord() + outputRecord(), /count invalid/],
      ['{', /malformed/]
    ] as const) {
      const h = deployHarness({ receipt });
      await expect(deployPreview(await h.io())).rejects.toThrow(reason);
      expect(h.exec).toHaveBeenCalledTimes(1);
    }
  });

  describe('receipt fallback (empty cf output file)', () => {
    const empty = { receipt: '' };

    it('reads the newest deployment of the preview Worker as one active version at 100%', async () => {
      const h = deployHarness({
        ...empty,
        list: { stdout: deploymentsList([freshDeployment()]) }
      });
      await expect(deployPreview(await h.io())).resolves.toEqual({ versionId: VERSION, ref: REF });
      expect(h.exec).toHaveBeenCalledTimes(2);
      const list = h.spawns[1]!;
      expect(list.file).toBe('node');
      expect(list.args).toEqual([
        CF,
        'workers',
        'deployments',
        'list',
        '--worker',
        'padel-friend-preview'
      ]);
      expect(list.cwd).toBe(ROOT);
      expect(list.stdio).toEqual(['ignore', 'pipe', 'ignore']);
      expect(Object.keys(list.env).sort(byName)).toEqual(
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
      expect(JSON.parse(Buffer.from(h.f.entries.get(RECEIPT)!.data).toString())).toMatchObject({
        version_id: VERSION,
        targets: [ORIGIN]
      });
      expect(h.summary.join('')).toContain('receipt via deployments list');
    });

    it('is not used when cf wrote its own record', async () => {
      const h = deployHarness({ list: { stdout: 'must not be read' } });
      await deployPreview(await h.io());
      expect(h.exec).toHaveBeenCalledTimes(1);
    });

    it.each<[string, { status?: number; stdout?: string; throws?: boolean }]>([
      ['a failing list command', { status: 1, stdout: deploymentsList([freshDeployment()]) }],
      ['a throwing list command', { throws: true }],
      ['malformed JSON', { stdout: 'not json' }],
      ['no deployments', { stdout: deploymentsList([]) }],
      [
        'a deployment older than this deploy',
        {
          stdout: deploymentsList([
            { ...freshDeployment(), created_on: new Date(NOW - 3_600_000).toISOString() }
          ])
        }
      ],
      [
        'a missing creation time',
        {
          stdout: deploymentsList([
            { id: 'd', versions: [{ version_id: VERSION, percentage: 100 }] }
          ])
        }
      ],
      [
        'a split rollout',
        {
          stdout: deploymentsList([
            freshDeployment([
              { version_id: VERSION, percentage: 50 },
              { version_id: '11111111-1111-1111-1111-111111111111', percentage: 50 }
            ])
          ])
        }
      ],
      [
        'partial traffic',
        { stdout: deploymentsList([freshDeployment([{ version_id: VERSION, percentage: 90 }])]) }
      ],
      [
        'a malformed version id',
        { stdout: deploymentsList([freshDeployment([{ version_id: 'abc', percentage: 100 }])]) }
      ]
    ])('fails closed on %s', async (_label, list) => {
      const h = deployHarness({ ...empty, list });
      await expect(deployPreview(await h.io())).rejects.toHaveProperty(
        'message',
        'deployment lookup failed'
      );
      expect(h.f.entries.has(RECEIPT)).toBe(false);
      expect(secretFiles(h.f)).toEqual([]);
    });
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
    expect(summary).toContain('Worker: padel-friend-preview');
    expect(summary).toContain('Supabase project ref: ' + REF);
    expect(summary).toContain('Build Output sha256: ' + digest);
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
