import { lstat, readFile, readlink, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  START_PROFILES,
  TEST_CONFIG,
  TEST_PROJECT_ID,
  TEST_WORKDIR,
  TestStackError,
  VERBS,
  assertHealthyStatus,
  assertTestConfig,
  cliArgs,
  parseArgs,
  parseSimpleToml,
  readTestConfig,
  runTestStack,
  sanitize,
  stackCliArgs,
  startArgs
} from '../scripts/test-stack.mjs';
import { StackLockError } from '../scripts/test-stack-lock.mjs';
import { stackIdentity } from '../scripts/test-stacks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testSupabase = path.join(TEST_WORKDIR, 'supabase');
const STATUS = [
  'API_URL="http://127.0.0.1:55421"',
  'DB_URL="postgresql://postgres:secret-pw@127.0.0.1:55422/postgres"'
].join('\n');

type Call = { command: string; args: string[]; cwd: string };

function fakeRunner(
  responder: (call: Call) => {
    code: number | null;
    signal?: string | null;
    stdout?: string;
    stderr?: string;
  } = () => ({ code: 0 })
) {
  const calls: Call[] = [];
  const runProcess = async (command: string, args: string[], options: { cwd: string }) => {
    const call = { command, args, cwd: options.cwd };
    calls.push(call);
    const result = responder(call);
    const isStatus = args.includes('status');
    return {
      code: result.code,
      signal: result.signal ?? null,
      stdout: result.stdout ?? (isStatus ? STATUS : ''),
      stderr: result.stderr ?? ''
    };
  };
  return { calls, runProcess };
}

// Stack B is "never set up" and its workdir is never rendered unless a test says otherwise, so the
// suite does not depend on whether this machine has test/stack-b.
const options = (runner: ReturnType<typeof fakeRunner>) => ({
  env: {},
  runProcess: runner.runProcess,
  log: () => {},
  ensureWorkdir: (stack: string) => stackIdentity(stack),
  // The contract of whichever stack the workdir belongs to; the real files are checked below.
  readConfig: async (workdir?: string) =>
    stackIdentity(workdir === stackIdentity('b').workdir ? 'b' : 'a').config,
  stackSetUp: () => false,
  // The suite never touches the real machine-wide lock files.
  acquireLocks: () => ({ release: () => {}, owner: 'test-owner' })
});

