export interface PreviewFS {
  type(file: string): Promise<'file' | 'directory' | 'symlink' | 'other'>;
  list(dir: string): Promise<string[]>;
  read(file: string): Promise<Uint8Array>;
  write(file: string, bytes: Uint8Array | string): Promise<void>;
  mkdtemp(prefix: string): Promise<string>;
  remove(dir: string): Promise<void>;
}

export interface PreviewTarget {
  origin: string;
  ref: string;
  url: string;
}

export interface PreviewArtifact extends PreviewTarget {
  outputPath: string;
  outputSha256: string;
  worker: string;
}

export interface PreviewDeployReceipt {
  versionId: string;
  ref: string;
}

export type PreviewEnv = Record<string, string | undefined>;

export type PreviewExec = (
  file: string,
  args: string[],
  options: {
    cwd: string;
    env: Record<string, string>;
    encoding: 'utf8';
    stdio: ['ignore', 'ignore' | 'pipe', 'ignore'];
    timeout: number;
  }
) => { status: number | null; stdout?: string };

export interface PreviewFetchResponse {
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

export type PreviewFetch = (
  url: string,
  options: {
    headers: Record<string, string>;
    signal: AbortSignal;
    redirect: 'error';
    cache?: 'no-store';
  }
) => Promise<PreviewFetchResponse>;

export interface PreviewIO {
  env: PreviewEnv;
  root: string;
  tool: string;
  runnerTemp: string;
  fs: PreviewFS;
  exec: PreviewExec;
  fetch: PreviewFetch;
  sleep: (ms: number) => Promise<void>;
  now?: () => number;
  append: (file: string, text: string) => void;
  out: { write(text: string): unknown };
}

export const PREVIEW_WORKER: string;
export const OUTPUT_DIR: string;
export const CF_OUTPUT_FILE: string;
export const RECEIPT_FILE: string;
export const PRODUCTION_PROJECT_REF: string;
export function validatePreviewTarget(env: PreviewEnv): PreviewTarget;
export function assertPreviewSecrets(env: PreviewEnv, names?: string[]): void;
export function assertAccountId(env: PreviewEnv): void;
export function assertNoLocalEnvFiles(root: string, fs: Pick<PreviewFS, 'list'>): Promise<void>;
export function checkPreviewArtifact(options: {
  root: string;
  env: PreviewEnv;
  fs: PreviewFS;
}): Promise<PreviewArtifact>;
export function deployPreview(io: PreviewIO): Promise<PreviewDeployReceipt>;
export function verifyPreview(
  io: Pick<PreviewIO, 'env' | 'fs' | 'fetch' | 'runnerTemp' | 'sleep'>
): Promise<{ versionId: string; ref: string }>;
export function main(argv: string[], io: PreviewIO): Promise<void>;
