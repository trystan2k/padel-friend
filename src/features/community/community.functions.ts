import { createServerFn } from '@tanstack/react-start';
import { toClientError } from '../../lib/client-error.server';
import { requireAuthenticatedClient } from '../auth/auth.server';
import type {
  CommunitySettingsReadResult,
  CommunitySettingsUpdateResult
} from './community-rpc.types';
import {
  type DiscoveredCommunity,
  validateAcceptInvitation,
  validateCreateCommunity,
  validateGetPublicCommunity,
  validateGetMyMembershipTimeline,
  validateLeaveCommunity,
  validateJoinCommunity,
  validateListPublicCommunities,
  validateUpdateCommunitySettings,
  validateGetCommunitySettings,
  validatePublicCommunity
} from './community.validators';
import { throwJoinError } from './join-errors';
import { readDiscoveryRelations, readMyCommunities } from './memberships.server';
import { decodeCommunityOverview } from './my-communities';

export const listPublicCommunities = createServerFn({ method: 'GET' })
  .validator(validateListPublicCommunities)
  .handler(async ({ data }) => {
    const { client, userId } = await requireAuthenticatedClient();
    const { offset, limit, search, join_policy } = data;
    // Quote each PostgREST value after escaping regex metacharacters. A user-supplied
    // comma, quote or parenthesis must stay inside the pattern, never become filter syntax.
    const quoted =
      search &&
      `"${search
        .replace(/[\\^$.|?*+(){}[\]]/g, '\\$&')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')}"`;
    // The caller's own communities leave the page after it is read, not in the query: filtering
    // there would shift every later offset after a join and skip a community. So `offset` counts
    // unfiltered rows, and the read goes on until the page is full.
    const communities: DiscoveredCommunity[] = [];
    for (let from = offset; from <= 10000;) {
      let query = client.rpc('public_community_discovery');
      if (quoted) query = query.or(`name.imatch.${quoted},city_label.imatch.${quoted}`);
      if (join_policy) query = query.eq('join_policy', join_policy);
      const { data: rows, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + limit);
      if (error) throw toClientError(error);
      const found = (rows ?? []).map(validatePublicCommunity);
      const relations = await readDiscoveryRelations(
        client,
        userId,
        found.map(({ id }) => id)
      );
      for (const [index, community] of found.entries()) {
        const relation = relations.get(community.id) ?? 'none';
        if (relation === 'closed') continue;
        if (communities.length === limit) {
          const next = from + index;
          return { communities, next_offset: next <= 10000 ? next : null };
        }
        communities.push({ ...community, relation });
      }
      if (found.length <= limit) break;
      from += found.length;
    }
    return { communities, next_offset: null };
  });

export const getPublicCommunity = createServerFn({ method: 'GET' })
  .validator(validateGetPublicCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: community, error } = await client
      .rpc('public_community_discovery')
      .eq('id', data.community_id)
      .maybeSingle();
    if (error) throw toClientError(error);
    return community === null ? null : validatePublicCommunity(community);
  });

export const listMyCommunities = createServerFn({ method: 'GET' }).handler(async () => {
  const { client } = await requireAuthenticatedClient();
  try {
    return await readMyCommunities(client);
  } catch (error) {
    throw toClientError(error);
  }
});

/** Null for anybody who is not an active member. */
export const getCommunityOverview = createServerFn({ method: 'GET' })
  .validator(validateGetPublicCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: overview, error } = await client
      .rpc('get_community_overview', { p_community_id: data.community_id })
      .maybeSingle();
    if (error) throw toClientError(error);
    return overview === null ? null : decodeCommunityOverview(overview);
  });

export const createCommunity = createServerFn({ method: 'POST' })
  .validator(validateCreateCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: id, error } = await client.rpc('create_community', {
      p_name: data.name,
      p_visibility: data.visibility,
      p_join_policy: data.join_policy,
      ...(data.description != null ? { p_description: data.description } : {}),
      ...(data.city_label != null ? { p_city_label: data.city_label } : {})
    });
    if (error) throw toClientError(error);
    return { id };
  });

export const joinCommunity = createServerFn({ method: 'POST' })
  .validator(validateJoinCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: joined, error } = await client
      .rpc('join_public_community', { p_community_id: data.community_id })
      .single();
    if (error) throwJoinError(error);
    if (!joined) throw new Error('COMMUNITY_JOIN_FAILED');
    return { community_id: joined.community_id, status: joined.status };
  });