describe('test stack lifecycle', () => {
  it('pins the absolute test workdir regardless of caller cwd', () => {
    expect(path.isAbsolute(TEST_WORKDIR)).toBe(true);
    expect(TEST_WORKDIR).toBe(path.join(root, 'test/stack'));
    expect(cliArgs('start')).toEqual(['exec', 'supabase', '--workdir', TEST_WORKDIR, 'start']);
  });

  it('pins any indexed stack workdir through stackCliArgs and refuses unknown stacks', () => {
    expect(stackCliArgs('a', 'start')).toEqual(cliArgs('start'));
    expect(stackCliArgs('b', 'status')).toEqual([
      'exec',
      'supabase',
      '--workdir',
      path.join(root, 'test/stack-b'),
      'status'
    ]);
    expect(() => stackCliArgs('dev', 'status')).toThrow(/Unknown test stack/);
  });

  it('checks a config against the named stack contract', () => {
    expect(() => assertTestConfig({ ...stackIdentity('b').config }, 'b')).not.toThrow();
    // Stack A's contract does not accept stack B's config and names the stack's own file to restore.
    expect(() => assertTestConfig({ ...stackIdentity('b').config })).toThrow(
      /project_id[\s\S]*test\/stack\/supabase\/config\.toml/
    );
    expect(() => assertTestConfig({ ...stackIdentity('a').config }, 'b')).toThrow(
      /test\/stack-b\/supabase\/config\.toml/
    );
  });

  it('up starts the test project then validates healthy status', async () => {
    const runner = fakeRunner();
    await runTestStack(['up'], options(runner));
    expect(runner.calls).toEqual([
      { command: 'pnpm', args: cliArgs('start'), cwd: root },
      { command: 'pnpm', args: cliArgs('status', '-o', 'env'), cwd: root }
    ]);
  });

  it('retries post-reset readiness while the database container is recreated', async () => {
    let reset = false;
    let attempts = 0;
    const delays: number[] = [];
    const runner = fakeRunner((call) => {
      if (call.args.includes('reset')) reset = true;
      if (reset && call.args.includes('status') && ++attempts < 3)
        return { code: 1, stderr: 'database container recreating' };
      return { code: 0 };
    });
    await runTestStack(['reset'], {
      ...options(runner),
      sleep: async (ms) => {
        delays.push(ms);
      }
    });
    expect(attempts).toBe(3);
    expect(delays).toEqual([1000, 1000]);
  });

  it('bounds post-reset readiness retries and propagates the last error', async () => {
    let reset = false;
    const runner = fakeRunner((call) => {
      if (call.args.includes('reset')) reset = true;
      return reset && call.args.includes('status')
        ? { code: 1, stderr: 'still unavailable' }
        : { code: 0 };
    });
    await expect(
      runTestStack(['reset'], { ...options(runner), sleep: async () => {} })
    ).rejects.toThrow('still unavailable');
    expect(runner.calls.filter((call) => call.args.includes('status'))).toHaveLength(16);
  });

  it('recovers a partial test project through scoped stop/start without deleting volumes', async () => {
    let starts = 0;
    const runner = fakeRunner((call) => ({
      code: call.args.includes('start') && ++starts === 1 ? 1 : 0
    }));
    await runTestStack(['up'], options(runner));
    expect(runner.calls.map((call) => call.args.slice(4).join(' '))).toEqual([
      'start',
      'stop',
      'start',
      'status -o env'
    ]);
    expect(runner.calls.flatMap((call) => call.args)).not.toContain('--no-backup');
    expect(runner.calls.flatMap((call) => call.args)).not.toContain('--all');
  });

  it('ci-lean excludes only unused services on start and recovery start', async () => {
    // Container keys of the pinned CLI (supabase start --help, v3.7.0). The CLI only warns on an
    // unknown key, so a rename would silently start the full stack.
    expect(START_PROFILES).toEqual({
      'ci-lean': ['studio', 'postgres-meta', 'logflare', 'vector']
    });
    const lean = ['start', '--exclude', 'studio,postgres-meta,logflare,vector'];
    expect(startArgs({ TEST_STACK_PROFILE: 'ci-lean' })).toEqual(lean);
    let starts = 0;
    const runner = fakeRunner((call) => ({
      code: call.args.includes('start') && ++starts === 1 ? 1 : 0
    }));
    await runTestStack(['up'], { ...options(runner), env: { TEST_STACK_PROFILE: 'ci-lean' } });
    expect(runner.calls.map((call) => call.args.slice(4))).toEqual([
      lean,
      ['stop'],
      lean,
      ['status', '-o', 'env']
    ]);
  });

  it('keeps the full stack without a profile and refuses an unknown one before any CLI call', async () => {
    expect(startArgs({})).toEqual(['start']);
    expect(startArgs({ TEST_STACK_PROFILE: '' })).toEqual(['start']);
    const runner = fakeRunner();
    await expect(
      runTestStack(['up'], { ...options(runner), env: { TEST_STACK_PROFILE: 'lean' } })
    ).rejects.toMatchObject({ exitCode: 2, message: expect.stringContaining('ci-lean') });
    expect(runner.calls).toEqual([]);
  });

  it('never applies the start profile to reset or down', async () => {
    const runner = fakeRunner();
    const env = { TEST_STACK_PROFILE: 'ci-lean' };
    await runTestStack(['reset'], { ...options(runner), env });
    await runTestStack(['down'], { ...options(runner), env });
    expect(runner.calls.flatMap((call) => call.args)).not.toContain('--exclude');
  });

  it('down only stops the test project without global or volume flags', async () => {
    const runner = fakeRunner();
    await runTestStack(['down'], options(runner));
    expect(runner.calls).toEqual([{ command: 'pnpm', args: cliArgs('stop'), cwd: root }]);
  });

  it('never selects a non-local target: every CLI call pins the workdir and passes no target flag', async () => {
    // CLI 3.x defaults to the local stack, so no call may carry --remote/--linked/--db-url (or the
    // deprecated --local); the pinned --workdir is the only target selector.
    for (const verb of ['up', 'reset', 'down']) {
      const runner = fakeRunner();
      await runTestStack([verb], options(runner));
      expect(runner.calls.length).toBeGreaterThan(0);
      for (const call of runner.calls) {
        expect(call.args.slice(0, 4)).toEqual(['exec', 'supabase', '--workdir', TEST_WORKDIR]);
        expect(call.args.filter((arg) => /^--(remote|linked|db-url|local)\b/.test(arg))).toEqual(
          []
        );
      }
    }
  });

  it('reset requires a running stack, then replays migrations and seed via the CLI only', async () => {
    const runner = fakeRunner();
    await runTestStack(['reset'], options(runner));
    expect(runner.calls.map((call) => call.args.slice(4).join(' '))).toEqual([
      'status -o env',
      'db reset',
      'status -o env'
    ]);
    expect(runner.calls.flatMap((call) => call.args)).not.toContain('gen');
  });

  it('reset fails with the up instruction when the stack is not running', async () => {
    const runner = fakeRunner(() => ({ code: 1, stderr: 'not running' }));
    await expect(runTestStack(['reset'], options(runner))).rejects.toThrow('pnpm test:stack:up');
    expect(runner.calls).toHaveLength(1);
  });

  it('accepts only the documented verbs', () => {
    expect(VERBS).toEqual(['up', 'down', 'reset']);
    for (const verb of VERBS) expect(parseArgs([verb], {})).toEqual({ verb, stack: undefined });
  });

  it.each(['a', 'b', 'all'])('accepts one --stack=%s selector', (stack) => {
    expect(parseArgs(['reset', '--stack=' + stack], {})).toEqual({ verb: 'reset', stack });
  });

  it.each([
    [['up', '--stack=c'], 'Unknown --stack value'],
    [['up', '--stack='], 'Unknown --stack value'],
    [['up', '--stack=dev'], 'Unknown --stack value'],
    [['up', '--stack=a', '--stack=b'], 'Refusing extra arguments'],
    [['up', '--stack'], 'Refusing extra arguments'],
    [['up', '--stack=b', '--no-seed'], 'Refusing extra arguments']
  ])('refuses selector %j without spawning', async (argv, message) => {
    const runner = fakeRunner();
    await expect(runTestStack(argv, options(runner))).rejects.toThrow(message);
    expect(runner.calls).toHaveLength(0);
  });

  it.each([[[]], [['start']], [['stop']], [['db', 'reset']], [['status']]])(
    'rejects unknown verb %j without spawning',
    async (argv) => {
      const runner = fakeRunner();
      await expect(runTestStack(argv, options(runner))).rejects.toThrow('Usage');
      expect(runner.calls).toHaveLength(0);
    }
  );

  it.each([
    ['--workdir'],
    ['--workdir=.'],
    ['--linked'],
    ['--remote'],
    ['--db-url'],
    ['--project-id'],
    ['--project-ref'],
    ['--all'],
    ['--no-seed']
  ])('rejects target override %s without spawning', async (flag) => {
    const runner = fakeRunner();
    await expect(runTestStack(['reset', flag], options(runner))).rejects.toThrow(
      'Refusing extra arguments'
    );
    expect(runner.calls).toHaveLength(0);
  });

  it('refuses an ambient SUPABASE_WORKDIR', async () => {
    const runner = fakeRunner();
    await expect(
      runTestStack(['up'], { ...options(runner), env: { SUPABASE_WORKDIR: '/somewhere' } })
    ).rejects.toThrow('SUPABASE_WORKDIR');
    expect(runner.calls).toHaveLength(0);
  });

  it('refuses to run against drifted config before any CLI call', async () => {
    const runner = fakeRunner();
    const config = { ...(await readTestConfig()), project_id: 'padel-friend' };
    await expect(
      runTestStack(['down'], { ...options(runner), readConfig: async () => config })
    ).rejects.toThrow('project_id');
    expect(runner.calls).toHaveLength(0);
  });

  it('rejects a status that points at another stack', () => {
    expect(() => assertHealthyStatus(STATUS)).not.toThrow();
    expect(() => assertHealthyStatus(STATUS.replace('55421', '55321'))).toThrow('API endpoint');
    expect(() => assertHealthyStatus(STATUS.replace('55422', '55322'))).toThrow('database');
    expect(() => assertHealthyStatus('')).toThrow(TestStackError);
  });

  it('propagates CLI exit codes and signals', async () => {
    const failed = fakeRunner(() => ({ code: 3 }));
    await expect(runTestStack(['up'], options(failed))).rejects.toMatchObject({ exitCode: 3 });
    const signalled = fakeRunner(() => ({ code: null, signal: 'SIGTERM' }));
    await expect(runTestStack(['down'], options(signalled))).rejects.toMatchObject({
      exitCode: 143
    });
  });

  it('keeps secrets out of diagnostics', async () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZSJ9.c2lnbmF0dXJl';
    const runner = fakeRunner(() => ({
      code: 1,
      stderr: [
        'SERVICE_ROLE_KEY=' + jwt,
        'token ' + jwt,
        'postgresql://postgres:hunter2@127.0.0.1:55422/postgres',
        'sb_secret_abcDEF123',
        'container unhealthy'
      ].join('\n')
    }));
    const error = await runTestStack(['up'], options(runner)).catch((caught) => caught);
    expect(error.message).toContain('container unhealthy');
    for (const leaked of [jwt, 'hunter2', 'sb_secret_abcDEF123'])
      expect(error.message).not.toContain(leaked);
    expect(sanitize('a\n\n b')).toBe('a\n b');
  });
});

