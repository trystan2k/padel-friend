import { hasEdgeWhitespace } from '../../lib/edge-whitespace';
import type { Database } from '../../lib/supabase/database.types';

type Visibility = Database['public']['Enums']['community_visibility'];
type JoinPolicy = Database['public']['Enums']['community_join_policy'];
type Settings = Database['public']['Tables']['communities']['Update']['settings'];
type CommunityRow = Database['public']['Tables']['communities']['Row'];
export type PublicCommunity = Pick<
  CommunityRow,
  | 'id'
  | 'name'
  | 'description'
  | 'logo_path'
  | 'city_label'
  | 'visibility'
  | 'join_policy'
  | 'created_at'
  | 'updated_at'
> & { member_count: number };
/** A community the player can join, or has asked to. */
export type DiscoveredCommunity = PublicCommunity & { relation: 'none' | 'requested' };

export function validatePublicCommunity(value: unknown): PublicCommunity {
  if (!isRecord(value)) invalid();
  const row = value;
  const count = row.member_count;
  if (
    typeof count !== 'number' ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    typeof row.id !== 'string' ||
    typeof row.name !== 'string' ||
    (row.description !== null && typeof row.description !== 'string') ||
    (row.logo_path !== null && typeof row.logo_path !== 'string') ||
    (row.city_label !== null && typeof row.city_label !== 'string') ||
    row.visibility !== 'public' ||
    (row.join_policy !== 'instant' && row.join_policy !== 'admin_approval') ||
    typeof row.created_at !== 'string' ||
    typeof row.updated_at !== 'string'
  )
    invalid();
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    logo_path: row.logo_path,
    city_label: row.city_label,
    visibility: row.visibility,
    join_policy: row.join_policy,
    created_at: row.created_at,
    updated_at: row.updated_at,
    member_count: count
  };
}
export type ListPublicCommunitiesInput = {
  search?: string;
  join_policy?: JoinPolicy;
  offset: number;
  limit: number;
};
export type GetPublicCommunityInput = { community_id: string };
export type JoinCommunityInput = { community_id: string };
export type LeaveCommunityInput = { community_id: string };
export type AcceptInvitationInput = { token: string };
export type GetMyMembershipTimelineInput = {
  community_id?: string;
  offset: number;
  limit: number;
};

export type CreateCommunityInput = {
  name: string;
  visibility: Visibility;
  join_policy: JoinPolicy;
  description?: string | null;
  city_label?: string | null;
};
export type UpdateCommunitySettingsInput = { community_id: string } & Partial<{
  name: string;
  visibility: Visibility;
  join_policy: JoinPolicy;
  description: string | null;
  city_label: string | null;
  logo_path: string | null;
  settings: Settings;
}>;
export type GetCommunitySettingsInput = { community_id: string };
export type CommunitySettingsPatch = Omit<UpdateCommunitySettingsInput, 'community_id'>;

function invalid(): never {
  throw new Error('INVALID_COMMUNITY_INPUT');
}

function pgText(value: string): string {
  if (value.includes('\u0000') || Array.from(value).some((char) => /^[\uD800-\uDFFF]$/u.test(char)))
    invalid();
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectWithKeys(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).some((key) => !allowed.includes(key))) invalid();
  return value;
}

function name(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    hasEdgeWhitespace(value) ||
    Array.from(value).length > 80
  )
    invalid();
  return pgText(value);
}

function optionalText(value: unknown, max: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || Array.from(value).length > max) invalid();
  return pgText(value);
}

function visibility(value: unknown): Visibility {
  if (value !== 'public' && value !== 'private') invalid();
  return value;
}

function joinPolicy(value: unknown): JoinPolicy {
  if (value !== 'instant' && value !== 'admin_approval') invalid();
  return value;
}

function communityId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    invalid();
  return value;
}

function isJson(value: unknown, seen: WeakSet<object>): value is NonNullable<Settings> {
  if (typeof value === 'string') {
    pgText(value);
    return true;
  }
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || seen.has(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return false;
  seen.add(value);
  const valid = Array.isArray(value)
    ? Array.from(
        { length: value.length },
        (_, index) => index in value && isJson(value[index], seen)
      ).every(Boolean)
    : Object.entries(value).every(([key, item]) => {
        pgText(key);
        return isJson(item, seen);
      });
  seen.delete(value);
  return valid;
}

function settings(value: unknown): Settings {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    !isJson(value, new WeakSet())
  )
    invalid();
  try {
    if (jsonbTextBytes(value) > 4096) invalid();
  } catch {
    invalid();
  }
  return value;
}

function expandJsonNumber(value: number): string {
  const source = JSON.stringify(value);
  const exponentIndex = source.toLowerCase().indexOf('e');
  if (exponentIndex < 0) return source;
  const coefficient = source.slice(0, exponentIndex);
  const exponent = Number(source.slice(exponentIndex + 1));
  const negative = coefficient.startsWith('-');
  const unsigned = negative ? coefficient.slice(1) : coefficient;
  const point = unsigned.indexOf('.') < 0 ? unsigned.length : unsigned.indexOf('.');
  const digits = unsigned.replace('.', '');
  const position = point + exponent;
  const decimal =
    position <= 0
      ? `0.${'0'.repeat(-position)}${digits}`
      : position >= digits.length
        ? `${digits}${'0'.repeat(position - digits.length)}`
        : `${digits.slice(0, position)}.${digits.slice(position)}`;
  return `${negative ? '-' : ''}${decimal}`;
}

