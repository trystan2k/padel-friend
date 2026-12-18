export const LOCK_OWNER_ENV: 'TEST_STACK_LOCK_OWNER';
export const LOCK_DIR_ENV: 'TEST_STACK_LOCK_DIR';

export class StackLockError extends Error {
  exitCode: number;
}

export interface LockFs {
  writeFileSync(file: string, data: string, options: { flag: string }): void;
  readFileSync(file: string, encoding: 'utf8'): string;
  unlinkSync(file: string): void;
  linkSync(existing: string, created: string): void;
  renameSync(from: string, to: string): void;
  statSync(file: string): { mtimeMs: number };
  mkdirSync?: (dir: string, options: { recursive: true }) => unknown;
}

export interface LockOptions {
  env?: Record<string, string | undefined>;
  command?: string;
  owner?: string;
  now?: () => Date;
  fs?: LockFs;
  isAlive?: (pid: number) => boolean;
  log?: (line: string) => void;
  tmpDir?: string;
  cleanup?: boolean;
}

export interface StackLock {
  release: () => void;
  owner: string;
  reused: boolean;
}

export interface StackLocks extends StackLock {
  childEnv: Record<string, string>;
}

export function handleStackLockSignal(
  signal: string,
  listener: () => void,
  proc?: {
    pid: number;
    listenerCount(signal: string): number;
    off(signal: string, listener: () => void): unknown;
    kill(pid: number, signal: string): unknown;
  }
): boolean;
export function lockDir(env?: Record<string, string | undefined>): string;
export function lockPath(stack: string, dir?: string): string;
export function acquireStackLock(stack: string, options?: LockOptions): StackLock;
export function acquireStackLocks(stacks: string[], options?: LockOptions): StackLocks;