const B_WORKDIR = stackIdentity('b').workdir;
const B_STATUS = [
  'API_URL="http://127.0.0.1:55521"',
  'DB_URL="postgresql://postgres:secret-pw@127.0.0.1:55522/postgres"'
].join('\n');
const workdirOf = (call: Call) => call.args[3] ?? '';
const verbOf = (call: Call) => call.args.slice(4).join(' ');

// Answers status per stack so a B call never sees A's endpoints (and vice versa).
function stackRunner(
  responder: (call: Call) => { code: number | null; stderr?: string } = () => ({ code: 0 })
) {
  return fakeRunner((call) => {
    const result = responder(call);
    return {
      ...result,
      stdout: call.args.includes('status')
        ? workdirOf(call) === B_WORKDIR
          ? B_STATUS
          : STATUS
        : ''
    };
  });
}

describe('test stack selection', () => {
  const bOptions = (runner: ReturnType<typeof fakeRunner>, extra = {}) => ({
    ...options(runner),
    stackSetUp: () => true,
    ...extra
  });

  it('defaults up/down to stack A only, never touching B', async () => {
    const runner = stackRunner();
    await runTestStack(['up'], bOptions(runner));
    await runTestStack(['down'], bOptions(runner));
    expect(new Set(runner.calls.map(workdirOf))).toEqual(new Set([TEST_WORKDIR]));
  });

  it('default reset with B never set up runs only A and logs nothing about B', async () => {
    const runner = stackRunner();
    const lines: string[] = [];
    await runTestStack(['reset'], { ...options(runner), log: (line: string) => lines.push(line) });
    expect(new Set(runner.calls.map(workdirOf))).toEqual(new Set([TEST_WORKDIR]));
    expect(lines).toEqual(['Test stack reset (padel-friend-test): migrations and seed applied.']);
  });

  it('default reset with B set up but down resets A and prints one skip line', async () => {
    const runner = stackRunner((call) =>
      workdirOf(call) === B_WORKDIR ? { code: 1, stderr: 'not running' } : { code: 0 }
    );
    const lines: string[] = [];
    await runTestStack(['reset'], bOptions(runner, { log: (line: string) => lines.push(line) }));
    expect(runner.calls.filter((call) => workdirOf(call) === B_WORKDIR).map(verbOf)).toEqual([
      'status -o env'
    ]);
    expect(lines.filter((line) => line.includes('B skipped'))).toEqual([
      '[test-stack] stack B skipped: not running (pnpm test:stack:up --stack=b).'
    ]);
    expect(lines.some((line) => line.includes('reset (padel-friend-test)'))).toBe(true);
  });

  it('default reset with B healthy resets both, prefixed by stack', async () => {
    const runner = stackRunner();
    const lines: string[] = [];
    await runTestStack(['reset'], bOptions(runner, { log: (line: string) => lines.push(line) }));
    expect(runner.calls.filter((call) => verbOf(call) === 'db reset')).toHaveLength(2);
    expect(lines).toEqual(
      expect.arrayContaining([
        '[A] Test stack reset (padel-friend-test): migrations and seed applied.',
        '[B] Test stack B reset (padel-friend-test-b): migrations and seed applied.'
      ])
    );
  });

  it('default reset fails when A fails even though B succeeds, and when B fails after being healthy', async () => {
    const aDown = stackRunner((call) =>
      workdirOf(call) === TEST_WORKDIR ? { code: 1, stderr: 'not running' } : { code: 0 }
    );
    await expect(runTestStack(['reset'], bOptions(aDown))).rejects.toThrow('pnpm test:stack:up');
    const bFails = stackRunner((call) =>
      workdirOf(call) === B_WORKDIR && verbOf(call) === 'db reset'
        ? { code: 4, stderr: 'boom' }
        : { code: 0 }
    );
    await expect(runTestStack(['reset'], bOptions(bFails))).rejects.toMatchObject({
      exitCode: 4,
      message: expect.stringContaining('Test stack B reset failed')
    });
  });

  it('--stack=b acts on B only: renders its workdir first, lean start, names B in messages', async () => {
    const runner = stackRunner();
    const order: string[] = [];
    const lines: string[] = [];
    await runTestStack(['up', '--stack=b'], {
      ...bOptions(runner),
      env: { TEST_STACK_PROFILE: 'ignored-for-b' },
      log: (line: string) => lines.push(line),
      ensureWorkdir: (stack: string) => {
        order.push('ensure:' + stack + ':' + runner.calls.length);
        return stackIdentity(stack);
      }
    });
    expect(order).toEqual(['ensure:b:0']);
    expect(new Set(runner.calls.map(workdirOf))).toEqual(new Set([B_WORKDIR]));
    expect(runner.calls[0]).toMatchObject({
      args: stackCliArgs('b', 'start', '--exclude', 'studio,postgres-meta,logflare,vector')
    });
    expect(lines).toEqual(['Test stack B up (padel-friend-test-b, API http://127.0.0.1:55521).']);
  });

  it('--stack=b reset with B down fails and names how to start it', async () => {
    const runner = stackRunner(() => ({ code: 1, stderr: 'not running' }));
    await expect(runTestStack(['reset', '--stack=b'], bOptions(runner))).rejects.toThrow(
      'pnpm test:stack:up --stack=b'
    );
  });

  it('--stack=all reset has both resets in flight before either resolves', async () => {
    const started: string[] = [];
    const releases: Array<() => void> = [];
    const runProcess = async (_command: string, args: string[]) => {
      const call = { command: 'pnpm', args, cwd: root };
      if (args.includes('status'))
        return {
          code: 0,
          signal: null,
          stdout: workdirOf(call) === B_WORKDIR ? B_STATUS : STATUS,
          stderr: ''
        };
      started.push(workdirOf(call));
      await new Promise<void>((resolve) => releases.push(resolve));
      return { code: 0, signal: null, stdout: '', stderr: '' };
    };
    const done = runTestStack(['reset', '--stack=all'], {
      ...options(stackRunner()),
      runProcess
    });
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    expect(new Set(started)).toEqual(new Set([TEST_WORKDIR, B_WORKDIR]));
    releases.forEach((release) => release());
    await done;
  });

  it('--stack=all reset waits for both even when one fails, then reports the failure', async () => {
    const runner = stackRunner((call) =>
      workdirOf(call) === TEST_WORKDIR && verbOf(call) === 'db reset'
        ? { code: 2, stderr: 'a failed' }
        : { code: 0 }
    );
    await expect(runTestStack(['reset', '--stack=all'], options(runner))).rejects.toMatchObject({
      exitCode: 2
    });
    expect(
      runner.calls.some((call) => workdirOf(call) === B_WORKDIR && verbOf(call) === 'db reset')
    ).toBe(true);
  });

  it('--stack=all up starts A fully, then B; a failing A never starts B', async () => {
    const runner = stackRunner();
    await runTestStack(['up', '--stack=all'], options(runner));
    const stacks = runner.calls.map((call) => (workdirOf(call) === B_WORKDIR ? 'b' : 'a'));
    expect(stacks).toEqual(['a', 'a', 'b', 'b']);
    const failing = stackRunner((call) =>
      verbOf(call).startsWith('start') ? { code: 1, stderr: 'x' } : { code: 0 }
    );
    await expect(runTestStack(['up', '--stack=all'], options(failing))).rejects.toThrow(
      'start failed'
    );
    expect(failing.calls.some((call) => workdirOf(call) === B_WORKDIR)).toBe(false);
  });

  it('--stack=all down still stops B when stopping A fails', async () => {
    const runner = stackRunner((call) =>
      workdirOf(call) === TEST_WORKDIR ? { code: 1, stderr: 'x' } : { code: 0 }
    );
    await expect(runTestStack(['down', '--stack=all'], options(runner))).rejects.toThrow(
      'stop failed'
    );
    expect(runner.calls.filter((call) => workdirOf(call) === B_WORKDIR).map(verbOf)).toEqual([
      'stop'
    ]);
  });

  describe('run locks', () => {
    type Take = { stacks: string[]; released: boolean };
    const lockSpy = (busy: string[] = []) => {
      const taken: Take[] = [];
      const acquireLocks = (stacks: string[]) => {
        const busyStack = stacks.find((stack) => busy.includes(stack));
        if (busyStack)
          throw new StackLockError(
            'Test stack ' +
              busyStack.toUpperCase() +
              ' is in use by pid 4242 (pnpm test:integration)'
          );
        const take = { stacks, released: false };
        taken.push(take);
        return {
          owner: 'o',
          release: () => {
            take.released = true;
          }
        };
      };
      return { taken, acquireLocks };
    };

    it('locks each target for the whole run and releases afterwards, also on failure', async () => {
      const spy = lockSpy();
      await runTestStack(['up', '--stack=all'], { ...options(stackRunner()), ...spy });
      expect(spy.taken).toEqual([{ stacks: ['a', 'b'], released: true }]);
      const failing = lockSpy();
      await expect(
        runTestStack(['down'], {
          ...options(stackRunner(() => ({ code: 1, stderr: 'x' }))),
          ...failing
        })
      ).rejects.toThrow('stop failed');
      expect(failing.taken).toEqual([{ stacks: ['a'], released: true }]);
    });

    it('refuses a busy stack before any CLI call (db:reset during an active run)', async () => {
      const runner = stackRunner();
      const error = await runTestStack(['reset'], {
        ...options(runner),
        ...lockSpy(['a'])
      }).catch((caught) => caught);
      expect(error).toBeInstanceOf(TestStackError);
      expect(error).toMatchObject({ exitCode: 2 });
      expect(error.message).toContain('pid 4242');
      expect(runner.calls).toHaveLength(0);
    });

    it('explicit --stack=b with B busy fails and starts nothing', async () => {
      const runner = stackRunner();
      await expect(
        runTestStack(['reset', '--stack=b'], { ...options(runner), ...lockSpy(['b']) })
      ).rejects.toThrow('Test stack B is in use');
      expect(runner.calls).toHaveLength(0);
    });

    it('all-or-nothing for --stack=all: a busy B starts nothing on A either', async () => {
      const runner = stackRunner();
      await expect(
        runTestStack(['up', '--stack=all'], { ...options(runner), ...lockSpy(['b']) })
      ).rejects.toThrow('in use');
      expect(runner.calls).toHaveLength(0);
    });

    it('default reset skips a busy B with the holder reason and still resets A', async () => {
      const spy = lockSpy(['b']);
      const lines: string[] = [];
      const runner = stackRunner();
      await runTestStack(['reset'], {
        ...options(runner),
        ...spy,
        stackSetUp: () => true,
        log: (line: string) => lines.push(line)
      });
      expect(lines.filter((line) => line.includes('B skipped'))).toEqual([
        '[test-stack] stack B skipped: Test stack B is in use by pid 4242 (pnpm test:integration)'
      ]);
      expect(new Set(runner.calls.map(workdirOf))).toEqual(new Set([TEST_WORKDIR]));
      expect(spy.taken).toEqual([{ stacks: ['a'], released: true }]);
    });

    it('default reset holds B too while resetting it, releasing both', async () => {
      const spy = lockSpy();
      await runTestStack(['reset'], {
        ...options(stackRunner()),
        ...spy,
        stackSetUp: () => true
      });
      expect(spy.taken).toEqual([
        { stacks: ['a'], released: true },
        { stacks: ['b'], released: true }
      ]);
    });
  });

  it('start profile: B is always lean; TEST_STACK_PROFILE still applies to A only', () => {
    const lean = ['start', '--exclude', 'studio,postgres-meta,logflare,vector'];
    expect(startArgs({}, 'b')).toEqual(lean);
    expect(startArgs({ TEST_STACK_PROFILE: 'bogus' }, 'b')).toEqual(lean);
    expect(startArgs({}, 'a')).toEqual(['start']);
    expect(startArgs({ TEST_STACK_PROFILE: 'ci-lean' }, 'a')).toEqual(lean);
  });

  it('validates B status against B endpoints and refuses A endpoints', () => {
    expect(() => assertHealthyStatus(B_STATUS, 'b')).not.toThrow();
    expect(() => assertHealthyStatus(STATUS, 'b')).toThrow('Test stack B status reports');
    expect(() => assertHealthyStatus(B_STATUS)).toThrow('API endpoint');
  });

  it('checks the rendered B config against its own contract before any CLI call', async () => {
    const runner = stackRunner();
    await expect(
      runTestStack(['down', '--stack=b'], {
        ...bOptions(runner),
        readConfig: async () => ({ ...stackIdentity('a').config })
      })
    ).rejects.toThrow('stack-b/supabase/config.toml');
    expect(runner.calls).toHaveLength(0);
  });
});

