import { describe, expect, it, vi } from 'vitest';
import { runWithTestStack } from '../scripts/with-test-stack.mjs';
import { StackLockError } from '../scripts/test-stack-lock.mjs';
import { TEST_TUPLE } from './helpers/test-stack-status';

const dev = {
  VITE_SUPABASE_URL: 'http://127.0.0.1:55321',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'dev-key',
  DATABASE_URL: 'postgresql://postgres:dev@127.0.0.1:55322/postgres',
  SUPABASE_SERVICE_ROLE_KEY: 'dev-service',
  KEEP: 'yes'
};

// The suite never touches the real machine-wide lock file.
const lockStub = () => {
  const release = vi.fn<() => unknown>();
  const acquireLocks = vi.fn<() => { release: () => unknown; childEnv: Record<string, string> }>(
    () => ({
      release,
      childEnv: { TEST_STACK_LOCK_OWNER: '1:owner' }
    })
  );
  return { release, acquireLocks };
};

describe('with-test-stack wrapper', () => {
  it('runs the command under the test tuple, replacing inherited dev values', () => {
    const run = vi.fn<(...args: unknown[]) => { status: number }>(() => ({ status: 0 }));
    const { acquireLocks } = lockStub();
    const code = runWithTestStack({
      argv: ['pnpm', 'exec', 'playwright', 'test', 'e2e/a.spec.ts'],
      env: dev,
      resolveEnv: () => TEST_TUPLE,
      run: run,
      acquireLocks
    });
    expect(code).toBe(0);
    expect(run).toHaveBeenCalledWith('pnpm', ['exec', 'playwright', 'test', 'e2e/a.spec.ts'], {
      stdio: 'inherit',
      env: { ...TEST_TUPLE, TEST_STACK: 'a', TEST_STACK_LOCK_OWNER: '1:owner', KEEP: 'yes' }
    });
  });

  it('pins stack A for the child even when TEST_STACK=b is inherited', () => {
    const run = vi.fn<(...args: unknown[]) => { status: number }>(() => ({ status: 0 }));
    runWithTestStack({
      argv: ['x'],
      env: { ...dev, TEST_STACK: 'b' },
      resolveEnv: () => TEST_TUPLE,
      run: run,
      acquireLocks: lockStub().acquireLocks
    });
    expect(run).toHaveBeenCalledWith('x', [], {
      stdio: 'inherit',
      env: { ...TEST_TUPLE, TEST_STACK: 'a', TEST_STACK_LOCK_OWNER: '1:owner', KEEP: 'yes' }
    });
  });

  it('takes the stack A lock for the whole command and releases it afterwards', () => {
    const { acquireLocks, release } = lockStub();
    const order: string[] = [];
    release.mockImplementation(() => order.push('release'));
    runWithTestStack({
      argv: ['x'],
      env: {},
      resolveEnv: () => TEST_TUPLE,
      run: () => {
        order.push('run');
        return { status: 0 };
      },
      acquireLocks
    });
    expect(acquireLocks).toHaveBeenCalledWith(['a'], expect.objectContaining({ command: 'x' }));
    expect(order).toEqual(['run', 'release']);
  });

  it('exits 2 with the holder reason before resolving or spawning when stack A is busy', () => {
    const run = vi.fn<() => { status: number }>();
    const resolveEnv = vi.fn<() => typeof TEST_TUPLE>(() => TEST_TUPLE);
    const written: string[] = [];
    const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    try {
      const code = runWithTestStack({
        argv: ['x'],
        env: {},
        resolveEnv,
        run,
        acquireLocks: () => {
          throw new StackLockError('Test stack A is in use by pid 42');
        }
      });
      expect(code).toBe(2);
    } finally {
      write.mockRestore();
    }
    expect(run).not.toHaveBeenCalled();
    expect(resolveEnv).not.toHaveBeenCalled();
    expect(written.join('')).toContain('in use by pid 42');
  });

  it('propagates exit codes and signals, releasing the lock each time', () => {
    const { acquireLocks, release } = lockStub();
    const base = { argv: ['x'], env: {}, resolveEnv: () => TEST_TUPLE, acquireLocks };
    expect(runWithTestStack({ ...base, run: () => ({ status: 7 }) })).toBe(7);
    expect(runWithTestStack({ ...base, run: () => ({ status: null, signal: 'SIGTERM' }) })).toBe(
      143
    );
    expect(
      runWithTestStack({ ...base, run: () => ({ status: null, error: new Error('x') }) })
    ).toBe(127);
    expect(release).toHaveBeenCalledTimes(3);
  });

  it('aborts before starting the command when the test stack is unavailable', () => {
    const run = vi.fn<() => { status: number }>();
    const written: string[] = [];
    const { acquireLocks, release } = lockStub();
    const write = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    try {
      const code = runWithTestStack({
        argv: ['x'],
        env: dev,
        resolveEnv: () => {
          throw new Error('Test Supabase stack is unavailable. Run pnpm test:stack:up first.');
        },
        run: run,
        acquireLocks
      });
      expect(code).toBe(2);
    } finally {
      write.mockRestore();
    }
    expect(run).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
    expect(written.join('')).toContain('pnpm test:stack:up');
    expect(written.join('')).not.toContain('dev-service');
  });

  it('requires a command', () => {
    expect(
      runWithTestStack({
        argv: [],
        env: {},
        resolveEnv: () => TEST_TUPLE,
        acquireLocks: lockStub().acquireLocks
      })
    ).toBe(2);
  });
});
