export const PHASES: readonly ['parallel', 'serial'];
export function fileFilters(args: string[]): string[];
export function excludeArgs(args: string[]): string[];
export function phaseArgs(args: string[], phase: string): string[];
export function countMatchingFiles(
  phaseEnv: Record<string, string | undefined>,
  selection: string[],
  run?: (
    command: string,
    args: string[],
    options: { encoding: 'utf8'; env: Record<string, string | undefined> }
  ) => { status: number | null; stdout?: string }
): number | undefined;
export function runIntegration(options?: {
  args?: string[];
  env?: Record<string, string | undefined>;
  run?: (
    command: string,
    args: string[],
    options: { stdio: 'inherit'; env: Record<string, string | undefined> }
  ) => { status: number | null };
  countFiles?: (
    phaseEnv: Record<string, string | undefined>,
    filters: string[]
  ) => number | undefined;
  resolveTestEnv?: (exec?: undefined, stack?: string) => Record<string, string>;
}): number;
export interface IntegrationPlan {
  mode: 'single' | 'two' | 'error';
  exitCode?: number;
  message?: string;
  notice?: string;
}
export function probeStackB(options?: {
  stackSetUp?: (stack: string) => boolean;
  resolve?: (exec?: undefined, stack?: string) => unknown;
  acquireLocks?: (
    stacks: string[],
    options: { env: Record<string, string | undefined>; command: string }
  ) => { release: () => void };
  env?: Record<string, string | undefined>;
}): { available: boolean; reason: string };
export function planIntegrationRun(options?: {
  args?: string[];
  env?: Record<string, string | undefined>;
  probeB?: () => { available: boolean; reason: string };
}): IntegrationPlan;
export function mainIntegration(options?: {
  args?: string[];
  env?: Record<string, string | undefined>;
  probeB?: () => { available: boolean; reason: string };
  runSingle?: (options: { args: string[]; env: Record<string, string | undefined> }) => number;
  runTwoStack?: (options: { env: Record<string, string | undefined> }) => Promise<number>;
}): Promise<number>;
export function runLockedIntegration(
  options?: Parameters<typeof runIntegration>[0] & {
    acquireLocks?: (
      stacks: string[],
      options: { env: Record<string, string | undefined>; command: string }
    ) => { release: () => void; childEnv: Record<string, string> };
  }
): number;