describe('test stack project files', () => {
  it('matches the fixed config contract with distinct ports', async () => {
    const config = await readTestConfig();
    expect(() => assertTestConfig(config)).not.toThrow();
    expect(config.project_id).toBe(TEST_PROJECT_ID);
    expect(() => assertTestConfig({ ...config, 'api.port': 55321 })).toThrow('api.port');
    const ports = Object.entries(TEST_CONFIG)
      .filter(([key]) => key.endsWith('port'))
      .map(([, port]) => port);
    expect(new Set(ports).size).toBe(ports.length);
  });

  it('shares non-port settings with the dev config and never overlaps its identity or ports', async () => {
    const dev = parseSimpleToml(await readFile(path.join(root, 'supabase/config.toml'), 'utf8'));
    const test = await readTestConfig();
    const shared = [
      'auth.site_url',
      'auth.additional_redirect_urls',
      'auth.email.enable_confirmations',
      'auth.email.otp_expiry',
      'auth.email.template.confirmation.subject',
      'auth.email.template.confirmation.content_path',
      'auth.email.template.invite.subject',
      'auth.email.template.invite.content_path',
      'auth.external.keycloak.enabled',
      'auth.external.keycloak.client_id',
      'auth.external.keycloak.secret',
      'auth.external.keycloak.skip_nonce_check'
    ];
    for (const key of shared) {
      expect(dev[key]).toBeDefined();
      expect(test[key]).toEqual(dev[key]);
    }
    expect(test['auth.additional_redirect_urls']).toEqual(
      expect.arrayContaining(['http://127.0.0.1:3000/**', 'http://127.0.0.1:4173/**'])
    );
    expect(test.project_id).not.toBe(dev.project_id);
    const devPorts = Object.entries(dev)
      .filter(([key]) => key.endsWith('port'))
      .map(([, port]) => port);
    const testPorts = Object.entries(test)
      .filter(([key]) => key.endsWith('port'))
      .map(([, port]) => port);
    expect(testPorts.filter((port) => devPorts.includes(port))).toEqual([]);
    expect(test['auth.external.keycloak.url']).toBe(
      'http://host.docker.internal:55499/realms/controlled'
    );
    expect(test['auth.external.keycloak.redirect_uri']).toBe(
      'http://127.0.0.1:55421/auth/v1/callback'
    );
  });

  it.each([
    ['migrations', '../../../supabase/migrations', 'supabase/migrations'],
    ['seed.sql', '../../../supabase/seed.sql', 'supabase/seed.sql']
  ])('links %s to the canonical file', async (name, target, canonical) => {
    const link = path.join(testSupabase, name);
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
    expect(await readlink(link)).toBe(target);
    expect(await realpath(link)).toBe(await realpath(path.join(root, canonical)));
  });

  it.each(['invite', 'confirmation'])(
    'keeps the %s template identical to the canonical one',
    async (name) => {
      const copy = path.join(testSupabase, `templates/${name}.html`);
      expect((await lstat(copy)).isFile()).toBe(true);
      expect(await readFile(copy)).toEqual(
        await readFile(path.join(root, `supabase/templates/${name}.html`))
      );
    }
  );

  it('ignores nested CLI artifacts and exposes the lifecycle scripts', async () => {
    const ignore = await readFile(path.join(root, '.gitignore'), 'utf8');
    for (const entry of ['test/stack/supabase/.temp/', 'test/stack/supabase/.branches/'])
      expect(ignore.split('\n')).toContain(entry);
    const scripts = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).scripts;
    expect(scripts['test:stack:up']).toBe('node scripts/test-stack.mjs up');
    expect(scripts['test:stack:down']).toBe('node scripts/test-stack.mjs down');
    expect(scripts['test:stack:reset']).toBe('node scripts/test-stack.mjs reset');
  });
});
