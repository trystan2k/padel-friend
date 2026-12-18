import { randomBytes } from 'node:crypto';
import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stackIdentity } from './test-stacks.mjs';

// Per-stack run lock: DB-touching commands (lifecycle, integration, E2E, db:types) hold the lock of
// every stack they use, so two runs can never share one stack, while A and B can run in parallel.
// Fail fast (no waiting); a lock whose holder is gone is removed. The file is keyed by Docker project
// id in one fixed per-user directory (independent of TMPDIR, so sessions with different TMPDIRs still
// exclude each other), which makes it machine-wide across worktrees (stacks are machine-global).
//
// A holder exports TEST_STACK_LOCK_OWNER (pid:random) to its children; a child whose env owner equals
// the file's owner is part of the same run: it reuses the lock and never releases it.
//
// The lock file is created atomically WITH its content (written to a private temp file, then hard
// linked to the lock path, EEXIST when held), so a reader never sees an empty or half-written lock.
export const LOCK_OWNER_ENV = 'TEST_STACK_LOCK_OWNER';
// Test-only redirection of the lock directory (the complete-check suite points gates at a temp dir so
// it never takes the real machine-wide locks). Must be an absolute path; a normal run leaves it unset.
export const LOCK_DIR_ENV = 'TEST_STACK_LOCK_DIR';
const MAX_ATTEMPTS = 3;
// An unparsable lock file younger than this is treated as live (a foreign writer may still be
// producing it); only an old unreadable file counts as stale.
const UNREADABLE_GRACE_MS = 5000;

export class StackLockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StackLockError';
    this.exitCode = 2;
  }
}

export function lockDir(env = process.env) {
  const override = env[LOCK_DIR_ENV];
  if (override && path.isAbsolute(override)) return override;
  return path.join(os.homedir(), '.cache', 'padel-friend', 'locks');
}

export function lockPath(stack, dir = lockDir()) {
  return path.join(dir, 'test-stack-lock-' + stackIdentity(stack).projectId + '.lock');
}

const nodeFs = {
  openSync,
  closeSync,
  writeSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  linkSync,
  renameSync,
  statSync,
  mkdirSync
};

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

// Release on normal exit and on SIGINT/SIGTERM. When nobody else listens for the signal, release and
// re-raise it for the default behavior; when a caller installed its own listener (child forwarding),
// that listener owns termination and the exit hook releases once the process really ends. SIGKILL
// leaves a stale file that the pid check removes on the next run.
function installCleanup() {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  process.on('exit', () => releasers.forEach((release) => release()));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    const onSignal = () => handleStackLockSignal(signal, onSignal);
    process.on(signal, onSignal);
  }
}

/** Signal hook body: yields to other listeners, else releases every lock and re-raises. */
export function handleStackLockSignal(signal, listener, proc = process) {
  if (proc.listenerCount(signal) > 1) return false;
  releasers.forEach((release) => release());
  proc.off(signal, listener);
  proc.kill(proc.pid, signal);
  return true;
}

const busyError = (identity, holder, file) =>
  new StackLockError(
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
  const dir = tmpDir ?? lockDir(env);
  const file = lockPath(stack, dir);
  const envOwner = env[LOCK_OWNER_ENV];
  fs.mkdirSync?.(dir, { recursive: true });
  const safe = owner.replace(/[^\w.-]/g, '_');
  const temp = file + '.' + safe + '.tmp';
  fs.writeFileSync(
    temp,
    JSON.stringify({ pid: process.pid, owner, command, startedAt: now().toISOString() }),
    { flag: 'w' }
  );
  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        // Atomic create-with-content: EEXIST when another run holds the lock.
        fs.linkSync(temp, file);
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        const holder = readHolder(fs, file);
        if (holder && envOwner && holder.owner === envOwner)
          return { release() {}, owner: envOwner, reused: true };
        if (holder && isAlive(holder.pid)) throw busyError(identity, holder, file);
        if (!holder) {
          let ageMs = Infinity;
          try {
            ageMs = now().getTime() - fs.statSync(file).mtimeMs;
          } catch {
            continue; // vanished meanwhile: retry
          }
          if (ageMs < UNREADABLE_GRACE_MS)
            throw new StackLockError(
              'Test stack ' +
                identity.label +
                ' (' +
                identity.projectId +
                ') has a lock file that cannot be read yet (' +
                file +
                '); another run may be starting. Retry in a few seconds.'
            );
        }
        // Stale: move it aside first (atomic), then confirm it is still the dead holder we saw
        // before deleting; anything else is a lock somebody just took, which is put back.
        const aside = file + '.stale.' + safe;
        try {
          fs.renameSync(file, aside);
        } catch (renameError) {
          if (renameError?.code === 'ENOENT') continue;
          throw renameError;
        }
        const moved = readHolder(fs, aside);
        const sameDead = holder ? moved?.owner === holder.owner : moved === null;
        if (sameDead) {
          log(
            '[test-stack] removed stale lock of stack ' +
              identity.label +
              (holder ? ' (pid ' + holder.pid + ')' : ' (unreadable)')
          );
          unlinkQuietly(fs, aside);
        } else {
          try {
            fs.linkSync(aside, file);
          } catch {
            // A newer run already holds the path: nothing to restore.
          }
          unlinkQuietly(fs, aside);
        }
        continue;
      }
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        releasers.delete(release);
        // Only remove a lock that is still ours.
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
  } finally {
    unlinkQuietly(fs, temp);
  }
}

/**
 * All-or-nothing, taken one stack at a time: on any failure the locks already taken are released. One
 * owner token covers every stack: when a stack turns out to be held by this run's parent (its token
 * reused), that token is adopted and the stacks taken earlier under a fresh token are re-taken under it,
 * so the single token children inherit matches every lock file.
 */
export function acquireStackLocks(stacks, options = {}) {
  let owner = options.owner ?? process.pid + ':' + randomBytes(6).toString('hex');
  const taken = [];
  const release = () => taken.forEach((entry) => entry.lock.release());
  try {
    for (const stack of stacks) {
      const lock = acquireStackLock(stack, { ...options, owner });
      if (lock.reused && lock.owner !== owner && taken.some((entry) => !entry.lock.reused)) {
        owner = lock.owner;
        const earlier = taken.splice(0);
        earlier.forEach((entry) => entry.lock.release());
        for (const entry of earlier)
          taken.push({
            stack: entry.stack,
            lock: acquireStackLock(entry.stack, { ...options, owner })
          });
      }
      owner = lock.reused ? lock.owner : owner;
      taken.push({ stack, lock });
    }
  } catch (error) {
    release();
    throw error;
  }
  return {
    owner,
    reused: taken.every((entry) => entry.lock.reused),
    release,
    childEnv: { [LOCK_OWNER_ENV]: owner }
  };
}
