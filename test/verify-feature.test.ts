import { X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inspect } from 'node:util';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { PRODUCTION_PROJECT_REF } from '../scripts/preview-deploy-guard.mjs';
import {
  CA_FILE,
  CREDENTIALS_FILE,
  LOCAL_PASSWORD,
  applySql,
  assertPreviewTarget,
  checkResults,
  createActors,
  main,
  parseArgs,
  previewConnection,
  readActors,
  readCredentials,
  seed,
  type AuthAdmin,
  type Credentials,
  type Gh,
  type SeedFS,
  type SqlClient,
  type VerifyFS,
  type VerifyIO,
  type VerifyTarget
} from '../scripts/verify-feature.mjs';
import { SAMPLE_EMAILS } from '../scripts/preview-database.mjs';
import { StackLockError } from '../scripts/test-stack-lock.mjs';
import { isPasswordValid } from '../src/features/auth/password-policy';

const REF = 'abcdefghijklmnopqrst';
const OTHER_REF = 'zyxwvutsrqponmlkjihg';
const HOST = 'aws-0-eu-west-1.pooler.supabase.com';
const CANARIES = ['canary-db-password', 'canary-service-role', 'Canary-test-password-1!'];
const failure = CANARIES.join(' ') + ' postgres://private';
const VALUES = {
  PREVIEW_APP_ORIGIN: 'https://padel-friend-preview.example-ci.workers.dev',
  PREVIEW_SUPABASE_PROJECT_REF: REF,
  PREVIEW_SUPABASE_URL: 'https://' + REF + '.supabase.co',
  PREVIEW_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fake_preview_key',
  PREVIEW_SUPABASE_DB_PASSWORD: CANARIES[0]!,
  PREVIEW_SUPABASE_SERVICE_ROLE_KEY: CANARIES[1]!,
  PREVIEW_TEST_USER_PASSWORD: CANARIES[2]!,
  PREVIEW_SUPABASE_POOLER_HOST: HOST
};
const project = (ref: string) => ({
  PREVIEW_SUPABASE_PROJECT_REF: ref,
  PREVIEW_SUPABASE_URL: 'https://' + ref + '.supabase.co'
});

const variables = (values: Record<string, string> = {}) =>
  JSON.stringify(
    Object.entries({
      PREVIEW_APP_ORIGIN: VALUES.PREVIEW_APP_ORIGIN,
      ...project(REF),
      ...values
    }).map(([name, value]) => ({ name, value }))
  );

const ghReturning = (stdout = variables()) => vi.fn<Gh>(() => stdout);

const files = (mode = 0o100600, content = envFile(VALUES)): VerifyFS => ({
  stat: async () => ({ mode }),
  read: async () => content
});

function envFile(values: Record<string, string>) {
  return Object.entries(values)
    .map(([name, value]) => name + "='" + value + "'")
    .join('\n');
}

/** The rejection, after proving that nothing secret is attached to it. */
async function refusal(run: Promise<unknown>) {
  const error = await run.then(
    () => expect.unreachable('expected a refusal'),
    (reason: Error) => reason
  );
  const printed = inspect(error, { depth: 5 });
  for (const secret of CANARIES) expect(printed).not.toContain(secret);
  return error.message;
}

const guard = async (values: Credentials = {}, gh: Gh = ghReturning()) =>
  assertPreviewTarget({ ...VALUES, ...values }, gh);

afterEach(() => vi.unstubAllEnvs());

describe('verify-feature arguments', () => {
  it('reads the target, issue ID and slow motion delay', () => {
    expect(parseArgs(['local', 'PAF-408'])).toEqual({
      target: 'local',
      id: 'PAF-408',
      slowMo: 500
    });
    expect(parseArgs(['preview', 'PAF-1', '--slow-mo=0'])).toEqual({
      target: 'preview',
      id: 'PAF-1',
      slowMo: 0
    });
  });

  it.each([
    [[]],
    [['production', 'PAF-1']],
    [['dev', 'PAF-1']],
    [['local']],
    [['local', 'paf-1']],
    [['local', '../PAF-1']],
    [['local', 'PAF-1/..']],
    [['local', 'PAF-1', '--grep=x']],
    [['local', 'PAF-1', '--slow-mo=fast']],
    [['local', 'PAF-1', '--slow-mo=1', 'extra']],
    [['local', CANARIES[0]!]]
  ])('refuses %j with the usage line only', (argv) => {
    expect(() => parseArgs(argv)).toThrow(
      /^usage: pnpm verify:feature <local\|preview> <ID> \[--slow-mo=<ms>\]$/
    );
  });
});

