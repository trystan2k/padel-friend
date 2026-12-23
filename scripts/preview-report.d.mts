export const ENVIRONMENT: string;
export function message(env: Record<string, string | undefined>): string;
export function report(io: {
  env: Record<string, string | undefined>;
  fetch: (
    url: string,
    options: {
      method: 'GET' | 'POST';
      headers: Record<string, string>;
      body?: string;
      signal: AbortSignal;
    }
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}): Promise<void>;
