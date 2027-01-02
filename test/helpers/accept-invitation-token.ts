import type { SupabaseClient } from '@supabase/supabase-js';
import { throwJoinError } from '../../src/features/community/join-errors';

/**
 * Redeems a raw token through `accept_community_invitation`. No screen sends one any more, but the
 * function stays, and these tests keep proving what it does.
 */
export async function acceptInvitationToken(client: SupabaseClient | null, token: string) {
  if (!client) throw new Error('Missing integration client');
  const { data, error } = await client
    .rpc('accept_community_invitation', { p_token: token })
    .single<{ community_id: string; status: string }>();
  if (error) throwJoinError(error);
  return { community_id: data.community_id, status: data.status };
}
