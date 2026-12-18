export interface ProcessResult {
  code: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
}

export class TestStackError extends Error {
  exitCode: number;
  constructor(message: string, exitCode?: number);
}

export const TEST_WORKDIR: string;
export const TEST_PROJECT_ID: string;
export const TEST_API_URL: string;
export const TEST_CONFIG: Record<string, string | number | boolean>;
export const VERBS: string[];
export const START_PROFILES: Record<string, string[]>;

export function parseSimpleToml(text: string): Record<string, string | number | boolean | string[]>;
export function readTestConfig(
  workdir?: string
): Promise<Record<string, string | number | boolean | string[]>>;
export function assertTestConfig(config: Record<string, unknown>, stack?: string): void;
export function sanitize(text: string): string;
export function stackCliArgs(stack: string, ...command: string[]): string[];
export function cliArgs(...command: string[]): string[];
export function parseArgs(
  argv: string[],
  env?: Record<string, string | undefined>
): { verb: string; stack: string | undefined };
export function startArgs(env?: Record<string, string | undefined>, stack?: string): string[];
export function assertHealthyStatus(stdout: string, stack?: string): void;
export function runTestStack(
  argv: string[],
  options?: {
    env?: Record<string, string | undefined>;
    runProcess?: (
      command: string,
      args: string[],
      options: { cwd: string }
    ) => Promise<ProcessResult>;
    log?: (message: string) => void;
    sleep?: (ms: number) => Promise<void>;
    readConfig?: (workdir?: string) => Promise<Record<string, unknown>>;
    ensureWorkdir?: (stack: string) => { workdir: string };
    stackSetUp?: (stack: string) => boolean;
    acquireLocks?: (
      stacks: string[],
      options: { env: Record<string, string | undefined>; command: string; owner?: string }
    ) => { release: () => void; owner: string };
  }
): Promise<void>;
