import { randomBytes } from 'node:crypto';
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stackIdentity } from './test-stacks.mjs';

// Per-stack run lock: DB-touching commands (lifecycle, integration, E2E, db:types) hold the lock of
// every stack they use, so two runs can never share one stack, while A and B can run in parallel.
// Fail fast (no waiting); a lock whose holder is gone is removed. The file is keyed by Docker project
// id in the OS temp dir, so it is machine-wide across worktrees (stacks are machine-global).
//
// A holder exports TEST_STACK_LOCK_OWNER (pid:random) to its children; a child whose env owner equals
// the file's owner is part of the same run: it reuses the lock and never releases it.
export const LOCK_OWNER_ENV = 'TEST_STACK_LOCK_OWNER';
const MAX_ATTEMPTS = 3;

export class StackLockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StackLockError';
    this.exitCode = 2;
  }
}

export function lockPath(stack, tmpDir = os.tmpdir()) {
  return path.join(tmpDir, 'test-stack-lock-' + stackIdentity(stack).projectId + '.lock');
}

const nodeFs = { openSync, closeSync, writeSync, readFileSync, unlinkSync };

function defaultIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code !== 'ESRCH';
  }
}

function readHolder(fs, file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof value?.pid === 'number' ? value : null;
  } catch {
    return null;
  }
}

function unlinkQuietly(fs, file) {
  try {
    fs.unlinkSync(file);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

const releasers = new Set();
let cleanupInstalled = false;

// Release on normal exit and on SIGINT/SIGTERM (then re-raise the default behavior). SIGKILL leaves
// a stale file that the pid check removes on the next run.
function installCleanup() {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  process.on('exit', () => releasers.forEach((release) => release()));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const onSignal = () => {
      releasers.forEach((release) => release());
      process.off(signal, onSignal);
      process.kill(process.pid, signal);
    };
    process.on(signal, onSignal);
  }
}

/**
 * Takes the stack's lock or throws StackLockError naming the live holder. Returns
 * `{ release, owner, reused }`: `reused` means the env owner token matched, so this process is a
 * child of the holder and release is a no-op.
 */
export function acquireStackLock(
  stack,
  {
    env = process.env,
    command = process.argv.slice(1).join(' '),
    owner = process.pid + ':' + randomBytes(6).toString('hex'),
    now = () => new Date(),
    fs = nodeFs,
    isAlive = defaultIsAlive,
    log = () => {},
    tmpDir,
    cleanup = true
  } = {}
) {
  const identity = stackIdentity(stack);
  const file = lockPath(stack, tmpDir);
  const envOwner = env[LOCK_OWNER_ENV];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let fd;
    try {
      fd = fs.openSync(file, 'wx');
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const holder = readHolder(fs, file);
      if (holder && envOwner && holder.owner === envOwner)
        return { release() {}, owner: envOwner, reused: true };
      if (holder && isAlive(holder.pid))
        throw new StackLockError(
          'Test stack ' +
            identity.label +
            ' (' +
            identity.projectId +
            ') is in use by pid ' +
            holder.pid +
            (holder.command ? ' (' + holder.command + ')' : '') +
            (holder.startedAt ? ' since ' + holder.startedAt : '') +
            '. Wait for it to finish; if that process is gone (pid reuse), delete ' +
            file +
            '.'
        );
      log(
        '[test-stack] removed stale lock of stack ' +
          identity.label +
          (holder ? ' (pid ' + holder.pid + ')' : ' (unreadable)')
      );
      unlinkQuietly(fs, file);
      continue;
    }
    try {
      fs.writeSync(
        fd,
        JSON.stringify({
          pid: process.pid,
          owner,
          command,
          startedAt: now().toISOString()
        })
      );
    } finally {
      fs.closeSync(fd);
    }
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      releasers.delete(release);
      // Only remove a lock that is still ours (a stale-cleaner may have replaced it).
      if (readHolder(fs, file)?.owner === owner) unlinkQuietly(fs, file);
    };
    if (cleanup) {
      releasers.add(release);
      installCleanup();
    }
    return { release, owner, reused: false };
  }
  throw new StackLockError(
    'Test stack ' + identity.label + ' lock could not be acquired (' + file + ' keeps changing).'
  );
}

/** All-or-nothing: on any failure the locks already taken are released. One owner token for all. */
export function acquireStackLocks(stacks, options = {}) {
  const owner = options.owner ?? process.pid + ':' + randomBytes(6).toString('hex');
  const taken = [];
  try {
    for (const stack of stacks) taken.push(acquireStackLock(stack, { ...options, owner }));
  } catch (error) {
    taken.forEach((lock) => lock.release());
    throw error;
  }
  // A reused lock carries its holder's token, which children must keep passing on.
  const effectiveOwner = taken.find((lock) => lock.reused)?.owner ?? owner;
  return {
    owner: effectiveOwner,
    reused: taken.every((lock) => lock.reused),
    release: () => taken.forEach((lock) => lock.release()),
    childEnv: { [LOCK_OWNER_ENV]: effectiveOwner }
  };
}
