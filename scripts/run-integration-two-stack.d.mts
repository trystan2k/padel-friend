import type { IntegrationDiscovery } from './ci-integration-shards.mjs';

export function linePrefixer(
  prefix: string,
  write: (line: string) => void
): { push(chunk: string): void; flush(): void };

export interface ShardChild {
  stdout: {
    setEncoding(encoding: string): { on(event: 'data', cb: (chunk: string) => void): unknown };
  };
  stderr: {
    setEncoding(encoding: string): { on(event: 'data', cb: (chunk: string) => void): unknown };
  };
  once(event: 'error', cb: (error: Error) => void): unknown;
  once(event: 'close', cb: (code: number | null, signal: string | null) => void): unknown;
  kill(signal?: string): unknown;
}

export function runTwoStackIntegration(options?: {
  env?: Record<string, string | undefined>;
  spawnChild?: (
    command: string,
    args: string[],
    options: { env: Record<string, string | undefined>; stdio: unknown }
  ) => ShardChild;
  discoverFiles?: (options: { env: Record<string, string | undefined> }) => IntegrationDiscovery;
  acquireLocks?: (
    stacks: string[],
    options: { env: Record<string, string | undefined>; command: string }
  ) => { release: () => void; childEnv: Record<string, string> };
  readReport?: (file: string, root: string) => string[];
  makeTempDir?: () => string;
  removeDir?: (dir: string) => void;
  now?: () => number;
  out?: (line: string) => void;
  err?: (line: string) => void;
  signalTarget?: {
    on(signal: string, listener: (signal: string) => void): unknown;
    off(signal: string, listener: (signal: string) => void): unknown;
  };
}): Promise<number>;
