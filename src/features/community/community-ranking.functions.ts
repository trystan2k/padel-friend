import { createServerFn } from '@tanstack/react-start';
import { toClientError } from '../../lib/client-error.server';
import { requireAuthenticatedClient } from '../auth/auth.server';
import {
  decodeCommunityRanking,
  validateCommunityRankingInput,
  type CommunityRanking
} from './community-ranking';

/** Authenticated, private/no-store read: verified claims and request-local credentials. */
export const getCommunitySkillRanking = createServerFn({ method: 'GET' })
  .validator(validateCommunityRankingInput)
  .handler(async ({ data }): Promise<CommunityRanking> => {
    const { client } = await requireAuthenticatedClient();
    const { data: result, error } = await client.rpc('get_community_skill_ranking', {
      p_community_id: data.community_id,
      p_after_level: data.cursor?.level,
      p_after_id: data.cursor?.player_id,
      p_limit: data.limit
    });
    if (error) throw toClientError(error);
    try {
      return decodeCommunityRanking(result);
    } catch {
      throw new Error('INVALID_RANKING_RESPONSE');
    }
  });
