import { createServerFn } from '@tanstack/react-start';
import { requireAuthenticatedClient } from '../auth/auth.server';
import type { ResultsToReview } from './match-contracts';
import { validateMatchOptions } from './matches.validators';
import { readResultsToReview } from './result-review-queue.server';

/** Authenticated, private/no-store read of the results waiting for the caller. */
export const getResultsToReview = createServerFn({ method: 'GET' })
  .validator(validateMatchOptions)
  .handler(async ({ data }): Promise<ResultsToReview> => {
    const { client, userId } = await requireAuthenticatedClient();
    const { data: claims, error } = await client.auth.getClaims();
    if (error || !claims?.claims?.sub || claims.claims.is_anonymous === true)
      throw new Error('UNAUTHENTICATED');
    return readResultsToReview(client, userId, data.community_id);
  });
