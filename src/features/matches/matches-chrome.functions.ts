import { createServerFn } from '@tanstack/react-start';
import { requireAuthenticatedClient } from '../auth/auth.server';
import { validateHomeInput } from '../home/home.validators';
import { readMatchesChrome, type MatchesChrome } from './matches-chrome.server';

export const getMatchesChrome = createServerFn({ method: 'GET' })
  // The same input as Home: one optional community id.
  .validator(validateHomeInput)
  .handler(async ({ data }): Promise<MatchesChrome> => {
    const { client, userId } = await requireAuthenticatedClient();
    return readMatchesChrome(client, userId, data);
  });
