import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRODUCTION_PROJECT_REF } from '../scripts/preview-deploy-guard.mjs';
import {
  CA_FILE,
  CREDENTIALS_FILE,
  LOCAL_PASSWORD,
  applySql,
  assertPreviewTarget,
  createActors,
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
  type VerifyTarget
} from '../scripts/verify-feature.mjs';
import { SAMPLE_EMAILS } from '../scripts/preview-database.mjs';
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
