import { createServerFn } from '@tanstack/react-start';
import { requireAuthenticatedClient } from '../auth/auth.server';
import { validateMatchOptions } from './matches.validators';
import { readMyMatches, type MyMatchesPage } from './my-matches.server';

/** Authenticated, private/no-store read of the first screen of My matches. */
export const getMyMatches = createServerFn({ method: 'GET' })
  .validator(validateMatchOptions)
  .handler(async ({ data }): Promise<MyMatchesPage> => {
    const { client } = await requireAuthenticatedClient();
    const { data: claims, error } = await client.auth.getClaims();
    if (error || !claims?.claims?.sub || claims.claims.is_anonymous === true)
      throw new Error('UNAUTHENTICATED');
    return readMyMatches(client, {
      communityId: data.community_id,
      asOf: new Date().toISOString()
    });
  });
