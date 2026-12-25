import type { SupabaseClient } from '@supabase/supabase-js';

export const HELP: string;
export function deleteTestUser(input: {
  email: string;
  target: { projectRef: string; environment: string };
  admin: SupabaseClient;
  userClient: SupabaseClient;
  confirm: (plan: Record<string, unknown>) => Promise<boolean>;
}): Promise<{ status: 'armed' | 'aborted' | 'blocked'; reference: string; blockers?: unknown[] }>;
export function main(argv: string[], env: Record<string, string | undefined>): Promise<number>;
