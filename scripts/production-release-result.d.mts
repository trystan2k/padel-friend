export interface ResultInput {
  status: string | undefined;
  pending: string | undefined;
  result: string | undefined;
  tag: string | undefined;
  repository: string | undefined;
  runId: string | undefined;
}

export function buildResultBlock(input: ResultInput): string;

export function buildResultBody(
  body: string | null | undefined,
  block: string
): { body: string; changed: boolean };

export interface ResultOptions {
  env: Record<string, string | undefined>;
  fetch: (
    url: string,
    options?: Record<string, unknown>
  ) => Promise<{
    ok: boolean;
    status?: number;
    json(): Promise<unknown>;
  }>;
  sleep: (ms: number) => Promise<void>;
  out: { write(text: string): unknown };
}

export function publishResult(options: ResultOptions): Promise<void>;
