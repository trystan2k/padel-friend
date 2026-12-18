import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import os, { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCK_DIR_ENV,
  LOCK_OWNER_ENV,
  StackLockError,
  acquireStackLock,
  acquireStackLocks,
  handleStackLockSignal,
  lockDir,
  lockPath
} from '../scripts/test-stack-lock.mjs';

const realFs = {
  writeFileSync,
  readFileSync,
  unlinkSync,
  linkSync,
  renameSync,
  statSync,
  mkdirSync
};

let tmpDir: string;
beforeEach(() => {
  tmpDir = mkdtempSync(path.join(tmpdir(), 'stack-lock-'));
});
afterEach(() => rmSync(tmpDir, { recursive: true, force: true }));

const base = () => ({
  tmpDir,
  cleanup: false,
  env: {} as Record<string, string | undefined>,
  command: 'pnpm test:integration',
  now: () => new Date('2026-12-18T10:00:00.000Z'),
  isAlive: () => true
});
const fileA = () => lockPath('a', tmpDir);
const holderFile = (value: unknown) => writeFileSync(fileA(), JSON.stringify(value));

describe('per-stack run lock', () => {
  it('is keyed by the docker project id, per stack', () => {
    expect(path.basename(lockPath('a', tmpDir))).toBe('test-stack-lock-padel-friend-test.lock');
    expect(path.basename(lockPath('b', tmpDir))).toBe('test-stack-lock-padel-friend-test-b.lock');
  });

  it('acquires, records the holder and releases', () => {
    const lock = acquireStackLock('a', base());
    expect(lock.reused).toBe(false);
    expect(JSON.parse(readFileSync(fileA(), 'utf8'))).toMatchObject({
      pid: process.pid,
      owner: lock.owner,
      command: 'pnpm test:integration',
      startedAt: '2026-12-18T10:00:00.000Z'
    });
    lock.release();
    expect(existsSync(fileA())).toBe(false);
    lock.release();
  });

  it('refuses a live holder at once, naming stack, pid, command, start time and the lock path', () => {
    const first = acquireStackLock('a', base());
    let error: unknown;
    try {
      acquireStackLock('a', base());
    } catch (caught) {
      error = caught;
    }
    if (!(error instanceof StackLockError)) throw new Error('expected a StackLockError');
    expect(error.exitCode).toBe(2);
    expect(error.message).toContain('Test stack A (padel-friend-test)');
    expect(error.message).toContain('pid ' + process.pid);
    expect(error.message).toContain('pnpm test:integration');
    expect(error.message).toContain('2026-12-18T10:00:00.000Z');
    expect(error.message).toContain(fileA());
    first.release();
  });

  it('does not block the other stack', () => {
    const a = acquireStackLock('a', base());
    const b = acquireStackLock('b', base());
    expect([a.reused, b.reused]).toEqual([false, false]);
    expect(existsSync(lockPath('b', tmpDir))).toBe(true);
    a.release();
    b.release();
  });

  it('removes a stale lock (dead pid), logs it and acquires', () => {
    holderFile({ pid: 999999, owner: 'x', command: 'old' });
    const logs: string[] = [];
    const lock = acquireStackLock('a', {
      ...base(),
      isAlive: (pid: number) => pid !== 999999,
      log: (line: string) => logs.push(line)
    });
    expect(logs).toEqual(['[test-stack] removed stale lock of stack A (pid 999999)']);
    expect(JSON.parse(readFileSync(fileA(), 'utf8')).owner).toBe(lock.owner);
    lock.release();
  });

  it('treats an old unreadable lock file as stale', () => {
    writeFileSync(fileA(), 'not json');
    const old = new Date('2020-01-01T00:00:00Z');
    utimesSync(fileA(), old, old);
    const logs: string[] = [];
    acquireStackLock('a', { ...base(), log: (line: string) => logs.push(line) }).release();
    expect(logs).toEqual(['[test-stack] removed stale lock of stack A (unreadable)']);
  });

  it('never calls a young unreadable lock file stale (a writer may still be producing it)', () => {
    writeFileSync(fileA(), '');
    const fresh = new Date('2026-12-18T10:00:00.000Z');
    utimesSync(fileA(), fresh, fresh);
    expect(() => acquireStackLock('a', base())).toThrow('cannot be read yet');
    expect(readFileSync(fileA(), 'utf8')).toBe('');
  });

  it('publishes the lock with its content in one step: it is never observable empty', () => {
    const seen: string[] = [];
    const watching = {
      ...realFs,
      linkSync: (existing: string, created: string) => {
        // What becomes the lock file is complete before it is linked into place.
        seen.push(readFileSync(existing, 'utf8'));
        linkSync(existing, created);
        seen.push(readFileSync(created, 'utf8'));
      }
    };
    const lock = acquireStackLock('a', { ...base(), fs: watching });
    expect(seen).toHaveLength(2);
    for (const content of seen) expect(JSON.parse(content)).toMatchObject({ owner: lock.owner });
    lock.release();
    // No temp or stale leftovers.
    expect(readdirSync(tmpDir)).toEqual([]);
  });

  it('puts back a lock a racer took while the stale one was being moved aside', () => {
    holderFile({ pid: 1, owner: 'dead' });
    let swapped = false;
    const racing = {
      ...realFs,
      renameSync: (from: string, to: string) => {
        if (!swapped) {
          swapped = true;
          // Between our read and our rename another run replaced the dead lock with a live one.
          writeFileSync(from, JSON.stringify({ pid: 4242, owner: 'live', command: 'racer' }));
        }
        renameSync(from, to);
      }
    };
    expect(() =>
      acquireStackLock('a', {
        ...base(),
        fs: racing,
        isAlive: (pid: number) => pid === 4242
      })
    ).toThrow('in use by pid 4242');
    expect(JSON.parse(readFileSync(fileA(), 'utf8')).owner).toBe('live');
    expect(readdirSync(tmpDir)).toEqual([path.basename(fileA())]);
  });

  it('retries when a concurrent cleaner wins the race after the removal', () => {
    holderFile({ pid: 1, owner: 'x' });
    let links = 0;
    const racing = {
      ...realFs,
      linkSync: (existing: string, created: string) => {
        links += 1;
        // Another run re-created a (dead) holder between our removal and our retry.
        if (links === 2) writeFileSync(created, JSON.stringify({ pid: 2, owner: 'y' }));
        linkSync(existing, created);
      }
    };
    const logs: string[] = [];
    const lock = acquireStackLock('a', {
      ...base(),
      fs: racing,
      isAlive: () => false,
      log: (line: string) => logs.push(line)
    });
    expect(links).toBe(3);
    expect(logs).toHaveLength(2);
    expect(lock.reused).toBe(false);
    lock.release();
  });

  it('gives up after a few attempts when the file keeps changing', () => {
    const fs = {
      ...realFs,
      linkSync: () => {
        throw Object.assign(new Error('exists'), { code: 'EEXIST' });
      },
      readFileSync: (file: string) =>
        file.endsWith('.lock') || file.includes('.stale.')
          ? JSON.stringify({ pid: 5, owner: 'z' })
          : readFileSync(file, 'utf8'),
      renameSync: () => {},
      unlinkSync: () => {}
    };
    expect(() => acquireStackLock('a', { ...base(), fs, isAlive: () => false })).toThrow(
      'could not be acquired'
    );
  });

  it('creates the lock directory when it does not exist yet', () => {
    const nested = path.join(tmpDir, 'a', 'b');
    acquireStackLock('a', { ...base(), tmpDir: nested }).release();
    expect(existsSync(nested)).toBe(true);
  });

  describe('lock directory', () => {
    it('is one fixed per-user directory that ignores TMPDIR', () => {
      const expected = path.join(os.homedir(), '.cache', 'padel-friend', 'locks');
      expect(lockDir({})).toBe(expected);
      expect(lockDir({ TMPDIR: '/somewhere/else', TEMP: '/x', TMP: '/y' })).toBe(expected);
      expect(lockPath('a', lockDir({ TMPDIR: '/tmp/other' }))).toBe(
        path.join(expected, 'test-stack-lock-padel-friend-test.lock')
      );
    });

    it('honors only an absolute test override', () => {
      expect(lockDir({ [LOCK_DIR_ENV]: '/tmp/gate-locks' })).toBe('/tmp/gate-locks');
      expect(lockDir({ [LOCK_DIR_ENV]: 'relative/dir' })).toBe(lockDir({}));
      expect(lockDir({ [LOCK_DIR_ENV]: '' })).toBe(lockDir({}));
    });
  });

  describe('termination signals', () => {
    const proc = (listeners: number) => ({
      pid: 77,
      listenerCount: () => listeners,
      off: vi.fn<(signal: string, listener: () => void) => unknown>(),
      kill: vi.fn<(pid: number, signal: string) => unknown>()
    });

    it('yields to a caller that installed its own listener: no re-raise, locks stay for the exit hook', () => {
      const lock = acquireStackLock('a', { ...base(), cleanup: true });
      const fake = proc(2);
      expect(handleStackLockSignal('SIGINT', () => {}, fake)).toBe(false);
      expect(fake.kill).not.toHaveBeenCalled();
      expect(existsSync(fileA())).toBe(true);
      lock.release();
    });

    it('with no other listener releases every lock and re-raises the signal', () => {
      const lock = acquireStackLock('a', { ...base(), cleanup: true });
      const fake = proc(1);
      const listener = () => {};
      expect(handleStackLockSignal('SIGTERM', listener, fake)).toBe(true);
      expect(existsSync(fileA())).toBe(false);
      expect(fake.off).toHaveBeenCalledWith('SIGTERM', listener);
      expect(fake.kill).toHaveBeenCalledWith(77, 'SIGTERM');
      lock.release();
    });
  });

  it('is reentrant for a child carrying the holder owner token, and never releases it', () => {
    const parent = acquireStackLock('a', base());
    const child = acquireStackLock('a', {
      ...base(),
      env: { [LOCK_OWNER_ENV]: parent.owner }
    });
    expect(child.reused).toBe(true);
    expect(child.owner).toBe(parent.owner);
    child.release();
    expect(existsSync(fileA())).toBe(true);
    parent.release();
    expect(existsSync(fileA())).toBe(false);
  });

  it('refuses a forged or mismatching owner token', () => {
    const parent = acquireStackLock('a', base());
    for (const forged of ['1:forged', String(process.pid), parent.owner.split(':')[0] + ':']) {
      expect(() => acquireStackLock('a', { ...base(), env: { [LOCK_OWNER_ENV]: forged } })).toThrow(
        'is in use'
      );
    }
    parent.release();
  });

  it('releases only a lock that is still ours', () => {
    const lock = acquireStackLock('a', base());
    holderFile({ pid: 7, owner: 'someone-else' });
    lock.release();
    expect(existsSync(fileA())).toBe(true);
  });

  it('takes several stacks all-or-nothing under one owner and rolls back on failure', () => {
    const locks = acquireStackLocks(['a', 'b'], base());
    expect(JSON.parse(readFileSync(fileA(), 'utf8')).owner).toBe(locks.owner);
    expect(locks.childEnv).toEqual({ [LOCK_OWNER_ENV]: locks.owner });
    locks.release();
    expect(existsSync(fileA())).toBe(false);

    const busyB = acquireStackLock('b', base());
    expect(() => acquireStackLocks(['a', 'b'], base())).toThrow('Test stack B');
    expect(existsSync(fileA())).toBe(false);
    busyB.release();
  });

  it('adopts the parent token for every stack, whichever order they are taken in', () => {
    const owner = '1:parent';
    const parent = acquireStackLock('a', { ...base(), owner });
    const ownerOf = (stack: 'a' | 'b') =>
      JSON.parse(readFileSync(lockPath(stack, tmpDir), 'utf8')).owner;
    for (const order of [
      ['b', 'a'],
      ['a', 'b']
    ]) {
      const child = acquireStackLocks(order, { ...base(), env: { [LOCK_OWNER_ENV]: owner } });
      // One token in the children's env must match B's lock file too, not just the reused A one.
      expect(child.childEnv).toEqual({ [LOCK_OWNER_ENV]: owner });
      expect(ownerOf('b')).toBe(owner);
      expect(ownerOf('a')).toBe(owner);
      child.release();
      expect(existsSync(lockPath('b', tmpDir))).toBe(false);
      expect(existsSync(fileA())).toBe(true);
    }
    parent.release();
  });

  it('passes a reused holder token on to its own children', () => {
    const parent = acquireStackLocks(['a', 'b'], base());
    const child = acquireStackLocks(['a', 'b'], { ...base(), env: parent.childEnv });
    expect(child.reused).toBe(true);
    expect(child.childEnv).toEqual(parent.childEnv);
    child.release();
    expect(existsSync(fileA())).toBe(true);
    parent.release();
  });
});
