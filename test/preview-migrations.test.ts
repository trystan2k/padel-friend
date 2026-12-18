import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  main,
  runPreviewMigrations,
  type PreviewMigrationOptions
} from '../scripts/preview-migrations.mjs';
import { PRODUCTION_PROJECT_REF } from '../scripts/preview-deploy-guard.mjs';
import type { MigrationFS } from '../scripts/production-migrations.mjs';

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn<() => never>(() => {
    throw new Error('Real executor forbidden');
  })
}));

const REF = 'abcdefghijklmnopqrst';
const SOURCE = '/release';
const TOOL = '/trusted';
const TEMP = '/runner';
const ROOT = TEMP + '/preview-migrations-fixture';
const FIRST = '20261101090000_first.sql';
const SECOND = '20261102090000_second.sql';
const CANARIES = [
  'canary-access-token',
  'canary-db-password',
  'canary-service-role',
  'canary-cloudflare-token'
];
const failure = CANARIES.join(' ') + ' postgres://private SQL';
const ENV = {
  PATH: '/bin',
  PREVIEW_APP_ORIGIN: 'https://padel-friend-preview.example-ci.workers.dev',
  PREVIEW_SUPABASE_PROJECT_REF: REF,
  PREVIEW_SUPABASE_URL: 'https://' + REF + '.supabase.co',
  PREVIEW_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake_preview_key',
  PREVIEW_SUPABASE_ACCESS_TOKEN: CANARIES[0],
  PREVIEW_SUPABASE_DB_PASSWORD: CANARIES[1],
  PREVIEW_SUPABASE_SERVICE_ROLE_KEY: CANARIES[2],
  PREVIEW_CLOUDFLARE_API_TOKEN: CANARIES[3],
  GITHUB_TOKEN: 'canary-github-token'
};
const bytes = (value: string) => Buffer.from(value);

function history(applied: number, names: string[] = [FIRST, SECOND]) {
  return {
    migrations: names.map((name, index) => ({
      local: name.slice(0, 14),
      remote: index < applied ? name.slice(0, 14) : '',
      time: '2026-11-01 09:00:00'
    }))
  };
}
function plan(names: string[], dryRun: boolean) {
  return { upToDate: names.length === 0, dryRun, migrations: names, seeds: [], roles: [] };
}

