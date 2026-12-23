import type { MigrationFS } from './production-migrations.mjs';

export interface PreviewDatabaseClient {
  storage: {
    listBuckets(): Promise<{ data: Array<{ id: string }> | null; error: unknown }>;
    emptyBucket(id: string): Promise<{ error: unknown }>;
    deleteBucket(id: string): Promise<{ error: unknown }>;
  };
  auth: {
    admin: {
      createUser(user: {
        email: string;
        password?: string;
        email_confirm: boolean;
      }): Promise<{ error: unknown }>;
    };
  };
}

export interface PreviewDatabaseOptions {
  env: Record<string, string | undefined>;
  source: string;
  tool: string;
  runnerTemp: string;
  fs: Omit<MigrationFS, 'exists'>;
  exec: (
    file: string,
    args: string[],
    options: {
      cwd: string;
      env: Record<string, string>;
      encoding: 'utf8';
      stdio: ['ignore', 'pipe', 'pipe'];
      timeout: number;
      maxBuffer: number;
    }
  ) => { status: number | null; stdout: string; stderr: string };
  fetch: (
    url: string,
    options: { headers: Record<string, string>; signal: AbortSignal; redirect: 'error' }
  ) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  connect: (url: string, serviceRoleKey: string) => PreviewDatabaseClient;
  sleep: (ms: number) => Promise<void>;
  append: (file: string, text: string) => void;
  out: { write(text: string): unknown };
}

export const SAMPLE_EMAILS: string[];
export const SEED_FILE: string;
export function preparePreviewDatabase(
  options: PreviewDatabaseOptions
): Promise<{ migrations: number; testers: number }>;
export function main(argv: string[], io: PreviewDatabaseOptions): Promise<void>;
