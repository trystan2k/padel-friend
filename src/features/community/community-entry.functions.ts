import { createServerFn } from '@tanstack/react-start';
import { toClientError } from '../../lib/client-error.server';
import { requireAuthenticatedClient } from '../auth/auth.server';
import { validateNotificationId } from '../notifications/notifications.validators';
import { decodeCommunityEntry } from './community-entry';
import { validateGetPublicCommunity } from './community.validators';
import { throwJoinError } from './join-errors';

export const getMyCommunityEntry = createServerFn({ method: 'GET' })
  .validator(validateGetPublicCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: entry, error } = await client
      .rpc('get_my_community_entry', { p_community_id: data.community_id })
      .single();
    if (error) throw toClientError(error);
    return decodeCommunityEntry(entry);
  });

export const acceptMyCommunityInvitation = createServerFn({ method: 'POST' })
  .validator(validateGetPublicCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: joined, error } = await client
      .rpc('accept_my_community_invitation', { p_community_id: data.community_id })
      .single();
    if (error) throwJoinError(error);
    if (!joined) throw new Error('COMMUNITY_JOIN_FAILED');
    return { community_id: joined.community_id, status: joined.status };
  });

/** Null when the notification is not the caller's or is about something else. */
export const getMyNotificationCommunity = createServerFn({ method: 'GET' })
  .validator(validateNotificationId)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: id, error } = await client.rpc('get_my_notification_community', {
      p_notification_id: data.notificationId
    });
    if (error) throw toClientError(error);
    return { community_id: typeof id === 'string' ? id : null };
  });