type Entry = { type: 'file' | 'directory' | 'symlink' | 'other'; data: Uint8Array };
function harness(initiallyApplied = 1) {
  const entries = new Map<string, Entry>();
  const put = (file: string, value: string, type: Entry['type'] = 'file') => {
    for (let dir = path.dirname(file); dir !== path.dirname(dir); dir = path.dirname(dir))
      if (!entries.has(dir)) entries.set(dir, { type: 'directory', data: bytes('') });
    entries.set(file, { type, data: bytes(value) });
  };
  const fs: MigrationFS = {
    type: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error(failure);
      return entry.type;
    },
    exists: async (file) => entries.has(file),
    list: async (dir) =>
      [...entries.keys()]
        .filter((file) => file !== dir && path.dirname(file) === dir)
        .map((file) => path.basename(file)),
    read: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error(failure);
      return entry.data;
    },
    write: async (file, value) =>
      put(file, typeof value === 'string' ? value : Buffer.from(value).toString()),
    mkdir: async (dir) => {
      put(dir + '/.keep', '');
      entries.delete(dir + '/.keep');
    },
    mkdtemp: async () => {
      put(ROOT + '/.keep', '');
      entries.delete(ROOT + '/.keep');
      return ROOT;
    },
    remove: async (dir) => {
      for (const file of [...entries.keys()])
        if (file === dir || file.startsWith(dir + '/')) entries.delete(file);
    }
  };
  put(SOURCE + '/supabase/migrations/' + FIRST, 'select 1;\r\n');
  put(SOURCE + '/supabase/migrations/' + SECOND, 'select 2;\n');
  put(SOURCE + '/supabase/config.toml', 'FORBIDDEN config');
  put(SOURCE + '/supabase/seed.sql', 'FORBIDDEN seed');
  put(SOURCE + '/supabase/roles.sql', 'FORBIDDEN roles');
  put(SOURCE + '/.env', 'FORBIDDEN env');
  const trace: string[] = [];
  const children: Array<{ cwd: string; env: Record<string, string> }> = [];
  const state = {
    applied: initiallyApplied,
    names: [FIRST, SECOND],
    version: '3.7.0',
    linked: REF,
    pooler: ('postgresql://postgres.' +
      REF +
      '@aws-0-us-east-1.pooler.supabase.com:5432/postgres') as string | undefined,
    linkBranch: undefined as string | undefined,
    failOn: '',
    status: 1,
    target: { kind: 'linked', project_ref: REF, environment: 'production' } as unknown,
    pushTarget: undefined as unknown,
    badHistory: undefined as unknown,
    badPlan: false,
    noApply: false,
    cleanupFails: false
  };
  const exec = vi.fn<PreviewMigrationOptions['exec']>((file, args, options) => {
    expect(file).toBe('pnpm');
    expect(args.slice(0, 2)).toEqual(['exec', 'supabase']);
    const cut = args.indexOf('--workdir');
    const command = args.slice(2, cut === -1 ? undefined : cut).join(' ');
    trace.push(command);
    children.push({ cwd: options.cwd, env: options.env });
    const ok = (value: unknown) => ({
      status: 0,
      stdout: typeof value === 'string' ? value : JSON.stringify(value),
      stderr: failure
    });
    if (state.failOn === command) return { status: state.status, stdout: failure, stderr: failure };
    const pending = state.names.slice(state.applied);
    if (command === '--version') return ok(state.version + '\n');
    if (command === 'link --project-ref ' + REF) {
      put(ROOT + '/supabase/.temp/project-ref', state.linked);
      put(ROOT + '/supabase/.temp/linked-project.json', JSON.stringify({ ref: state.linked }));
      if (state.pooler) put(ROOT + '/supabase/.temp/pooler-url', state.pooler);
      return ok({ project_ref: REF, branch: state.linkBranch });
    }
    // 3.x adds a top-level `target`; `linked` is what a remote command reports.
    const withTarget = (result: object, target: unknown) => ({ ...result, target });
    if (command === 'migration list --remote')
      return ok(
        withTarget(
          typeof state.badHistory === 'object' && state.badHistory !== null
            ? state.badHistory
            : history(state.applied, state.names),
          state.target
        )
      );
    if (command === 'db push --remote --skip-vault --dry-run')
      return ok(
        withTarget(
          plan(state.badPlan ? ['x.sql'] : pending, true),
          state.pushTarget ?? state.target
        )
      );
    if (command === 'db push --remote --skip-vault') {
      const result = plan(pending, false);
      if (!state.noApply) state.applied = state.names.length;
      return ok(withTarget(result, state.pushTarget ?? state.target));
    }
    throw new Error('unexpected command ' + command);
  });
  const fetch = vi.fn<PreviewMigrationOptions['fetch']>(async () => ({
    ok: true,
    json: async () => ({
      ref: REF,
      status: 'ACTIVE_HEALTHY',
      database: { host: 'db.' + REF + '.supabase.co' }
    })
  }));
  const out: string[] = [];
  const options = (env: Record<string, string | undefined> = {}): PreviewMigrationOptions => ({
    env: { ...ENV, ...env },
    source: SOURCE,
    tool: TOOL,
    runnerTemp: TEMP,
    fs: state.cleanupFails ? { ...fs, remove: async () => Promise.reject(new Error(failure)) } : fs,
    exec,
    fetch,
    out: { write: (text) => void out.push(text) }
  });
  return {
    entries,
    put,
    state,
    exec,
    fetch,
    trace,
    children,
    out,
    options,
    run: (env?: Record<string, string | undefined>) => runPreviewMigrations(options(env))
  };
}

const PUSH = 'db push --remote --skip-vault';