describe('verify-feature credentials', () => {
  it('reads its own file and ignores ambient PREVIEW_* values', async () => {
    vi.stubEnv('PREVIEW_SUPABASE_SERVICE_ROLE_KEY', 'ambient-key');
    vi.stubEnv('PREVIEW_SUPABASE_PROJECT_REF', OTHER_REF);
    const fs = files(0o100600, envFile({ PREVIEW_SUPABASE_PROJECT_REF: REF }));
    const stat = vi.spyOn(fs, 'stat');
    await expect(readCredentials(fs)).resolves.toEqual({ PREVIEW_SUPABASE_PROJECT_REF: REF });
    expect(stat).toHaveBeenCalledWith(CREDENTIALS_FILE);
    expect(CREDENTIALS_FILE).toMatch(/\/\.env\.operator\.verify\.local$/);
  });

  it('refuses a missing file', async () => {
    const fs = { ...files(), stat: () => Promise.reject(new Error(failure)) };
    expect(await refusal(readCredentials(fs))).toBe(
      'credentials file missing: .env.operator.verify.local'
    );
  });

  it.each([0o100640, 0o100604, 0o100660])('refuses mode %o without reading', async (mode) => {
    const fs = files(mode);
    const read = vi.spyOn(fs, 'read');
    expect(await refusal(readCredentials(fs))).toContain('chmod 600');
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses an unreadable file with a fixed reason', async () => {
    const fs = { ...files(), read: () => Promise.reject(new Error(failure)) };
    expect(await refusal(readCredentials(fs))).toContain('unreadable');
  });
});

describe('verify-feature preview target guard', () => {
  it('accepts the configured preview project', async () => {
    const gh = ghReturning();
    await expect(guard({}, gh)).resolves.toEqual({
      origin: VALUES.PREVIEW_APP_ORIGIN,
      ref: REF,
      url: VALUES.PREVIEW_SUPABASE_URL
    });
    expect(gh).toHaveBeenCalledExactlyOnceWith([
      'variable',
      'list',
      '--env',
      'preview',
      '--json',
      'name,value'
    ]);
  });

  it.each(Object.keys(VALUES))('refuses a missing %s and names it', async (name) => {
    const gh = ghReturning();
    expect(await refusal(guard({ [name]: undefined }, gh))).toContain(name);
    expect(gh).not.toHaveBeenCalled();
  });

  it('refuses the production project even when GitHub names it', async () => {
    const gh = ghReturning(variables(project(PRODUCTION_PROJECT_REF)));
    expect(await refusal(guard(project(PRODUCTION_PROJECT_REF), gh))).toContain(
      'project ref invalid'
    );
    expect(gh).not.toHaveBeenCalled();
  });

  it('refuses another, otherwise valid, hosted project', async () => {
    expect(await refusal(guard(project(OTHER_REF)))).toBe(
      'differs from the GitHub preview environment: PREVIEW_SUPABASE_PROJECT_REF'
    );
  });

  it.each(['PREVIEW_SUPABASE_PROJECT_REF', 'PREVIEW_SUPABASE_URL', 'PREVIEW_APP_ORIGIN'])(
    'refuses a GitHub variable that differs or is missing: %s',
    async (name) => {
      const different = ghReturning(variables({ [name]: 'something-else' }));
      expect(await refusal(guard({}, different))).toBe(
        'differs from the GitHub preview environment: ' + name
      );
      const all: Array<{ name: string }> = JSON.parse(variables());
      const listed = all.filter((variable) => variable.name !== name);
      expect(await refusal(guard({}, ghReturning(JSON.stringify(listed))))).toBe(
        'GitHub preview variable missing: ' + name
      );
    }
  );

  it.each<[string, Gh]>([
    ['fails', () => Promise.reject(new Error(failure))],
    ['prints no JSON', () => failure],
    ['prints another shape', () => '{}']
  ])('refuses when gh %s', async (_label, gh) => {
    expect(await refusal(guard({}, gh))).toContain('GitHub preview variables unavailable');
  });

  it.each([
    'db.' + REF + '.supabase.co',
    'x.pooler.supabase.com.evil.test',
    'evil.test/x.pooler.supabase.com',
    'a.b.pooler.supabase.com',
    HOST + ':6543'
  ])('refuses the pooler host %s', async (host) => {
    const values = { PREVIEW_SUPABASE_POOLER_HOST: host };
    expect(await refusal(guard(values))).toContain('pooler host invalid');
    const fs = files();
    const read = vi.spyOn(fs, 'read');
    await expect(previewConnection({ ...VALUES, ...values }, fs)).rejects.toThrow(
      'pooler host invalid'
    );
    expect(read).not.toHaveBeenCalled();
  });
});

describe('verify-feature preview connection', () => {
  it('uses the session pooler for the guarded project with TLS verification on', async () => {
    const read = vi.fn<VerifyFS['read']>(async () => 'CA PEM');
    await expect(previewConnection(VALUES, { read })).resolves.toEqual({
      host: HOST,
      port: 5432,
      user: 'postgres.' + REF,
      password: VALUES.PREVIEW_SUPABASE_DB_PASSWORD,
      database: 'postgres',
      ssl: { ca: 'CA PEM', servername: HOST, rejectUnauthorized: true }
    });
    expect(read).toHaveBeenCalledExactlyOnceWith(CA_FILE);
  });

  it('pins the Supabase root CA', () => {
    expect(new X509Certificate(readFileSync(CA_FILE)).fingerprint256).toBe(
      '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'
    );
  });
});

const DIR = '/repo/.verify/PAF-1';
const ACTORS = ['verify.owner@example.com', 'verify.guest+2@example.com'];
const missing = () => Object.assign(new Error('missing'), { code: 'ENOENT' });

