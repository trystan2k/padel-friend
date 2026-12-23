import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  SAMPLE_EMAILS,
  SEED_FILE,
  main,
  preparePreviewDatabase,
  type PreviewDatabaseClient,
  type PreviewDatabaseOptions
} from '../scripts/preview-database.mjs';
import { PRODUCTION_PROJECT_REF } from '../scripts/preview-deploy-guard.mjs';

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn<() => never>(() => {
    throw new Error('Real executor forbidden');
  })
}));

const REF = 'abcdefghijklmnopqrst';
const SOURCE = '/pr';
const TEMP = '/runner';
const ROOT = TEMP + '/preview-database-fixture';
const FIRST = '20261101090000_first.sql';
const SECOND = '20261102090000_second.sql';
const PASSWORD = 'Canary-test-password-1!';
const CANARIES = ['canary-access-token', 'canary-db-password', 'canary-service-role', PASSWORD];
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
  PREVIEW_TEST_USER_PASSWORD: PASSWORD,
  PREVIEW_TESTER_EMAILS: ' Tester@Example.org, tester@example.org,, second@example.org ',
  GITHUB_OUTPUT: '/output',
  GITHUB_TOKEN: 'canary-github-token'
};

type Entry = { type: 'file' | 'directory' | 'symlink' | 'other'; data: Uint8Array };

function harness() {
  const entries = new Map<string, Entry>();
  const put = (file: string, value: string | Uint8Array, type: Entry['type'] = 'file') => {
    for (let dir = path.dirname(file); dir !== path.dirname(dir); dir = path.dirname(dir))
      if (!entries.has(dir)) entries.set(dir, { type: 'directory', data: Buffer.from('') });
    entries.set(file, { type, data: Buffer.from(value) });
  };
  const list = (dir: string) =>
    [...entries.keys()]
      .filter((file) => file !== dir && path.dirname(file) === dir)
      .map((file) => path.basename(file));
  const fs: PreviewDatabaseOptions['fs'] = {
    type: async (file) => {
      const entry = entries.get(file);
      if (!entry) throw new Error(failure);
      return entry.type;
    },
    list: async (dir) => list(dir),
    read: async (file) => entries.get(file)!.data,
    write: async (file, value) => put(file, value),
    mkdir: async (dir) => put(dir, '', 'directory'),
    mkdtemp: async () => {
      put(ROOT, '', 'directory');
      return ROOT;
    },
    remove: async (dir) => {
      for (const file of [...entries.keys()])
        if (file === dir || file.startsWith(dir + '/')) entries.delete(file);
    }
  };
  put(SOURCE + '/supabase/migrations/' + FIRST, 'select 1;\n');
  put(SOURCE + '/supabase/migrations/' + SECOND, 'select 2;\n');
  put(SOURCE + '/supabase/' + SEED_FILE, 'select 3;\n');
  put(SOURCE + '/supabase/config.toml', 'FORBIDDEN config');
  put(SOURCE + '/supabase/seed.sql', 'FORBIDDEN seed');

  const trace: string[] = [];
  const envs: Array<Record<string, string>> = [];
  const appended: string[] = [];
  const users: Array<{ email: string; password?: string; email_confirm: boolean }> = [];
  const state = {
    version: '3.7.0',
    linked: REF,
    pooler: 'postgresql://postgres.' + REF + '@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
    failOn: '',
    failure: { stdout: failure, stderr: failure },
    listError: null as unknown,
    status: 'ACTIVE_HEALTHY',
    target: { kind: 'linked', project_ref: REF } as unknown,
    seeds: ['supabase/' + SEED_FILE],
    migrations: [FIRST, SECOND],
    buckets: ['player-avatars'],
    emptyFailures: 0,
    userError: null as unknown
  };
  const atReset: string[][] = [];
  const exec: PreviewDatabaseOptions['exec'] = (file, args, options) => {
    expect([file, ...args.slice(0, 2)]).toEqual(['pnpm', 'exec', 'supabase']);
    const cut = args.indexOf('--workdir');
    const command = args.slice(2, cut === -1 ? undefined : cut).join(' ');
    trace.push(command);
    envs.push(options.env);
    const ok = (value: unknown) => ({
      status: 0,
      stdout: typeof value === 'string' ? value : JSON.stringify(value),
      stderr: failure
    });
    if (state.failOn === command) return { status: 1, ...state.failure };
    if (command === '--version') return ok(state.version + '\n');
    if (command === 'link --project-ref ' + REF) {
      put(ROOT + '/supabase/.temp/project-ref', state.linked);
      put(ROOT + '/supabase/.temp/linked-project.json', JSON.stringify({ ref: state.linked }));
      put(ROOT + '/supabase/.temp/pooler-url', state.pooler);
      return ok({ project_ref: REF });
    }
    if (command === 'migration list --remote') return ok({ migrations: [], target: state.target });
    if (command === 'db reset --remote --no-seed') {
      atReset.push(list(ROOT + '/supabase/migrations'));
      return ok({ message: 'Reset remote database.' });
    }
    if (command === 'db push --remote --skip-vault')
      return ok({ migrations: state.migrations, seeds: [], target: state.target });
    if (command === 'db push --remote --skip-vault --include-seed')
      return ok({ migrations: [], seeds: state.seeds, target: state.target });
    throw new Error('unexpected command ' + command);
  };
  const client: PreviewDatabaseClient = {
    storage: {
      listBuckets: async () => {
        trace.push('list buckets');
        return { data: state.buckets.map((id) => ({ id })), error: state.listError };
      },
      emptyBucket: async (id) => {
        trace.push('empty ' + id);
        return { error: state.emptyFailures-- > 0 ? failure : null };
      },
      deleteBucket: async (id) => {
        trace.push('delete ' + id);
        return { error: null };
      }
    },
    auth: {
      admin: {
        createUser: async (user) => {
          trace.push('user ' + user.email);
          users.push(user);
          return { error: state.userError };
        }
      }
    }
  };
  const connect = vi.fn<PreviewDatabaseOptions['connect']>(() => client);
  const fetch = vi.fn<PreviewDatabaseOptions['fetch']>(async () => ({
    ok: true,
    json: async () => ({
      ref: REF,
      status: state.status,
      database: { host: 'db.' + REF + '.supabase.co' }
    })
  }));
  const out: string[] = [];
  const options = (env: Record<string, string | undefined> = {}): PreviewDatabaseOptions => ({
    env: { ...ENV, ...env },
    source: SOURCE,
    tool: '/trusted',
    runnerTemp: TEMP,
    fs,
    exec,
    fetch,
    connect,
    sleep: async () => {},
    append: (_file, text) => void appended.push(text),
    out: { write: (text) => void out.push(text) }
  });
  return {
    entries,
    put,
    state,
    trace,
    atReset,
    envs,
    appended,
    users,
    fetch,
    connect,
    out,
    options,
    run: (env?: Record<string, string | undefined>) => preparePreviewDatabase(options(env))
  };
}

