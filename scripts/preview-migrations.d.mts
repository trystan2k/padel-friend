import type { MigrationExec, MigrationFS } from './production-migrations.mjs';

export interface PreviewMigrationOptions {
  env: Record<string, string | undefined>;
  source: string;
  tool: string;
  runnerTemp: string;
  fs: MigrationFS;
  exec: MigrationExec;
  fetch: (
    url: string,
    options: {
      headers: Record<string, string>;
      signal: AbortSignal;
      redirect: 'error';
    }
  ) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  out: { write(text: string): unknown };
}

export function runPreviewMigrations(
  options: PreviewMigrationOptions
): Promise<{ applied: number; total: number; versions: string[] }>;
export function main(
  argv: string[],
  options: PreviewMigrationOptions & { append: (file: string, text: string) => void }
): Promise<void>;
