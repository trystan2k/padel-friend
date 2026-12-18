export const INTEGRATION_SHARDS: number;
export const REPORT_FILE: string;
export const DISCOVERY_FILE: string;

export type IntegrationDiscovery = {
  /** Absolute checkout root of the shard runner; shard reports hold absolute paths under it. */
  root: string;
  /** Repo-relative, sorted integration files per launcher phase (`all` under INTEGRATION_SERIAL=1). */
  phases: Record<string, string[]>;
};

export function phasesFor(env?: Record<string, string | undefined>): string[];
export function reportFile(phase: string): string;
export function discover(options?: {
  env?: Record<string, string | undefined>;
  root?: string;
  run?: (
    command: string,
    args: string[],
    options: { stdio: 'inherit'; env: Record<string, string | undefined> }
  ) => { status: number | null };
}): IntegrationDiscovery;
export function assertShardCoverage(input: {
  expected: Record<string, string[]>;
  shards: Array<{ label: string; reports: Record<string, string[]> }>;
}): string[];
export function verify(dir: string, shards?: number): string;
export function main(argv?: readonly string[]): void;
