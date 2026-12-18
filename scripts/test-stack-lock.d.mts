export const LOCK_OWNER_ENV: 'TEST_STACK_LOCK_OWNER';

export class StackLockError extends Error {
  exitCode: number;
}

export interface LockFs {
  openSync(file: string, flags: string): number;
  closeSync(fd: number): void;
  writeSync(fd: number, data: string): unknown;
  readFileSync(file: string, encoding: 'utf8'): string;
  unlinkSync(file: string): void;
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

export function lockPath(stack: string, tmpDir?: string): string;
export function acquireStackLock(stack: string, options?: LockOptions): StackLock;
export function acquireStackLocks(stacks: string[], options?: LockOptions): StackLocks;