describe('preview migrations', () => {
  it('applies only pending migrations in order against the preview project', async () => {
    const h = harness();
    await expect(h.run()).resolves.toEqual({
      applied: 1,
      total: 2,
      versions: [SECOND.slice(0, 14)]
    });
    expect(h.trace).toEqual([
      '--version',
      'link --project-ref ' + REF,
      'migration list --remote',
      PUSH + ' --dry-run',
      PUSH,
      PUSH + ' --dry-run',
      'migration list --remote'
    ]);
    expect(h.out.join('')).toContain('Preview migration pending: ' + SECOND.slice(0, 14));
    expect(h.out.join('')).toContain('Preview migrations verified: applied=1 total=2');
    expect(h.fetch.mock.calls[0]![0]).toBe('https://api.supabase.com/v1/projects/' + REF);
    expect(h.fetch.mock.calls[0]![1].redirect).toBe('error');
  });

  it('runs the tool-root CLI with an isolated minimal environment and never leaks other credentials', async () => {
    const h = harness();
    await h.run();
    for (const child of h.children) {
      expect(child.cwd).toBe(TOOL);
      expect(Object.keys(child.env).sort((a, b) => a.localeCompare(b))).toEqual(
        child.env.SUPABASE_ACCESS_TOKEN
          ? [
              'CI',
              'HOME',
              'NO_COLOR',
              'PATH',
              'SUPABASE_ACCESS_TOKEN',
              'SUPABASE_DB_PASSWORD',
              'XDG_CONFIG_HOME'
            ]
          : ['CI', 'NO_COLOR', 'PATH']
      );
      expect(child.env.HOME === undefined || child.env.HOME.startsWith(ROOT)).toBe(true);
      expect(JSON.stringify(child.env)).not.toMatch(
        /canary-service-role|canary-cloudflare|canary-github/
      );
    }
  });

  it('copies only migration files into a fresh workdir and removes it afterwards', async () => {
    const h = harness();
    let workdir: string[] = [];
    let config = '';
    const original = h.exec.getMockImplementation()!;
    h.exec.mockImplementation((file, args, options) => {
      if (args.includes('migration')) {
        workdir = [...h.entries.keys()]
          .filter((candidate) => candidate.startsWith(ROOT + '/'))
          .sort();
        config = Buffer.from(h.entries.get(ROOT + '/supabase/config.toml')!.data).toString();
      }
      return original(file, args, options);
    });
    await h.run();
    expect(workdir).toContain(ROOT + '/supabase/migrations/' + FIRST);
    expect(workdir).toContain(ROOT + '/supabase/migrations/' + SECOND);
    expect(workdir.filter((file) => /seed|roles|\.env/.test(file))).toEqual([]);
    expect(config).toContain('[db.seed]\nenabled = false');
    expect(config).not.toContain('FORBIDDEN');
    expect([...h.entries.keys()].filter((file) => file.startsWith(ROOT))).toEqual([]);
  });

  it('records a checked no-op when nothing is pending', async () => {
    const h = harness(2);
    await expect(h.run()).resolves.toEqual({ applied: 0, total: 2, versions: [] });
    expect(h.trace).not.toContain(PUSH);
    expect(h.out.join('')).toContain('applied=0 total=2');
  });

  it.each<[string, Record<string, string | undefined>, RegExp]>([
    [
      'missing access token',
      { PREVIEW_SUPABASE_ACCESS_TOKEN: '' },
      /preflight: missing secret: PREVIEW_SUPABASE_ACCESS_TOKEN/
    ],
    [
      'missing db password',
      { PREVIEW_SUPABASE_DB_PASSWORD: undefined },
      /preflight: missing secret: PREVIEW_SUPABASE_DB_PASSWORD/
    ],
    [
      'production project',
      {
        PREVIEW_SUPABASE_PROJECT_REF: PRODUCTION_PROJECT_REF,
        PREVIEW_SUPABASE_URL: 'https://' + PRODUCTION_PROJECT_REF + '.supabase.co'
      },
      /preflight: preview project ref invalid \(PREVIEW_SUPABASE_PROJECT_REF\)/
    ],
    [
      'URL of another project',
      { PREVIEW_SUPABASE_URL: 'https://' + 'z'.repeat(20) + '.supabase.co' },
      /preflight: preview project URL mismatch \(PREVIEW_SUPABASE_URL\)/
    ],
    [
      'placeholder origin',
      { PREVIEW_APP_ORIGIN: 'https://preview.invalid' },
      /preflight: preview origin invalid \(PREVIEW_APP_ORIGIN\)/
    ]
  ])('fails closed before any command on %s', async (_label, env, reason) => {
    const h = harness();
    await expect(h.run(env)).rejects.toThrow(reason);
    expect(h.exec).not.toHaveBeenCalled();
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('rejects a mismatched CLI version, relative paths and bad migration names', async () => {
    const version = harness();
    version.state.version = '2.122.0';
    await expect(version.run()).rejects.toThrow('preflight: CLI version mismatch');

    const relative = harness();
    await expect(
      runPreviewMigrations({ ...relative.options(), source: 'release' })
    ).rejects.toThrow('preflight: workspace path invalid');

    const badName = harness();
    badName.put(SOURCE + '/supabase/migrations/bad name.sql', 'x');
    await expect(badName.run()).rejects.toThrow('workspace: migration filename invalid');
    expect(badName.fetch).not.toHaveBeenCalled();
  });

  it.each<[string, (h: ReturnType<typeof harness>) => void, RegExp]>([
    [
      'project lookup failure',
      (h) => h.fetch.mockResolvedValue({ ok: false, json: async () => ({}) }),
      /project: project lookup failed/
    ],
    [
      'wrong project ref',
      (h) =>
        h.fetch.mockResolvedValue({
          ok: true,
          json: async () => ({
            ref: 'z'.repeat(20),
            status: 'ACTIVE_HEALTHY',
            database: { host: 'db.' + REF + '.supabase.co' }
          })
        }),
      /project identity mismatch/
    ],
    [
      'unhealthy project',
      (h) =>
        h.fetch.mockResolvedValue({
          ok: true,
          json: async () => ({
            ref: REF,
            status: 'PAUSED',
            database: { host: 'db.' + REF + '.supabase.co' }
          })
        }),
      /project identity mismatch/
    ],
    [
      'wrong database host',
      (h) =>
        h.fetch.mockResolvedValue({
          ok: true,
          json: async () => ({
            ref: REF,
            status: 'ACTIVE_HEALTHY',
            database: { host: 'db.other.supabase.co' }
          })
        }),
      /project identity mismatch/
    ],
    [
      'link to another project',
      (h) => (h.state.linked = PRODUCTION_PROJECT_REF),
      /link: linked project mismatch/
    ],
    ['branch link', (h) => (h.state.linkBranch = 'feature'), /link: linked project mismatch/],
    [
      'foreign pooler routing',
      (h) =>
        (h.state.pooler = 'postgresql://postgres.' + REF + ':pw@evil.example.com:5432/postgres'),
      /link: linked routing invalid/
    ],
    [
      'pooler routed to production user',
      (h) =>
        (h.state.pooler =
          'postgresql://postgres.' +
          PRODUCTION_PROJECT_REF +
          '@aws-0-us-east-1.pooler.supabase.com:5432/postgres'),
      /link: linked routing invalid/
    ],
    [
      'remote-only version',
      (h) =>
        (h.state.badHistory = {
          migrations: [{ local: '', remote: '20250101000000', time: 't' }, ...history(0).migrations]
        }),
      /history: migration history inconsistent/
    ],
    [
      'gap in applied history',
      (h) =>
        (h.state.badHistory = {
          migrations: [history(0).migrations[0], { ...history(2).migrations[1] }]
        }),
      /history: migration history out of order/
    ],
    [
      'history from the local stack',
      (h) => (h.state.target = { kind: 'local', host: '127.0.0.1', port: 55322 }),
      /history: target mismatch/
    ],
    [
      'history from another project',
      (h) => (h.state.target = { kind: 'linked', project_ref: PRODUCTION_PROJECT_REF }),
      /history: target mismatch/
    ],
    ['history without target', (h) => (h.state.target = undefined), /history: target mismatch/],
    [
      'dry-run from the local stack',
      (h) => (h.state.pushTarget = { kind: 'local', host: '127.0.0.1', port: 55322 }),
      /dry-run: target mismatch/
    ],
    [
      'dry-run from another project',
      (h) => (h.state.pushTarget = { kind: 'linked', project_ref: PRODUCTION_PROJECT_REF }),
      /dry-run: target mismatch/
    ],
    [
      'malformed history',
      (h) => (h.state.badHistory = { migrations: 'x' }),
      /migration history inconsistent/
    ],
    [
      'unexpected dry-run plan',
      (h) => (h.state.badPlan = true),
      /dry-run: unexpected migration plan/
    ],
    [
      'migration not applied',
      (h) => (h.state.noApply = true),
      /post-check: unexpected migration plan/
    ]
  ])('fails on %s', async (_label, setup, reason) => {
    const h = harness(0);
    h.state.applied = 0;
    setup(h);
    await expect(h.run()).rejects.toThrow(reason);
  });

  it('never applies when the dry run disagrees and reports a failed apply with a fixed reason', async () => {
    const disagreeing = harness();
    disagreeing.state.badPlan = true;
    await expect(disagreeing.run()).rejects.toThrow('dry-run: unexpected migration plan');
    expect(disagreeing.trace).not.toContain(PUSH);

    const failed = harness();
    failed.state.failOn = PUSH;
    failed.state.status = 7;
    await expect(failed.run()).rejects.toHaveProperty('message', 'apply: CLI exit 7');
    expect([...failed.entries.keys()].filter((file) => file.startsWith(ROOT))).toEqual([]);
  });

  it('surfaces a failed cleanup', async () => {
    const h = harness();
    h.state.cleanupFails = true;
    await expect(h.run()).rejects.toThrow('cleanup: operation failed');
  });

  it('main appends a sanitized summary and rejects arguments', async () => {
    const h = harness();
    const append = vi.fn<(file: string, text: string) => void>();
    await main([], { ...h.options({ GITHUB_STEP_SUMMARY: '/summary' }), append });
    expect(append).toHaveBeenCalledWith('/summary', expect.stringContaining('Applied: 1 of 2'));
    expect(append.mock.calls[0]![1]).not.toMatch(/canary/);
    await expect(main(['--production'], { ...h.options(), append })).rejects.toThrow(
      /unexpected arguments/
    );
  });

  it('keeps forbidden operations and production logic out of the script', () => {
    const source = readFileSync('scripts/preview-migrations.mjs', 'utf8');
    expect(source).not.toMatch(
      /--include-all|migration repair|db reset|config push|--debug|--db-url|seed\.sql/
    );
    expect(source).not.toMatch(/from '\.\/production-/);
    expect(source).not.toContain(PRODUCTION_PROJECT_REF);
  });
});
