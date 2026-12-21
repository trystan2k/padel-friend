import type { GuardExec } from './production-release-guard.mjs';
import type { MigrationFS, PreflightInspectionOptions } from './production-migrations.mjs';

export interface PreflightOptions {
  env: Record<string, string | undefined>;
  checkout: string;
  runnerTemp: string;
  fs: MigrationFS;
  exec: PreflightInspectionOptions['exec'];
  fetch: PreflightInspectionOptions['fetch'];
  git?: GuardExec;
  out: { write(text: string): unknown };
  append: (file: string, text: string) => void;
}

export interface PreflightReport {
  ok: boolean;
  status: 'fresh' | 'stale' | 'failed';
  pending: string;
  value: string;
  line: string;
  markdown: string;
}

export function sanitizeReport(text: string): string;
export function buildPreflightReport(
  options: Omit<PreflightOptions, 'out' | 'append'>
): Promise<PreflightReport>;
export function main(argv: string[], options: PreflightOptions): Promise<void>;