const leaveErrors: Record<string, string> = {
  '28000': 'UNAUTHENTICATED',
  PL001: 'COMMUNITY_MEMBERSHIP_NOT_OPEN',
  PL002: 'FINAL_COMMUNITY_ADMIN'
};

export const leaveCommunity = createServerFn({ method: 'POST' })
  .validator(validateLeaveCommunity)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: left, error } = await client
      .rpc('leave_community', { p_community_id: data.community_id })
      .single();
    if (error) {
      // guard-allow: dynamic-error — value of a fixed lookup table of literal codes
      if (Object.hasOwn(leaveErrors, error.code)) throw new Error(leaveErrors[error.code]);
      throw toClientError(error);
    }
    if (!left) throw new Error('COMMUNITY_LEAVE_FAILED');
    return {
      membership_id: left.membership_id,
      community_id: left.community_id,
      status: left.status,
      valid_until: left.valid_until
    };
  });

export const acceptInvitation = createServerFn({ method: 'POST' })
  .validator(validateAcceptInvitation)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: joined, error } = await client
      .rpc('accept_community_invitation', { p_token: data.token })
      .single();
    if (error) throwJoinError(error);
    if (!joined) throw new Error('COMMUNITY_JOIN_FAILED');
    return { community_id: joined.community_id, status: joined.status };
  });

export const getMyMembershipTimeline = createServerFn({ method: 'GET' })
  .validator(validateGetMyMembershipTimeline)
  .handler(async ({ data }) => {
    const { client, userId } = await requireAuthenticatedClient();
    let query = client
      .from('community_members')
      .select('id,community_id,role,status,valid_from,valid_until,activated_at')
      .eq('user_id', userId);
    if (data.community_id) query = query.eq('community_id', data.community_id);
    const { data: rows, error } = await query
      .order('community_id', { ascending: true })
      .order('valid_from', { ascending: true })
      .order('id', { ascending: true })
      .range(data.offset, data.offset + data.limit);
    if (error) throw toClientError(error);
    const page = rows ?? [];
    const hasLookahead = page.length > data.limit;
    const nextOffset =
      hasLookahead && data.offset + data.limit <= 10000 ? data.offset + data.limit : null;
    const intervals = page.slice(0, data.limit).map((row) => ({
      membership_id: row.id,
      community_id: row.community_id,
      role: row.role,
      status: row.status,
      valid_from: row.valid_from,
      valid_until: row.valid_until,
      activated_at: row.activated_at
    }));
    return {
      intervals,
      next_offset: nextOffset,
      truncated: hasLookahead && nextOffset === null
    };
  });

export const updateCommunitySettings = createServerFn({ method: 'POST' })
  .validator(validateUpdateCommunitySettings)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { community_id, ...changes } = data;
    const { data: updated, error } = await client
      .rpc('update_community_settings', {
        p_community_id: community_id,
        p_changes: changes
      })
      .single()
      .overrideTypes<CommunitySettingsUpdateResult, { merge: false }>();
    if (error) {
      if (error.code === 'PG001') throw new Error('NOT_COMMUNITY_ADMIN');
      if (error.code === '28000') throw new Error('UNAUTHENTICATED');
      const diagnostic = [error.message, error.details, error.hint].filter(Boolean).join(' ');
      const knownConstraint =
        ('constraint' in error && error.constraint === 'communities_settings_check') ||
        /(?:^|["'\s])communities_settings_check(?:["'\s]|$)/.test(diagnostic);
      if (error.code === '23514' && knownConstraint) throw new Error('INVALID_COMMUNITY_INPUT');
      if (error.code === '22023' && error.message === 'Invalid community patch')
        throw new Error('INVALID_COMMUNITY_INPUT');
      throw toClientError(error);
    }
    if (!updated) throw new Error('NOT_COMMUNITY_ADMIN');
    return updated;
  });

export const getCommunitySettings = createServerFn({ method: 'GET' })
  .validator(validateGetCommunitySettings)
  .handler(async ({ data }) => {
    const { client } = await requireAuthenticatedClient();
    const { data: result, error } = await client
      .rpc('get_community_settings', { p_community_id: data.community_id })
      .maybeSingle()
      .overrideTypes<CommunitySettingsReadResult | null, { merge: false }>();
    if (error) {
      if (error.code === 'PG006') throw new Error('NOT_COMMUNITY_MEMBER');
      if (error.code === '28000') throw new Error('UNAUTHENTICATED');
      throw toClientError(error);
    }
    return result;
  });