/** A scenario directory, a `pg` client and the Auth admin API, all recording one trace. */
function data(scenario: Record<string, string> = {}) {
  const contents: Record<string, string> = {
    'actors.json': JSON.stringify(ACTORS),
    'seed/02-second.sql': 'select 2;',
    'seed/01-first.sql': 'select 1;',
    'seed/notes.md': 'not SQL',
    ...scenario
  };
  const trace: string[] = [];
  const fs: SeedFS = {
    read: async (file) => {
      if (file.endsWith('/supabase/preview-seed.sql')) return 'select base;';
      const content = contents[file.slice(DIR.length + 1)];
      if (content === undefined) throw missing();
      return content;
    },
    list: async (dir) => {
      const prefix = dir.slice(DIR.length + 1) + '/';
      const names = Object.keys(contents).filter((name) => name.startsWith(prefix));
      if (names.length === 0) throw missing();
      return names.map((name) => name.slice(prefix.length));
    }
  };
  const client = {
    on: vi.fn<SqlClient['on']>(),
    connect: vi.fn<SqlClient['connect']>(async () => {}),
    query: vi.fn<SqlClient['query']>(async (sql) => void trace.push(sql)),
    end: vi.fn<SqlClient['end']>(async () => {})
  };
  const connect = vi.fn<() => SqlClient>(() => client);
  const createUser = vi.fn<AuthAdmin['createUser']>(async (user) => {
    trace.push('user ' + user.email);
    return { error: null };
  });
  const connection = { connectionString: 'postgres://' + CANARIES[0] };
  const run = (target: VerifyTarget = 'local') =>
    seed(
      { target, dir: DIR, password: CANARIES[2]!, admin: { createUser }, connection },
      { fs, connect }
    );
  return { trace, fs, client, connect, connection, createUser, run };
}

const users = (emails: string[]) => emails.map((email) => 'user ' + email);

describe('verify-feature data', () => {
  it('seeds base accounts, base data, actors, then scenario files by name', async () => {
    const d = data();
    await d.run();
    expect(d.trace).toEqual([
      ...users(SAMPLE_EMAILS),
      'select base;',
      ...users(ACTORS),
      'select 1;',
      'select 2;'
    ]);
    expect(d.createUser).toHaveBeenCalledWith({
      email: ACTORS[0],
      password: CANARIES[2],
      email_confirm: true
    });
    expect(d.connect).toHaveBeenCalledWith(d.connection);
    expect(d.client.end).toHaveBeenCalledTimes(2);
  });

  it('leaves the base to the deploy on preview', async () => {
    const d = data();
    await d.run('preview');
    expect(d.trace).toEqual([...users(ACTORS), 'select 1;', 'select 2;']);
  });

  it('needs neither actors nor seed files', async () => {
    const d = data();
    d.fs.read = () => Promise.reject(missing());
    d.fs.list = () => Promise.reject(missing());
    await d.run('preview');
    expect(d.createUser).not.toHaveBeenCalled();
    expect(d.connect).not.toHaveBeenCalled();
  });

  it.each([
    ['a sample account', JSON.stringify([SAMPLE_EMAILS[0]])],
    ['another domain', '["verify.a@example.org"]'],
    ['a real address', '["someone@gmail.com"]'],
    ['upper case', '["verify.A@example.com"]'],
    ['a duplicate', JSON.stringify([ACTORS[0], ACTORS[0]])],
    ['not a list', '{}'],
    ['not JSON', 'verify.a@example.com']
  ])('refuses actors.json with %s before any write', async (_label, actors) => {
    const d = data({ 'actors.json': actors });
    await expect(d.run()).rejects.toThrow('actors.json');
    expect(d.trace).toEqual([]);
  });

  it.each(['EACCES', 'EISDIR'])('does not treat %s as an absent input', async (code) => {
    const d = data();
    const error = Object.assign(new Error(failure), { code });
    await expect(readActors({ read: () => Promise.reject(error) }, DIR)).rejects.toThrow(
      'actors.json unreadable'
    );
    d.fs.list = () => Promise.reject(error);
    expect(await refusal(d.run())).toBe('seed directory unreadable');
    expect(d.trace).toEqual([]);
  });

  it('asks for a redeploy when an account already exists, and stops', async () => {
    const d = data();
    d.createUser.mockResolvedValue({ error: { code: 'email_exists', message: failure } });
    expect(await refusal(createActors({ createUser: d.createUser }, ACTORS, 'x'))).toBe(
      'account already exists, redeploy the preview first: ' + ACTORS[0]
    );
    expect(d.createUser).toHaveBeenCalledTimes(1);
  });

  it.each<[string, AuthAdmin['createUser'], string]>([
    [
      'an API error',
      async () => ({ error: { code: 'weak_password', message: failure } }),
      ' (WEAK_PASSWORD)'
    ],
    ['an error without a code', async () => ({ error: { message: failure } }), ''],
    ['a rejected request', () => Promise.reject(new Error(failure)), '']
  ])('reports %s by address and code only', async (_label, createUser, code) => {
    expect(await refusal(createActors({ createUser }, ACTORS, 'x'))).toBe(
      'user creation failed: ' + ACTORS[0] + code
    );
  });

  it('gives local accounts a password the app accepts', () => {
    expect(isPasswordValid(LOCAL_PASSWORD)).toBe(true);
  });
});

