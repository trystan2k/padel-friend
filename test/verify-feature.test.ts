import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRODUCTION_PROJECT_REF } from '../scripts/preview-deploy-guard.mjs';
import {
  CA_FILE,
  CREDENTIALS_FILE,
  assertPreviewTarget,
  parseArgs,
  previewConnection,
  readCredentials,
  type Credentials,
  type Gh,
  type VerifyFS
} from '../scripts/verify-feature.mjs';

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
