export type VerifyTarget = 'local' | 'preview';

export interface VerifyFS {
  stat: (file: string) => Promise<{ mode: number }>;
  read: (file: string) => Promise<string | Uint8Array>;
}

/** Arguments of a `gh` call; resolves to stdout and rejects on failure. */
export type Gh = (args: string[]) => string | Promise<string>;

export type Credentials = Record<string, string | undefined>;

export const CREDENTIALS_FILE: string;
export interface SeedFS extends Pick<VerifyFS, 'read'> {
  list: (dir: string) => Promise<string[]>;
}

export interface AuthAdmin {
  createUser(user: {
    email: string;
    password: string;
    email_confirm: boolean;
  }): Promise<{ error: { code?: string; message?: string } | null }>;
}

export interface SqlClient {
  on(event: 'error', listener: (error: Error) => void): unknown;
  connect(): Promise<unknown>;
  query(sql: string): Promise<unknown>;
  end(): Promise<unknown>;
}

export type Connection =
  | { connectionString: string }
  | Awaited<ReturnType<typeof previewConnection>>;

export interface SqlIO {
  fs: Pick<VerifyFS, 'read'>;
  connect: (connection: Connection) => SqlClient;
}

export const CA_FILE: string;
export const LOCAL_PASSWORD: string;
export function readActors(fs: Pick<VerifyFS, 'read'>, dir: string): Promise<string[]>;
export function createActors(admin: AuthAdmin, emails: string[], password: string): Promise<void>;
export function applySql(connection: Connection, files: string[], io: SqlIO): Promise<void>;
export function seed(
  options: {
    target: VerifyTarget;
    dir: string;
    password: string;
    admin: AuthAdmin;
    connection: Connection;
  },
  io: { fs: SeedFS; connect: SqlIO['connect'] }
): Promise<void>;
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
