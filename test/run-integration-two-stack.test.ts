import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { linePrefixer, runTwoStackIntegration } from '../scripts/run-integration-two-stack.mjs';

const ROOT = '/repo';
const DISCOVERY = {
  root: ROOT,
  phases: { parallel: ['test/a.test.ts', 'test/b.test.ts'], serial: ['test/c.test.ts'] }
};

type Spawn = { command: string; args: string[]; env: Record<string, string | undefined> };

class FakeChild extends EventEmitter {
  stdout = new PassThrough();
  stderr = new PassThrough();
  killed: string[] = [];
  kill(signal?: string) {
    this.killed.push(signal ?? 'SIGTERM');
    return true;
  }
}

// Reports (phase -> relative files) by report-file basename; shard 1 = A, shard 2 = B.
type Reports = Record<string, string[]>;
const REPORTS: Reports = {
  'stack-a.parallel.json': ['test/a.test.ts'],
  'stack-a.serial.json': ['test/c.test.ts'],
  'stack-b.parallel.json': ['test/b.test.ts'],
  'stack-b.serial.json': []
};

function harness({
  exits = { a: 0, b: 0 },
  reports = REPORTS,
  lines = { a: ['A out'], b: ['B out'] },
  acquire
}: {
  exits?: { a: number; b: number };
  reports?: Reports;
  lines?: { a: string[]; b: string[] };
  acquire?: () => never;
} = {}) {
  const spawns: Spawn[] = [];
  const children: FakeChild[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const release = vi.fn<() => void>();
  const removed: string[] = [];
  let clock = 0;
  const signals = new EventEmitter();
  const options = {
    env: { KEEP: 'yes', INTEGRATION_STACKS: '2' },
    spawnChild: (command: string, args: string[], spawnOptions: { env: Spawn['env'] }) => {
      const stack = spawnOptions.env.TEST_STACK === 'b' ? 'b' : 'a';
      spawns.push({ command, args, env: spawnOptions.env });
      const child = new FakeChild();
      children.push(child);
      // Finish asynchronously, in the opposite order of start (B before A), after its output.
      setTimeout(
        () => {
          for (const line of lines[stack]) child.stdout.write(line + '\n');
          child.stderr.write(stack + ' warn (partial');
          clock += 10_000;
          child.emit('close', exits[stack], null);
        },
        stack === 'a' ? 5 : 1
      );
      return child;
    },
    discoverFiles: vi.fn<
      (options: { env: Record<string, string | undefined> }) => typeof DISCOVERY
    >(() => DISCOVERY),
    acquireLocks: acquire ?? (() => ({ release, childEnv: { TEST_STACK_LOCK_OWNER: '1:owner' } })),
    readReport: (file: string) => {
      const name = file.split('/').pop() ?? '';
      const files = reports[name];
      if (!files) throw new Error('ENOENT ' + name);
      return files;
    },
    makeTempDir: () => '/tmp/two-stack',
    removeDir: (dir: string) => removed.push(dir),
    now: () => clock,
    out: (line: string) => stdout.push(line),
    err: (line: string) => stderr.push(line),
    signalTarget: signals
  };
  return { options, spawns, children, stdout, stderr, release, removed, signals };
}

describe('linePrefixer', () => {
  it('prefixes complete lines across chunk boundaries and flushes the tail', () => {
    const out: string[] = [];
    const prefixer = linePrefixer('[A] ', (line) => out.push(line));
    prefixer.push('one\ntw');
    prefixer.push('o\nthree');
    prefixer.flush();
    prefixer.flush();
    expect(out).toEqual(['[A] one\n', '[A] two\n', '[A] three\n']);
  });
});

describe('two-stack integration launcher', () => {
  it('runs shard 1/2 on A and 2/2 on B concurrently with per-stack env and report paths', async () => {
    const h = harness();
    const code = await runTwoStackIntegration(h.options);
    expect(code).toBe(0);
    expect(h.spawns).toHaveLength(2);
    const [a, b] = h.spawns;
    expect(a?.command).toBe(process.execPath);
    expect(a?.args).toEqual([
      expect.stringMatching(/scripts\/run-integration\.mjs$/),
      '--shard=1/2',
      '--reporter=default',
      '--reporter=json',
      '--outputFile.json=/tmp/two-stack/stack-a.json'
    ]);
    expect(b?.args.slice(1)).toEqual([
      '--shard=2/2',
      '--reporter=default',
      '--reporter=json',
      '--outputFile.json=/tmp/two-stack/stack-b.json'
    ]);
    expect(a?.env).toMatchObject({
      KEEP: 'yes',
      TEST_STACK: 'a',
      INTEGRATION_STACKS: '1',
      TEST_STACK_LOCK_OWNER: '1:owner'
    });
    expect(b?.env).toMatchObject({ TEST_STACK: 'b', INTEGRATION_STACKS: '1' });
    // Both were started before either finished (one synchronous batch).
    expect(h.children).toHaveLength(2);
    expect(h.options.discoverFiles).toHaveBeenCalledOnce();
    expect(h.options.discoverFiles.mock.calls[0]?.[0].env).toMatchObject({ TEST_STACK: 'a' });
  });

  it('prefixes every output line by stack and prints the per-shard summary and coverage', async () => {
    const h = harness();
    await runTwoStackIntegration(h.options);
    expect(h.stdout).toEqual(
      expect.arrayContaining([
        '[A] A out\n',
        '[B] B out\n',
        expect.stringMatching(/^\[run-integration\] stack A shard 1\/2: PASS \(exit 0, \d+s\)\n$/),
        expect.stringMatching(/^\[run-integration\] stack B shard 2\/2: PASS \(exit 0, \d+s\)\n$/),
        '[run-integration] shard coverage: every discovered file ran exactly once (parallel=2, serial=1)\n'
      ])
    );
    expect(h.stdout.at(-1)).toMatch(/two-stack total: \d+s/);
    // The unterminated stderr tail is still delivered, prefixed.
    expect(h.stderr).toEqual(
      expect.arrayContaining(['[A] a warn (partial\n', '[B] b warn (partial\n'])
    );
  });

  it('A failing and B passing: exit 1, B output intact, both still awaited', async () => {
    const h = harness({ exits: { a: 1, b: 0 } });
    expect(await runTwoStackIntegration(h.options)).toBe(1);
    expect(h.stdout).toEqual(
      expect.arrayContaining([
        '[B] B out\n',
        expect.stringMatching(/^\[run-integration\] stack A shard 1\/2: FAIL \(exit 1, \d+s\)\n$/),
        expect.stringMatching(/^\[run-integration\] stack B shard 2\/2: PASS \(exit 0, \d+s\)\n$/)
      ])
    );
  });

  it('B failing and A passing: exit with B code, A output intact', async () => {
    const h = harness({ exits: { a: 0, b: 3 } });
    expect(await runTwoStackIntegration(h.options)).toBe(3);
    expect(h.stdout).toContain('[A] A out\n');
  });

  it('a coverage gap fails the run even when both shards pass, naming the file', async () => {
    const h = harness({
      reports: { ...REPORTS, 'stack-b.parallel.json': [] }
    });
    expect(await runTwoStackIntegration(h.options)).toBe(1);
    expect(h.stderr.join('')).toContain('shard coverage FAILED');
    expect(h.stderr.join('')).toContain('missing: test/b.test.ts');
  });

  it('a duplicated file fails the run, naming it and both shards', async () => {
    const h = harness({
      reports: { ...REPORTS, 'stack-b.parallel.json': ['test/a.test.ts', 'test/b.test.ts'] }
    });
    expect(await runTwoStackIntegration(h.options)).toBe(1);
    expect(h.stderr.join('')).toContain(
      'test/a.test.ts ran in stack A shard 1/2 and stack B shard 2/2 (phase parallel)'
    );
  });

  it('a shard failure code wins over a coverage failure', async () => {
    const h = harness({
      exits: { a: 0, b: 5 },
      reports: { ...REPORTS, 'stack-b.serial.json': ['x'] }
    });
    expect(await runTwoStackIntegration(h.options)).toBe(5);
  });

  it('forwards SIGINT/SIGTERM to both children only while they run', async () => {
    const h = harness();
    const done = runTwoStackIntegration(h.options);
    await vi.waitFor(() => expect(h.children).toHaveLength(2));
    h.signals.emit('SIGINT', 'SIGINT');
    expect(h.children.map((child) => child.killed)).toEqual([['SIGINT'], ['SIGINT']]);
    await done;
    expect(h.signals.listenerCount('SIGINT')).toBe(0);
    expect(h.signals.listenerCount('SIGTERM')).toBe(0);
  });

  it('holds both stack locks for the whole run and removes the temp dir afterwards', async () => {
    const h = harness();
    await runTwoStackIntegration(h.options);
    expect(h.release).toHaveBeenCalledOnce();
    expect(h.removed).toEqual(['/tmp/two-stack']);
  });

  it('exits 2 with the holder reason before discovery or spawn when a stack is busy', async () => {
    const h = harness({
      acquire: () => {
        throw Object.assign(new Error('Test stack B is in use by pid 9'), { exitCode: 2 });
      }
    });
    expect(await runTwoStackIntegration(h.options)).toBe(2);
    expect(h.stderr.join('')).toContain('in use by pid 9');
    expect(h.spawns).toHaveLength(0);
    expect(h.options.discoverFiles).not.toHaveBeenCalled();
  });

  it('aborts without spawning when discovery fails, still releasing locks and the temp dir', async () => {
    const h = harness();
    h.options.discoverFiles.mockImplementation(() => {
      throw new Error('vitest list failed');
    });
    expect(await runTwoStackIntegration(h.options)).toBe(1);
    expect(h.spawns).toHaveLength(0);
    expect(h.stderr.join('')).toContain('file discovery failed (vitest list failed)');
    expect(h.release).toHaveBeenCalledOnce();
    expect(h.removed).toEqual(['/tmp/two-stack']);
  });
});