describe('verify-feature SQL', () => {
  const FILES = [DIR + '/seed/01-first.sql', DIR + '/seed/02-second.sql'];
  const apply = (d: ReturnType<typeof data>, paths = FILES) =>
    applySql(d.connection, paths, { fs: d.fs, connect: d.connect });
  const serverError = () =>
    Object.assign(new Error('duplicate key near postgres://user:' + CANARIES[0] + '@host'), {
      severity: 'ERROR',
      code: '23505'
    });

  it('stops at the first SQL error and names the file and SQLSTATE', async () => {
    const d = data();
    d.client.query.mockRejectedValueOnce(serverError());
    expect(await refusal(apply(d))).toBe(
      '01-first.sql: SQLSTATE 23505: duplicate key near postgresql://[redacted]'
    );
    expect(d.client.query).toHaveBeenCalledTimes(1);
    expect(d.client.end).toHaveBeenCalledTimes(1);
  });

  it.each<[string, (client: ReturnType<typeof data>['client']) => void, string]>([
    [
      'a refused connection',
      (client) =>
        client.connect.mockRejectedValue(
          Object.assign(new Error(failure), { code: 'ECONNREFUSED' })
        ),
      ' (ECONNREFUSED)'
    ],
    [
      'a rejected password',
      (client) =>
        client.connect.mockRejectedValue(
          Object.assign(new Error(failure), { severity: 'FATAL', code: '28P01' })
        ),
      ' (28P01)'
    ],
    ['a dropped connection', (client) => client.query.mockRejectedValue(new Error(failure)), '']
  ])('redacts %s and closes the client', async (_label, arrange, code) => {
    const d = data();
    arrange(d.client);
    expect(await refusal(apply(d))).toBe('database connection failed' + code);
    expect(d.client.end).toHaveBeenCalledTimes(1);
    expect(d.client.on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('keeps the real outcome when closing fails', async () => {
    const d = data();
    d.client.end.mockRejectedValue(new Error(failure));
    await expect(apply(d)).resolves.toBeUndefined();
  });

  it('reads every file before connecting', async () => {
    const d = data();
    expect(await refusal(apply(d, [...FILES, DIR + '/seed/03-gone.sql']))).toBe(
      'SQL file unreadable: 03-gone.sql'
    );
    expect(d.connect).not.toHaveBeenCalled();
  });
});

const ROOT = path.dirname(CREDENTIALS_FILE);
const ISSUE = path.join(ROOT, '.verify', 'PAF-1');
const HEAD = 'a'.repeat(40);
const TUPLE = {
  VITE_SUPABASE_URL: 'http://127.0.0.1:55421',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local',
  DATABASE_URL: 'postgresql://local-database',
  INTEGRATION_SUPABASE_DB_URL: 'postgresql://local-database',
  SUPABASE_SERVICE_ROLE_KEY: 'local-service-key',
  MAILPIT_URL: 'http://127.0.0.1:55424'
};
const PASSED = { stats: { expected: 2, unexpected: 0, skipped: 0, flaky: 0 }, errors: [] };
const ROOT_DIR = path.join(ISSUE, 'scenarios');
const RAN = { expectedStatus: 'passed', results: [{ status: 'passed' }] };

/** The JSON reporter's shape: one suite per file, paths relative to the top-level `testDir`. */
const report = (specs: string[], test: object = RAN) => ({
  ...PASSED,
  config: { rootDir: ROOT_DIR },
  suites: specs.map((file) => {
    const relative = path.relative(ROOT_DIR, path.join(ISSUE, file));
    // Nested as under `test.describe`.
    return { suites: [{ specs: [{ file: relative, tests: [test] }] }] };
  })
});

/** Everything `main` touches, with one trace of the steps that have effects. */
function runs() {
  const trace: string[] = [];
  const contents = new Map<string, string>([
    [path.join(ISSUE, 'scenarios', '01-join.spec.ts'), ''],
    [path.join(ISSUE, 'actors.json'), JSON.stringify([ACTORS[0]])],
    [path.join(ISSUE, 'seed', '01-match.sql'), 'select scenario;'],
    [path.join(ROOT, 'supabase', 'preview-seed.sql'), 'select base;'],
    [CA_FILE, 'CA PEM'],
    [CREDENTIALS_FILE, envFile(VALUES)]
  ]);
  const state = {
    status: 0,
    resetStatus: 0,
    // 'all' is every spec the target collects, passed.
    results: 'all' as unknown,
    dirty: false,
    deployment: { id: 7, sha: HEAD } as { id: number; sha: string } | undefined,
    deployStatus: 'success',
    runs: [{ databaseId: 100, status: 'completed', conclusion: 'success' }],
    variables: variables(),
    during: () => {}
  };
  const fs: VerifyIO['fs'] = {
    stat: async (file) => {
      if (!contents.has(file)) throw missing();
      return { mode: 0o100600 };
    },
    read: async (file) => {
      const content = contents.get(file);
      if (content === undefined && contents.has(path.dirname(file)))
        throw Object.assign(new Error('not a directory'), { code: 'ENOTDIR' });
      if (content === undefined) throw missing();
      return content;
    },
    list: async (dir) => {
      const names = new Set(
        [...contents.keys()]
          .filter((file) => file.startsWith(dir + '/'))
          .map((file) => file.slice(dir.length + 1).split('/')[0]!)
      );
      if (names.size === 0) throw missing();
      return [...names];
    },
    mkdir: async () => {},
    write: async (file, content) => void contents.set(file, content)
  };
  const spawned: Array<{ command: string; env: Record<string, string | undefined> }> = [];
  const run = vi.fn<VerifyIO['run']>((file, args, options) => {
    const command = [file === 'node-bin' ? 'node' : file, ...args].join(' ');
    spawned.push({ command, env: options.env });
    trace.push(command);
    if (command.includes('reset')) return { status: state.resetStatus };
    if (!command.includes('playwright')) return { status: 0 };
    state.during();
    const runDir = options.env.VERIFY_RUN_DIR!;
    const folders =
      options.env.VERIFY_TARGET === 'local' ? ['scenarios'] : ['scenarios', 'preview-only'];
    const collected = [...contents.keys()]
      .map((key) => path.relative(ISSUE, key))
      .filter((key) => folders.includes(path.dirname(key)) && key.endsWith('.spec.ts'));
    const results = state.results === 'all' ? report(collected) : state.results;
    if (results) contents.set(path.join(runDir, 'results.json'), JSON.stringify(results));
    return { status: state.status };
  });
  const gh = vi.fn<Gh>((args) => {
    if (args[0] === 'variable') return state.variables;
    if (args[0] === 'run') return JSON.stringify(state.runs);
    if (args[1]!.includes('/statuses')) return JSON.stringify([{ state: state.deployStatus }]);
    expect(args[1]).toBe('repos/{owner}/{repo}/deployments?environment=pr-preview&per_page=1');
    return JSON.stringify(state.deployment ? [state.deployment] : []);
  });
  const release = vi.fn<() => void>(() => void trace.push('release'));
  const acquireLocks = vi.fn<VerifyIO['acquireLocks']>((_stacks, options) => {
    // A child of the holder reuses the lock and never releases it.
    const reused = options.env.TEST_STACK_LOCK_OWNER !== undefined;
    if (!reused) trace.push('lock');
    return {
      release: reused ? () => {} : release,
      owner: 'me',
      reused,
      childEnv: { TEST_STACK_LOCK_OWNER: 'me' }
    };
  });
  const admin = vi.fn<VerifyIO['admin']>(() => ({
    createUser: async (user) => {
      trace.push('user ' + user.email);
      return { error: null };
    }
  }));
  const connect = vi.fn<VerifyIO['connect']>(() => ({
    on: () => {},
    connect: async () => {},
    query: async (sql) => void trace.push(sql),
    end: async () => {}
  }));
  const signIn = vi.fn<VerifyIO['signIn']>(async () => ({ error: null }));
  const printed: string[] = [];
  const write = (text: string) => void printed.push(text);
  const io: VerifyIO = {
    env: {
      PATH: '/bin',
      PREVIEW_SUPABASE_DB_PASSWORD: CANARIES[0],
      PREVIEW_SUPABASE_SERVICE_ROLE_KEY: CANARIES[1],
      SUPABASE_SERVICE_ROLE_KEY: 'inherited-dev-key',
      DATABASE_URL: 'postgresql://inherited-dev'
    },
    execPath: 'node-bin',
    fs,
    gh,
    head: () => HEAD,
    dirty: () => state.dirty,
    now: () => new Date('2026-12-27T10:00:00Z'),
    run,
    acquireLocks,
    resolveEnv: () => {
      trace.push('resolve');
      return TUPLE;
    },
    admin,
    signIn,
    connect,
    out: { write },
    err: { write }
  };
  const start = async (target: VerifyTarget, ...options: string[]) => {
    const code = await main([target, 'PAF-1', ...options], io);
    for (const secret of CANARIES) expect(printed.join('')).not.toContain(secret);
    return code;
  };
  const record = (name: string): unknown =>
    JSON.parse(contents.get(path.join(ISSUE, 'runs', name, 'run.json'))!);
  const untouched = () => {
    expect(admin).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(acquireLocks).not.toHaveBeenCalled();
  };
  return {
    io,
    state,
    contents,
    trace,
    spawned,
    printed,
    release,
    acquireLocks,
    admin,
    signIn,
    connect,
    gh,
    run,
    start,
    record,
    untouched
  };
}

function addPreviewOnly(r: ReturnType<typeof runs>) {
  r.contents.set(path.join(ISSUE, 'preview-only', '02-job.spec.ts'), '');
  r.contents.set(path.join(ISSUE, 'preview-only', '02-job.sql'), 'select job;');
}

const PLAYWRIGHT = 'pnpm exec playwright test --config playwright.verify.config.ts';

describe('verify-feature local run', () => {
  it('locks, resets, seeds, frees the port, runs Playwright and releases', async () => {
    const r = runs();
    await expect(r.start('local', '--slow-mo=900')).resolves.toBe(0);
    expect(r.trace).toEqual([
      'lock',
      'node scripts/test-stack.mjs reset --stack=a',
      'resolve',
      ...users(SAMPLE_EMAILS),
      'select base;',
      ...users([ACTORS[0]!]),
      'select scenario;',
      'node scripts/free-port.mjs 4173',
      PLAYWRIGHT,
      'release'
    ]);
    expect(r.admin).toHaveBeenCalledWith(TUPLE.VITE_SUPABASE_URL, TUPLE.SUPABASE_SERVICE_ROLE_KEY);
    expect(r.connect).toHaveBeenCalledWith({ connectionString: TUPLE.DATABASE_URL });
    // The children reuse the lock, and the test tuple replaces inherited dev values.
    expect(r.spawned[0]!.env.TEST_STACK_LOCK_OWNER).toBe('me');
    expect(r.spawned.at(-1)!.env).toMatchObject({
      ...TUPLE,
      TEST_STACK: 'a',
      TEST_STACK_LOCK_OWNER: 'me',
      VERIFY_TARGET: 'local',
      VERIFY_DIR: ISSUE,
      VERIFY_RUN_DIR: path.join(ISSUE, 'runs', 'local-1'),
      VERIFY_SLOW_MO: '900',
      VERIFY_BASE_URL: 'http://127.0.0.1:4173'
    });
    expect(r.record('local-1')).toEqual({
      target: 'local',
      sha: HEAD,
      startedAt: '2026-12-27T10:00:00.000Z'
    });
  });

  it('numbers each run', async () => {
    const r = runs();
    await r.start('local');
    await r.start('local');
    expect(r.record('local-2')).toMatchObject({ target: 'local' });
  });

  it.each<[string, (r: ReturnType<typeof runs>) => void]>([
    ['reset', (r) => (r.state.resetStatus = 1)],
    ['seed', (r) => r.contents.set(path.join(ISSUE, 'actors.json'), 'broken')]
  ])('releases the lock and runs no scenario when the %s fails', async (_label, arrange) => {
    const r = runs();
    arrange(r);
    await expect(r.start('local')).resolves.toBe(2);
    expect(r.release).toHaveBeenCalledTimes(1);
    expect(r.trace).not.toContain(PLAYWRIGHT);
  });

  it('stops on a busy lock before the reset', async () => {
    const r = runs();
    r.acquireLocks.mockImplementation(() => {
      throw new StackLockError('Test stack A is in use');
    });
    await expect(r.start('local')).resolves.toBe(2);
    expect(r.run).not.toHaveBeenCalled();
    expect(r.admin).not.toHaveBeenCalled();
    expect(r.printed.join('')).toContain('in use');
  });

  it('leaves preview-only files out and says which scenarios did not run', async () => {
    const r = runs();
    addPreviewOnly(r);
    await expect(r.start('local')).resolves.toBe(0);
    expect(r.trace).not.toContain('select job;');
    expect(r.record('local-1')).toMatchObject({
      notRunLocally: ['preview-only/02-job.spec.ts']
    });
    expect(r.printed.join('')).toContain(
      'Not run locally (preview only): preview-only/02-job.spec.ts'
    );
  });

  it('refuses an issue with only preview-only scenarios', async () => {
    const r = runs();
    addPreviewOnly(r);
    r.contents.delete(path.join(ISSUE, 'scenarios', '01-join.spec.ts'));
    await expect(r.start('local')).resolves.toBe(2);
    r.untouched();
  });

  it('refuses an issue without scenarios before anything happens', async () => {
    const r = runs();
    r.contents.delete(path.join(ISSUE, 'scenarios', '01-join.spec.ts'));
    await expect(r.start('local')).resolves.toBe(2);
    r.untouched();
  });

  it.each<[string, unknown, number]>([
    ['a failed scenario', { stats: { expected: 1, unexpected: 1 } }, 1],
    ['a skipped scenario', { stats: { expected: 1, skipped: 1 } }, 1],
    ['no scenario', { stats: { expected: 0 } }, 1],
    ['a Playwright error', { stats: { expected: 1 }, errors: [{}] }, 1],
    ['no results file', undefined, 2]
  ])('does not pass with %s', async (_label, results, code) => {
    const r = runs();
    r.state.results = results;
    await expect(r.start('local')).resolves.toBe(code);
    expect(r.release).toHaveBeenCalledTimes(1);
  });

  it('does not pass when Playwright exits with a failure', async () => {
    const r = runs();
    r.state.status = 1;
    await expect(r.start('local')).resolves.toBe(1);
  });

  it('accepts results with only passed scenarios', () => {
    const specs = ['scenarios/01-a.spec.ts'];
    expect(checkResults(report(specs), { dir: ISSUE, specs })).toBeUndefined();
    expect(checkResults({}, { dir: ISSUE, specs })).toBe('no scenario ran');
  });

  it('does not pass a test that expects to fail', async () => {
    const r = runs();
    r.state.results = report(['scenarios/01-join.spec.ts'], { ...RAN, expectedStatus: 'failed' });
    await expect(r.start('local')).resolves.toBe(1);
    expect(r.printed.join('')).toContain('expected to fail');
  });

  it.each<[string, object]>([
    ['has no test', report(['scenarios/01-join.spec.ts'])],
    [
      'never ran',
      {
        ...report(['scenarios/01-join.spec.ts']),
        suites: [
          ...report(['scenarios/01-join.spec.ts']).suites,
          ...report(['scenarios/02-empty.spec.ts'], { ...RAN, results: [] }).suites
        ]
      }
    ]
  ])('does not pass when a spec file %s', async (_label, results) => {
    const r = runs();
    r.contents.set(path.join(ISSUE, 'scenarios', '02-empty.spec.ts'), '');
    r.state.results = results;
    await expect(r.start('local')).resolves.toBe(1);
    expect(r.printed.join('')).toContain('no result for scenarios/02-empty.spec.ts');
  });

  it.each([true, false])('records and prints uncommitted changes: %s', async (dirty) => {
    const r = runs();
    r.state.dirty = dirty;
    await expect(r.start('local')).resolves.toBe(0);
    expect(r.record('local-1')).toEqual({
      target: 'local',
      sha: HEAD,
      startedAt: '2026-12-27T10:00:00.000Z',
      ...(dirty ? { dirty } : {})
    });
    expect(r.printed.join('').includes('uncommitted changes')).toBe(dirty);
  });
});

describe('verify-feature preview run', () => {
  it('seeds and runs without a lock, a reset, a build or powerful credentials', async () => {
    const r = runs();
    await expect(r.start('preview')).resolves.toBe(0);
    expect(r.trace).toEqual([...users([ACTORS[0]!]), 'select scenario;', PLAYWRIGHT]);
    expect(r.acquireLocks).not.toHaveBeenCalled();
    expect(r.admin).toHaveBeenCalledWith(VALUES.PREVIEW_SUPABASE_URL, CANARIES[1]);
    const { env } = r.spawned[0]!;
    expect(Object.keys(env).sort()).toEqual([
      'PATH',
      'VERIFY_BASE_URL',
      'VERIFY_DIR',
      'VERIFY_PASSWORD',
      'VERIFY_RUN_DIR',
      'VERIFY_SLOW_MO',
      'VERIFY_TARGET'
    ]);
    expect(env.VERIFY_BASE_URL).toBe(VALUES.PREVIEW_APP_ORIGIN);
    expect(env.VERIFY_PASSWORD).toBe(VALUES.PREVIEW_TEST_USER_PASSWORD);
    expect(r.record('preview-1')).toMatchObject({ target: 'preview', sha: HEAD, deployment: 7 });
  });

  it('does not pass when a preview-only spec has no result', async () => {
    const r = runs();
    addPreviewOnly(r);
    r.state.results = report(['scenarios/01-join.spec.ts']);
    await expect(r.start('preview')).resolves.toBe(1);
    expect(r.printed.join('')).toContain('no result for preview-only/02-job.spec.ts');
  });

  it('ignores stray entries in the runs folder', async () => {
    const r = runs();
    for (const name of ['.DS_Store', 'preview-1.bak'])
      r.contents.set(path.join(ISSUE, 'runs', name), 'x');
    await expect(r.start('preview')).resolves.toBe(0);
  });

  it('adds the preview-only seed after the common one and collects the whole issue', async () => {
    const r = runs();
    addPreviewOnly(r);
    await expect(r.start('preview')).resolves.toBe(0);
    expect(r.trace).toEqual([
      ...users([ACTORS[0]!]),
      'select scenario;',
      'select job;',
      PLAYWRIGHT
    ]);
    expect(r.spawned[0]!.env.VERIFY_DIR).toBe(ISSUE);
    expect(r.record('preview-1')).not.toHaveProperty('notRunLocally');
  });

  it('runs an issue whose scenarios are all preview only', async () => {
    const r = runs();
    addPreviewOnly(r);
    r.contents.delete(path.join(ISSUE, 'scenarios', '01-join.spec.ts'));
    await expect(r.start('preview')).resolves.toBe(0);
  });

  it('signs in as a sample account with the publishable key and test password', async () => {
    const r = runs();
    await expect(r.start('preview')).resolves.toBe(0);
    expect(r.signIn).toHaveBeenCalledExactlyOnceWith(
      VALUES.PREVIEW_SUPABASE_URL,
      VALUES.PREVIEW_SUPABASE_PUBLISHABLE_KEY,
      SAMPLE_EMAILS[0],
      VALUES.PREVIEW_TEST_USER_PASSWORD
    );
    const local = runs();
    await local.start('local');
    expect(local.signIn).not.toHaveBeenCalled();
  });

  it.each<[string, VerifyIO['signIn'], string]>([
    [
      'a password the deploy did not use',
      async () => ({ error: { code: 'invalid_credentials', message: failure } }),
      ' (INVALID_CREDENTIALS)'
    ],
    ['a request that fails', () => Promise.reject(new Error(failure)), '']
  ])('refuses %s before any run record or write', async (_label, signIn, code) => {
    const r = runs();
    r.signIn.mockImplementation(signIn);
    await expect(r.start('preview')).resolves.toBe(2);
    expect(r.printed.join('')).toBe(
      '[verify-feature] sample account sign-in failed' +
        code +
        ': PREVIEW_TEST_USER_PASSWORD must equal the GitHub secret the deploy used; ' +
        'also check PREVIEW_SUPABASE_PUBLISHABLE_KEY. Nothing was written\n'
    );
    r.untouched();
    expect([...r.contents.keys()].filter((file) => file.includes('/runs/'))).toEqual([]);
  });

  it('creates no client and spawns nothing for a refused target', async () => {
    const r = runs();
    r.state.variables = variables(project(OTHER_REF));
    await expect(r.start('preview')).resolves.toBe(2);
    r.untouched();
  });

  const active = { databaseId: 101, status: 'in_progress', conclusion: '' };
  it.each<[string, (r: ReturnType<typeof runs>) => void, string]>([
    ['a running deploy', (r) => r.state.runs.unshift(active), 'is running'],
    ['a failed deploy', (r) => (r.state.deployStatus = 'failure'), 'did not succeed'],
    ['no deploy', (r) => (r.state.deployment = undefined), 'did not succeed'],
    [
      'another commit',
      (r) => (r.state.deployment = { id: 7, sha: 'b'.repeat(40) }),
      'not at the local HEAD'
    ],
    [
      'a deploy already seeded',
      (r) => r.contents.set(path.join(ISSUE, 'runs', 'preview-1', 'run.json'), '{"deployment":7}'),
      'already holds data'
    ],
    [
      'no gh state',
      (r) =>
        r.gh.mockImplementation((args) => (args[0] === 'variable' ? r.state.variables : failure)),
      'deploy state unavailable'
    ]
  ])('refuses %s before seeding', async (_label, arrange, reason) => {
    const r = runs();
    arrange(r);
    await expect(r.start('preview')).resolves.toBe(2);
    expect(r.printed.join('')).toContain(reason);
    r.untouched();
  });

  it('ignores the skipped runs that ordinary comments start', async () => {
    const r = runs();
    const skipped = { databaseId: 101, status: 'completed', conclusion: 'skipped' };
    r.state.runs.unshift(skipped);
    r.state.during = () => r.state.runs.unshift({ ...skipped, databaseId: 102 });
    await expect(r.start('preview')).resolves.toBe(0);
  });

  it.each<[string, (r: ReturnType<typeof runs>) => void]>([
    ['a new deployment', (r) => (r.state.deployment = { id: 8, sha: HEAD })],
    ['a new run', (r) => r.state.runs.unshift({ ...active, status: 'completed' })],
    ['a running deploy', (r) => (r.state.runs = [{ ...active, databaseId: 100 }])],
    ['a failed status', (r) => (r.state.deployStatus = 'failure')]
  ])('invalidates the result on %s during the run', async (_label, during) => {
    const r = runs();
    r.state.during = () => during(r);
    await expect(r.start('preview')).resolves.toBe(3);
    expect(r.printed.join('')).toContain('preview replaced');
  });
});

describe('verify-feature Playwright config', () => {
  const dirs: string[] = [];
  const issue = (...folders: string[]) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'verify-config-'));
    dirs.push(dir);
    for (const folder of folders) mkdirSync(path.join(dir, folder));
    return dir;
  };
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true })));
  const collected = async (target: VerifyTarget, dir: string) =>
    (await load(target, dir)).projects?.map((entry) => entry.testDir);
  const load = async (target: VerifyTarget, dir = ISSUE) => {
    vi.resetModules();
    for (const [name, value] of Object.entries({
      VERIFY_TARGET: target,
      VERIFY_DIR: dir,
      VERIFY_RUN_DIR: path.join(ISSUE, 'runs', target + '-1'),
      VERIFY_SLOW_MO: '500',
      VERIFY_BASE_URL: 'https://app.test',
      VERIFY_PASSWORD: 'x'
    }))
      vi.stubEnv(name, value);
    return (await import('../playwright.verify.config')).default;
  };
  afterEach(() => vi.doUnmock('../scripts/test-stack-env.mjs'));

  it('is headed, mobile, slowed and traced, and starts no server for preview', async () => {
    const config = await load('preview');
    expect(config.webServer).toBeUndefined();
    expect(config.use).toMatchObject({
      headless: false,
      viewport: { width: 390, height: 844 },
      trace: 'on',
      launchOptions: { slowMo: 500 }
    });
    expect(config).toMatchObject({ workers: 1, retries: 0, respectGitIgnore: false });
  });

  it('never collects preview-only scenarios for local, and never adds a desktop project', async () => {
    const dir = issue('scenarios', 'preview-only');
    const scenarios = path.join(dir, 'scenarios');
    const previewOnly = path.join(dir, 'preview-only');
    vi.doMock('../scripts/test-stack-env.mjs', async (original) => ({
      ...(await original()),
      ensureTestStackEnv: () => TUPLE
    }));
    await expect(collected('local', dir)).resolves.toEqual([scenarios]);
    await expect(collected('preview', dir)).resolves.toEqual([scenarios, previewOnly]);
    for (const entry of (await load('preview', dir)).projects!)
      expect(entry).not.toHaveProperty('use');
  });

  it('collects only the folders that exist', async () => {
    const common = issue('scenarios');
    await expect(collected('preview', common)).resolves.toEqual([path.join(common, 'scenarios')]);
    const only = issue('preview-only');
    await expect(collected('preview', only)).resolves.toEqual([path.join(only, 'preview-only')]);
  });

  it('builds and serves the app on stack A for local', async () => {
    const ensureTestStackEnv = vi.fn<() => typeof TUPLE>(() => TUPLE);
    vi.doMock('../scripts/test-stack-env.mjs', async (original) => ({
      ...(await original()),
      ensureTestStackEnv
    }));
    const config = await load('local');
    // The array form is what keeps the server's env out of results.json.
    expect(config.webServer).toEqual([
      expect.objectContaining({
        command: 'pnpm build && pnpm preview --port 4173',
        reuseExistingServer: false,
        env: expect.objectContaining({
          E2E_BUILD: 'true',
          VITE_SUPABASE_URL: TUPLE.VITE_SUPABASE_URL
        })
      })
    ]);
    expect(ensureTestStackEnv).toHaveBeenCalledWith(process.env, undefined, { stack: 'a' });
  });

  it('refuses to load outside the script', async () => {
    vi.resetModules();
    vi.stubEnv('VERIFY_TARGET', '');
    await expect(import('../playwright.verify.config')).rejects.toThrow('VERIFY_TARGET is missing');
  });
});
