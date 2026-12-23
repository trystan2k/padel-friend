type Env = Record<string, string | undefined>;
type Fetch = (
  url: string,
  options: { headers: Record<string, string>; signal: AbortSignal }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function newerRequest(io: { env: Env; fetch: Fetch }): Promise<number | undefined>;
export function main(io: {
  env: Env;
  fetch: Fetch;
  append: (file: string, text: string) => void;
}): Promise<void>;
