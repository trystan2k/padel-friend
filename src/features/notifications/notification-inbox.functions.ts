import { createServerFn } from '@tanstack/react-start';
import { requireAuthenticatedClient } from '../auth/auth.server';
import { readSelectedTimezone } from '../home/home.server';

/** The zone of the community Home shows by default; null without a community or on a failed read. */
export const getMyInboxTimezone = createServerFn({ method: 'GET' }).handler(async () => {
  const { client, userId } = await requireAuthenticatedClient();
  return readSelectedTimezone(client, userId);
});