function jsonbTextBytes(value: unknown): number {
  if (value === null || typeof value !== 'object') {
    const text = typeof value === 'number' ? expandJsonNumber(value) : JSON.stringify(value);
    return new TextEncoder().encode(text).length;
  }
  if (Array.isArray(value)) {
    return (
      2 + value.reduce((size, item, index) => size + (index ? 2 : 0) + jsonbTextBytes(item), 0)
    );
  }
  return (
    2 +
    Object.entries(value).reduce((size, [key, item], index) => {
      const separator = index ? 2 : 0;
      return (
        size +
        separator +
        new TextEncoder().encode(JSON.stringify(key)).length +
        2 +
        jsonbTextBytes(item)
      );
    }, 0)
  );
}

export function validateCreateCommunity(value: unknown): CreateCommunityInput {
  const input = objectWithKeys(value, [
    'name',
    'visibility',
    'join_policy',
    'description',
    'city_label'
  ]);
  return {
    name: name(input.name),
    visibility: visibility(input.visibility),
    join_policy: joinPolicy(input.join_policy),
    ...('description' in input ? { description: optionalText(input.description, 500) } : {}),
    ...('city_label' in input ? { city_label: optionalText(input.city_label, 120) } : {})
  };
}

export function validateUpdateCommunitySettings(value: unknown): UpdateCommunitySettingsInput {
  const input = objectWithKeys(value, [
    'community_id',
    'name',
    'visibility',
    'join_policy',
    'description',
    'city_label',
    'logo_path',
    'settings'
  ]);
  if (Object.keys(input).length < 2) invalid();
  const { community_id, ...changes } = input;
  return {
    community_id: communityId(community_id),
    ...validateCommunitySettingsPatch(changes)
  };
}

export function validateGetCommunitySettings(value: unknown): GetCommunitySettingsInput {
  const input = objectWithKeys(value, ['community_id']);
  return { community_id: communityId(input.community_id) };
}

export function validateCommunitySettingsPatch(value: unknown): CommunitySettingsPatch {
  const input = objectWithKeys(value, [
    'name',
    'visibility',
    'join_policy',
    'description',
    'city_label',
    'logo_path',
    'settings'
  ]);
  if (Object.keys(input).length === 0) invalid();
  return {
    ...('name' in input ? { name: name(input.name) } : {}),
    ...('visibility' in input ? { visibility: visibility(input.visibility) } : {}),
    ...('join_policy' in input ? { join_policy: joinPolicy(input.join_policy) } : {}),
    ...('description' in input ? { description: optionalText(input.description, 500) } : {}),
    ...('city_label' in input ? { city_label: optionalText(input.city_label, 120) } : {}),
    ...('logo_path' in input ? { logo_path: optionalText(input.logo_path, 256) } : {}),
    ...('settings' in input ? { settings: settings(input.settings) } : {})
  };
}

export function validateListPublicCommunities(value: unknown): ListPublicCommunitiesInput {
  const input = objectWithKeys(value, ['search', 'join_policy', 'offset', 'limit']);
  const offset = 'offset' in input ? input.offset : 0;
  const limit = 'limit' in input ? input.limit : 20;
  if (
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 10000 ||
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    invalid();
  const page = {
    offset,
    limit,
    ...('join_policy' in input ? { join_policy: joinPolicy(input.join_policy) } : {})
  };
  if (!('search' in input)) return page;
  if (typeof input.search !== 'string') invalid();
  const search = pgText(input.search.trim());
  if (Array.from(search).length > 80) invalid();
  return { ...page, ...(search ? { search } : {}) };
}

export function validateGetPublicCommunity(value: unknown): GetPublicCommunityInput {
  const input = objectWithKeys(value, ['community_id']);
  return { community_id: communityId(input.community_id) };
}

export function validateJoinCommunity(value: unknown): JoinCommunityInput {
  const input = objectWithKeys(value, ['community_id']);
  return { community_id: communityId(input.community_id) };
}

export function validateLeaveCommunity(value: unknown): LeaveCommunityInput {
  const input = objectWithKeys(value, ['community_id']);
  return { community_id: communityId(input.community_id) };
}

export function validateGetMyMembershipTimeline(value: unknown): GetMyMembershipTimelineInput {
  const input = objectWithKeys(value, ['community_id', 'offset', 'limit']);
  const offset = 'offset' in input ? input.offset : 0;
  const limit = 'limit' in input ? input.limit : 20;
  if (
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 10000 ||
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    invalid();
  return {
    ...(Object.hasOwn(input, 'community_id')
      ? { community_id: communityId(input.community_id) }
      : {}),
    offset,
    limit
  };
}

export function validateAcceptInvitation(value: unknown): AcceptInvitationInput {
  const input = objectWithKeys(value, ['token']);
  if (typeof input.token !== 'string' || !/^[0-9a-f]{64}$/.test(input.token)) invalid();
  return { token: input.token };
}
