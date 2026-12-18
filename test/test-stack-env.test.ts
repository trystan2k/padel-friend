import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  TEST_CLI_OPTIONS,
  TEST_DB_CONTAINER,
  TEST_ENV_NAMES,
  TestStackEnvError,
  ensureTestStackEnv,
  readDevVarsValue,
  requireTestEnv,
  resolveTestStackEnv,
  testCliArgs,
  testEnvFromStatus,
  testQueryCommand,
  testStackOfEnv,
  validateTestEnv
} from '../scripts/test-stack-env.mjs';
import { TEST_WORKDIR } from '../scripts/test-stack.mjs';
import { stackIdentity } from '../scripts/test-stacks.mjs';
import {
  FAKE_DB_URL,
  FAKE_DB_URL_B,
  TEST_TUPLE,
  TEST_TUPLE_B,
  testStatusOutput,
  testStatusOutputFor
} from './helpers/test-stack-status';

const SECRETS = ['fake-service-role-key', 'sb_publishable_fake', 'fake-db-pw'];
// The installed CLI's own JS launcher: one-shot queries skip the per-call pnpm wrapper.
const SUPABASE_LAUNCHER = createRequire(import.meta.url).resolve('supabase/dist/supabase.js');

function failure(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected a failure');
}

describe('test stack environment resolution', () => {
  it('maps every status key to the documented env names, all from one status', () => {
    expect(testEnvFromStatus(testStatusOutput())).toEqual(TEST_TUPLE);
    expect(TEST_ENV_NAMES.sort()).toEqual(Object.keys(TEST_TUPLE).sort());
  });

  it('runs the pinned test-workdir status from the repo root whatever the caller cwd is', () => {
    const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
    expect(resolveTestStackEnv(exec)).toEqual(TEST_TUPLE);
    expect(exec).toHaveBeenCalledWith(
      'pnpm',
      ['exec', 'supabase', '--workdir', TEST_WORKDIR, 'status', '-o', 'env'],
      expect.objectContaining({ cwd: TEST_CLI_OPTIONS.cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    );
    expect(path.isAbsolute(TEST_WORKDIR)).toBe(true);
    expect(TEST_CLI_OPTIONS.cwd).toBe(path.resolve(TEST_WORKDIR, '..', '..'));
  });

  it('builds CLI args and the query command from the same pinned workdir', () => {
    expect(testCliArgs('gen', 'types')).toEqual([
      'exec',
      'supabase',
      '--workdir',
      TEST_WORKDIR,
      'gen',
      'types'
    ]);
    expect(testQueryCommand("select 'a b'; select 2")).toEqual({
      command: process.execPath,
      args: [
        SUPABASE_LAUNCHER,
        '--workdir',
        TEST_WORKDIR,
        'db',
        'query',
        '--local',
        '--output-format',
        'json',
        "select 'a b'; select 2"
      ]
    });
    expect(path.isAbsolute(SUPABASE_LAUNCHER)).toBe(true);
    expect(TEST_DB_CONTAINER).toBe('supabase_db_padel-friend-test');
  });

  it.each([
    ['dev API port', { API_URL: 'http://127.0.0.1:55321' }, 'VITE_SUPABASE_URL'],
    [
      'dev DB port',
      { DB_URL: 'postgresql://postgres:fake-db-pw@127.0.0.1:55322/postgres' },
      'DATABASE_URL'
    ],
    ['dev Mailpit port', { MAILPIT_URL: 'http://127.0.0.1:55324' }, 'MAILPIT_URL'],
    ['remote API', { API_URL: 'https://project.supabase.co:55421' }, 'VITE_SUPABASE_URL'],
    [
      'remote DB',
      { DB_URL: 'postgresql://postgres:fake-db-pw@db.example.com:55422/postgres' },
      'DATABASE_URL'
    ],
    [
      'other DB name',
      { DB_URL: 'postgresql://postgres:fake-db-pw@127.0.0.1:55422/other' },
      'DATABASE_URL'
    ],
    ['DB URL parameters', { DB_URL: FAKE_DB_URL + '?host=remote.example' }, 'DATABASE_URL'],
    ['API URL parameters', { API_URL: 'http://127.0.0.1:55421/?x=1' }, 'VITE_SUPABASE_URL'],
    ['non-PostgreSQL DB scheme', { DB_URL: 'http://127.0.0.1:55422/postgres' }, 'DATABASE_URL'],
    ['empty publishable key', { PUBLISHABLE_KEY: '' }, 'VITE_SUPABASE_PUBLISHABLE_KEY'],
    [
      'placeholder publishable key',
      { PUBLISHABLE_KEY: 'replace-with-key' },
      'VITE_SUPABASE_PUBLISHABLE_KEY'
    ],
    ['missing service key', { SERVICE_ROLE_KEY: null }, 'SUPABASE_SERVICE_ROLE_KEY'],
    ['missing Mailpit URL', { MAILPIT_URL: null }, 'MAILPIT_URL']
  ])(
    'rejects %s with a reason that names the variable and never a secret',
    (_label, patch, name) => {
      const message = failure(() => testEnvFromStatus(testStatusOutput(patch)));
      expect(message).toContain(name);
      for (const secret of SECRETS) expect(message).not.toContain(secret);
    }
  );

  describe('two indexed stacks', () => {
    const B = { ...TEST_TUPLE_B, TEST_STACK: 'b' };

    it('accepts stack B only when TEST_STACK selects it and reports the stack', () => {
      expect(validateTestEnv(B)).toEqual(TEST_TUPLE_B);
      expect(testStackOfEnv(B)).toBe('b');
      expect(testStackOfEnv({ ...TEST_TUPLE, TEST_STACK: 'a' })).toBe('a');
      expect(testStackOfEnv({ ...TEST_TUPLE })).toBe('a');
      expect(testEnvFromStatus(testStatusOutputFor('b'), 'b')).toEqual(TEST_TUPLE_B);
    });

    it('refuses a tuple that belongs to a different stack than TEST_STACK selects', () => {
      expect(failure(() => validateTestEnv({ ...TEST_TUPLE_B }))).toMatch(
        /stack B but TEST_STACK selects stack A/
      );
      expect(failure(() => validateTestEnv({ ...TEST_TUPLE, TEST_STACK: 'b' }))).toMatch(
        /stack A but TEST_STACK selects stack B/
      );
      expect(failure(() => validateTestEnv({ ...TEST_TUPLE, TEST_STACK: 'c' }))).toContain(
        'TEST_STACK must be one of'
      );
    });

    it.each([
      [
        'A API with B database',
        { ...TEST_TUPLE, DATABASE_URL: FAKE_DB_URL_B, INTEGRATION_SUPABASE_DB_URL: FAKE_DB_URL_B },
        'DATABASE_URL'
      ],
      ['B API with A Mailpit', { ...B, MAILPIT_URL: TEST_TUPLE.MAILPIT_URL }, 'MAILPIT_URL'],
      [
        'unknown 556xx API',
        { ...B, VITE_SUPABASE_URL: 'http://127.0.0.1:55621' },
        'VITE_SUPABASE_URL'
      ],
      ['dev API', { ...B, VITE_SUPABASE_URL: 'http://127.0.0.1:55321' }, 'VITE_SUPABASE_URL']
    ])('refuses %s with a reason naming the variable', (_label, env, name) => {
      expect(failure(() => validateTestEnv(env))).toContain(name);
    });

    it('builds CLI args, query command and status call from the selected stack', () => {
      const b = stackIdentity('b');
      const previous = process.env.TEST_STACK;
      process.env.TEST_STACK = 'b';
      try {
        expect(testCliArgs('gen')).toEqual(['exec', 'supabase', '--workdir', b.workdir, 'gen']);
        expect(testQueryCommand('select 1').args).toContain(b.workdir);
        const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutputFor('b'));
        expect(resolveTestStackEnv(exec)).toEqual(TEST_TUPLE_B);
        expect(exec.mock.calls[0]?.[1]).toEqual([
          'exec',
          'supabase',
          '--workdir',
          b.workdir,
          'status',
          '-o',
          'env'
        ]);
      } finally {
        if (previous === undefined) delete process.env.TEST_STACK;
        else process.env.TEST_STACK = previous;
      }
    });

    it('resolves an explicit stack regardless of the ambient selection and names it when down', () => {
      const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutputFor('b'));
      expect(resolveTestStackEnv(exec, 'b')).toEqual(TEST_TUPLE_B);
      expect(() => resolveTestStackEnv(() => testStatusOutputFor('b'), 'a')).toThrow(
        TestStackEnvError
      );
      const down = () => {
        throw Object.assign(new Error('exit 1'), { stderr: 'not running' });
      };
      expect(failure(() => resolveTestStackEnv(down, 'b'))).toContain(
        'pnpm test:stack:up --stack=b'
      );
    });

    it('installs the selected stack tuple and TEST_STACK, replacing a stale one-stack tuple', () => {
      const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutputFor('b'));
      const env: Record<string, string | undefined> = { ...TEST_TUPLE, TEST_STACK: 'b' };
      expect(ensureTestStackEnv(env, exec)).toEqual(TEST_TUPLE_B);
      expect(env).toMatchObject({ ...TEST_TUPLE_B, TEST_STACK: 'b' });
    });

    it('pins an explicit stack over an inherited TEST_STACK', () => {
      const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
      const env: Record<string, string | undefined> = { TEST_STACK: 'b' };
      ensureTestStackEnv(env, exec, { stack: 'a' });
      expect(env).toMatchObject({ ...TEST_TUPLE, TEST_STACK: 'a' });
    });
  });

  it('rejects a DATABASE_URL and handoff that disagree', () => {
    expect(() =>
      validateTestEnv({
        ...TEST_TUPLE,
        INTEGRATION_SUPABASE_DB_URL: 'postgresql://postgres:other@127.0.0.1:55422/postgres'
      })
    ).toThrow(/disagree/);
  });

  it('fails closed with a start instruction and a sanitized reason when the test stack is down', () => {
    const exec = () => {
      throw Object.assign(new Error('exit 1'), {
        stderr:
          'supabase local development setup is not running\nSERVICE_ROLE_KEY=fake-service-role-key'
      });
    };
    const message = failure(() => resolveTestStackEnv(exec));
    expect(message).toContain('pnpm test:stack:up');
    expect(message).not.toContain('fake-service-role-key');
    expect(() => resolveTestStackEnv(() => testStatusOutput({ API_URL: 'x' }))).toThrow(
      TestStackEnvError
    );
  });

  it('replaces an inherited dev tuple as one unit and never merges it with the test status', () => {
    const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
    const env: Record<string, string | undefined> = {
      VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'dev-key',
      DATABASE_URL: 'postgresql://postgres:dev@127.0.0.1:55322/postgres',
      SUPABASE_SERVICE_ROLE_KEY: 'dev-service-key',
      UNRELATED: 'kept'
    };
    expect(ensureTestStackEnv(env, exec)).toEqual(TEST_TUPLE);
    expect(env).toMatchObject({ ...TEST_TUPLE, UNRELATED: 'kept' });
    expect(exec).toHaveBeenCalledOnce();
  });

  it('honors a launcher handoff only when it matches the live status exactly, with one CLI call', () => {
    const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
    const env: Record<string, string | undefined> = { ...TEST_TUPLE };
    expect(ensureTestStackEnv(env, exec)).toEqual(TEST_TUPLE);
    expect(exec).toHaveBeenCalledOnce();
    expect(env).toMatchObject(TEST_TUPLE);
  });

  it.each([
    ['service key', { SUPABASE_SERVICE_ROLE_KEY: 'stale-service-key' }],
    ['publishable key', { VITE_SUPABASE_PUBLISHABLE_KEY: 'stale-publishable-key' }]
  ])(
    'rejects a complete ambient tuple with a stale %s before anything is collected',
    (_l, stale) => {
      const exec = vi.fn<(...args: unknown[]) => string>(() => testStatusOutput());
      const env: Record<string, string | undefined> = { ...TEST_TUPLE, ...stale };
      const message = failure(() => ensureTestStackEnv(env, exec));
      expect(message).toContain('does not match the running test stack');
      for (const value of Object.values(stale)) expect(message).not.toContain(value);
      for (const secret of SECRETS) expect(message).not.toContain(secret);
      // The stale tuple is not silently replaced or merged.
      expect(env).toMatchObject(stale);
    }
  );

  it('fails closed when no test stack is running even with a complete ambient tuple', () => {
    const exec = () => {
      throw Object.assign(new Error('exit 1'), { stderr: 'not running' });
    };
    const env: Record<string, string | undefined> = { ...TEST_TUPLE };
    expect(failure(() => ensureTestStackEnv(env, exec))).toContain('pnpm test:stack:up');
  });

  it('requireTestEnv refuses an absent or wrong-stack tuple without any dev fallback', () => {
    expect(requireTestEnv({ ...TEST_TUPLE })).toEqual(TEST_TUPLE);
    const message = failure(() => requireTestEnv({ VITE_SUPABASE_URL: 'http://127.0.0.1:55321' }));
    expect(message).toContain('test entrypoint');
    expect(() => requireTestEnv({})).toThrow(TestStackEnvError);
  });

  it('reads a baked .dev.vars value whatever quoting the Cloudflare plugin used', () => {
    const key = 'eyJ.fake.service-key';
    const read = (line: string) =>
      readDevVarsValue(
        `OTHER=x\n${line}\nSUPABASE_SERVICE_ROLE_KEY_X=y\n`,
        'SUPABASE_SERVICE_ROLE_KEY'
      );

    expect(read(`SUPABASE_SERVICE_ROLE_KEY='${key}'`)).toBe(key);
    expect(read(`SUPABASE_SERVICE_ROLE_KEY="${key}"`)).toBe(key);
    expect(read(`SUPABASE_SERVICE_ROLE_KEY=${key}`)).toBe(key);
    expect(readDevVarsValue('OTHER=x\n', 'SUPABASE_SERVICE_ROLE_KEY')).toBeUndefined();
  });
});
