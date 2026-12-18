import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
  writeSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LOCK_OWNER_ENV,
  StackLockError,
  acquireStackLock,
  acquireStackLocks,
  lockPath
} from '../scripts/test-stack-lock.mjs';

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

  it('treats an unreadable lock file as stale', () => {
    writeFileSync(fileA(), 'not json');
    const logs: string[] = [];
    acquireStackLock('a', { ...base(), log: (line: string) => logs.push(line) }).release();
    expect(logs).toEqual(['[test-stack] removed stale lock of stack A (unreadable)']);
  });

  it('retries when a concurrent cleaner wins the race after the unlink', () => {
    holderFile({ pid: 1, owner: 'x' });
    let opens = 0;
    const racing = {
      openSync: (file: string, flags: string) => {
        opens += 1;
        // Another cleaner re-created a (dead) holder between our unlink and our retry.
        if (opens === 2) writeFileSync(file, JSON.stringify({ pid: 2, owner: 'y' }));
        return openSync(file, flags);
      },
      closeSync,
      writeSync,
      readFileSync,
      unlinkSync
    };
    const logs: string[] = [];
    const lock = acquireStackLock('a', {
      ...base(),
      fs: racing,
      isAlive: () => false,
      log: (line: string) => logs.push(line)
    });
    expect(opens).toBe(3);
    expect(logs).toHaveLength(2);
    expect(lock.reused).toBe(false);
    lock.release();
  });

  it('gives up after a few attempts when the file keeps changing', () => {
    const fs = {
      openSync: () => {
        throw Object.assign(new Error('exists'), { code: 'EEXIST' });
      },
      closeSync: () => {},
      writeSync: () => 0,
      readFileSync: () => 'garbage',
      unlinkSync: () => {}
    };
    expect(() => acquireStackLock('a', { ...base(), fs })).toThrow('could not be acquired');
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