const destructive = (trace: string[]) => trace.filter((step) => step.startsWith('db reset'));

describe('preview database', () => {
  it('wipes, clears storage, applies the PR migrations, creates users and seeds, in that order', async () => {
    const h = harness();
    await expect(h.run()).resolves.toEqual({ migrations: 2, testers: 2 });
    expect(h.trace).toEqual([
      '--version',
      'link --project-ref ' + REF,
      'migration list --remote',
      'list buckets',
      'db reset --remote --no-seed',
      'list buckets',
      'empty player-avatars',
      'delete player-avatars',
      'db push --remote --skip-vault',
      ...[...SAMPLE_EMAILS, 'tester@example.org', 'second@example.org'].map((e) => 'user ' + e),
      'db push --remote --skip-vault --include-seed'
    ]);
    // The wipe sees no migration: buckets are deleted while nothing guards them.
    expect(h.atReset).toEqual([[]]);
    expect(h.appended).toEqual(['reset_started=true\n']);
    expect(h.connect).toHaveBeenCalledWith(ENV.PREVIEW_SUPABASE_URL, CANARIES[2]);
    expect(h.entries.has(ROOT)).toBe(false);
    for (const secret of CANARIES) expect(h.out.join('')).not.toContain(secret);
  });

  it('gives sample users the secret password and testers none, all confirmed', async () => {
    const h = harness();
    await h.run();
    expect(h.users.slice(0, 4).map((u) => u.password)).toEqual(Array(4).fill(PASSWORD));
    for (const tester of h.users.slice(4)) expect(tester).not.toHaveProperty('password');
    expect(h.users.every((u) => u.email_confirm)).toBe(true);
  });

  it('passes the CLI only its own credentials', async () => {
    const h = harness();
    await h.run();
    expect(Object.keys(h.envs.at(-1)!).sort()).toEqual([
      'CI',
      'HOME',
      'NO_COLOR',
      'PATH',
      'SUPABASE_ACCESS_TOKEN',
      'SUPABASE_DB_PASSWORD',
      'XDG_CONFIG_HOME'
    ]);
  });

  it.each<[string, Record<string, string>, string]>([
    [
      'the production project',
      {
        PREVIEW_SUPABASE_PROJECT_REF: PRODUCTION_PROJECT_REF,
        PREVIEW_SUPABASE_URL: 'https://' + PRODUCTION_PROJECT_REF + '.supabase.co'
      },
      'project ref invalid'
    ],
    ['a URL of another project', { PREVIEW_SUPABASE_URL: 'https://x.supabase.co' }, 'URL mismatch'],
    ['no service key', { PREVIEW_SUPABASE_SERVICE_ROLE_KEY: '' }, 'missing secret'],
    ['no password', { PREVIEW_TEST_USER_PASSWORD: '' }, 'missing secret'],
    ['a weak password', { PREVIEW_TEST_USER_PASSWORD: 'alllowercase' }, 'too weak'],
    ['a malformed tester', { PREVIEW_TESTER_EMAILS: 'nobody' }, 'tester email list invalid'],
    ['a sample account as tester', { PREVIEW_TESTER_EMAILS: SAMPLE_EMAILS[0]! }, 'list invalid']
  ])('refuses %s before touching anything', async (_label, env, reason) => {
    const h = harness();
    await expect(h.run(env)).rejects.toThrow(reason);
    expect(h.trace).toEqual([]);
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.connect).not.toHaveBeenCalled();
  });

  it.each<[string, (h: ReturnType<typeof harness>) => void, string]>([
    ['another CLI version', (h) => (h.state.version = '3.8.0'), 'CLI version mismatch'],
    ['a paused project', (h) => (h.state.status = 'INACTIVE'), 'project is paused'],
    ['a starting project', (h) => (h.state.status = 'COMING_UP'), 'not healthy'],
    ['a link to another project', (h) => (h.state.linked = 'z'.repeat(20)), 'linked project'],
    [
      'a pooler of another project',
      (h) => (h.state.pooler = h.state.pooler.replace(REF, 'z'.repeat(20))),
      'linked routing invalid'
    ],
    [
      'a bad migration name',
      (h) => h.put(SOURCE + '/supabase/migrations/evil.sh', 'x'),
      'migration filename invalid'
    ],
    [
      'a symlinked migration',
      (h) => h.put(SOURCE + '/supabase/migrations/' + FIRST, 'x', 'symlink'),
      'regular file'
    ],
    [
      'a branch without sample seed',
      (h) => void h.entries.delete(SOURCE + '/supabase/' + SEED_FILE),
      'sample seed missing'
    ]
  ])('never resets on %s', async (_label, arrange, reason) => {
    const h = harness();
    arrange(h);
    await expect(h.run()).rejects.toThrow(reason);
    expect(destructive(h.trace)).toEqual([]);
    expect(h.appended).toEqual([]);
  });

  it('retries a bucket that is still emptying, then gives up', async () => {
    const h = harness();
    h.state.emptyFailures = 2;
    await h.run();
    expect(h.trace.filter((step) => step === 'empty player-avatars')).toHaveLength(3);
    const stuck = harness();
    stuck.state.emptyFailures = 99;
    await expect(stuck.run()).rejects.toThrow('storage: bucket removal failed');
  });

  it.each<[string, (h: ReturnType<typeof harness>) => void, string]>([
    [
      'a failing reset',
      (h) => (h.state.failOn = 'db reset --remote --no-seed'),
      'reset: CLI exit 1'
    ],
    ['a push elsewhere', (h) => (h.state.target = { kind: 'local' }), 'migrate: target mismatch'],
    ['missing migrations', (h) => (h.state.migrations = [FIRST]), 'unexpected migration plan'],
    ['a refused user', (h) => (h.state.userError = failure), 'users: user creation failed'],
    ['an unapplied seed', (h) => (h.state.seeds = []), 'seed: sample seed not applied']
  ])('reports %s with a fixed reason after marking the reset', async (_label, arrange, reason) => {
    const h = harness();
    arrange(h);
    const run = main([], h.options());
    await expect(run).rejects.toThrow(reason);
    expect(h.appended[0]).toBe('reset_started=true\n');
    expect(h.appended[1]).toMatch(/^reason=database /);
    for (const secret of CANARIES) expect(h.appended.join('')).not.toContain(secret);
    expect(h.entries.has(ROOT)).toBe(false);
  });

  const badPassword = (h: ReturnType<typeof harness>) => {
    h.state.failOn = 'migration list --remote';
    h.state.failure = {
      stdout: JSON.stringify({
        _tag: 'Error',
        error: { message: 'password authentication failed (SQLSTATE 28P01))' }
      }),
      stderr: failure
    };
  };
  const badKey = (h: ReturnType<typeof harness>) => (h.state.listError = failure);

  it.each<[string, (h: ReturnType<typeof harness>) => unknown, string]>([
    ['database password', badPassword, 'probe: CLI exit 1, SQLSTATE 28P01'],
    ['service key', badKey, 'probe: bucket listing failed']
  ])('stops on a bad %s before the reset marker', async (_label, arrange, reason) => {
    const h = harness();
    arrange(h);
    await expect(h.run()).rejects.toHaveProperty('message', reason);
    expect(destructive(h.trace)).toEqual([]);
    expect(h.appended).toEqual([]);
    // The owner guide names the stage that really fails.
    const guide = readFileSync('docs/preview-runbook.md', 'utf8');
    expect(guide).toContain('database ' + reason.replace('CLI exit 1', 'CLI exit …'));
  });

  const sqlFailure = (message: string, stderr: string) => ({
    stdout: JSON.stringify({ _tag: 'Error', error: { message } }),
    stderr
  });

  it('names the failing migration and SQLSTATE, and nothing else from the output', async () => {
    const h = harness();
    h.state.failOn = 'db push --remote --skip-vault';
    h.state.failure = sqlFailure(
      'ERROR: ' + failure + ' (SQLSTATE 22012)\nAt statement: 1\nselect (SQLSTATE AAAAA)',
      'Applying migration ' + FIRST + '...\nApplying migration ' + SECOND + '...\n'
    );
    await expect(h.run()).rejects.toHaveProperty(
      'message',
      'migrate: CLI exit 1, migration ' + SECOND + ', SQLSTATE 22012'
    );
  });

  it('drops a migration name it did not validate and a malformed SQLSTATE', async () => {
    const h = harness();
    h.state.failOn = 'db push --remote --skip-vault';
    h.state.failure = sqlFailure(
      'ERROR: x (SQLSTATE secret)',
      'Applying migration ' + CANARIES[0] + '...\n'
    );
    await expect(h.run()).rejects.toHaveProperty('message', 'migrate: CLI exit 1');
  });

  const failingCleanup = (h: ReturnType<typeof harness>) => {
    const options = h.options();
    return { ...options, fs: { ...options.fs, remove: () => Promise.reject(new Error(failure)) } };
  };
  const warning = 'Warning: temporary preview workspace not removed\n';

  it('only warns when the workspace cannot be removed after a successful run', async () => {
    const h = harness();
    await expect(preparePreviewDatabase(failingCleanup(h))).resolves.toEqual({
      migrations: 2,
      testers: 2
    });
    expect(h.out.at(-1)).toBe(warning);
  });

  it('keeps the original reason when the workspace cannot be removed either', async () => {
    const h = harness();
    h.state.userError = failure;
    await expect(preparePreviewDatabase(failingCleanup(h))).rejects.toHaveProperty(
      'message',
      'users: user creation failed'
    );
    expect(h.out).toEqual([warning]);
  });

  it('keeps the sample seed and the script agreed on the accounts', () => {
    const seed = readFileSync('supabase/' + SEED_FILE, 'utf8');
    expect(seed).toContain("'preview.player' || n.i || '@example.com'");
    expect(seed).not.toMatch(/password/i);
    expect(SAMPLE_EMAILS).toEqual([1, 2, 3, 4].map((n) => `preview.player${n}@example.com`));
  });
});
