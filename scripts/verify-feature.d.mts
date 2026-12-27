export type VerifyTarget = 'local' | 'preview';

export interface VerifyFS {
  stat: (file: string) => Promise<{ mode: number }>;
  read: (file: string) => Promise<string | Uint8Array>;
}

/** Arguments of a `gh` call; resolves to stdout and rejects on failure. */
export type Gh = (args: string[]) => string | Promise<string>;

export type Credentials = Record<string, string | undefined>;

export const CREDENTIALS_FILE: string;
export const CA_FILE: string;
export function parseArgs(argv: string[]): { target: VerifyTarget; id: string; slowMo: number };
export function readCredentials(fs: VerifyFS): Promise<Credentials>;
export function assertPreviewTarget(
  values: Credentials,
  gh: Gh
): Promise<{ origin: string; ref: string; url: string }>;
export function previewConnection(
  values: Credentials,
  fs: Pick<VerifyFS, 'read'>
): Promise<{
  host: string;
  port: number;
  user: string;
  password: string | undefined;
  database: string;
  ssl: { ca: string; servername: string; rejectUnauthorized: boolean };
}>;
