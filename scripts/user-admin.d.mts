import type { SupabaseClient } from '@supabase/supabase-js';

export const HELP: string;

type Target = { projectRef: string; environment: string };
type DeletionResult = {
  status: 'armed' | 'aborted' | 'blocked' | 'deleted' | 'pending' | 'removed';
  /** Absent when the account had no profile, so no privacy case was opened. */
  reference?: string;
  blockers?: unknown[];
};

export function confirmUser(input: {
  email: string;
  admin: SupabaseClient;
}): Promise<{ status: 'confirmed' | 'already_confirmed' }>;
export function deleteTestUser(input: {
  email: string;
  target: Target;
  admin: SupabaseClient;
  userClient: SupabaseClient;
  confirm: (plan: Record<string, unknown>) => Promise<boolean>;
}): Promise<DeletionResult>;
export function finishDeletion(input: {
  reference: string;
  admin: SupabaseClient;
  target: Target;
  sweep?: (admin: SupabaseClient, projectRef: string) => Promise<unknown>;
  attempts?: number;
  intervalMs?: number;
}): Promise<DeletionResult>;
export function main(argv: string[], env: Record<string, string | undefined>): Promise<number>;
